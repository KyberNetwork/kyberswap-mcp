import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken, toWrappedToken } from "../core/tokens.js";
import { getClients } from "../core/wallet.js";
import { ensureApproval } from "../core/approval.js";
import { DSLO_PROTOCOL } from "../config/contracts.js";
import { getSignMessage, submitOrder } from "../api/limit-order.js";
import { toWei } from "../utils/format.js";
import { checkTokenSafety, checkBalance, checkPriceDeviation } from "../core/safety.js";
import { getTokenUsdQuote, getUsdValue } from "../core/pricing.js";

export function registerLimitOrderFast(server: McpServer) {
  server.tool(
    "limit-order-fast",
    "Create a gasless limit order with immediate EIP-712 signing in one step. Handles token resolution, approval, signing, and submission.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      tokenIn: z.string().describe("Token to sell (symbol or address)"),
      tokenOut: z.string().describe("Token to buy (symbol or address)"),
      amountIn: z.union([z.string(), z.number()]).transform(String).describe("Amount to sell (human-readable)"),
      amountOut: z.union([z.string(), z.number()]).transform(String).describe("Amount to receive (human-readable)"),
      expiry: z.number().optional().describe("Expiry in seconds from now (default: 604800 = 7 days)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const { wallet, public: publicClient, account } = getClients(chain);
        const maker = account.address;

        // 1. Resolve tokens (convert native to wrapped)
        let [tokenIn, tokenOut] = await Promise.all([
          resolveToken(params.tokenIn, chain),
          resolveToken(params.tokenOut, chain),
        ]);
        tokenIn = toWrappedToken(tokenIn, chain);
        tokenOut = toWrappedToken(tokenOut, chain);

        const makingAmount = toWei(params.amountIn, tokenIn.decimals);
        const takingAmount = toWei(params.amountOut, tokenOut.decimals);
        const expiredAt = Math.floor(Date.now() / 1000) + (params.expiry || 604800);
        const warnings: string[] = [];

        // 2. Safety checks: honeypot/FOT + balance + price deviation (parallel)
        const chainId = chain.chainId.toString();
        const [safetyIn, safetyOut, balanceCheck, priceDeviation] = await Promise.all([
          checkTokenSafety(chainId, tokenIn.address, tokenIn.symbol),
          checkTokenSafety(chainId, tokenOut.address, tokenOut.symbol),
          checkBalance(publicClient, maker, tokenIn.address, BigInt(makingAmount), tokenIn.symbol, tokenIn.decimals),
          checkPriceDeviation(
            chain.slug, tokenIn.address, tokenOut.address,
            tokenIn.decimals, tokenOut.decimals,
            params.amountIn, params.amountOut,
            tokenIn.symbol, tokenOut.symbol,
          ),
        ]);

        // Block honeypot tokens
        if (safetyIn.isHoneypot) {
          return { content: [{ type: "text" as const, text: safetyIn.warning! }], isError: true };
        }
        if (safetyOut.isHoneypot) {
          return { content: [{ type: "text" as const, text: safetyOut.warning! }], isError: true };
        }
        if (safetyIn.warning) warnings.push(safetyIn.warning);
        if (safetyOut.warning) warnings.push(safetyOut.warning);

        // Warn about insufficient balance
        if (!balanceCheck.sufficient) {
          return { content: [{ type: "text" as const, text: balanceCheck.warning! }], isError: true };
        }

        // Warn about price deviation from market
        if (priceDeviation?.warning) warnings.push(priceDeviation.warning);
        if (priceDeviation?.isUnfavorable && Math.abs(priceDeviation.deviationPercent) > 50) {
          return {
            content: [{
              type: "text" as const,
              text:
                `Fast limit order blocked: target price is ${Math.abs(priceDeviation.deviationPercent)}% below market. ` +
                "Use limit-order for a reviewed flow or correct the price.",
            }],
            isError: true,
          };
        }

        const makerUsdQuote = await getTokenUsdQuote(chain, tokenIn);
        const estimatedUsdValue = makerUsdQuote
          ? getUsdValue(makerUsdQuote.priceUsd, params.amountIn)
          : null;
        if (estimatedUsdValue !== null && estimatedUsdValue > 1000) {
            return {
              content: [{
                type: "text" as const,
                text:
                  `Fast limit order blocked: maker amount is worth approximately $${estimatedUsdValue.toFixed(2)}. ` +
                  "Use limit-order for higher-value orders.",
              }],
              isError: true,
            };
        }

        // 3. Ensure approval
        const approvalHash = await ensureApproval(
          publicClient,
          wallet,
          tokenIn.address,
          DSLO_PROTOCOL,
          BigInt(makingAmount),
          maker,
        );

        // 4. Get EIP-712 sign message
        const signData = await getSignMessage({
          chainId: chain.chainId.toString(),
          makerAsset: tokenIn.address,
          takerAsset: tokenOut.address,
          maker,
          makingAmount,
          takingAmount,
          expiredAt,
        });

        // 5. Sign immediately
        const signature = await wallet.signTypedData({
          account: wallet.account!,
          domain: signData.domain as any,
          types: signData.types as any,
          primaryType: signData.primaryType as any,
          message: signData.message as any,
        });

        // 6. Submit
        const salt = signData.message.salt as string;
        const interactions = (signData.message.interactions as string) || "";

        const orderId = await submitOrder({
          chainId: chain.chainId.toString(),
          makerAsset: tokenIn.address,
          takerAsset: tokenOut.address,
          maker,
          makingAmount,
          takingAmount,
          expiredAt,
          salt,
          signature,
          interactions: interactions || undefined,
        });

        const orderPrice = (parseFloat(params.amountOut) / parseFloat(params.amountIn)).toFixed(6);
        const result: Record<string, any> = {
          status: "created",
          orderId,
          order: {
            maker,
            selling: { symbol: tokenIn.symbol, address: tokenIn.address, amount: params.amountIn },
            buying: { symbol: tokenOut.symbol, address: tokenOut.address, amount: params.amountOut },
            price: `1 ${tokenIn.symbol} = ${orderPrice} ${tokenOut.symbol}`,
            expiresAt: new Date(expiredAt * 1000).toISOString(),
          },
          approvalTx: approvalHash || "not needed",
          chain: chain.slug,
        };

        if (priceDeviation) {
          result.marketComparison = {
            marketPrice: `1 ${tokenIn.symbol} = ${priceDeviation.marketPrice.toFixed(6)} ${tokenOut.symbol}`,
            orderPrice: `1 ${tokenIn.symbol} = ${orderPrice} ${tokenOut.symbol}`,
            deviation: `${priceDeviation.deviationPercent}%`,
            direction: priceDeviation.direction,
          };
        }

        if (warnings.length > 0) {
          result.warnings = warnings;
        }

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error creating limit order: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
