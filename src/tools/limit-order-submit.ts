import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { submitOrder } from "../api/limit-order.js";
import { validateWalletAddressInput } from "../utils/validation.js";
import { toolJson, catchToolError } from "../utils/tool-response.js";

export function registerLimitOrderSubmit(server: McpServer) {
  server.tool(
    "limit-order-submit",
    "Submit a signed KyberSwap limit order to the network. Use after signing the EIP-712 typed data returned by limit-order-build. Returns the order ID.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      maker: z.string().describe("Maker wallet address"),
      makerAsset: z.string().describe("Maker asset token address (from limit-order-build output)"),
      takerAsset: z.string().describe("Taker asset token address (from limit-order-build output)"),
      makingAmount: z.string().describe("Making amount in wei (from limit-order-build output)"),
      takingAmount: z.string().describe("Taking amount in wei (from limit-order-build output)"),
      expiredAt: z.number().describe("Order expiry as Unix timestamp (from limit-order-build output)"),
      salt: z.string().describe("Order salt (from the eip712.message.salt field in limit-order-build output)"),
      signature: z.string().describe("EIP-712 signature (0x-prefixed hex) produced by signing the eip712 typed data"),
      receiver: z.string().optional().describe("Receiver address if different from maker"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        validateWalletAddressInput(params.maker, "maker");
        if (params.receiver) validateWalletAddressInput(params.receiver, "receiver");

        const orderId = await submitOrder({
          chainId: chain.chainId.toString(),
          makerAsset: params.makerAsset,
          takerAsset: params.takerAsset,
          maker: params.maker,
          makingAmount: params.makingAmount,
          takingAmount: params.takingAmount,
          expiredAt: params.expiredAt,
          salt: params.salt,
          signature: params.signature,
          receiver: params.receiver,
        });

        return toolJson({
          type: "kyberswap-limit-order-submit",
          status: "submitted",
          orderId,
          chain: chain.slug,
          maker: params.maker,
          expiresAt: new Date(params.expiredAt * 1000).toISOString(),
          note: "Order is live. Use order-manager to monitor fill status.",
        });
      } catch (error: unknown) {
        return catchToolError("Error submitting limit order", error);
      }
    },
  );
}
