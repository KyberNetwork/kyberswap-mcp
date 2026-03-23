import { getRoutes } from "../api/aggregator.js";
import type { ChainConfig } from "../config/chains.js";
import type { RouteSummary } from "../interfaces/aggregator.js";
import { formatUsd, fromWei, toWei } from "../utils/format.js";
import { getStableQuoteTokens, type TokenInfo } from "./tokens.js";

export interface TokenUsdQuote {
  priceUsd: string;
  quoteToken: TokenInfo;
  routeSummary: RouteSummary;
}

export interface EconomicAssessment {
  warnings: string[];
  isDustAmount: boolean;
  isUneconomical: boolean;
  amountInUsd: number | null;
  totalNetworkCostUsd: number | null;
}

function toNumber(value?: string | number | null): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function getTokenUsdQuote(
  chain: ChainConfig,
  token: TokenInfo,
): Promise<TokenUsdQuote | null> {
  const quoteTokens = getStableQuoteTokens(chain).filter(
    (quoteToken) => quoteToken.address.toLowerCase() !== token.address.toLowerCase(),
  );
  if (quoteTokens.length === 0) return null;

  const oneUnit = toWei("1", token.decimals);

  for (const quoteToken of quoteTokens) {
    try {
      const response = await getRoutes(chain.slug, {
        tokenIn: token.address,
        tokenOut: quoteToken.address,
        amountIn: oneUnit,
      });

      return {
        priceUsd: fromWei(response.data.routeSummary.amountOut, quoteToken.decimals),
        quoteToken,
        routeSummary: response.data.routeSummary,
      };
    } catch {
      // Try the next stable quote token.
    }
  }

  return null;
}

export function getUsdValue(
  priceUsd: string | number,
  amount: string | number,
): number | null {
  const price = toNumber(priceUsd);
  const humanAmount = toNumber(amount);
  if (price === null || humanAmount === null) return null;
  return price * humanAmount;
}

export function assessTradeEconomics(options: {
  amountInUsd?: string | number | null;
  gasUsd?: string | number | null;
  l1FeeUsd?: string | number | null;
  label?: string;
}): EconomicAssessment {
  const amountInUsd = toNumber(options.amountInUsd);
  const gasUsd = toNumber(options.gasUsd) || 0;
  const l1FeeUsd = toNumber(options.l1FeeUsd) || 0;
  const totalNetworkCostUsd = gasUsd + l1FeeUsd;
  const label = options.label || "trade";
  const warnings: string[] = [];

  const isDustAmount = amountInUsd !== null && amountInUsd < 0.1;
  const isUneconomical =
    amountInUsd !== null && totalNetworkCostUsd > 0 && totalNetworkCostUsd > amountInUsd;

  if (isDustAmount) {
    warnings.push(
      `This ${label} amount is extremely small (~${formatUsd(amountInUsd)}). ` +
      `Estimated network cost is ~${formatUsd(totalNetworkCostUsd)}.`
    );
  }

  if (isUneconomical) {
    warnings.push(
      `Estimated network cost (~${formatUsd(totalNetworkCostUsd)}) exceeds the ${label} value ` +
      `(~${formatUsd(amountInUsd!)}). This ${label} is likely uneconomical.`
    );
  }

  return {
    warnings,
    isDustAmount,
    isUneconomical,
    amountInUsd,
    totalNetworkCostUsd: totalNetworkCostUsd || null,
  };
}

export function describeRoute(route: any[] | undefined): string[] {
  if (!Array.isArray(route) || route.length === 0) return [];

  return route
    .map((split, index) => {
      const steps = Array.isArray(split) ? split : [split];
      const exchanges = steps
        .map((step) => step?.exchange || step?.poolType || "unknown")
        .filter(Boolean);

      if (exchanges.length === 0) return null;
      return `Split ${index + 1}: ${exchanges.join(" -> ")}`;
    })
    .filter((value): value is string => Boolean(value));
}

export function applyFeeOnTransfer(amount: string, taxPercent: number): string {
  const amountNum = toNumber(amount);
  if (amountNum === null) return amount;
  return (amountNum * (1 - taxPercent / 100)).toString();
}
