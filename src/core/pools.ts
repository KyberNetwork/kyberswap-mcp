import type { ChainConfig } from "../config/chains.js";
import { API_BASES, kyberClient } from "./client.js";
import { isValidAddress } from "../utils/validation.js";

const EXCHANGE_TO_ZAP_DEX: Record<string, string> = {
  uniswapv3: "DEX_UNISWAPV3",
  "uniswap-v4": "DEX_UNISWAP_V4",
  "pancake-v3": "DEX_PANCAKESWAPV3",
  "sushiswap-v3": "DEX_SUSHISWAPV3",
  "aerodrome-cl": "DEX_AERODROMECL",
  "camelot-v3": "DEX_CAMELOTV3",
  "quickswap-v3-uni": "DEX_QUICKSWAPV3UNI",
  "quickswap-v3-algebra": "DEX_QUICKSWAPV3ALGEBRA",
  "metavault-v3": "DEX_METAVAULTV3",
  "thruster-v3": "DEX_THRUSTERV3",
};

const ZAP_DEX_TO_EXCHANGE = Object.fromEntries(
  Object.entries(EXCHANGE_TO_ZAP_DEX).map(([exchange, dex]) => [dex, exchange]),
);
export const POOL_ID_REGEX = /^0x[a-fA-F0-9]{64}$/;

export interface PoolLookupResult {
  address: string;
  exchange?: string;
  dex?: string | null;
  feeTier?: number;
  tokens?: Array<{ symbol?: string; address: string; logoURI?: string }>;
  tvl?: number;
  volume?: number;
  apr?: number;
  lpApr?: number;
  earnFee?: number;
  price?: number;
  tickSpacing?: number;
  chain?: { id?: number; name?: string };
}

export interface ResolvePoolReferenceOptions {
  dex?: string;
  feeTier?: number;
  allowAutoSelect?: boolean;
}

export interface SearchPoolsOptions {
  query: string;
  dex?: string;
  limit?: number;
  sortBy?: "tvl" | "volume" | "apr" | "earnFee";
  orderBy?: "ASC" | "DESC";
}

export interface ResolvedPoolReference {
  pool: PoolLookupResult;
  candidates: PoolLookupResult[];
  warnings: string[];
  matchedBy: "address" | "search";
  wasAutoSelected: boolean;
}

export function getSortableMetric(value?: number): number {
  return Number.isFinite(value) ? value! : -1;
}

function comparePoolsByTvlThenApr(a: PoolLookupResult, b: PoolLookupResult): number {
  const tvlDiff = getSortableMetric(b.tvl) - getSortableMetric(a.tvl);
  if (tvlDiff !== 0) {
    return tvlDiff;
  }

  const aprDiff = getSortableMetric(b.apr) - getSortableMetric(a.apr);
  if (aprDiff !== 0) {
    return aprDiff;
  }

  return getSortableMetric(b.volume) - getSortableMetric(a.volume);
}

function formatCompactUsd(value?: number): string {
  if (!Number.isFinite(value)) {
    return "TVL unavailable";
  }

  const absolute = Math.abs(value!);
  if (absolute >= 1_000_000_000) {
    return `$${(value! / 1_000_000_000).toFixed(2)}B TVL`;
  }
  if (absolute >= 1_000_000) {
    return `$${(value! / 1_000_000).toFixed(2)}M TVL`;
  }
  if (absolute >= 1_000) {
    return `$${(value! / 1_000).toFixed(2)}K TVL`;
  }
  return `$${value!.toFixed(2)} TVL`;
}

function formatPoolTokenPair(pool: PoolLookupResult): string {
  if (!pool.tokens || pool.tokens.length < 2) {
    return "unknown pair";
  }

  return `${pool.tokens[0].symbol || pool.tokens[0].address}/${pool.tokens[1].symbol || pool.tokens[1].address}`;
}

function normalizePoolResult(pool: any): PoolLookupResult {
  return {
    address: pool.address,
    exchange: pool.exchange,
    dex: toZapDex(pool.exchange),
    feeTier: pool.feeTier,
    tokens: pool.tokens,
    tvl: pool.tvl,
    volume: pool.volume,
    apr: pool.apr,
    lpApr: pool.lpApr,
    earnFee: pool.earnFee,
    price: pool.price,
    tickSpacing: pool.tickSpacing,
    chain: pool.chain,
  };
}

export function toZapDex(exchange?: string | null): string | null {
  if (!exchange) return null;
  const normalized = exchange.trim().toLowerCase();
  return EXCHANGE_TO_ZAP_DEX[normalized] ||
    `DEX_${normalized.toUpperCase().replace(/-/g, "_")}`;
}

export function normalizeZapDex(dex?: string | null): string | undefined {
  if (!dex) return undefined;
  const trimmed = dex.trim();
  if (!trimmed) return undefined;
  if (trimmed.toUpperCase().startsWith("DEX_")) {
    return trimmed.toUpperCase();
  }
  return toZapDex(trimmed) || undefined;
}

