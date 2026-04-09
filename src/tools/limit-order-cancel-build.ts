import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { getCancelSignMessage } from "../api/limit-order.js";
import { validateWalletAddressInput } from "../utils/validation.js";
import { toolJson, catchToolError } from "../utils/tool-response.js";

export function registerLimitOrderCancelBuild(server: McpServer) {
  server.tool(
    "limit-order-cancel-build",
    "Build a gasless cancellation for one or more KyberSwap limit orders. Returns EIP-712 typed data to sign. After signing, call limit-order-cancel-submit. Gasless cancellation is available for ~90 seconds; after that use an on-chain cancel.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      maker: z.string().describe("Maker wallet address (must match the orders being cancelled)"),
      orderIds: z.array(z.number()).min(1).describe("Array of order IDs to cancel (from order-manager output)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        validateWalletAddressInput(params.maker, "maker");

        const eip712 = await getCancelSignMessage({
          chainId: chain.chainId.toString(),
          maker: params.maker,
          orderIds: params.orderIds,
        });

        return toolJson({
          type: "kyberswap-limit-order-cancel-build",
          chain: chain.slug,
          maker: params.maker,
          orderIds: params.orderIds,
          eip712,
          nextSteps: [
            "1. Sign the eip712 typed data with your wallet (eth_signTypedData_v4)",
            "2. Call limit-order-cancel-submit with the signature to complete cancellation",
          ],
          warning: "Gasless cancellation window is ~90 seconds from order creation. If the window has passed, an on-chain hard-cancel transaction is required instead.",
        });
      } catch (error: unknown) {
        return catchToolError("Error building limit order cancellation", error);
      }
    },
  );
}
