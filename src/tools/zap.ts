import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { checkTokenSafety } from "../core/safety.js";
import { getTokenUsdQuote, getUsdValue } from "../core/pricing.js";
import {
  assertZapSupported,
  resolveZapContext,
  buildZapRoute,
  resolveZapOutContext,
  buildZapOutRoute,
} from "../core/zap.js";
import { isPoolAddressOrId, formatPoolSuggestions, suggestPoolsForQuery } from "../core/pools.js";
import { toolJson, toolText, toolError, catchToolError } from "../utils/tool-response.js";

export function registerZap(server: McpServer) {
  server.tool(
    "zap",
    "Build a reviewable zap transaction for concentrated liquidity: zap-in to add liquidity, or zap-out to remove liquidity into a chosen token. Only use this after the user has confirmed the exact pool and position/range. Do not auto-select ranked pools from get-pool-info.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      sender: z.string().describe("Sender wallet address (the address that will sign and broadcast the transaction)"),
      action: z.enum(["in", "out"]).optional().describe("Zap direction. Defaults to 'in'."),
      tokenIn: z.string().optional().describe("Input token symbol or address. Required when action='in'."),
      amountIn: z.union([z.string(), z.number()]).transform(String).optional().describe("Amount of tokenIn (human-readable). Required when action='in'."),
      tokenOut: z.string().optional().describe("Desired output token symbol or address. Required when action='out'."),
      liquidityOut: z.union([z.string(), z.number()]).transform(String).optional().describe("Raw liquidity amount to withdraw when action='out'. Omit or use 0 to withdraw all."),
      burnNft: z.boolean().optional().describe("Whether to burn the LP NFT after zap-out build. Relevant when action='out'."),
      pool: z.string().describe("Prefer the exact pool address or pool ID. For action='out', this should be the pool of the existing position."),
      tickLower: z.number().optional().describe("Lower tick bound for the position"),
      tickUpper: z.number().optional().describe("Upper tick bound for the position"),
      fullRange: z.boolean().optional().describe("Use the full supported range for the resolved pool"),
      priceLower: z.union([z.string(), z.number()]).transform(String).optional().describe("Lower price bound for the LP range. The tool converts price ranges to ticks automatically."),
      priceUpper: z.union([z.string(), z.number()]).transform(String).optional().describe("Upper price bound for the LP range. The tool converts price ranges to ticks automatically."),
      priceBaseToken: z.string().optional().describe("Optional base token for the price quote, e.g. ETH in '2000 USDC per ETH'. Omit only when the direction is obvious from the pair."),
      priceQuoteToken: z.string().optional().describe("Optional quote token for the price quote, e.g. USDC in '2000 USDC per ETH'. Omit only when the direction is obvious from the pair."),
      positionId: z.string().optional().describe("Existing position ID. Optional for zap-in, required for zap-out."),
      dex: z.string().optional().describe("DEX identifier (e.g. DEX_UNISWAPV3)"),
      feeTier: z.number().optional().describe("Optional fee tier percentage to narrow pool auto-resolution, e.g. 0.05 or 0.3"),
      slippage: z.number().min(1).max(2000).optional().describe("Slippage in basis points"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        assertZapSupported(chain);
        const sender = params.sender;
        const action = params.action || "in";

        if (!isPoolAddressOrId(params.pool)) {
          const suggestions = await suggestPoolsForQuery(chain, params.pool, {
            dex: params.dex, feeTier: params.feeTier, limit: 3,
          });
          return toolText(formatPoolSuggestions(suggestions, {
            chainSlug: chain.slug, originalInput: params.pool,
          }));
        }

        if (action === "out") {
          if (!params.positionId) {
            return toolError("positionId is required when action='out'.");
          }
          if (!params.tokenOut) {
            return toolError("tokenOut is required when action='out'.");
          }

          const ctx = await resolveZapOutContext(chain, {
            pool: params.pool,
            tokenOut: params.tokenOut,
            positionId: params.positionId,
            dex: params.dex,
            feeTier: params.feeTier,
            liquidityOut: params.liquidityOut,
            slippage: params.slippage,
            burnNft: params.burnNft,
          });
          const warnings = [...ctx.warnings];

          const outSafety = await checkTokenSafety(chain.chainId.toString(), ctx.tokenOut.address, ctx.tokenOut.symbol);
          if (outSafety.warning) {
            warnings.push(`Requested tokenOut safety note: ${outSafety.warning}`);
          }

          const built = await buildZapOutRoute(chain, ctx, sender);
          warnings.push(...built.warnings);

          const result: Record<string, any> = {
            type: "kyberswap-zap",
            action: "out",
            zap: {
              tokenOut: { symbol: ctx.tokenOut.symbol, address: ctx.tokenOut.address },
              position: {
                id: ctx.positionId,
                liquidityOut: ctx.liquidityOut || "0",
                withdrawMode: !ctx.liquidityOut || ctx.liquidityOut === "0" ? "all" : "partial",
                burnNft: ctx.burnNft ?? null,
              },
              pool: {
                input: params.pool,
                address: ctx.poolInfo.address,
                exchange: ctx.poolInfo.exchange,
                feeTier: ctx.poolInfo.feeTier,
                autoResolved: ctx.poolMatchedBy === "search",
              },
              dex: ctx.dex,
              slippage: `${ctx.slippage} bps`,
              poolInfo: {
                exchange: ctx.poolInfo.exchange,
                feeTier: ctx.poolInfo.feeTier,
                tokens: ctx.poolInfo.tokens,
                tvl: ctx.poolInfo.tvl,
                apr: ctx.poolInfo.apr,
              },
            },
            transaction: {
              to: built.txData.routerAddress,
              approvalTarget: built.txData.approvalTarget,
              tokenTarget: built.txData.tokenTarget,
              data: built.txData.data,
              value: built.txData.value,
              gas: built.txData.gas,
            },
            sender,
            chain: chain.slug,
            routerAddress: built.txData.routerAddress,
            note: "Review the selected position, pool, and output token with the user before executing this zap-out.",
          };

          if (warnings.length > 0) result.warnings = warnings;

          return toolJson(result);
        }

        if (!params.tokenIn) {
          return toolError("tokenIn is required when action='in'.");
        }
        if (!params.amountIn) {
          return toolError("amountIn is required when action='in'.");
        }

        const ctx = await resolveZapContext(chain, {
          ...params,
          tokenIn: params.tokenIn,
          amountIn: params.amountIn,
        });
        const warnings = [...ctx.warnings];

        const safety = await checkTokenSafety(chain.chainId.toString(), ctx.tokenIn.address, ctx.tokenIn.symbol);
        if (safety.isHoneypot) return toolError(safety.warning!);
        if (safety.warning) warnings.push(safety.warning);

        const usdQuote = await getTokenUsdQuote(chain, ctx.tokenIn);
        if (usdQuote) {
          const zapValueUsd = getUsdValue(usdQuote.priceUsd, params.amountIn);
          if (zapValueUsd !== null) {
            warnings.push(
              `Input value estimate: ${params.amountIn} ${ctx.tokenIn.symbol} is approximately $${zapValueUsd.toFixed(2)}.`
            );
          }
        } else {
          warnings.push(
            `Could not fetch a live USD price for ${ctx.tokenIn.symbol}. Price context is unavailable.`
          );
        }

        const built = await buildZapRoute(chain, ctx, sender, params.positionId);
        warnings.push(...built.warnings);

        const result: Record<string, any> = {
          type: "kyberswap-zap",
          action: "in",
          zap: {
            tokenIn: { symbol: ctx.tokenIn.symbol, address: ctx.tokenIn.address, amount: params.amountIn },
            pool: {
              input: params.pool,
              address: ctx.poolInfo.address,
              exchange: ctx.poolInfo.exchange,
              feeTier: ctx.poolInfo.feeTier,
              autoResolved: ctx.poolMatchedBy === "search",
            },
            dex: ctx.dex,
            range: {
              source: ctx.range.source,
              tickLower: ctx.range.tickLower,
              tickUpper: ctx.range.tickUpper,
              tickSpacing: ctx.range.tickSpacing,
              priceRange: ctx.range.priceRange,
            },
            slippage: `${ctx.slippage} bps`,
            poolInfo: {
              exchange: ctx.poolInfo.exchange,
              feeTier: ctx.poolInfo.feeTier,
              tokens: ctx.poolInfo.tokens,
              tvl: ctx.poolInfo.tvl,
              apr: ctx.poolInfo.apr,
            },
          },
          transaction: {
            to: built.txData.routerAddress,
            approvalTarget: built.txData.approvalTarget,
            tokenTarget: built.txData.tokenTarget,
            data: built.txData.data,
            value: built.txData.value,
            gas: built.txData.gas,
          },
          sender,
          chain: chain.slug,
          routerAddress: built.txData.routerAddress,
          note: "Review the selected pool and range with the user before signing and broadcasting this zap transaction.",
        };

        if (warnings.length > 0) result.warnings = warnings;

        return toolJson(result);
      } catch (error: any) {
        return catchToolError("Error building zap", error);
      }
    },
  );
}
