const STABLECOINS = new Set([
  "USDC", "USDT", "DAI", "BUSD", "FRAX", "LUSD", "TUSD", "USDD", "USDP",
  "GUSD", "PYUSD", "CUSD", "DOLA", "EUSD", "USD+", "USDC.E", "USDT.E",
]);

const COMMON_TOKENS = new Set([
  "ETH", "WETH", "BTC", "WBTC", "BNB", "WBNB", "MATIC", "POL", "WPOL",
  "AVAX", "WAVAX", "SOL", "LINK", "AAVE", "UNI", "MKR", "STETH", "WSTETH",
]);

/**
 * Returns smart slippage default in basis points.
 * - Stablecoin pair: 5 bps (0.05%)
 * - Common token pair: 50 bps (0.5%)
 * - Volatile/unknown: 100 bps (1%)
 */
export function getDefaultSlippage(
  tokenInSymbol: string,
  tokenOutSymbol: string,
): number {
  const inUpper = tokenInSymbol.toUpperCase();
  const outUpper = tokenOutSymbol.toUpperCase();

  if (STABLECOINS.has(inUpper) && STABLECOINS.has(outUpper)) {
    return 5;
  }

  if (COMMON_TOKENS.has(inUpper) || COMMON_TOKENS.has(outUpper)) {
    return 50;
  }

  return 100;
}
