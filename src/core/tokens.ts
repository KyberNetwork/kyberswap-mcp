import { type ChainConfig } from "../config/chains.js";
import { ERC20_ABI, NATIVE_TOKEN_SENTINEL } from "../config/contracts.js";
import { isValidAddress } from "../utils/validation.js";
import { searchTokens } from "../api/token-api.js";
import { getPublicClient } from "./wallet.js";

export interface TokenInfo {
  address: string;
  symbol: string;
  decimals: number;
  name?: string;
}

// Built-in registry for common tokens (avoids API calls)
export const TOKEN_REGISTRY: Record<string, Record<string, TokenInfo>> = {
  ethereum: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", symbol: "USDC", decimals: 6, name: "USD Coin" },
    USDT: { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", symbol: "USDT", decimals: 6, name: "Tether USD" },
    DAI: { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
    WBTC: { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", symbol: "WBTC", decimals: 8, name: "Wrapped BTC" },
    LINK: { address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", symbol: "LINK", decimals: 18, name: "Chainlink" },
    UNI: { address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", symbol: "UNI", decimals: 18, name: "Uniswap" },
    AAVE: { address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", symbol: "AAVE", decimals: 18, name: "Aave" },
    STETH: { address: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", symbol: "stETH", decimals: 18, name: "Lido Staked Ether" },
    WSTETH: { address: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", symbol: "wstETH", decimals: 18, name: "Wrapped stETH" },
  },
  arbitrum: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", symbol: "USDC", decimals: 6, name: "USD Coin" },
    "USDC.E": { address: "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
    USDT: { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", symbol: "USDT", decimals: 6, name: "Tether USD" },
    WBTC: { address: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", symbol: "WBTC", decimals: 8, name: "Wrapped BTC" },
    ARB: { address: "0x912CE59144191C1204E64559FE8253a0e49E6548", symbol: "ARB", decimals: 18, name: "Arbitrum" },
    DAI: { address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
  },
  polygon: {
    POL: { address: NATIVE_TOKEN_SENTINEL, symbol: "POL", decimals: 18, name: "POL" },
    MATIC: { address: NATIVE_TOKEN_SENTINEL, symbol: "POL", decimals: 18, name: "POL" },
    WPOL: { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", symbol: "WPOL", decimals: 18, name: "Wrapped POL" },
    WMATIC: { address: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", symbol: "WPOL", decimals: 18, name: "Wrapped POL" },
    USDC: { address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", symbol: "USDC", decimals: 6, name: "USD Coin" },
    "USDC.E": { address: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
    USDT: { address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", symbol: "USDT", decimals: 6, name: "Tether USD" },
    WBTC: { address: "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6", symbol: "WBTC", decimals: 8, name: "Wrapped BTC" },
    WETH: { address: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    DAI: { address: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
  },
  bsc: {
    BNB: { address: NATIVE_TOKEN_SENTINEL, symbol: "BNB", decimals: 18, name: "BNB" },
    WBNB: { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", symbol: "WBNB", decimals: 18, name: "Wrapped BNB" },
    USDC: { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", symbol: "USDC", decimals: 18, name: "USD Coin" },
    USDT: { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", decimals: 18, name: "Tether USD" },
    BUSD: { address: "0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56", symbol: "BUSD", decimals: 18, name: "Binance USD" },
    BTCB: { address: "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c", symbol: "BTCB", decimals: 18, name: "Bitcoin BEP2" },
    ETH: { address: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8", symbol: "ETH", decimals: 18, name: "Ethereum" },
    DAI: { address: "0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
  },
  optimism: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", symbol: "USDC", decimals: 6, name: "USD Coin" },
    "USDC.E": { address: "0x7F5c764cBc14f9669B88837ca1490cCa17c31607", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
    USDT: { address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", symbol: "USDT", decimals: 6, name: "Tether USD" },
    DAI: { address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
    OP: { address: "0x4200000000000000000000000000000000000042", symbol: "OP", decimals: 18, name: "Optimism" },
    WBTC: { address: "0x68f180fcCe6836688e9084f035309E29Bf0A2095", symbol: "WBTC", decimals: 8, name: "Wrapped BTC" },
  },
  base: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6, name: "USD Coin" },
    USDBC: { address: "0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA", symbol: "USDbC", decimals: 6, name: "USD Base Coin" },
    DAI: { address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
    CBETH: { address: "0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22", symbol: "cbETH", decimals: 18, name: "Coinbase Wrapped Staked Ether" },
  },
  avalanche: {
    AVAX: { address: NATIVE_TOKEN_SENTINEL, symbol: "AVAX", decimals: 18, name: "Avalanche" },
    WAVAX: { address: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7", symbol: "WAVAX", decimals: 18, name: "Wrapped AVAX" },
    USDC: { address: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", symbol: "USDC", decimals: 6, name: "USD Coin" },
    "USDC.E": { address: "0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
    USDT: { address: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7", symbol: "USDT", decimals: 6, name: "Tether USD" },
    "USDT.E": { address: "0xc7198437980c041c805A1EDcbA50c1Ce5db95118", symbol: "USDT.e", decimals: 6, name: "Bridged Tether USD" },
    "WETH.E": { address: "0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB", symbol: "WETH.e", decimals: 18, name: "Wrapped Ether" },
    "WBTC.E": { address: "0x50b7545627a5162F82A992c33b87aDc75187B218", symbol: "WBTC.e", decimals: 8, name: "Wrapped BTC" },
  },
  linea: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0xe5D7C2a44FfDDf6b295A15c148167daaAf5Cf34f", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0x176211869cA2b568f2A7D4EE941E073a821EE1ff", symbol: "USDC", decimals: 6, name: "USD Coin" },
    USDT: { address: "0xA219439258ca9da29E9Cc4cE5596924745e12B93", symbol: "USDT", decimals: 6, name: "Tether USD" },
  },
  mantle: {
    MNT: { address: NATIVE_TOKEN_SENTINEL, symbol: "MNT", decimals: 18, name: "Mantle" },
    WMNT: { address: "0x78c1b0C915c4FAA5FffA6CAbf0219DA63d7f4cb8", symbol: "WMNT", decimals: 18, name: "Wrapped Mantle" },
    USDC: { address: "0x09Bc4E0D864854c6aFB6eB9A9cdF58aC190D0dF9", symbol: "USDC", decimals: 6, name: "USD Coin" },
  },
  sonic: {
    S: { address: NATIVE_TOKEN_SENTINEL, symbol: "S", decimals: 18, name: "Sonic" },
    WS: { address: "0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38", symbol: "WS", decimals: 18, name: "Wrapped Sonic" },
    "USDC.E": { address: "0x29219dd400f2Bf60E5a23d13Be72B486D4038894", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
  },
  berachain: {
    BERA: { address: NATIVE_TOKEN_SENTINEL, symbol: "BERA", decimals: 18, name: "Berachain" },
  },
  ronin: {
    RON: { address: NATIVE_TOKEN_SENTINEL, symbol: "RON", decimals: 18, name: "Ronin" },
  },
  unichain: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
  },
  ink: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDC: { address: "0x2D270e6886d130D724215A266106e6832161EAEd", symbol: "USDC", decimals: 6, name: "USD Coin" },
    "USDC.E": { address: "0xF1815bd50389c46847f0Bda824eC8da914045D14", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
    USDT0: { address: "0x0200C29006150606B650577BBE7B6248F58470c1", symbol: "USD₮0", decimals: 6, name: "USD₮0" },
    "USD₮0": { address: "0x0200C29006150606B650577BBE7B6248F58470c1", symbol: "USD₮0", decimals: 6, name: "USD₮0" },
  },
  robinhood: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    USDG: { address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", symbol: "USDG", decimals: 6, name: "Global Dollar" },
    USDE: { address: "0x5d3a1Ff2b6BAb83b63cd9AD0787074081a52ef34", symbol: "USDe", decimals: 18, name: "Ethena USDe" },
  },
  rise: {
    ETH: { address: NATIVE_TOKEN_SENTINEL, symbol: "ETH", decimals: 18, name: "Ether" },
    WETH: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
    "USDC.E": { address: "0xe436820ba0C69702c1d3E601d421c0eF38262739", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
  },
  arc: {
    USDC: { address: "0x3600000000000000000000000000000000000000", symbol: "USDC", decimals: 6, name: "USD Coin" },
    EURC: { address: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1", symbol: "EURC", decimals: 6, name: "EURC" },
  },
  elysium: {
    HYPE: { address: NATIVE_TOKEN_SENTINEL, symbol: "HYPE", decimals: 18, name: "HYPE" },
    WHYPE: { address: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81", symbol: "WHYPE", decimals: 18, name: "Wrapped HYPE" },
    USDC: { address: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", symbol: "USDC", decimals: 6, name: "USD Coin" },
  },
  fraxtal: {
    FRAX: { address: NATIVE_TOKEN_SENTINEL, symbol: "FRAX", decimals: 18, name: "Frax" },
    WFRAX: { address: "0xFc00000000000000000000000000000000000002", symbol: "WFRAX", decimals: 18, name: "Wrapped Frax" },
    FRXUSD: { address: "0xFc00000000000000000000000000000000000001", symbol: "frxUSD", decimals: 18, name: "Frax USD" },
    USDE: { address: "0x5d3a1Ff2b6BAb83b63cd9AD0787074081a52ef34", symbol: "USDe", decimals: 18, name: "USDe" },
  },
};

// Native token aliases per chain. `arc` is intentionally omitted so "USDC" resolves to the
// canonical 6-decimal ERC-20 predeploy (0x3600…), while the 18-decimal native gas sentinel remains reachable by address.
const NATIVE_ALIASES: Record<string, string[]> = {
  ethereum: ["ETH", "ETHER"],
  arbitrum: ["ETH", "ETHER"],
  optimism: ["ETH", "ETHER"],
  base: ["ETH", "ETHER"],
  linea: ["ETH", "ETHER"],
  unichain: ["ETH", "ETHER"],
  hyperevm: ["ETH", "ETHER"],
  plasma: ["ETH", "ETHER"],
  megaeth: ["ETH", "ETHER"],
  ink: ["ETH", "ETHER"],
  robinhood: ["ETH", "ETHER"],
  rise: ["ETH", "ETHER"],
  bsc: ["BNB"],
  polygon: ["POL", "MATIC"],
  avalanche: ["AVAX"],
  mantle: ["MNT"],
  sonic: ["S"],
  berachain: ["BERA"],
  ronin: ["RON"],
  etherlink: ["XTZ"],
  monad: ["MON"],
  elysium: ["HYPE"],
  fraxtal: ["FRAX"],
};

function isNativeAlias(symbol: string, chain: ChainConfig): boolean {
  const aliases = NATIVE_ALIASES[chain.slug] || [];
  return aliases.includes(symbol.toUpperCase());
}

function findRegistryTokenByAddress(chain: ChainConfig, address: string): TokenInfo | null {
  const normalizedAddress = address.toLowerCase();
  const chainRegistry = TOKEN_REGISTRY[chain.slug];
  if (!chainRegistry) return null;

  return Object.values(chainRegistry).find(
    (token) => token.address.toLowerCase() === normalizedAddress,
  ) || null;
}

async function resolveAddressToken(
  address: string,
  chain: ChainConfig,
): Promise<TokenInfo> {
  if (address.toLowerCase() === NATIVE_TOKEN_SENTINEL.toLowerCase()) {
    return {
      address: NATIVE_TOKEN_SENTINEL,
      symbol: chain.nativeSymbol,
      decimals: 18,
      name: chain.nativeSymbol,
    };
  }

  const registryToken = findRegistryTokenByAddress(chain, address);
  if (registryToken) {
    return registryToken;
  }

  const publicClient = getPublicClient(chain);
  try {
    const [decimals, symbol, name] = await Promise.all([
      publicClient.readContract({
        address: address as `0x${string}`,
        abi: ERC20_ABI,
        functionName: "decimals",
      }) as Promise<number>,
      publicClient.readContract({
        address: address as `0x${string}`,
        abi: ERC20_ABI,
        functionName: "symbol",
      }) as Promise<string>,
      publicClient.readContract({
        address: address as `0x${string}`,
        abi: ERC20_ABI,
        functionName: "name",
      }).catch(() => undefined) as Promise<string | undefined>,
    ]);

    return {
      address,
      symbol,
      decimals: Number(decimals),
      name,
    };
  } catch {
    throw new Error(
      `Could not resolve token metadata for address ${address} on ${chain.slug}. ` +
      "Please provide a listed symbol or use an ERC-20 token contract address."
    );
  }
}

/**
 * Resolve a token symbol or address to full TokenInfo.
 * Pipeline: native alias → built-in registry → raw address → KyberSwap Token API
 */
export async function resolveToken(
  input: string,
  chain: ChainConfig,
): Promise<TokenInfo> {
  const trimmed = input.trim();
  const upper = trimmed.toUpperCase();

  // 1. Check native token aliases
  if (isNativeAlias(upper, chain)) {
    return {
      address: NATIVE_TOKEN_SENTINEL,
      symbol: chain.nativeSymbol,
      decimals: 18,
      name: chain.nativeSymbol,
    };
  }

  // 2. Check built-in registry
  const chainRegistry = TOKEN_REGISTRY[chain.slug];
  if (chainRegistry && chainRegistry[upper]) {
    return chainRegistry[upper];
  }

  // 3. If it looks like an address, use it directly
  if (isValidAddress(trimmed)) {
    return resolveAddressToken(trimmed, chain);
  }

  // 4. Query KyberSwap Token API
  const results = await searchTokens(chain.chainId.toString(), trimmed);
  if (results.length > 0) {
    // Pick the result whose symbol matches exactly (case-insensitive) with the highest marketCap
    const exactMatches = results.filter(
      (t) => t.symbol.toUpperCase() === upper,
    );

    let best;
    if (exactMatches.length > 0) {
      // Sort by marketCap descending, pick highest
      best = exactMatches.sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0))[0];
    } else {
      // No exact match — do NOT fallback to first result (could be wrong token)
      throw new Error(
        `Token "${input}" not found on ${chain.slug}. ` +
        "The API returned results but none matched the symbol exactly. " +
        "Try providing the full contract address instead."
      );
    }

    return {
      address: best.address,
      symbol: best.symbol || trimmed,
      decimals: best.decimals ?? 18,
      name: best.name,
    };
  }

  throw new Error(
    `Token "${input}" not found on ${chain.slug}. ` +
    "Try providing the full contract address instead."
  );
}

export function getStableQuoteTokens(chain: ChainConfig): TokenInfo[] {
  const chainRegistry = TOKEN_REGISTRY[chain.slug];
  if (!chainRegistry) return [];

  return ["USDC", "USDT", "USDC.E", "USDT.E", "USDG", "FRXUSD", "USDE"]
    .map((symbol) => chainRegistry[symbol])
    .filter((token): token is TokenInfo => Boolean(token));
}

export function isRegistryToken(chain: ChainConfig, tokenAddress: string): boolean {
  return findRegistryTokenByAddress(chain, tokenAddress) !== null;
}

/**
 * Convert native token to wrapped equivalent for limit orders.
 */
export function toWrappedToken(token: TokenInfo, chain: ChainConfig): TokenInfo {
  if (token.address.toLowerCase() === NATIVE_TOKEN_SENTINEL.toLowerCase()) {
    const registryToken = findRegistryTokenByAddress(chain, chain.wrappedNative);
    if (registryToken) return { ...registryToken };

    return {
      address: chain.wrappedNative,
      symbol: `W${chain.nativeSymbol}`,
      decimals: token.decimals,
      name: `Wrapped ${chain.nativeSymbol}`,
    };
  }
  return token;
}
