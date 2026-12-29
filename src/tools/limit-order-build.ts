import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken, toWrappedToken } from "../core/tokens.js";
import { getSignMessage } from "../api/limit-order.js";
import { checkTokenSafety, checkPriceDeviation } from "../core/safety.js";
import { toWei, fromWei } from "../utils/format.js";
import { validateWalletAddressInput } from "../utils/validation.js";
import { DSLO_PROTOCOL } from "../config/contracts.js";
import { toolJson, toolError, catchToolError } from "../utils/tool-response.js";

const DEFAULT_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days

export function registerLimitOrderBuild(server: McpServer) {
  server.tool(
    "limit-order-build",
    "Build a KyberSwap gasless limit order. Returns the EIP-712 typed data for you to sign with your wallet, plus the approval address and amount needed before signing. After signing, call limit-order-submit with the signature.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      maker: z.string().describe("Maker wallet address (the address that will sign the order)"),
      makerAsset: z.string().describe("Token to sell — symbol or address. Must be an ERC-20 (not native ETH/BNB — use WETH/WBNB instead)"),
      takerAsset: z.string().describe("Token to receive — symbol or address"),
      makingAmount: z.union([z.string(), z.number()]).transform(String).describe("Amount of makerAsset to sell (human-readable)"),
      takingAmount: z.union([z.string(), z.number()]).transform(String).describe("Amount of takerAsset to receive (human-readable)"),
      expiry: z.number().optional().describe("Order expiry in seconds from now (default: 7 days)"),
      receiver: z.string().optional().describe("Address to receive takerAsset (defaults to maker)"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        validateWalletAddressInput(params.maker, "maker");
        if (params.receiver) validateWalletAddressInput(params.receiver, "receiver");

        const [makerToken, takerToken] = await Promise.all([
          resolveToken(params.makerAsset, chain),
          resolveToken(params.takerAsset, chain),
        ]);

        // Limit orders require ERC-20 — block native tokens
        if (makerToken.address.toLowerCase() === chain.nativeSentinel.toLowerCase()) {
          const erc20Equivalent = toWrappedToken(makerToken, chain);
          return toolError(
            `Limit orders do not support native ${chain.nativeSymbol}. Use the ERC-20 version (${erc20Equivalent.symbol}: ${erc20Equivalent.address}) instead.`,
          );
        }

        const chainId = chain.chainId.toString();
        const warnings: string[] = [];

        // Safety checks
        const [safetyIn, safetyOut] = await Promise.all([
          checkTokenSafety(chainId, makerToken.address, makerToken.symbol),
          checkTokenSafety(chainId, takerToken.address, takerToken.symbol),
        ]);
        if (safetyIn.isHoneypot) return toolError(safetyIn.warning!);
        if (safetyOut.isHoneypot) return toolError(safetyOut.warning!);
        if (safetyIn.warning) warnings.push(safetyIn.warning);
        if (safetyOut.warning) warnings.push(safetyOut.warning);

        const makingAmountWei = toWei(params.makingAmount, makerToken.decimals);
        const takingAmountWei = toWei(params.takingAmount, takerToken.decimals);

        // Price deviation check
        const deviation = await checkPriceDeviation(
          chain.slug,
          makerToken.address,
          takerToken.address,
          makerToken.decimals,
          takerToken.decimals,
          fromWei(makingAmountWei, makerToken.decimals),
          fromWei(takingAmountWei, takerToken.decimals),
          makerToken.symbol,
          takerToken.symbol,
        );
        if (deviation) {
          if (deviation.deviationPercent < -50) {
            return toolError(deviation.warning!);
          }
          if (deviation.warning) warnings.push(deviation.warning);
        }

        const expiredAt = Math.floor(Date.now() / 1000) + (params.expiry ?? DEFAULT_EXPIRY_SECONDS);

        const eip712 = await getSignMessage({
          chainId,
          makerAsset: makerToken.address,
          takerAsset: takerToken.address,
          maker: params.maker,
          makingAmount: makingAmountWei,
          takingAmount: takingAmountWei,
          expiredAt,
          receiver: params.receiver,
        });

        const orderPrice = parseFloat(params.takingAmount) / parseFloat(params.makingAmount);

        return toolJson({
          type: "kyberswap-limit-order-build",
          chain: chain.slug,
          order: {
            maker: params.maker,
            makerAsset: { symbol: makerToken.symbol, address: makerToken.address, amount: params.makingAmount },
            takerAsset: { symbol: takerToken.symbol, address: takerToken.address, amount: params.takingAmount },
            price: `1 ${makerToken.symbol} = ${orderPrice.toFixed(6)} ${takerToken.symbol}`,
            marketPrice: deviation ? `1 ${makerToken.symbol} = ${deviation.marketPrice.toFixed(6)} ${takerToken.symbol}` : "unavailable",
            expiresAt: new Date(expiredAt * 1000).toISOString(),
            receiver: params.receiver || params.maker,
          },
          approval: {
            spender: DSLO_PROTOCOL,
            token: makerToken.address,
            amount: makingAmountWei,
            note: "Approve this spender for at least this amount before signing the order.",
          },
          eip712,
          nextSteps: [
            `1. Approve ${makerToken.symbol} for spender ${DSLO_PROTOCOL} (amount: ${params.makingAmount})`,
            "2. Sign the eip712 typed data with your wallet (eth_signTypedData_v4)",
            "3. Call limit-order-submit with the signature and order parameters to submit",
          ],
          ...(warnings.length > 0 && { warnings }),
        });
      } catch (error: unknown) {
        return catchToolError("Error building limit order", error);
      }
    },
  );
}
