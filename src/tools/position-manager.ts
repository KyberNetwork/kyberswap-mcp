import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { kyberClient, API_BASES } from "../core/client.js";
import { validateWalletAddressInput } from "../utils/validation.js";

const DEFAULT_POSITION_STATUSES = [
  "PositionStatusInRange",
  "PositionStatusOutRange",
  "PositionStatusClosed",
].join(",");

export function registerPositionManager(server: McpServer) {
  server.tool(
    "position-manager",
    "Monitor liquidity positions on KyberSwap. View position status, unclaimed fees, APR, and earnings breakdown.",
    {
      chain: z.string().optional().describe("Chain name (e.g. ethereum, arbitrum) or chain ID. Omit to query all chains."),
      walletAddress: z.string().describe("Wallet address to query positions for"),
      statuses: z
        .string()
        .optional()
        .describe("Comma-separated statuses: PositionStatusInRange, PositionStatusOutRange, PositionStatusClosed (default: active + past positions)"),
      protocols: z.string().optional().describe("Comma-separated DEX protocols to filter (e.g. uniswapv3,pancake-v3)"),
      keyword: z.string().optional().describe("Optional token symbol or pool keyword filter"),
      sorts: z.string().optional().describe("Sort field (e.g. valueDesc, aprDesc, earnedFeeDesc)"),
      page: z.number().optional().describe("Page number (default: 1)"),
      pageSize: z.number().optional().describe("Results per page (default: 10)"),
    },
    async (params) => {
      try {
        validateWalletAddressInput(params.walletAddress, "walletAddress");
        const chain = params.chain ? resolveChain(params.chain) : null;

        const queryParams: Record<string, string> = {
          chainIds: chain ? chain.chainId.toString() : "",
          wallet: params.walletAddress,
          statuses: params.statuses || DEFAULT_POSITION_STATUSES,
        };
        if (params.protocols) queryParams.protocols = params.protocols;
        if (params.keyword) queryParams.keyword = params.keyword;
        if (params.sorts) queryParams.sorts = params.sorts;
        if (params.page) queryParams.page = params.page.toString();
        if (params.pageSize) queryParams.pageSize = params.pageSize.toString();

        const res = await kyberClient.get(
          API_BASES.earnService,
          "/api/v1/positions",
          queryParams,
        );

        const stats = res.data?.stats;
        const positions = res.data?.positions || [];

        if (Array.isArray(positions) && positions.length === 0) {
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                type: "kyberswap-position-manager",
                chain: chain?.slug || "all",
                wallet: params.walletAddress,
                positions: [],
                message: "No liquidity positions found.",
              }, null, 2),
            }],
          };
        }

        const result: Record<string, any> = {
          type: "kyberswap-position-manager",
          chain: chain?.slug || "all",
          chainId: chain?.chainId || null,
          wallet: params.walletAddress,
        };

        if (stats) {
          result.portfolio = {
            totalPositions: stats.totalItems,
            totalValueUsd: stats.totalValueUsd,
            totalUnclaimedFeeUsd: stats.totalUnclaimedFeeUsd,
            totalEarnedFeeUsd: stats.totalEarnedFeeUsd,
            totalClaimedFeeUsd: stats.totalClaimedFeeUsd,
            totalUnclaimedRewardUsd: stats.totalUnclaimedRewardUsd,
            totalClaimedRewardUsd: stats.totalClaimedRewardUsd,
            totalPendingRewardUsd: stats.totalPendingRewardUsd,
          };
        }

        result.positions = Array.isArray(positions) ? positions.map((pos: any) => {
          const token0 = pos.currentAmounts?.[0]?.token;
          const token1 = pos.currentAmounts?.[1]?.token;

          return {
            tokenId: pos.tokenId,
            pool: {
              address: pos.pool?.address,
              protocol: pos.pool?.protocol?.name,
              token0: token0?.symbol,
              token1: token1?.symbol,
            },
            status: pos.status,
            valueUsd: pos.valueInUSD,
            currentAmounts: pos.currentAmounts?.map((ca: any) => ({
              symbol: ca.token?.symbol,
              amount: ca.amount?.value,
              usdValue: ca.amount?.usdValue,
            })),
            unclaimedFees: pos.stats?.earning?.fee?.unclaimed?.map((f: any) => ({
              symbol: f.token?.symbol,
              amount: f.amount?.value,
              usdValue: f.amount?.usdValue,
            })),
            apr: {
              all30d: pos.stats?.apr?.all?.["30d"],
              lp30d: pos.stats?.apr?.lp?.["30d"],
            },
            earnings: pos.stats?.earning?.totalUsd,
            priceRange: pos.extra?.priceRange ? {
              min: pos.extra.priceRange.min,
              max: pos.extra.priceRange.maxPrice,
              currentPrice: pos.pool?.price,
            } : undefined,
            chain: pos.chain?.name,
          };
        }) : positions;

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error getting positions: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
