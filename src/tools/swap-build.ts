import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken } from "../core/tokens.js";
import { getAccount } from "../core/wallet.js";
import { getRoutes, buildRoute } from "../api/aggregator.js";
import { toWei, fromWei, formatUsd } from "../utils/format.js";
import { getDefaultSlippage } from "../utils/slippage.js";
import { checkTokenSafety, evaluatePriceImpact } from "../core/safety.js";
import { assessTradeEconomics, describeRoute } from "../core/pricing.js";
import { validateWalletAddressInput } from "../utils/validation.js";

export function registerSwapBuild(server: McpServer) {
  server.tool(
    "swap-build",
    "Build a swap transaction using KyberSwap Aggregator. Returns transaction calldata ready for signing and broadcasting.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      tokenIn: z.string().describe("Input token symbol or address"),
      tokenOut: z.string().describe("Output token symbol or address"),
      amountIn: z.union([z.string(), z.number()]).transform(String).describe("Amount of tokenIn (human-readable)"),
      slippage: z.number().min(1).max(2000).optional().describe("Slippage tolerance in basis points (auto-detected if omitted)"),
      recipient: z.string().optional().describe("Recipient address (defaults to sender/wallet)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const account = getAccount();
        const sender = account.address;
        const recipient = params.recipient || sender;
        if (params.recipient) validateWalletAddressInput(params.recipient, "recipient");

        const [tokenIn, tokenOut] = await Promise.all([
          resolveToken(params.tokenIn, chain),
          resolveToken(params.tokenOut, chain),
        ]);

        const amountInWei = toWei(params.amountIn, tokenIn.decimals);
        const slippage = params.slippage || getDefaultSlippage(tokenIn.symbol, tokenOut.symbol);
        const warnings: string[] = [];

        // Safety checks: honeypot/FOT for both tokens
        const chainId = chain.chainId.toString();
        const [safetyIn, safetyOut] = await Promise.all([
          checkTokenSafety(chainId, tokenIn.address, tokenIn.symbol),
          checkTokenSafety(chainId, tokenOut.address, tokenOut.symbol),
        ]);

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
        if (safetyIn.warning) warnings.push(safetyIn.warning);
        if (safetyOut.warning) warnings.push(safetyOut.warning);

        // 1. Get routes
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

        // 2. Build transaction
        const buildRes = await buildRoute(chain.slug, {
          routeSummary,
          sender,
          recipient,
          slippageTolerance: slippage,
          deadline: Math.floor(Date.now() / 1000) + 1200,
          enableGasEstimation: true,
        });

        // 3. Check price impact
        const priceImpact = evaluatePriceImpact(buildRes.data.outputChange);
        if (priceImpact.warning) warnings.push(priceImpact.warning);

        const result: Record<string, any> = {
          type: "kyberswap-swap",
          swap: {
            tokenIn: { symbol: tokenIn.symbol, address: tokenIn.address, amount: params.amountIn, amountUsd: routeSummary.amountInUsd },
            tokenOut: { symbol: tokenOut.symbol, address: tokenOut.address, amount: amountOut, amountUsd: routeSummary.amountOutUsd },
            exchangeRate: `1 ${tokenIn.symbol} = ${(parseFloat(amountOut) / parseFloat(params.amountIn)).toFixed(6)} ${tokenOut.symbol}`,
            minimumReceived: (
              parseFloat(amountOut) * (1 - slippage / 10000)
            ).toString(),
            slippage: `${slippage} bps (${(slippage / 100).toFixed(2)}%)`,
            gas: { estimated: routeSummary.gas, estimatedUsd: formatUsd(routeSummary.gasUsd || "0") },
            l1FeeUsd: routeSummary.l1FeeUsd ? formatUsd(routeSummary.l1FeeUsd) : undefined,
            priceImpact: priceImpact.severity,
            route: describeRoute(routeSummary.route),
          },
          transaction: {
            to: buildRes.data.routerAddress,
            data: buildRes.data.data,
            value: buildRes.data.transactionValue || "0",
            gas: buildRes.data.gas,
            gasUsd: buildRes.data.gasUsd ? formatUsd(buildRes.data.gasUsd) : undefined,
            additionalCostUsd: buildRes.data.additionalCostUsd
              ? formatUsd(buildRes.data.additionalCostUsd)
              : undefined,
            additionalCostMessage: buildRes.data.additionalCostMessage,
          },
          sender,
          recipient,
          chain: chain.slug,
          routerAddress: buildRes.data.routerAddress,
          note: "Use swap-execute tool to broadcast this transaction. Routes expire in ~30 seconds.",
        };

        if (recipient.toLowerCase() !== sender.toLowerCase()) {
          warnings.push(
            "Output tokens will be sent to a different recipient address than the sender. Verify the recipient carefully."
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
          content: [{ type: "text" as const, text: `Error building swap: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
