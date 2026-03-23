import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken, toWrappedToken } from "../core/tokens.js";
import { getClients } from "../core/wallet.js";
import { ensureApproval } from "../core/approval.js";
import { DSLO_PROTOCOL } from "../config/contracts.js";
import {
  getSignMessage,
  submitOrder,
  getCancelSignMessage,
  cancelOrder,
  encodeCancelBatch,
} from "../api/limit-order.js";
import { toWei } from "../utils/format.js";
import { checkTokenSafety, checkBalance, checkPriceDeviation } from "../core/safety.js";

export function registerLimitOrder(server: McpServer) {
  server.tool(
    "limit-order",
    "Create or cancel gasless EIP-712 limit orders on KyberSwap. Supports both gasless cancel (within 90s) and hard on-chain cancel.",
    {
      action: z.enum(["create", "cancel", "hard-cancel"]).describe("Action: create a new order, gasless cancel, or hard on-chain cancel"),
      chain: z.string().describe("Chain name or chain ID"),
      // Create params
      tokenIn: z.string().optional().describe("Token to sell (symbol or address) - required for create"),
      tokenOut: z.string().optional().describe("Token to buy (symbol or address) - required for create"),
      amountIn: z.union([z.string(), z.number()]).transform(String).optional().describe("Amount of tokenIn to sell - required for create"),
      amountOut: z.union([z.string(), z.number()]).transform(String).optional().describe("Amount of tokenOut to receive - required for create"),
      expiry: z.number().optional().describe("Order expiry in seconds from now (default: 604800 = 7 days)"),
      // Cancel params
      orderId: z.number().optional().describe("Order ID to cancel - required for cancel/hard-cancel"),
      orderIds: z.array(z.number()).optional().describe("Order IDs for batch hard-cancel"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const { wallet, public: publicClient, account } = getClients(chain);
        const maker = account.address;

        if (params.action === "create") {
          if (!params.tokenIn || !params.tokenOut || !params.amountIn || !params.amountOut) {
            return {
              content: [{ type: "text" as const, text: "Error: tokenIn, tokenOut, amountIn, and amountOut are required for creating a limit order." }],
              isError: true,
            };
          }

          // Resolve tokens
          let [tokenIn, tokenOut] = await Promise.all([
            resolveToken(params.tokenIn, chain),
            resolveToken(params.tokenOut, chain),
          ]);

          // Convert native tokens to wrapped for limit orders
          const wasNativePair =
            tokenIn.address !== toWrappedToken(tokenIn, chain).address ||
            tokenOut.address !== toWrappedToken(tokenOut, chain).address;
          tokenIn = toWrappedToken(tokenIn, chain);
          tokenOut = toWrappedToken(tokenOut, chain);

          const makingAmount = toWei(params.amountIn, tokenIn.decimals);
          const takingAmount = toWei(params.amountOut, tokenOut.decimals);
          const expiredAt = Math.floor(Date.now() / 1000) + (params.expiry || 604800);
          const warnings: string[] = [];

          // Safety checks: honeypot/FOT + balance + price deviation (parallel)
          const chainId = chain.chainId.toString();
          const [safetyIn, safetyOut, balanceCheck, priceDeviation] = await Promise.all([
            checkTokenSafety(chainId, tokenIn.address, tokenIn.symbol),
            checkTokenSafety(chainId, tokenOut.address, tokenOut.symbol),
            checkBalance(publicClient, maker, tokenIn.address, BigInt(makingAmount), tokenIn.symbol, tokenIn.decimals),
            checkPriceDeviation(
              chain.slug, tokenIn.address, tokenOut.address,
              tokenIn.decimals, tokenOut.decimals,
              params.amountIn, params.amountOut,
              tokenIn.symbol, tokenOut.symbol,
            ),
          ]);

          if (safetyIn.isHoneypot) {
            return { content: [{ type: "text" as const, text: safetyIn.warning! }], isError: true };
          }
          if (safetyOut.isHoneypot) {
            return { content: [{ type: "text" as const, text: safetyOut.warning! }], isError: true };
          }
          if (safetyIn.warning) warnings.push(safetyIn.warning);
          if (safetyOut.warning) warnings.push(safetyOut.warning);

          if (!balanceCheck.sufficient) {
            return { content: [{ type: "text" as const, text: balanceCheck.warning! }], isError: true };
          }

          if (priceDeviation?.warning) warnings.push(priceDeviation.warning);
          if (priceDeviation?.isUnfavorable && Math.abs(priceDeviation.deviationPercent) > 50) {
            return {
              content: [{
                type: "text" as const,
                text:
                  `Limit order blocked: target price is ${Math.abs(priceDeviation.deviationPercent)}% below market. ` +
                  "This appears to be a serious pricing mistake.",
              }],
              isError: true,
            };
          }
          if (wasNativePair) {
            warnings.push(
              "Native token inputs were converted to wrapped ERC-20 equivalents because limit orders require ERC-20 assets."
            );
          }

          // 1. Ensure approval for DSLOProtocol
          const approvalHash = await ensureApproval(
            publicClient,
            wallet,
            tokenIn.address,
            DSLO_PROTOCOL,
            BigInt(makingAmount),
            maker,
          );

          // 2. Get EIP-712 sign message
          const signData = await getSignMessage({
            chainId: chain.chainId.toString(),
            makerAsset: tokenIn.address,
            takerAsset: tokenOut.address,
            maker,
            makingAmount,
            takingAmount,
            expiredAt,
          });

          // 3. Sign EIP-712 typed data
          const signature = await wallet.signTypedData({
            account: wallet.account!,
            domain: signData.domain as any,
            types: signData.types as any,
            primaryType: signData.primaryType as any,
            message: signData.message as any,
          });

          // 4. Submit the order
          const salt = signData.message.salt as string;
          const interactions = (signData.message.interactions as string) || "";

          const orderId = await submitOrder({
            chainId: chain.chainId.toString(),
            makerAsset: tokenIn.address,
            takerAsset: tokenOut.address,
            maker,
            makingAmount,
            takingAmount,
            expiredAt,
            salt,
            signature,
            interactions: interactions || undefined,
          });

          const orderPrice = (parseFloat(params.amountOut) / parseFloat(params.amountIn)).toFixed(6);
          const result: Record<string, any> = {
            status: "created",
            orderId,
            order: {
              maker,
              makerAsset: { symbol: tokenIn.symbol, address: tokenIn.address, amount: params.amountIn },
              takerAsset: { symbol: tokenOut.symbol, address: tokenOut.address, amount: params.amountOut },
              expiresAt: new Date(expiredAt * 1000).toISOString(),
              price: `1 ${tokenIn.symbol} = ${orderPrice} ${tokenOut.symbol}`,
            },
            approvalTx: approvalHash || "not needed",
            chain: chain.slug,
          };

          if (priceDeviation) {
            result.marketComparison = {
              marketPrice: `1 ${tokenIn.symbol} = ${priceDeviation.marketPrice.toFixed(6)} ${tokenOut.symbol}`,
              orderPrice: `1 ${tokenIn.symbol} = ${orderPrice} ${tokenOut.symbol}`,
              deviation: `${priceDeviation.deviationPercent}%`,
              direction: priceDeviation.direction,
            };
          }

          if (warnings.length > 0) {
            result.warnings = warnings;
          }

          return {
            content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
          };
        }

        if (params.action === "cancel") {
          const ids = params.orderIds || (params.orderId ? [params.orderId] : []);
          if (ids.length === 0) {
            return {
              content: [{ type: "text" as const, text: "Error: orderId or orderIds is required for cancellation." }],
              isError: true,
            };
          }

          // 1. Get cancel sign message
          const cancelSignData = await getCancelSignMessage({
            chainId: chain.chainId.toString(),
            maker,
            orderIds: ids,
          });

          // 2. Sign the cancellation message (EIP-712 typed data)
          const signature = await wallet.signTypedData({
            account: wallet.account!,
            domain: cancelSignData.domain as any,
            types: cancelSignData.types as any,
            primaryType: cancelSignData.primaryType as any,
            message: cancelSignData.message as any,
          });

          // 3. Submit gasless cancel
          await cancelOrder({
            chainId: chain.chainId.toString(),
            maker,
            orderIds: ids,
            signature,
          });

          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                status: "cancelled",
                orderIds: ids,
                chain: chain.slug,
                note: "Gasless cancellation submitted. May take up to 90 seconds. During this window, orders may still be filled.",
              }, null, 2),
            }],
          };
        }

        if (params.action === "hard-cancel") {
          const ids = params.orderIds || (params.orderId ? [params.orderId] : []);
          if (ids.length === 0) {
            return {
              content: [{ type: "text" as const, text: "Error: orderId or orderIds required for hard cancel." }],
              isError: true,
            };
          }

          const cancelData = await encodeCancelBatch({
            chainId: chain.chainId.toString(),
            orderIds: ids,
          });

          const hash = await wallet.sendTransaction({
            to: DSLO_PROTOCOL as `0x${string}`,
            data: cancelData as `0x${string}`,
            chain: wallet.chain,
            account: wallet.account!,
          });

          const receipt = await publicClient.waitForTransactionReceipt({ hash });

          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                status: receipt.status === "success" ? "cancelled" : "failed",
                orderIds: ids,
                transactionHash: hash,
                gasUsed: receipt.gasUsed.toString(),
                explorerUrl: `${chain.explorerTxUrl}${hash}`,
                chain: chain.slug,
              }, null, 2),
            }],
          };
        }

        return {
          content: [{ type: "text" as const, text: "Invalid action. Use 'create', 'cancel', or 'hard-cancel'." }],
          isError: true,
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error with limit order: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
