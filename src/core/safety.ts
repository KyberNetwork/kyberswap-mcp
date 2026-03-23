import type { PublicClient } from "viem";
import { getHoneypotInfo } from "../api/token-api.js";
import { getRoutes } from "../api/aggregator.js";
import { isNativeSentinel } from "../utils/validation.js";
import { ERC20_ABI, NATIVE_TOKEN_SENTINEL } from "../config/contracts.js";
import { fromWei, toWei } from "../utils/format.js";

export interface TokenSafetyResult {
  isHoneypot: boolean;
  isFOT: boolean;
  tax: number;
  safe: boolean;
  warning?: string;
}

export interface BalanceCheckResult {
  sufficient: boolean;
  balance: string;
  required: string;
  warning?: string;
}

export interface PriceDeviationResult {
  marketPrice: number;
  orderPrice: number;
  deviationPercent: number;
  direction: "above" | "below" | "at";
  isUnfavorable: boolean;
  warning?: string;
}

/**
 * Check if a token is a honeypot or has fee-on-transfer.
 * Returns safety result with warnings.
 */
export async function checkTokenSafety(
  chainId: string,
  tokenAddress: string,
  tokenSymbol: string,
): Promise<TokenSafetyResult> {
  if (isNativeSentinel(tokenAddress)) {
    return { isHoneypot: false, isFOT: false, tax: 0, safe: true };
  }

  const info = await getHoneypotInfo(chainId, tokenAddress);
  if (!info) {
    return { isHoneypot: false, isFOT: false, tax: 0, safe: true };
  }

  const result: TokenSafetyResult = {
    isHoneypot: info.isHoneypot,
    isFOT: info.isFOT,
    tax: info.tax ?? 0,
    safe: !info.isHoneypot,
  };

  if (info.isHoneypot) {
    result.warning = `BLOCKED: ${tokenSymbol} (${tokenAddress}) is flagged as a HONEYPOT. Transaction aborted to protect your funds.`;
  } else if (info.isFOT) {
    result.warning = `CAUTION: ${tokenSymbol} has a fee-on-transfer of ${info.tax ?? 0}%. You will receive less than the quoted amount.`;
  }

  return result;
}

/**
 * Check if the wallet has sufficient balance for the swap.
 */
export async function checkBalance(
  publicClient: PublicClient,
  ownerAddress: string,
  tokenAddress: string,
  requiredAmountWei: bigint,
  tokenSymbol: string,
  decimals: number,
): Promise<BalanceCheckResult> {
  let balance: bigint;

  if (isNativeSentinel(tokenAddress)) {
    balance = await publicClient.getBalance({
      address: ownerAddress as `0x${string}`,
    });
  } else {
    balance = (await publicClient.readContract({
      address: tokenAddress as `0x${string}`,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [ownerAddress as `0x${string}`],
    })) as bigint;
  }

  const sufficient = balance >= requiredAmountWei;
  const result: BalanceCheckResult = {
    sufficient,
    balance: fromWei(balance.toString(), decimals),
    required: fromWei(requiredAmountWei.toString(), decimals),
  };

  if (!sufficient) {
    result.warning = `Insufficient ${tokenSymbol} balance. Have: ${result.balance}, need: ${result.required}.`;
  }

  return result;
}

/**
 * Get the current market price for a token pair via aggregator quote.
 * Returns price as: 1 tokenIn = X tokenOut
 */
export async function getMarketPrice(
  chainSlug: string,
  tokenInAddress: string,
  tokenOutAddress: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): Promise<number | null> {
  try {
    const oneUnit = toWei("1", tokenInDecimals);
    const routeRes = await getRoutes(chainSlug, {
      tokenIn: tokenInAddress,
      tokenOut: tokenOutAddress,
      amountIn: oneUnit,
    });
    const amountOut = fromWei(routeRes.data.routeSummary.amountOut, tokenOutDecimals);
    return parseFloat(amountOut);
  } catch {
    return null;
  }
}

/**
 * Compare a limit order price against the current market price.
 */
export async function checkPriceDeviation(
  chainSlug: string,
  tokenInAddress: string,
  tokenOutAddress: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
  orderAmountIn: string,
  orderAmountOut: string,
  tokenInSymbol: string,
  tokenOutSymbol: string,
): Promise<PriceDeviationResult | null> {
  const marketPrice = await getMarketPrice(
    chainSlug,
    tokenInAddress,
    tokenOutAddress,
    tokenInDecimals,
    tokenOutDecimals,
  );

  if (marketPrice === null || marketPrice === 0) return null;

  const orderPrice = parseFloat(orderAmountOut) / parseFloat(orderAmountIn);
  const deviationPercent = ((orderPrice - marketPrice) / marketPrice) * 100;

  const result: PriceDeviationResult = {
    marketPrice,
    orderPrice,
    deviationPercent: Math.round(deviationPercent * 100) / 100,
    direction: deviationPercent > 0.5 ? "above" : deviationPercent < -0.5 ? "below" : "at",
    isUnfavorable: orderPrice < marketPrice,
  };

  if (deviationPercent < -50) {
    result.warning =
      `WARNING: Your limit order price (1 ${tokenInSymbol} = ${orderPrice.toFixed(6)} ${tokenOutSymbol}) ` +
      `is ${Math.abs(result.deviationPercent)}% below the current market price ` +
      `(${marketPrice.toFixed(6)} ${tokenOutSymbol}). This looks like a serious pricing mistake.`;
  } else if (deviationPercent < -10) {
    result.warning =
      `CAUTION: Your limit order price is ${Math.abs(result.deviationPercent)}% below market price ` +
      `(1 ${tokenInSymbol} = ${marketPrice.toFixed(6)} ${tokenOutSymbol}). Make sure this is intentional.`;
  }

  return result;
}

/**
 * Evaluate price impact level from the build response.
 */
export function evaluatePriceImpact(outputChange?: {
  amount: string;
  percent: number;
  level: number;
}): { warning?: string; severity: "low" | "medium" | "high" | "very_high" } {
  if (!outputChange) return { severity: "low" };

  const percent = Math.abs(outputChange.percent);

  if (percent > 15) {
    return {
      severity: "very_high",
      warning: `DANGER: Extremely high price impact of ${percent.toFixed(2)}%. You will lose a significant portion of your funds. Consider reducing the swap amount.`,
    };
  }
  if (percent > 5) {
    return {
      severity: "high",
      warning: `WARNING: High price impact of ${percent.toFixed(2)}%. Consider splitting into smaller swaps.`,
    };
  }
  if (percent > 1) {
    return {
      severity: "medium",
      warning: `CAUTION: Moderate price impact of ${percent.toFixed(2)}%.`,
    };
  }

  return { severity: "low" };
}
