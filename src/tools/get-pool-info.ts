import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { kyberClient, API_BASES } from "../core/client.js";
import { getSortableMetric, toZapDex } from "../core/pools.js";
import { toolJson, toolText, catchToolError } from "../utils/tool-response.js";

function comparePools(
  a: any,
  b: any,
  primary: "tvl" | "volume" | "apr" | "earnFee",
): number {
  const primaryDiff = getSortableMetric(b?.[primary]) - getSortableMetric(a?.[primary]);
  if (primaryDiff !== 0) return primaryDiff;

  const tvlDiff = getSortableMetric(b?.tvl) - getSortableMetric(a?.tvl);
  if (tvlDiff !== 0) return tvlDiff;

  return getSortableMetric(b?.apr) - getSortableMetric(a?.apr);
}

function matchesPair(pool: any, tokenA?: string, tokenB?: string): boolean {
  if (!tokenA && !tokenB) return true;

  const poolTokens = Array.isArray(pool?.tokens) ? pool.tokens : [];
  const normalizedPoolTokens = poolTokens.flatMap((token: any) => [
    typeof token?.symbol === "string" ? token.symbol.toLowerCase() : undefined,
    typeof token?.address === "string" ? token.address.toLowerCase() : undefined,
  ]).filter(Boolean);

  const requested = [tokenA, tokenB]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());

  return requested.every((value) => normalizedPoolTokens.includes(value));
}

export function registerGetPoolInfo(server: McpServer) {
  server.tool(
    "get-pool-info",
    "Get liquidity pool information from KyberSwap. Informational only: use it to inspect candidate pools, then ask the user to confirm the exact pool before calling zap or zap-fast.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      poolAddress: z.string().optional().describe("Specific pool address to query"),
      tokenIn: z.string().optional().describe("First token symbol or address to filter pools"),
      tokenOut: z.string().optional().describe("Second token symbol or address to filter pools"),
      token0: z.string().optional().describe("Alias for tokenIn when callers use token0/token1 naming"),
      token1: z.string().optional().describe("Alias for tokenOut when callers use token0/token1 naming"),
      dex: z.string().optional().describe("DEX protocol filter (e.g. uniswapv3, pancake-v3, uniswap-v4)"),
      sortBy: z.enum(["tvl", "volume", "apr", "earnFee"]).optional().describe("Sort results by metric (default: tvl)"),
      limit: z.number().optional().describe("Number of results to return (default 10)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const defaultLimit = params.poolAddress ? 1 : 5;
        const tokenA = params.tokenIn || params.token0;
        const tokenB = params.tokenOut || params.token1;
        const requestedSort = params.sortBy || "tvl";

        const queryParams: Record<string, string> = {
          chainIds: chain.chainId.toString(),
          page: "1",
          limit: (Math.max(params.limit || defaultLimit, defaultLimit) * 3).toString(),
          interval: "24h",
        };

        if (params.poolAddress) {
          queryParams.q = params.poolAddress;
        } else if (tokenA && tokenB) {
          queryParams.q = `${tokenA} ${tokenB}`;
        } else if (tokenA) {
          queryParams.q = tokenA;
        }

        if (params.dex) queryParams.protocol = params.dex;
        queryParams.sortBy = requestedSort;
        queryParams.orderBy = "DESC";

        const res = await kyberClient.get(
          API_BASES.earnService,
          "/api/v1/explorer/pools",
          queryParams,
        );

        const rawPools = res.data?.pools || res.data || [];
        const pools = Array.isArray(rawPools)
          ? rawPools
            .filter((pool: any) => matchesPair(pool, tokenA, tokenB))
            .sort((a: any, b: any) => comparePools(a, b, requestedSort))
            .slice(0, params.limit || defaultLimit)
          : rawPools;

        if (Array.isArray(pools) && pools.length === 0) {
          return toolText("No pools found matching the criteria. Try different token pairs or chains.");
        }

        const selectionRequired = !params.poolAddress;
        const result = {
          type: "kyberswap-pool-info",
          chain: chain.slug,
          chainId: chain.chainId,
          advisory: {
            selectionRequired,
            executeReady: false,
            nextStep: selectionRequired
              ? "Ask the user to confirm the exact pool address or pool ID and the intended range before calling zap or zap-fast. Do not auto-execute or auto-retry ranked pools."
              : "If the user confirms this exact pool, you can proceed to zap with an explicit range or fullRange=true where supported.",
          },
          pools: Array.isArray(pools) ? pools.map((pool: any) => ({
            address: pool.address,
            exchange: pool.exchange,
            dex: toZapDex(pool.exchange),
            feeTier: pool.feeTier,
            tokens: pool.tokens?.map((t: any) => ({
              symbol: t.symbol,
              address: t.address,
            })),
            tvl: pool.tvl,
            volume24h: pool.volume,
            apr: pool.apr,
            lpApr: pool.lpApr,
            earnFee: pool.earnFee,
          })) : pools,
          totalPools: Array.isArray(pools) ? pools.length : 1,
        };

        return toolJson(result);
      } catch (error: any) {
        return catchToolError("Error getting pool info", error);
      }
    },
  );
}
