import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken } from "../core/tokens.js";
import { getRoutes } from "../api/aggregator.js";
import { toWei, fromWei, formatUsd } from "../utils/format.js";
import { getDefaultSlippage } from "../utils/slippage.js";
import { checkTokenSafety } from "../core/safety.js";
import { applyFeeOnTransfer, assessTradeEconomics, describeRoute } from "../core/pricing.js";

export function registerGetQuote(server: McpServer) {
  server.tool(
    "get-quote",
    "Get a swap quote from KyberSwap Aggregator. Returns the best exchange rate, route details, and estimated gas cost.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum, base) or chain ID"),
      tokenIn: z.string().describe("Input token symbol (e.g. ETH, USDC) or contract address"),
      tokenOut: z.string().describe("Output token symbol (e.g. USDC, WBTC) or contract address"),
      amountIn: z.union([z.string(), z.number()]).transform(String).describe("Amount of tokenIn to swap (human-readable, e.g. '1.5')"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const [tokenIn, tokenOut] = await Promise.all([
          resolveToken(params.tokenIn, chain),
          resolveToken(params.tokenOut, chain),
        ]);

        const amountInWei = toWei(params.amountIn, tokenIn.decimals);
        const warnings: string[] = [];

        // Safety checks: honeypot/FOT for both tokens
        const chainId = chain.chainId.toString();
        const [safetyIn, safetyOut] = await Promise.all([
          checkTokenSafety(chainId, tokenIn.address, tokenIn.symbol),
          checkTokenSafety(chainId, tokenOut.address, tokenOut.symbol),
        ]);

        if (safetyIn.warning) warnings.push(safetyIn.warning);
        if (safetyOut.warning) warnings.push(safetyOut.warning);

        const res = await getRoutes(chain.slug, {
          tokenIn: tokenIn.address,
          tokenOut: tokenOut.address,
          amountIn: amountInWei,
        });

        const summary = res.data.routeSummary;
        const amountOut = fromWei(summary.amountOut, tokenOut.decimals);
        const slippage = getDefaultSlippage(tokenIn.symbol, tokenOut.symbol, chain.slug);
        const route = describeRoute(summary.route);
        const economics = assessTradeEconomics({
          amountInUsd: summary.amountInUsd,
          gasUsd: summary.gasUsd,
          l1FeeUsd: summary.l1FeeUsd,
          label: "swap",
        });
        warnings.push(...economics.warnings);

        const result: Record<string, any> = {
          type: "kyberswap-quote",
          tokenIn: {
            symbol: tokenIn.symbol,
            address: tokenIn.address,
            decimals: tokenIn.decimals,
            amount: params.amountIn,
            amountWei: amountInWei,
            amountUsd: summary.amountInUsd,
          },
          tokenOut: {
            symbol: tokenOut.symbol,
            address: tokenOut.address,
            decimals: tokenOut.decimals,
            amount: amountOut,
            amountWei: summary.amountOut,
            amountUsd: summary.amountOutUsd,
          },
          exchangeRate: `1 ${tokenIn.symbol} = ${(parseFloat(amountOut) / parseFloat(params.amountIn)).toFixed(6)} ${tokenOut.symbol}`,
          gas: {
            estimated: summary.gas,
            estimatedUsd: summary.gasUsd ? formatUsd(summary.gasUsd) : "N/A",
          },
          l1FeeUsd: summary.l1FeeUsd ? formatUsd(summary.l1FeeUsd) : undefined,
          suggestedSlippage: `${slippage} bps (${(slippage / 100).toFixed(2)}%)`,
          routerAddress: res.data.routerAddress,
          route,
          chain: chain.slug,
        };

        if (safetyOut.isFOT) {
          result.tokenOut.adjustedAmountAfterTax = applyFeeOnTransfer(amountOut, safetyOut.tax);
        }

        if (warnings.length > 0) {
          result.warnings = warnings;
        }

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error getting quote: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