export function toPoolSearchProtocol(dexOrExchange?: string | null): string | undefined {
  if (!dexOrExchange) return undefined;
  const trimmed = dexOrExchange.trim();
  if (!trimmed) return undefined;

  const normalizedDex = normalizeZapDex(trimmed);
  if (normalizedDex) {
    return ZAP_DEX_TO_EXCHANGE[normalizedDex];
  }

  return trimmed.toLowerCase();
}

export function isPoolAddressOrId(input: string): boolean {
  const trimmed = input.trim();
  return isValidAddress(trimmed) || POOL_ID_REGEX.test(trimmed);
}

export function normalizeFeeTierToBps(value?: number | null): number | null {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return null;
  }

  if (value >= 20) {
    return Math.round(value);
  }

  return Math.round(value * 10000);
}

function feeTierMatches(actual?: number, expected?: number): boolean {
  if (expected === undefined) return true;

  const actualBps = normalizeFeeTierToBps(actual);
  const expectedBps = normalizeFeeTierToBps(expected);
  return actualBps !== null && expectedBps !== null && actualBps === expectedBps;
}

function extractPairHint(query: string): string[] | null {
  const trimmed = query.trim();
  if (!trimmed) return null;

  if (trimmed.includes("/")) {
    const parts = trimmed.split("/").map((part) => part.trim()).filter(Boolean);
    if (parts.length === 2) return parts;
  }

  const parts = trimmed.split(/\s+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2) return parts;

  return null;
}

function poolMatchesPairHint(pool: PoolLookupResult, pairHint: string[] | null): boolean {
  if (!pairHint || !pool.tokens || pool.tokens.length < 2) {
    return true;
  }

  const normalizedPoolTokens = pool.tokens
    .slice(0, 2)
    .flatMap((token) => [
      token.address.toLowerCase(),
      token.symbol?.toLowerCase(),
    ])
    .filter((value): value is string => Boolean(value));
  const normalizedHint = pairHint.map((part) => part.toLowerCase());

  return normalizedHint.every((part) => normalizedPoolTokens.includes(part));
}

export async function searchPools(
  chain: ChainConfig,
  options: SearchPoolsOptions,
): Promise<PoolLookupResult[]> {
  const queryParams: Record<string, string> = {
    chainIds: chain.chainId.toString(),
    page: "1",
    limit: (options.limit || 10).toString(),
    interval: "24h",
    sortBy: options.sortBy || "tvl",
    orderBy: options.orderBy || "DESC",
    q: options.query,
  };

  const protocol = toPoolSearchProtocol(options.dex);
  if (protocol) {
    queryParams.protocol = protocol;
  }

  const response = await kyberClient.get<any>(
    API_BASES.earnService,
    "/api/v1/explorer/pools",
    queryParams,
  );

  const pools = response.data?.pools || response.data || [];
  if (!Array.isArray(pools)) {
    return pools ? [normalizePoolResult(pools)] : [];
  }

  return pools.map(normalizePoolResult).filter((pool) => Boolean(pool.address));
}

export async function suggestPoolsForQuery(
  chain: ChainConfig,
  query: string,
  options: {
    dex?: string;
    feeTier?: number;
    limit?: number;
  } = {},
): Promise<PoolLookupResult[]> {
  const pairHint = extractPairHint(query);
  const rawCandidates = await searchPools(chain, {
    query,
    dex: options.dex,
    limit: Math.max((options.limit || 5) * 3, 10),
    sortBy: "tvl",
    orderBy: "DESC",
  });

  return rawCandidates
    .filter((pool) => poolMatchesPairHint(pool, pairHint))
    .filter((pool) => feeTierMatches(pool.feeTier, options.feeTier))
    .sort(comparePoolsByTvlThenApr)
    .slice(0, options.limit || 5);
}

export function formatPoolSuggestions(
  pools: PoolLookupResult[],
  options: {
    chainSlug: string;
    originalInput: string;
  },
): string {
  if (pools.length === 0) {
    return [
      "Info: pool selection is required before building a zap.",
      `No indexed pools matched "${options.originalInput}" on ${options.chainSlug}.`,
      "No zap route was built.",
      "Please provide the exact pool address or pool ID.",
      "For easier zaps, include pool, tokenIn, amountIn, optional dex/feeTier, and one range mode: fullRange=true, tickLower/tickUpper, or priceLower/priceUpper.",
      "If you use priceLower/priceUpper and the quote direction is not obvious, also include priceBaseToken and priceQuoteToken.",
      "Next step: wait for the user to choose or provide an exact pool address or pool ID. Do not auto-select from suggestions.",
    ].join("\n");
  }

  const lines = pools.map((pool, index) => {
    const apr = pool.apr !== undefined ? `${pool.apr.toFixed(2)}% APR` : "APR unavailable";
    const feeTier = pool.feeTier !== undefined ? `fee ${pool.feeTier}%` : "fee unknown";
    const tvl = formatCompactUsd(pool.tvl);
    return `${index + 1}. ${formatPoolTokenPair(pool)} on ${pool.exchange || pool.dex || "unknown DEX"} (${tvl}, ${apr}, ${feeTier}) -> ${pool.address}`;
  });

  return [
    "Info: pool selection is required before building a zap.",
    `Please provide the exact pool address or pool ID for "${options.originalInput}" on ${options.chainSlug}.`,
    "No zap route was built.",
    "For easier zaps, include pool, tokenIn, amountIn, optional dex/feeTier, and one range mode: fullRange=true, tickLower/tickUpper, or priceLower/priceUpper.",
    "If you use priceLower/priceUpper and the quote direction is not obvious, also include priceBaseToken and priceQuoteToken.",
    "Suggested pools ranked by TVL first, then APR:",
    ...lines,
    "Next step: wait for the user to choose one suggested pool or provide another exact pool address or pool ID. Do not auto-select from the suggestions.",
  ].join("\n");
}

