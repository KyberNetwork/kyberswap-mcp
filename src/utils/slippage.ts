const STABLECOINS = new Set([
  "USDC", "USDT", "DAI", "BUSD", "FRAX", "LUSD", "TUSD", "USDD", "USDP",
  "GUSD", "PYUSD", "CUSD", "DOLA", "EUSD", "USD+", "USDC.E", "USDT.E",
  "FRXUSD", "USDG", "USDE", "USD₮0", "USDT0",
]);

// Tokens that share a legacy stablecoin symbol on other chains but are volatile on specific chains.
const NON_STABLE_SYMBOLS_BY_CHAIN: Record<string, ReadonlySet<string>> = {
  fraxtal: new Set(["FRAX", "WFRAX"]),
};

const COMMON_TOKENS = new Set([
  "ETH", "WETH", "BTC", "WBTC", "BNB", "WBNB", "MATIC", "POL", "WPOL",
  "AVAX", "WAVAX", "SOL", "LINK", "AAVE", "UNI", "MKR", "STETH", "WSTETH",
]);

export function isNonStableOnChain(symbol: string, chainSlug?: string): boolean {
  const normalizedChain = chainSlug?.trim().toLowerCase();
  if (!normalizedChain || !Object.prototype.hasOwnProperty.call(NON_STABLE_SYMBOLS_BY_CHAIN, normalizedChain)) {
    return false;
  }

  const normalizedSymbol = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return Boolean(NON_STABLE_SYMBOLS_BY_CHAIN[normalizedChain]?.has(normalizedSymbol));
}

export function isStablecoinSymbol(symbol: string, chainSlug?: string): boolean {
  const upper = symbol.trim().toUpperCase();
  if (!upper || isNonStableOnChain(upper, chainSlug)) {
    return false;
  }

  return STABLECOINS.has(upper);
}

/**
 * Returns smart slippage default in basis points.
 * - Stablecoin pair: 5 bps (0.05%)
 * - Common token pair: 50 bps (0.5%)
 * - Volatile/unknown: 100 bps (1%)
 */
export function getDefaultSlippage(
  tokenInSymbol: string,
  tokenOutSymbol: string,
  chainSlug?: string,
): number {
  const inUpper = tokenInSymbol.trim().toUpperCase();
  const outUpper = tokenOutSymbol.trim().toUpperCase();

  if (isStablecoinSymbol(inUpper, chainSlug) && isStablecoinSymbol(outUpper, chainSlug)) {
    return 5;
  }

  if (COMMON_TOKENS.has(inUpper) || COMMON_TOKENS.has(outUpper)) {
    return 50;
  }

  return 100;
}
