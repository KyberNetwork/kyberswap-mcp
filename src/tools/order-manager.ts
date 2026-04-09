import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { queryOrders } from "../api/limit-order.js";
import { fromWei } from "../utils/format.js";
import { validateWalletAddressInput } from "../utils/validation.js";

export function registerOrderManager(server: McpServer) {
  server.tool(
    "order-manager",
    "Query and analyze KyberSwap limit orders. View open, filled, cancelled, or expired orders for a wallet.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      makerAddress: z.string().describe("Wallet address to query orders for"),
      status: z
        .enum(["open", "partially_filled", "filled", "cancelled", "expired", "all"])
        .optional()
        .describe("Filter by order status (default: open + partially_filled, or use 'all')"),
      page: z.number().optional().describe("Page number for pagination (default 1)"),
      pageSize: z.number().optional().describe("Results per page (default 20)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        validateWalletAddressInput(params.makerAddress, "makerAddress");

        // If no status specified, fetch open and partially filled
        const statuses = !params.status
          ? ["open", "partially_filled"]
          : params.status === "all"
            ? ["open", "partially_filled", "filled", "cancelled", "expired"]
          : ["open", "partially_filled"];
        if (params.status && params.status !== "all") {
          statuses.splice(0, statuses.length, params.status);
        }

        const allOrders = [];
        const queryErrors: string[] = [];
        for (const status of statuses) {
          try {
            const result = await queryOrders({
              chainId: chain.chainId.toString(),
              maker: params.makerAddress,
              status: status,
              page: (params.page || 1).toString(),
              pageSize: (params.pageSize || 20).toString(),
            });
            allOrders.push(...result.orders);
          } catch (e: any) {
            queryErrors.push(`${status}: ${e.message}`);
          }
        }

        if (queryErrors.length > 0 && allOrders.length === 0) {
          return {
            content: [{
              type: "text" as const,
              text: `Error querying orders — the limit order service may be temporarily unavailable:\n${queryErrors.join("\n")}`,
            }],
            isError: true,
          };
        }

        if (allOrders.length === 0) {
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                type: "kyberswap-order-manager",
                chain: chain.slug,
                maker: params.makerAddress,
                status: statuses.join(", "),
                orders: [],
                message: "No orders found matching the criteria.",
              }, null, 2),
            }],
          };
        }

        const orders = allOrders.map((order) => {
          const makerDecimals = order.makerAssetDecimals ?? 18;
          const takerDecimals = order.takerAssetDecimals ?? 18;
          const fillPercent = order.makingAmount && order.filledMakingAmount
            ? ((BigInt(order.filledMakingAmount) * 100n) / BigInt(order.makingAmount)).toString()
            : "0";
          const remainingMakingAmount = BigInt(order.makingAmount) - BigInt(order.filledMakingAmount || "0");
          const remainingTakingAmount = BigInt(order.takingAmount) - BigInt(order.filledTakingAmount || "0");
          const targetPrice = BigInt(order.makingAmount) > 0n
            ? Number(fromWei(order.takingAmount, takerDecimals)) / Number(fromWei(order.makingAmount, makerDecimals))
            : null;
          const effectivePrice = BigInt(order.filledMakingAmount || "0") > 0n
            ? Number(fromWei(order.filledTakingAmount, takerDecimals)) / Number(fromWei(order.filledMakingAmount, makerDecimals))
            : null;

          return {
            id: order.id,
            status: order.status,
            makerAsset: order.makerAsset,
            takerAsset: order.takerAsset,
            makerAssetSymbol: order.makerAssetSymbol,
            takerAssetSymbol: order.takerAssetSymbol,
            makingAmount: order.makingAmount,
            takingAmount: order.takingAmount,
            makingAmountHuman: fromWei(order.makingAmount, makerDecimals),
            takingAmountHuman: fromWei(order.takingAmount, takerDecimals),
            filledMakingAmount: order.filledMakingAmount,
            filledTakingAmount: order.filledTakingAmount,
            filledMakingAmountHuman: fromWei(order.filledMakingAmount || "0", makerDecimals),
            filledTakingAmountHuman: fromWei(order.filledTakingAmount || "0", takerDecimals),
            remainingMakingAmount: remainingMakingAmount.toString(),
            remainingTakingAmount: remainingTakingAmount.toString(),
            remainingMakingAmountHuman: fromWei(remainingMakingAmount.toString(), makerDecimals),
            remainingTakingAmountHuman: fromWei(remainingTakingAmount.toString(), takerDecimals),
            targetPrice: targetPrice !== null && Number.isFinite(targetPrice) ? targetPrice.toString() : null,
            effectivePrice: effectivePrice !== null && Number.isFinite(effectivePrice) ? effectivePrice.toString() : null,
            fillPercent: `${fillPercent}%`,
            expiredAt: order.expiredAt
              ? new Date(order.expiredAt * 1000).toISOString()
              : "N/A",
            createdAt: order.createdAt,
            orderHash: order.orderHash,
            fillCount: order.transactions?.length || 0,
          };
        });

        const summary = statuses.reduce<Record<string, number>>((acc, status) => {
          acc[status] = orders.filter((order) => order.status === status).length;
          return acc;
        }, {});

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({
              type: "kyberswap-order-manager",
              chain: chain.slug,
              chainId: chain.chainId,
              maker: params.makerAddress,
              totalOrders: orders.length,
              summary,
              orders,
              ...(queryErrors.length > 0 && {
                warnings: [`Partial results — some status queries failed: ${queryErrors.join("; ")}`],
              }),
            }, null, 2),
          }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error querying orders: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