export async function lookupPoolByAddress(
  chain: ChainConfig,
  poolAddress: string,
): Promise<PoolLookupResult | null> {
  const pools = await searchPools(chain, {
    query: poolAddress,
    limit: 10,
  });
  const normalizedInput = poolAddress.trim().toLowerCase();

  return pools.find((pool) => pool.address.toLowerCase() === normalizedInput) || null;
}

export async function resolvePoolReference(
  chain: ChainConfig,
  poolInput: string,
  options: ResolvePoolReferenceOptions = {},
): Promise<ResolvedPoolReference> {
  const trimmed = poolInput.trim();
  if (!trimmed) {
    throw new Error("Pool is required.");
  }

  const warnings: string[] = [];

  if (isPoolAddressOrId(trimmed)) {
    const indexedPool = await lookupPoolByAddress(chain, trimmed);
    if (indexedPool) {
      const normalizedDex = normalizeZapDex(options.dex);
      if (normalizedDex && indexedPool.dex && normalizedDex !== indexedPool.dex) {
        throw new Error(
          `Pool ${indexedPool.address} is indexed as ${indexedPool.dex}, not ${normalizedDex}. ` +
          "Please verify the DEX or remove the dex override."
        );
      }

      return {
        pool: indexedPool,
        candidates: [indexedPool],
        warnings,
        matchedBy: "address",
        wasAutoSelected: false,
      };
    }

    const normalizedDex = normalizeZapDex(options.dex);
    if (!normalizedDex) {
      throw new Error(
        `Pool ${trimmed} was not found in KyberSwap pool indexing. ` +
        "Please provide the dex parameter explicitly or use a pool that is indexed."
      );
    }

    warnings.push(
      `Pool ${trimmed} was not found in KyberSwap pool indexing, so metadata checks are limited. ` +
      `Proceeding with the provided dex ${normalizedDex}.`
    );

    return {
      pool: {
        address: trimmed,
        dex: normalizedDex,
        exchange: toPoolSearchProtocol(normalizedDex),
      },
      candidates: [],
      warnings,
      matchedBy: "address",
      wasAutoSelected: false,
    };
  }

  const pairHint = extractPairHint(trimmed);
  const rawCandidates = await searchPools(chain, {
    query: trimmed,
    dex: options.dex,
    limit: 10,
  });
  const filteredCandidates = rawCandidates
    .filter((pool) => poolMatchesPairHint(pool, pairHint))
    .filter((pool) => feeTierMatches(pool.feeTier, options.feeTier));

  if (filteredCandidates.length === 0) {
    const dexHint = options.dex ? ` on ${normalizeZapDex(options.dex) || options.dex}` : "";
    const feeHint = options.feeTier !== undefined ? ` with fee tier ${options.feeTier}` : "";
    throw new Error(
      `No indexed pools matched "${trimmed}" on ${chain.slug}${dexHint}${feeHint}. ` +
      "Try providing the exact pool address, adding dex/feeTier, or using get-pool-info first."
    );
  }

  if (filteredCandidates.length > 1 && options.allowAutoSelect === false) {
    throw new Error(
      `Pool query "${trimmed}" matched ${filteredCandidates.length} pools on ${chain.slug}. ` +
      "For zap-fast, please specify the exact pool address or narrow it with dex and feeTier."
    );
  }

  const pool = filteredCandidates[0];
  if (filteredCandidates.length > 1) {
    const feeLabel = pool.feeTier !== undefined ? ` fee ${pool.feeTier}%` : "";
    warnings.push(
      `Resolved pool query "${trimmed}" to ${pool.address} (${pool.exchange || pool.dex || "unknown DEX"}${feeLabel}) ` +
      `by highest TVL among ${filteredCandidates.length} matches.`
    );
  }

  return {
    pool,
    candidates: filteredCandidates,
    warnings,
    matchedBy: "search",
    wasAutoSelected: filteredCandidates.length > 1,
  };
}
