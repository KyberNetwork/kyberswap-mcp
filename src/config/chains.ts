export interface ChainConfig {
  chainId: number;
  slug: string;
  nativeSymbol: string;
  nativeSentinel: string;
  wrappedNative: string;
  defaultRpcUrl: string;
  explorerTxUrl: string;
}

const NATIVE_SENTINEL = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export const CHAINS: Record<string, ChainConfig> = {
  ethereum: {
    chainId: 1,
    slug: "ethereum",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    defaultRpcUrl: "https://eth.llamarpc.com",
    explorerTxUrl: "https://etherscan.io/tx/",
  },
  bsc: {
    chainId: 56,
    slug: "bsc",
    nativeSymbol: "BNB",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    defaultRpcUrl: "https://bsc-dataseed.binance.org",
    explorerTxUrl: "https://bscscan.com/tx/",
  },
  arbitrum: {
    chainId: 42161,
    slug: "arbitrum",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    defaultRpcUrl: "https://arb1.arbitrum.io/rpc",
    explorerTxUrl: "https://arbiscan.io/tx/",
  },
  polygon: {
    chainId: 137,
    slug: "polygon",
    nativeSymbol: "POL",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
    defaultRpcUrl: "https://polygon-rpc.com",
    explorerTxUrl: "https://polygonscan.com/tx/",
  },
  optimism: {
    chainId: 10,
    slug: "optimism",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://mainnet.optimism.io",
    explorerTxUrl: "https://optimistic.etherscan.io/tx/",
  },
  base: {
    chainId: 8453,
    slug: "base",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://mainnet.base.org",
    explorerTxUrl: "https://basescan.org/tx/",
  },
  avalanche: {
    chainId: 43114,
    slug: "avalanche",
    nativeSymbol: "AVAX",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7",
    defaultRpcUrl: "https://api.avax.network/ext/bc/C/rpc",
    explorerTxUrl: "https://snowtrace.io/tx/",
  },
  linea: {
    chainId: 59144,
    slug: "linea",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xe5D7C2a44FfDDf6b295A15c148167daaAf5Cf34f",
    defaultRpcUrl: "https://rpc.linea.build",
    explorerTxUrl: "https://lineascan.build/tx/",
  },
  mantle: {
    chainId: 5000,
    slug: "mantle",
    nativeSymbol: "MNT",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x78c1b0C915c4FAA5FffA6CAbf0219DA63d7f4cb8",
    defaultRpcUrl: "https://rpc.mantle.xyz",
    explorerTxUrl: "https://explorer.mantle.xyz/tx/",
  },
  sonic: {
    chainId: 146,
    slug: "sonic",
    nativeSymbol: "S",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38",
    defaultRpcUrl: "https://rpc.soniclabs.com",
    explorerTxUrl: "https://sonicscan.org/tx/",
  },
  berachain: {
    chainId: 80094,
    slug: "berachain",
    nativeSymbol: "BERA",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x6969696969696969696969696969696969696969",
    defaultRpcUrl: "https://rpc.berachain.com",
    explorerTxUrl: "https://berascan.com/tx/",
  },
  ronin: {
    chainId: 2020,
    slug: "ronin",
    nativeSymbol: "RON",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xe514d9DEB7966c8BE0ca922de8a064264eA6bcd4",
    defaultRpcUrl: "https://api.roninchain.com/rpc",
    explorerTxUrl: "https://app.roninchain.com/tx/",
  },
  unichain: {
    chainId: 130,
    slug: "unichain",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc.unichain.org",
    explorerTxUrl: "https://uniscan.xyz/tx/",
  },
  hyperevm: {
    chainId: 999,
    slug: "hyperevm",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc.hyperliquid.xyz/evm",
    explorerTxUrl: "https://app.hyperliquid.xyz/explorer/tx/",
  },
  plasma: {
    chainId: 9745,
    slug: "plasma",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://plasma.drpc.org",
    explorerTxUrl: "https://explorer.plasma.io/tx/",
  },
  etherlink: {
    chainId: 42793,
    slug: "etherlink",
    nativeSymbol: "XTZ",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://node.mainnet.etherlink.com",
    explorerTxUrl: "https://explorer.etherlink.com/tx/",
  },
  monad: {
    chainId: 143,
    slug: "monad",
    nativeSymbol: "MON",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc.monad.xyz",
    explorerTxUrl: "https://explorer.monad.xyz/tx/",
  },
  megaeth: {
    chainId: 4326,
    slug: "megaeth",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc.megaeth.com",
    explorerTxUrl: "https://explorer.megaeth.com/tx/",
  },
  ink: {
    chainId: 57073,
    slug: "ink",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc-gel.inkonchain.com",
    explorerTxUrl: "https://explorer.inkonchain.com/tx/",
  },
  robinhood: {
    chainId: 4663,
    slug: "robinhood",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    defaultRpcUrl: "https://rpc.mainnet.chain.robinhood.com",
    explorerTxUrl: "https://robinhoodchain.blockscout.com/tx/",
  },
  rise: {
    chainId: 4153,
    slug: "rise",
    nativeSymbol: "ETH",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x4200000000000000000000000000000000000006",
    defaultRpcUrl: "https://rpc.risechain.com",
    explorerTxUrl: "https://explorer.risechain.com/tx/",
  },
  arc: {
    chainId: 5042,
    slug: "arc",
    nativeSymbol: "USDC",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0x3600000000000000000000000000000000000000", // Canonical 6-decimal ERC-20 interface for native USDC (no WETH9 deposit/withdraw)
    defaultRpcUrl: "https://rpc.mainnet.arc.io",
    explorerTxUrl: "https://explorer.arc.io/tx/",
  },
  elysium: {
    chainId: 99901,
    slug: "elysium",
    nativeSymbol: "HYPE",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81",
    defaultRpcUrl: "https://rpc.elysium.kinetiq.xyz",
    explorerTxUrl: "https://elysium.kinetiq.xyz/tx/",
  },
  fraxtal: {
    chainId: 252,
    slug: "fraxtal",
    nativeSymbol: "FRAX",
    nativeSentinel: NATIVE_SENTINEL,
    wrappedNative: "0xFc00000000000000000000000000000000000002",
    defaultRpcUrl: "https://rpc.frax.com",
    explorerTxUrl: "https://fraxscan.com/tx/",
  },
};

const CHAIN_ID_MAP: Record<number, string> = {};
for (const [slug, config] of Object.entries(CHAINS)) {
  CHAIN_ID_MAP[config.chainId] = slug;
}

export function resolveChain(input: string): ChainConfig {
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CHAINS, lower)) return CHAINS[lower];

  if (/^\d+$/.test(trimmed)) {
    const chainId = parseInt(trimmed, 10);
    if (Object.prototype.hasOwnProperty.call(CHAIN_ID_MAP, chainId)) {
      return CHAINS[CHAIN_ID_MAP[chainId]];
    }
  }

  const slugs = Object.keys(CHAINS).join(", ");
  throw new Error(`Unsupported chain "${input}". Supported: ${slugs}`);
}

export function getRpcUrl(chain: ChainConfig): string {
  const envKey = `RPC_URL_${chain.slug.toUpperCase()}`;
  return process.env[envKey] || chain.defaultRpcUrl;
}
