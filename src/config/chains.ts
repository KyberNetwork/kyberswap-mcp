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
};

const CHAIN_ID_MAP: Record<number, string> = {};
for (const [slug, config] of Object.entries(CHAINS)) {
  CHAIN_ID_MAP[config.chainId] = slug;
}

export function resolveChain(input: string): ChainConfig {
  const lower = input.toLowerCase();
  if (CHAINS[lower]) return CHAINS[lower];

  const chainId = parseInt(input, 10);
  if (!isNaN(chainId) && CHAIN_ID_MAP[chainId]) {
    return CHAINS[CHAIN_ID_MAP[chainId]];
  }

  const slugs = Object.keys(CHAINS).join(", ");
  throw new Error(`Unsupported chain "${input}". Supported: ${slugs}`);
}

export function getRpcUrl(chain: ChainConfig): string {
  const envKey = `RPC_URL_${chain.slug.toUpperCase()}`;
  return process.env[envKey] || chain.defaultRpcUrl;
}
