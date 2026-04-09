import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { getPublicClient } from "../core/wallet.js";
import { toolJson, catchToolError } from "../utils/tool-response.js";

const COMMON_REVERT_CAUSES = [
  "TRANSFER_FROM_FAILED — token approval was insufficient or balance changed after the approval",
  "Return amount not enough — price moved beyond slippage tolerance; increase slippage or rebuild the route",
  "Out of gas — the gas limit was too low; retry with a higher gas estimate",
  "Route expired — the route is no longer valid; use swap-build to get a fresh route and retry",
];

function extractRevertReason(error: unknown): string | null {
  const raw = error instanceof Error ? error.message : String(error);
  const patterns = [
    /reason: (.+?)(?:\n|$)/,
    /reverted with reason string '(.+?)'/,
    /execution reverted: (.+?)(?:"|$)/,
    /revert (.+?)(?:\n|$)/,
  ];
  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (match?.[1]?.trim()) return match[1].trim();
  }
  return null;
}

export function registerSwapStatus(server: McpServer) {
  server.tool(
    "swap-status",
    "Check the on-chain status of a submitted transaction. Returns receipt status, gas used, and decodes the revert reason for failed transactions.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      txHash: z.string().describe("Transaction hash to look up (0x-prefixed)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const publicClient = getPublicClient(chain);
        const hash = params.txHash as `0x${string}`;
        const explorerUrl = `${chain.explorerTxUrl}${params.txHash}`;

        let receipt;
        try {
          receipt = await publicClient.getTransactionReceipt({ hash });
        } catch (e: any) {
          const msg = e.message ?? "";
          if (
            msg.includes("not found") ||
            msg.includes("could not be found") ||
            msg.includes("Transaction not found")
          ) {
            return toolJson({
              status: "not_found",
              txHash: params.txHash,
              chain: chain.slug,
              message: "Transaction not found. It may still be pending, or the chain/hash may be incorrect.",
              explorerUrl,
            });
          }
          throw e;
        }

        if (receipt.status === "success") {
          return toolJson({
            status: "success",
            txHash: params.txHash,
            chain: chain.slug,
            blockNumber: receipt.blockNumber.toString(),
            gasUsed: receipt.gasUsed.toString(),
            explorerUrl,
          });
        }

        // Failed — replay the call at the same block to decode revert reason
        let revertReason: string | null = null;
        try {
          const tx = await publicClient.getTransaction({ hash });
          await publicClient.call({
            to: tx.to!,
            data: tx.input,
            value: tx.value,
            account: tx.from,
            blockNumber: receipt.blockNumber,
          });
        } catch (callError: unknown) {
          revertReason = extractRevertReason(callError);
        }

        return toolJson({
          status: "failed",
          txHash: params.txHash,
          chain: chain.slug,
          blockNumber: receipt.blockNumber.toString(),
          gasUsed: receipt.gasUsed.toString(),
          explorerUrl,
          revertReason: revertReason ?? "Unable to decode revert reason — an archive node may be required for older blocks",
          commonCauses: COMMON_REVERT_CAUSES,
        });
      } catch (error: unknown) {
        return catchToolError("Error checking transaction status", error);
      }
    },
  );
}
