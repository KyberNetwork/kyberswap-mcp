import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { getPublicClient } from "../core/wallet.js";
import { toolJson, catchToolError } from "../utils/tool-response.js";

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

export function registerSwapSimulate(server: McpServer) {
  server.tool(
    "swap-simulate",
    "Dry-run a swap transaction using eth_call — no gas spent, no wallet required. Use after swap-build to verify the route is still valid before signing and broadcasting with your own wallet. Routes expire in ~30 seconds.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      to: z.string().describe("Router contract address (from swap-build output)"),
      data: z.string().describe("Transaction calldata hex (from swap-build output)"),
      value: z.string().optional().describe("Transaction value in wei (required for native token swaps, omit for ERC-20)"),
      from: z.string().optional().describe("Sender address to simulate as (optional)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const publicClient = getPublicClient(chain);

        await publicClient.call({
          to: params.to as `0x${string}`,
          data: params.data as `0x${string}`,
          value: params.value ? BigInt(params.value) : 0n,
          account: params.from as `0x${string}` | undefined,
        });

        return toolJson({
          status: "success",
          chain: chain.slug,
          message: "Simulation passed — the route is valid and would succeed on-chain.",
          nextStep: "Sign the calldata (to/data/value) from swap-build with your own wallet and broadcast. Then use swap-status with the resulting txHash to confirm inclusion.",
        });
      } catch (error: any) {
        const revertReason = extractRevertReason(error);
        const raw = error instanceof Error ? error.message : String(error);

        return toolJson({
          status: "reverted",
          chain: params.chain,
          revertReason: revertReason ?? "Unable to decode revert reason",
          rawError: raw.slice(0, 500),
          likelyCauses: [
            "Route expired — routes are valid for ~30 seconds. Call swap-build for a fresh route.",
            "Insufficient token balance or allowance",
            "Slippage exceeded — price moved since the quote was generated",
          ],
          nextStep: "If the route expired, call swap-build again for a fresh route, then retry swap-simulate before signing and broadcasting.",
        });
      }
    },
  );
}
