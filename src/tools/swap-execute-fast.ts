import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken } from "../core/tokens.js";
import { getClients } from "../core/wallet.js";
import { ensureApproval } from "../core/approval.js";
import { getRoutes, buildRoute } from "../api/aggregator.js";
import { toWei, fromWei, formatUsd } from "../utils/format.js";
import { getDefaultSlippage } from "../utils/slippage.js";
import { checkTokenSafety, checkBalance, evaluatePriceImpact } from "../core/safety.js";
import { assessTradeEconomics, describeRoute } from "../core/pricing.js";
import { validateWalletAddressInput } from "../utils/validation.js";

export function registerSwapExecuteFast(server: McpServer) {
  server.tool(
    "swap-execute-fast",
    "Quote, build, and execute a swap in one step. Gets the best route, builds the transaction, handles approval, simulates, and broadcasts.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      tokenIn: z.string().describe("Input token symbol or address"),
      tokenOut: z.string().describe("Output token symbol or address"),
      amountIn: z.union([z.string(), z.number()]).transform(String).describe("Amount of tokenIn (human-readable)"),
      slippage: z.number().min(1).max(2000).optional().describe("Slippage in basis points (auto-detected if omitted)"),
      recipient: z.string().optional().describe("Recipient address (defaults to sender)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const { wallet, public: publicClient, account } = getClients(chain);
        const sender = account.address;
        const recipient = params.recipient || sender;
        if (params.recipient) validateWalletAddressInput(params.recipient, "recipient");

        // 1. Resolve tokens
        const [tokenIn, tokenOut] = await Promise.all([
          resolveToken(params.tokenIn, chain),
          resolveToken(params.tokenOut, chain),
        ]);

        const amountInWei = toWei(params.amountIn, tokenIn.decimals);
        const slippage = params.slippage || getDefaultSlippage(tokenIn.symbol, tokenOut.symbol);
        const warnings: string[] = [];

        // 2. Safety checks: honeypot/FOT + balance (parallel)
        const chainId = chain.chainId.toString();
        const [safetyIn, safetyOut, balanceCheck] = await Promise.all([
          checkTokenSafety(chainId, tokenIn.address, tokenIn.symbol),
          checkTokenSafety(chainId, tokenOut.address, tokenOut.symbol),
          checkBalance(publicClient, sender, tokenIn.address, BigInt(amountInWei), tokenIn.symbol, tokenIn.decimals),
        ]);

        // Block honeypot tokens
        if (safetyIn.isHoneypot) {
          return {
            content: [{ type: "text" as const, text: safetyIn.warning! }],
            isError: true,
          };
        }
        if (safetyOut.isHoneypot) {
          return {
            content: [{ type: "text" as const, text: safetyOut.warning! }],
            isError: true,
          };
        }

        // Warn about FOT tokens
        if (safetyIn.warning) warnings.push(safetyIn.warning);
        if (safetyOut.warning) warnings.push(safetyOut.warning);

        // Warn about insufficient balance
        if (!balanceCheck.sufficient) {
          return {
            content: [{ type: "text" as const, text: balanceCheck.warning! }],
            isError: true,
          };
        }

        // 3. Get routes
        const routeRes = await getRoutes(chain.slug, {
          tokenIn: tokenIn.address,
          tokenOut: tokenOut.address,
          amountIn: amountInWei,
          origin: sender,
        });
        const routeSummary = routeRes.data.routeSummary;
        const amountOut = fromWei(routeSummary.amountOut, tokenOut.decimals);
        const economics = assessTradeEconomics({
          amountInUsd: routeSummary.amountInUsd,
          gasUsd: routeSummary.gasUsd,
          l1FeeUsd: routeSummary.l1FeeUsd,
          label: "swap",
        });
        warnings.push(...economics.warnings);

        if ((economics.amountInUsd || 0) > 1000) {
          return {
            content: [{
              type: "text" as const,
              text:
                `Fast swap blocked: swap value is approximately ${formatUsd(economics.amountInUsd!)}. ` +
                "Use swap-build + swap-execute for review on higher-value swaps.",
            }],
            isError: true,
          };
        }

        if (economics.isDustAmount || economics.isUneconomical) {
          return {
            content: [{
              type: "text" as const,
              text: warnings[warnings.length - 1] || "Fast swap blocked due to poor trade economics.",
            }],
            isError: true,
          };
        }

        // 4. Build transaction
        const buildRes = await buildRoute(chain.slug, {
          routeSummary,
          sender,
          recipient,
          slippageTolerance: slippage,
          deadline: Math.floor(Date.now() / 1000) + 1200,
          enableGasEstimation: true,
        });

        const txData = buildRes.data;

        // 5. Check price impact
        const priceImpact = evaluatePriceImpact(txData.outputChange);
        if (priceImpact.warning) warnings.push(priceImpact.warning);

        // Block on very high price impact
        if (priceImpact.severity === "very_high") {
          return {
            content: [{ type: "text" as const, text: priceImpact.warning! }],
            isError: true,
          };
        }

        // 6. Ensure ERC-20 approval
        const approvalHash = await ensureApproval(
          publicClient,
          wallet,
          tokenIn.address,
          txData.routerAddress,
          BigInt(amountInWei),
          sender,
        );

        // 7. Simulate
        try {
          await publicClient.call({
            account: sender,
            to: txData.routerAddress as `0x${string}`,
            data: txData.data as `0x${string}`,
            value: txData.transactionValue ? BigInt(txData.transactionValue) : 0n,
          });
        } catch (simError: any) {
          return {
            content: [{
              type: "text" as const,
              text: `Transaction simulation failed (no gas spent): ${simError.message}\n\nThe route may have expired or there may be insufficient balance.`,
            }],
            isError: true,
          };
        }

        // 8. Execute
        const hash = await wallet.sendTransaction({
          to: txData.routerAddress as `0x${string}`,
          data: txData.data as `0x${string}`,
          value: txData.transactionValue ? BigInt(txData.transactionValue) : 0n,
          gas: txData.gas ? BigInt(txData.gas) : undefined,
          chain: wallet.chain,
          account: wallet.account!,
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        const result: Record<string, any> = {
          status: receipt.status === "success" ? "success" : "failed",
          swap: {
            tokenIn: { symbol: tokenIn.symbol, amount: params.amountIn, amountUsd: routeSummary.amountInUsd },
            tokenOut: { symbol: tokenOut.symbol, amount: amountOut, amountUsd: routeSummary.amountOutUsd },
            exchangeRate: `1 ${tokenIn.symbol} = ${(parseFloat(amountOut) / parseFloat(params.amountIn)).toFixed(6)} ${tokenOut.symbol}`,
            slippage: `${slippage} bps`,
            priceImpact: priceImpact.severity,
            l1FeeUsd: routeSummary.l1FeeUsd ? formatUsd(routeSummary.l1FeeUsd) : undefined,
            route: describeRoute(routeSummary.route),
          },
          transaction: {
            hash,
            blockNumber: receipt.blockNumber.toString(),
            gasUsed: receipt.gasUsed.toString(),
            explorerUrl: `${chain.explorerTxUrl}${hash}`,
          },
          approvalTx: approvalHash || "not needed",
          chain: chain.slug,
        };

        if (recipient.toLowerCase() !== sender.toLowerCase()) {
          warnings.push(
            "Output tokens were sent to a recipient address different from the sender."
          );
        }

        if (warnings.length > 0) {
          result.warnings = warnings;
        }

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error executing swap: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
