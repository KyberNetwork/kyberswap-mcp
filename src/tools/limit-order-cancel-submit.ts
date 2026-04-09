import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { cancelOrder } from "../api/limit-order.js";
import { validateWalletAddressInput } from "../utils/validation.js";
import { toolJson, catchToolError } from "../utils/tool-response.js";

export function registerLimitOrderCancelSubmit(server: McpServer) {
  server.tool(
    "limit-order-cancel-submit",
    "Submit a signed gasless cancellation for KyberSwap limit orders. Use after signing the EIP-712 typed data from limit-order-cancel-build.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      maker: z.string().describe("Maker wallet address"),
      orderIds: z.array(z.number()).min(1).describe("Array of order IDs being cancelled"),
      signature: z.string().describe("EIP-712 signature (0x-prefixed hex) from signing the cancel typed data"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        validateWalletAddressInput(params.maker, "maker");

        await cancelOrder({
          chainId: chain.chainId.toString(),
          maker: params.maker,
          orderIds: params.orderIds,
          signature: params.signature,
        });

        return toolJson({
          type: "kyberswap-limit-order-cancel-submit",
          status: "cancelled",
          chain: chain.slug,
          maker: params.maker,
          orderIds: params.orderIds,
          note: "Orders cancelled. Use order-manager to confirm status shows 'cancelled'.",
        });
      } catch (error: unknown) {
        return catchToolError("Error submitting limit order cancellation", error);
      }
    },
  );
}
