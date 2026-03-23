import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { getClients } from "../core/wallet.js";
import { ensureApproval, ensureApprovalForAll } from "../core/approval.js";
import { checkTokenSafety, checkBalance } from "../core/safety.js";
import { getTokenUsdQuote, getUsdValue } from "../core/pricing.js";
import {
  assertZapSupported,
  resolveZapContext,
  buildZapRoute,
  resolveZapOutContext,
  buildZapOutRoute,
  resolveZapPositionManagerAddress,
} from "../core/zap.js";
import { isPoolAddressOrId, formatPoolSuggestions, suggestPoolsForQuery } from "../core/pools.js";
import { toolJson, toolText, toolError, catchToolError } from "../utils/tool-response.js";

export function registerZapFast(server: McpServer) {
  server.tool(
    "zap-fast",
    "Build and execute a zap transaction in one step: zap-in to add liquidity, or zap-out to remove liquidity into a chosen token. Use this only when the user explicitly wants immediate execution after confirming the exact pool and position/range. Do not auto-select or auto-retry ranked pools from get-pool-info.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      action: z.enum(["in", "out"]).optional().describe("Zap direction. Defaults to 'in'."),
      tokenIn: z.string().optional().describe("Input token symbol or address. Required when action='in'."),
      amountIn: z.union([z.string(), z.number()]).transform(String).optional().describe("Amount of tokenIn (human-readable). Required when action='in'."),
      tokenOut: z.string().optional().describe("Desired output token symbol or address. Required when action='out'."),
      liquidityOut: z.union([z.string(), z.number()]).transform(String).optional().describe("Raw liquidity amount to withdraw when action='out'. Omit or use 0 to withdraw all."),
      burnNft: z.boolean().optional().describe("Whether to burn the LP NFT after zap-out execution. Relevant when action='out'."),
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
        const { wallet, public: publicClient, account } = getClients(chain);
        const sender = account.address;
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

          const positionManagerAddress = await resolveZapPositionManagerAddress(chain, ctx.poolInfo);
          const positionApprovalHash = positionManagerAddress
            ? await ensureApprovalForAll(
              publicClient,
              wallet,
              positionManagerAddress,
              built.txData.routerAddress,
              sender,
            )
            : null;

          if (!positionManagerAddress) {
            warnings.push(
              "Automatic NFT operator approval is not configured for this pool type. " +
              "If execution fails with NOT_AUTHORIZED, approve the zap router on the position manager manually."
            );
          }

          try {
            await publicClient.call({
              account: sender,
              to: built.txData.routerAddress as `0x${string}`,
              data: built.txData.data as `0x${string}`,
              value: built.txData.value ? BigInt(built.txData.value) : 0n,
            });
          } catch (simError: any) {
            return toolError(
              `Zap simulation failed (no gas spent): ${simError.message}\n\n` +
              (positionManagerAddress ? `Position manager: ${positionManagerAddress}\n` : "") +
              `Router: ${built.txData.routerAddress}` +
              (built.txData.tokenTarget ? `\nToken target: ${built.txData.tokenTarget}` : ""),
            );
          }

          const hash = await wallet.sendTransaction({
            to: built.txData.routerAddress as `0x${string}`,
            data: built.txData.data as `0x${string}`,
            value: built.txData.value ? BigInt(built.txData.value) : 0n,
            gas: built.txData.gas ? BigInt(built.txData.gas) : undefined,
            chain: wallet.chain,
            account: wallet.account!,
          });

          const receipt = await publicClient.waitForTransactionReceipt({ hash });

          const result: Record<string, any> = {
            status: receipt.status === "success" ? "success" : "failed",
            action: "out",
            zap: {
              tokenOut: { symbol: ctx.tokenOut.symbol, address: ctx.tokenOut.address },
              position: {
                id: ctx.positionId,
                liquidityOut: ctx.liquidityOut || "0",
                withdrawMode: !ctx.liquidityOut || ctx.liquidityOut === "0" ? "all" : "partial",
                burnNft: ctx.burnNft ?? null,
                positionManager: positionManagerAddress,
              },
              pool: {
                input: params.pool,
                address: ctx.poolInfo.address,
                exchange: ctx.poolInfo.exchange,
                feeTier: ctx.poolInfo.feeTier,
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
              hash,
              blockNumber: receipt.blockNumber.toString(),
              gasUsed: receipt.gasUsed.toString(),
              approvalTarget: built.txData.approvalTarget,
              tokenTarget: built.txData.tokenTarget,
              explorerUrl: `${chain.explorerTxUrl}${hash}`,
            },
            approvalTxs: {
              tokenApproval: "not needed",
              positionApproval: positionApprovalHash || "not needed",
            },
            chain: chain.slug,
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

        const [safety, balanceCheck] = await Promise.all([
          checkTokenSafety(chain.chainId.toString(), ctx.tokenIn.address, ctx.tokenIn.symbol),
          checkBalance(publicClient, sender, ctx.tokenIn.address, BigInt(ctx.amountInWei), ctx.tokenIn.symbol, ctx.tokenIn.decimals),
        ]);

        if (safety.isHoneypot) return toolError(safety.warning!);
        if (safety.warning) warnings.push(safety.warning);
        if (!balanceCheck.sufficient) return toolError(balanceCheck.warning!);

        const usdQuote = await getTokenUsdQuote(chain, ctx.tokenIn);
        const zapValueUsd = usdQuote ? getUsdValue(usdQuote.priceUsd, params.amountIn) : null;
        if (zapValueUsd !== null) {
          warnings.push(
            `Input value estimate: ${params.amountIn} ${ctx.tokenIn.symbol} is approximately $${zapValueUsd.toFixed(2)}.`
          );
          if (zapValueUsd > 1000) {
            return toolError(
              `Fast zap blocked: zap value is approximately $${zapValueUsd.toFixed(2)}. ` +
              "Use zap for a reviewed flow on higher-value positions.",
            );
          }
          if (zapValueUsd < 0.1) {
            return toolError("Fast zap blocked: the zap amount is too small relative to likely network costs.");
          }
        } else {
          warnings.push(
            `Could not fetch a live USD price for ${ctx.tokenIn.symbol}. Price context is unavailable.`
          );
        }

        const built = await buildZapRoute(chain, ctx, sender, params.positionId);
        warnings.push(...built.warnings);

        const approvalHash = await ensureApproval(
          publicClient, wallet, ctx.tokenIn.address,
          built.txData.approvalTarget, BigInt(ctx.amountInWei), sender,
        );

        try {
          await publicClient.call({
            account: sender,
            to: built.txData.routerAddress as `0x${string}`,
            data: built.txData.data as `0x${string}`,
            value: built.txData.value ? BigInt(built.txData.value) : 0n,
          });
        } catch (simError: any) {
          return toolError(
            `Zap simulation failed (no gas spent): ${simError.message}\n\n` +
            `Approval target: ${built.txData.approvalTarget}\n` +
            `Router: ${built.txData.routerAddress}` +
            (built.txData.tokenTarget ? `\nToken target: ${built.txData.tokenTarget}` : ""),
          );
        }

        const hash = await wallet.sendTransaction({
          to: built.txData.routerAddress as `0x${string}`,
          data: built.txData.data as `0x${string}`,
          value: built.txData.value ? BigInt(built.txData.value) : 0n,
          gas: built.txData.gas ? BigInt(built.txData.gas) : undefined,
          chain: wallet.chain,
          account: wallet.account!,
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        const result: Record<string, any> = {
          status: receipt.status === "success" ? "success" : "failed",
          action: "in",
          zap: {
            tokenIn: { symbol: ctx.tokenIn.symbol, amount: params.amountIn },
            pool: {
              input: params.pool,
              address: ctx.poolInfo.address,
              exchange: ctx.poolInfo.exchange,
              feeTier: ctx.poolInfo.feeTier,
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
            hash,
            blockNumber: receipt.blockNumber.toString(),
            gasUsed: receipt.gasUsed.toString(),
            approvalTarget: built.txData.approvalTarget,
            tokenTarget: built.txData.tokenTarget,
            explorerUrl: `${chain.explorerTxUrl}${hash}`,
          },
          approvalTxs: {
            tokenApproval: approvalHash || "not needed",
            positionApproval: "not needed",
          },
          chain: chain.slug,
        };

        if (warnings.length > 0) result.warnings = warnings;

        return toolJson(result);
      } catch (error: any) {
        return catchToolError("Error executing zap", error);
      }
    },
  );
}
