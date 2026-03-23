import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { getClients } from "../core/wallet.js";
import { ensureApproval } from "../core/approval.js";
import { AGGREGATOR_ROUTER } from "../config/contracts.js";

export function registerSwapExecute(server: McpServer) {
  server.tool(
    "swap-execute",
    "Execute a pre-built swap transaction on-chain. Handles ERC-20 approval, simulates before broadcasting, and returns the transaction hash.",
    {
      chain: z.string().describe("Chain name or chain ID"),
      to: z.string().describe("Router contract address (from swap-build output)"),
      data: z.string().describe("Transaction calldata (from swap-build output)"),
      value: z.string().optional().describe("Transaction value in wei (for native token swaps)"),
      gas: z.string().optional().describe("Gas limit estimate"),
      tokenInAddress: z.string().optional().describe("Input token address (for ERC-20 approval)"),
      amountInWei: z.string().optional().describe("Input amount in wei (for ERC-20 approval)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const { wallet, public: publicClient, account } = getClients(chain);

        // Handle ERC-20 approval if needed
        if (params.tokenInAddress && params.amountInWei) {
          const approvalHash = await ensureApproval(
            publicClient,
            wallet,
            params.tokenInAddress,
            params.to || AGGREGATOR_ROUTER,
            BigInt(params.amountInWei),
            account.address,
          );
          if (approvalHash) {
            // Approval was needed and sent
          }
        }

        // Simulate transaction first
        try {
          await publicClient.call({
            account: account.address,
            to: params.to as `0x${string}`,
            data: params.data as `0x${string}`,
            value: params.value ? BigInt(params.value) : 0n,
          });
        } catch (simError: any) {
          return {
            content: [{
              type: "text" as const,
              text: `Transaction simulation failed (no gas spent): ${simError.message}\n\nThis likely means the route has expired. Use swap-build to get a fresh route.`,
            }],
            isError: true,
          };
        }

        // Broadcast transaction
        const hash = await wallet.sendTransaction({
          to: params.to as `0x${string}`,
          data: params.data as `0x${string}`,
          value: params.value ? BigInt(params.value) : 0n,
          gas: params.gas ? BigInt(params.gas) : undefined,
          chain: wallet.chain,
          account: wallet.account!,
        });

        // Wait for receipt
        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        const result = {
          status: receipt.status === "success" ? "success" : "failed",
          transactionHash: hash,
          blockNumber: receipt.blockNumber.toString(),
          gasUsed: receipt.gasUsed.toString(),
          explorerUrl: `${chain.explorerTxUrl}${hash}`,
          chain: chain.slug,
        };

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error executing swap: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
