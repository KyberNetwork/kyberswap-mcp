import type { ChainConfig } from "../config/chains.js";
import {
  PANCAKE_INFINITY_CL_POSITION_MANAGERS,
  ZAP_ROUTER,
  ZAP_V4_POSITION_MANAGERS,
} from "../config/contracts.js";
import type { BuildZapResponse, NormalizedBuildZapResponse } from "../interfaces/zap.js";
import { getZapRoute, buildZap, getZapOutRoute, buildZapOut } from "../api/zap.js";
import {
  discoverPancakeInfinityClPositionManager,
  discoverUniswapV4PositionManager,
} from "./contract-discovery.js";
import {
  normalizeFeeTierToBps,
  normalizeZapDex,
  POOL_ID_REGEX,
  resolvePoolReference,
  type PoolLookupResult,
} from "./pools.js";
import { getPublicClient } from "./wallet.js";
import { normalizeDecimalAmount, toWei } from "../utils/format.js";
import { getDefaultSlippage, isNonStableOnChain } from "../utils/slippage.js";
import { resolveToken, type TokenInfo } from "./tokens.js";

export const ZAP_SUPPORTED_CHAINS = new Set([
  "ethereum",
  "bsc",
  "arbitrum",
  "polygon",
  "optimism",
  "base",
  "avalanche",
  "linea",
  "sonic",
  "berachain",
  "ronin",
  "monad",
  "robinhood",
]);
const MAX_V3_TICK = 887272;
const UNISWAP_V4_POSITION_MANAGER_ABI = [
  {
    name: "poolKeys",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes25" }],
    outputs: [
      { name: "currency0", type: "address" },
      { name: "currency1", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "tickSpacing", type: "int24" },
      { name: "hooks", type: "address" },
    ],
  },
] as const;
const PANCAKE_INFINITY_CL_POSITION_MANAGER_ABI = [
  {
    name: "poolKeys",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "poolId", type: "bytes25" }],
    outputs: [
      { name: "currency0", type: "address" },
      { name: "currency1", type: "address" },
      { name: "hooks", type: "address" },
      { name: "poolManager", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "parameters", type: "bytes32" },
    ],
  },
] as const;

export interface ResolveZapRangeInput {
  tickLower?: number;
  tickUpper?: number;
  fullRange?: boolean;
  priceLower?: string;
  priceUpper?: string;
  priceBaseToken?: string;
  priceQuoteToken?: string;
  positionId?: string;
}

export interface ResolvedZapRange {
  tickLower?: number;
  tickUpper?: number;
  tickSpacing?: number;
  source: "manual" | "fullRange" | "priceRange" | "positionId";
  warnings: string[];
  priceRange?: {
    lower: string;
    upper: string;
    baseToken: string;
    quoteToken: string;
  };
}

export function assertZapSupported(chain: ChainConfig): void {
  if (!ZAP_SUPPORTED_CHAINS.has(chain.slug)) {
    throw new Error(
      `Zap is not supported on ${chain.slug}. Supported chains: ${Array.from(ZAP_SUPPORTED_CHAINS).join(", ")}.`
    );
  }
}

function isUniswapV4Dex(dex?: string | null): boolean {
  return dex === "DEX_UNISWAP_V4";
}

function isPancakeInfinityClDex(dex?: string | null): boolean {
  return dex?.startsWith("DEX_PANCAKE_INFINITY_CL") === true;
}

async function resolveConfiguredOrDiscoveredV4PositionManager(
  chain: ChainConfig,
): Promise<string | null> {
  return ZAP_V4_POSITION_MANAGERS[chain.slug] ||
    await discoverUniswapV4PositionManager(chain);
}

async function resolveConfiguredOrDiscoveredPancakeInfinityClPositionManager(
  chain: ChainConfig,
): Promise<string | null> {
  return PANCAKE_INFINITY_CL_POSITION_MANAGERS[chain.slug] ||
    await discoverPancakeInfinityClPositionManager(chain);
}

export async function validateZapRouter(
  chain: ChainConfig,
  routerAddress: string,
  context: { pool?: PoolLookupResult; dex?: string } = {},
): Promise<void> {
  const normalized = routerAddress.toLowerCase();
  const pool = context.pool;
  const dex = pool?.dex || context.dex;
  const expectsUniswapV4 = Boolean(pool && isUniswapV4Pool(pool)) || isUniswapV4Dex(dex);
  const expectsPancakeInfinity = Boolean(pool && isPancakeInfinityClPool(pool)) || isPancakeInfinityClDex(dex);

  if (normalized === ZAP_ROUTER.toLowerCase()) {
    return;
  }

  if (expectsUniswapV4) {
    const v4Router = await resolveConfiguredOrDiscoveredV4PositionManager(chain);
    if (v4Router && normalized === v4Router.toLowerCase()) {
      return;
    }
  }

  if (expectsPancakeInfinity) {
    const pancakeRouter = await resolveConfiguredOrDiscoveredPancakeInfinityClPositionManager(chain);
    if (pancakeRouter && normalized === pancakeRouter.toLowerCase()) {
      return;
    }
  }

  if (!dex) {
    const [v4Router, pancakeRouter] = await Promise.all([
      resolveConfiguredOrDiscoveredV4PositionManager(chain),
      resolveConfiguredOrDiscoveredPancakeInfinityClPositionManager(chain),
    ]);

    if (v4Router && normalized === v4Router.toLowerCase()) {
      return;
    }
    if (pancakeRouter && normalized === pancakeRouter.toLowerCase()) {
      return;
    }
  }

  throw new Error(
    `Unexpected zap router ${routerAddress} returned for ${chain.slug}. ` +
    "Static config and dynamic discovery from official DEX deployment metadata did not match this router."
  );
}

function isUniswapV4Pool(pool: PoolLookupResult): boolean {
  return pool.dex === "DEX_UNISWAP_V4" || pool.exchange?.toLowerCase() === "uniswap-v4";
}

function isPancakeInfinityClPool(pool: PoolLookupResult): boolean {
  return (
    pool.dex?.startsWith("DEX_PANCAKE_INFINITY_CL") === true ||
    pool.exchange?.toLowerCase().startsWith("pancake-infinity-cl") === true
  );
}

async function getPoolKeyPositionManager(chain: ChainConfig, pool: PoolLookupResult): Promise<string | null> {
  if (isUniswapV4Pool(pool)) {
    return resolveConfiguredOrDiscoveredV4PositionManager(chain);
  }
  if (isPancakeInfinityClPool(pool)) {
    return resolveConfiguredOrDiscoveredPancakeInfinityClPositionManager(chain);
  }
  return null;
}

export async function resolveZapPositionManagerAddress(
  chain: ChainConfig,
  pool: PoolLookupResult,
): Promise<string | null> {
  return getPoolKeyPositionManager(chain, pool);
}

function usesPoolKeyTickSpacing(pool: PoolLookupResult): boolean {
  return isUniswapV4Pool(pool) || isPancakeInfinityClPool(pool);
}

function decodePancakeInfinityTickSpacing(parameters: `0x${string}`): number {
  const tickSpacingBits = (BigInt(parameters) >> 16n) & ((1n << 24n) - 1n);
  return Number(tickSpacingBits);
}

async function getPoolKeyTickSpacing(
  chain: ChainConfig,
  pool: PoolLookupResult,
): Promise<number> {
  const positionManager = await getPoolKeyPositionManager(chain, pool);
  if (!positionManager) {
    throw new Error(
      `poolKeys(bytes25) tick spacing lookup is not configured for ${pool.dex || pool.exchange || "this pool type"} on ${chain.slug}, ` +
      "and dynamic discovery from official DEX deployment metadata did not return a position manager."
    );
  }

  const poolId = pool.address;
  if (!POOL_ID_REGEX.test(poolId)) {
    throw new Error(
      `Pool ${poolId} is not a valid 32-byte pool ID for poolKeys(bytes25) lookup. ` +
      "Please provide explicit ticks for this zap."
    );
  }

  const publicClient = getPublicClient(chain);
  const poolIdBytes25 = `0x${poolId.slice(2, 52)}` as `0x${string}`;
  if (isPancakeInfinityClPool(pool)) {
    const [, , , , , parameters] = await publicClient.readContract({
      address: positionManager as `0x${string}`,
      abi: PANCAKE_INFINITY_CL_POSITION_MANAGER_ABI,
      functionName: "poolKeys",
      args: [poolIdBytes25],
    }) as readonly [`0x${string}`, `0x${string}`, `0x${string}`, `0x${string}`, number, `0x${string}`];

    const tickSpacing = decodePancakeInfinityTickSpacing(parameters);
    if (!tickSpacing) {
      throw new Error(`Decoded tick spacing was zero for Pancake Infinity CL pool ${pool.address}.`);
    }
    return tickSpacing;
  }

  const [, , , tickSpacing] = await publicClient.readContract({
    address: positionManager as `0x${string}`,
    abi: UNISWAP_V4_POSITION_MANAGER_ABI,
    functionName: "poolKeys",
    args: [poolIdBytes25],
  }) as readonly [`0x${string}`, `0x${string}`, number, number, `0x${string}`];

  return tickSpacing;
}

export async function getPoolTickSpacing(
  chain: ChainConfig,
  pool: PoolLookupResult,
): Promise<number> {
  if (pool.tickSpacing) {
    return pool.tickSpacing;
  }

  if (usesPoolKeyTickSpacing(pool)) {
    return getPoolKeyTickSpacing(chain, pool);
  }

  const mapped = getMappedTickSpacingFromFeeTier(pool.feeTier);
  if (mapped) {
    return mapped;
  }

  throw new Error(
    `Could not determine tick spacing for pool ${pool.address}. ` +
    "Please provide explicit tickLower and tickUpper."
  );
}

function getMappedTickSpacingFromFeeTier(feeTier?: number): number | null {
  switch (normalizeFeeTierToBps(feeTier)) {
    case 100:
      return 1;
    case 500:
      return 10;
    case 3000:
      return 60;
    case 10000:
      return 200;
    default:
      return null;
  }
}

function floorToSpacing(value: number, spacing: number): number {
  return Math.floor(value / spacing) * spacing;
}

function ceilToSpacing(value: number, spacing: number): number {
  return Math.ceil(value / spacing) * spacing;
}

async function getPoolTokenMetadata(
  chain: ChainConfig,
  pool: PoolLookupResult,
): Promise<[TokenInfo, TokenInfo]> {
  if (!pool.tokens || pool.tokens.length < 2) {
    throw new Error(
      `Pool ${pool.address} is missing token metadata in KyberSwap indexing. ` +
      "Price-range zaps require an indexed pool."
    );
  }

  const [token0, token1] = await Promise.all([
    resolveToken(pool.tokens[0].address, chain),
    resolveToken(pool.tokens[1].address, chain),
  ]);

  return [token0, token1];
}

const STABLE_LIKE_SYMBOLS = new Set([
  "USDC",
  "USDCE",
  "USDT",
  "USDTE",
  "USDT0",
  "USDBC",
  "USDB",
  "BUSD",
  "DAI",
  "FDUSD",
  "TUSD",
  "USDE",
  "USDS",
  "USDD",
  "LUSD",
  "SUSD",
  "FRAX",
  "FRXUSD",
  "PYUSD",
  "GHO",
  "CRVUSD",
  "USDG",
]);

function normalizeTokenSymbolForHeuristics(symbol: string): string {
  return symbol.toUpperCase().replace(/₮/g, "T").replace(/[^A-Z0-9]/g, "");
}

export function isStableLikeToken(token: TokenInfo, chain: ChainConfig): boolean {
  return !isNonStableOnChain(token.symbol, chain.slug) &&
    STABLE_LIKE_SYMBOLS.has(normalizeTokenSymbolForHeuristics(token.symbol));
}

async function resolvePriceQuoteTokens(
  chain: ChainConfig,
  tokens: [TokenInfo, TokenInfo],
  input: ResolveZapRangeInput,
  warnings: string[],
): Promise<{ baseToken: TokenInfo; quoteToken: TokenInfo }> {
  const [token0, token1] = tokens;

  if (input.priceBaseToken && input.priceQuoteToken) {
    const baseToken = await matchPoolTokenReference(chain, tokens, input.priceBaseToken, "priceBaseToken");
    const quoteToken = await matchPoolTokenReference(chain, tokens, input.priceQuoteToken, "priceQuoteToken");
    return { baseToken, quoteToken };
  }

  if (input.priceBaseToken) {
    const baseToken = await matchPoolTokenReference(chain, tokens, input.priceBaseToken, "priceBaseToken");
    const quoteToken = baseToken.address.toLowerCase() === token0.address.toLowerCase() ? token1 : token0;
    warnings.push(`Inferred priceQuoteToken as ${quoteToken.symbol} from the other pool token.`);
    return { baseToken, quoteToken };
  }

  if (input.priceQuoteToken) {
    const quoteToken = await matchPoolTokenReference(chain, tokens, input.priceQuoteToken, "priceQuoteToken");
    const baseToken = quoteToken.address.toLowerCase() === token0.address.toLowerCase() ? token1 : token0;
    warnings.push(`Inferred priceBaseToken as ${baseToken.symbol} from the other pool token.`);
    return { baseToken, quoteToken };
  }

  const stableLikeTokens = tokens.filter((token) => isStableLikeToken(token, chain));
  if (stableLikeTokens.length === 1) {
    const quoteToken = stableLikeTokens[0];
    const baseToken = quoteToken.address.toLowerCase() === token0.address.toLowerCase() ? token1 : token0;
    warnings.push(
      `Inferred the price direction as ${quoteToken.symbol} per ${baseToken.symbol} because ${quoteToken.symbol} looks like the stable quote asset in this pool.`
    );
    return { baseToken, quoteToken };
  }

  throw new Error(
    `Could not infer the price direction for pool ${token0.symbol}/${token1.symbol}. ` +
    `Please provide priceBaseToken and priceQuoteToken, for example ${token1.symbol} per ${token0.symbol} or ${token0.symbol} per ${token1.symbol}.`
  );
}

async function matchPoolTokenReference(
  chain: ChainConfig,
  tokens: [TokenInfo, TokenInfo],
  reference: string,
  fieldName: string,
): Promise<TokenInfo> {
  const normalized = reference.trim().toLowerCase();
  const directMatch = tokens.find((token) =>
    token.address.toLowerCase() === normalized || token.symbol.toLowerCase() === normalized,
  );

  if (directMatch) {
    return directMatch;
  }

  try {
    const resolvedReference = await resolveToken(reference, chain);
    const resolvedMatch = tokens.find((token) => {
      const tokenAddress = token.address.toLowerCase();
      const resolvedAddress = resolvedReference.address.toLowerCase();

      return tokenAddress === resolvedAddress || (
        resolvedAddress === chain.nativeSentinel.toLowerCase() &&
        tokenAddress === chain.wrappedNative.toLowerCase()
      );
    });

    if (resolvedMatch) {
      return resolvedMatch;
    }
  } catch {
    // Fall through to the final error for cleaner messaging.
  }

  throw new Error(
    `${fieldName} "${reference}" does not match pool tokens ${tokens[0].symbol}/${tokens[1].symbol}.`
  );
}

function getTickFromQuotedPrice(
  price: string,
  token0: TokenInfo,
  token1: TokenInfo,
  baseToken: TokenInfo,
  quoteToken: TokenInfo,
): number {
  const normalizedPrice = Number.parseFloat(normalizeDecimalAmount(price));
  if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
    throw new Error(`Invalid price ${price}. Price bounds must be positive numbers.`);
  }

  let rawRatio: number;
  if (
    baseToken.address.toLowerCase() === token0.address.toLowerCase() &&
    quoteToken.address.toLowerCase() === token1.address.toLowerCase()
  ) {
    rawRatio = normalizedPrice * (10 ** (token1.decimals - token0.decimals));
  } else if (
    baseToken.address.toLowerCase() === token1.address.toLowerCase() &&
    quoteToken.address.toLowerCase() === token0.address.toLowerCase()
  ) {
    rawRatio = (1 / normalizedPrice) * (10 ** (token1.decimals - token0.decimals));
  } else {
    throw new Error(
      `Price tokens ${baseToken.symbol}/${quoteToken.symbol} do not match pool tokens ${token0.symbol}/${token1.symbol}.`
    );
  }

  if (!Number.isFinite(rawRatio) || rawRatio <= 0) {
    throw new Error(`Could not convert price ${price} into a valid pool ratio.`);
  }

  return Math.log(rawRatio) / Math.log(1.0001);
}

export async function resolveZapRange(
  chain: ChainConfig,
  pool: PoolLookupResult,
  input: ResolveZapRangeInput,
): Promise<ResolvedZapRange> {
  const warnings: string[] = [];
  const hasManualTicks = input.tickLower !== undefined || input.tickUpper !== undefined;
  const hasPriceRange = input.priceLower !== undefined || input.priceUpper !== undefined;
  const hasFullRange = input.fullRange === true;
  const modeCount = [hasManualTicks, hasPriceRange, hasFullRange].filter(Boolean).length;

  if (modeCount > 1) {
    throw new Error(
      "Provide exactly one range mode: tickLower/tickUpper, fullRange=true, or priceLower/priceUpper."
    );
  }

  if (hasManualTicks) {
    if (input.tickLower === undefined || input.tickUpper === undefined) {
      throw new Error("Both tickLower and tickUpper are required when specifying ticks manually.");
    }
    if (!Number.isInteger(input.tickLower) || !Number.isInteger(input.tickUpper)) {
      throw new Error("tickLower and tickUpper must be integers.");
    }
    if (input.tickLower >= input.tickUpper) {
      throw new Error("tickLower must be less than tickUpper.");
    }

    let tickSpacing: number | undefined;
    try {
      tickSpacing = await getPoolTickSpacing(chain, pool);
    } catch (error) {
      warnings.push(
        error instanceof Error
          ? `Tick-spacing validation skipped: ${error.message}`
          : "Tick-spacing validation skipped because the pool metadata was incomplete."
      );
    }

    if (
      tickSpacing !== undefined &&
      (input.tickLower % tickSpacing !== 0 || input.tickUpper % tickSpacing !== 0)
    ) {
      throw new Error(
        `Ticks must be multiples of the pool tick spacing (${tickSpacing}). ` +
        `Received ${input.tickLower} and ${input.tickUpper}.`
      );
    }

    return {
      tickLower: input.tickLower,
      tickUpper: input.tickUpper,
      tickSpacing,
      source: "manual",
      warnings,
    };
  }

  if (hasFullRange) {
    const tickSpacing = await getPoolTickSpacing(chain, pool);
    const maxTick = floorToSpacing(MAX_V3_TICK, tickSpacing);

    return {
      tickLower: -maxTick,
      tickUpper: maxTick,
      tickSpacing,
      source: "fullRange",
      warnings,
    };
  }

  if (hasPriceRange) {
    if (!input.priceLower || !input.priceUpper) {
      throw new Error("Both priceLower and priceUpper are required when using a price range.");
    }

    const tickSpacing = await getPoolTickSpacing(chain, pool);
    const tokens = await getPoolTokenMetadata(chain, pool);
    const [token0, token1] = tokens;
    const { baseToken, quoteToken } = await resolvePriceQuoteTokens(chain, tokens, input, warnings);
    const rawTickA = getTickFromQuotedPrice(input.priceLower, token0, token1, baseToken, quoteToken);
    const rawTickB = getTickFromQuotedPrice(input.priceUpper, token0, token1, baseToken, quoteToken);
    const minRawTick = Math.min(rawTickA, rawTickB);
    const maxRawTick = Math.max(rawTickA, rawTickB);
    let tickLower = floorToSpacing(minRawTick, tickSpacing);
    let tickUpper = ceilToSpacing(maxRawTick, tickSpacing);

    if (tickLower === tickUpper) {
      tickUpper += tickSpacing;
      warnings.push(
        `Requested price range was narrower than one tick step, so tickUpper was widened by one spacing (${tickSpacing}).`
      );
    }

    return {
      tickLower,
      tickUpper,
      tickSpacing,
      source: "priceRange",
      warnings,
      priceRange: {
        lower: normalizeDecimalAmount(input.priceLower),
        upper: normalizeDecimalAmount(input.priceUpper),
        baseToken: baseToken.symbol,
        quoteToken: quoteToken.symbol,
      },
    };
  }

  if (input.positionId) {
    return {
      source: "positionId",
      warnings,
    };
  }

  throw new Error(
    "New zaps require a range. Provide tickLower/tickUpper, fullRange=true, priceLower/priceUpper, or an existing positionId."
  );
}

// ── Zap Transaction Normalization ────────────────────────────────────────────

export function normalizeBuiltZapTransaction(
  response: BuildZapResponse,
): NormalizedBuildZapResponse {
  const payload = response.data;
  const callData = payload.callData || payload.data;
  if (!callData) {
    throw new Error(
      "Zap build response did not include transaction calldata. " +
      "Expected callData (current API) or data (legacy API)."
    );
  }

  return {
    routerAddress: payload.routerAddress,
    data: callData,
    value: payload.value ?? payload.transactionValue ?? "0",
    gas: payload.gas,
    gasUsd: payload.gasUsd,
    approvalTarget: payload.routerAddress,
    tokenTarget: payload.tokenTarget,
  };
}

// ── Shared Zap Preparation ───────────────────────────────────────────────────

export interface ZapContextParams {
  tokenIn: string;
  amountIn: string;
  pool: string;
  dex?: string;
  feeTier?: number;
  tickLower?: number;
  tickUpper?: number;
  fullRange?: boolean;
  priceLower?: string;
  priceUpper?: string;
  priceBaseToken?: string;
  priceQuoteToken?: string;
  positionId?: string;
  slippage?: number;
}

export interface ResolvedZapContext {
  tokenIn: TokenInfo;
  amountInWei: string;
  poolInfo: PoolLookupResult;
  poolMatchedBy: "address" | "search";
  dex: string;
  range: ResolvedZapRange;
  slippage: number;
  warnings: string[];
}

export interface ZapOutContextParams {
  pool: string;
  tokenOut: string;
  positionId: string;
  dex?: string;
  feeTier?: number;
  liquidityOut?: string;
  slippage?: number;
  burnNft?: boolean;
}

export interface ResolvedZapOutContext {
  tokenOut: TokenInfo;
  poolInfo: PoolLookupResult;
  poolMatchedBy: "address" | "search";
  dex: string;
  positionId: string;
  liquidityOut?: string;
  burnNft?: boolean;
  slippage: number;
  warnings: string[];
}

function normalizeLiquidityOut(value?: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      "liquidityOut must be a non-negative integer string in raw liquidity units. " +
      "Omit it or use 0 to withdraw the full position."
    );
  }

  return trimmed;
}

export async function resolveZapContext(
  chain: ChainConfig,
  params: ZapContextParams,
): Promise<ResolvedZapContext> {
  const tokenIn = await resolveToken(params.tokenIn, chain);
  const amountInWei = toWei(params.amountIn, tokenIn.decimals);

  const poolResolution = await resolvePoolReference(chain, params.pool, {
    dex: params.dex,
    feeTier: params.feeTier,
    allowAutoSelect: false,
  });
  const poolInfo = poolResolution.pool;
  const warnings: string[] = [...poolResolution.warnings];

  const dex = normalizeZapDex(params.dex) || poolInfo.dex;
  if (!dex) {
    throw new Error(
      "Could not determine the pool DEX automatically. Please provide the dex parameter explicitly."
    );
  }

  const range = await resolveZapRange(chain, poolInfo, {
    tickLower: params.tickLower,
    tickUpper: params.tickUpper,
    fullRange: params.fullRange,
    priceLower: params.priceLower,
    priceUpper: params.priceUpper,
    priceBaseToken: params.priceBaseToken,
    priceQuoteToken: params.priceQuoteToken,
    positionId: params.positionId,
  });
  warnings.push(...range.warnings);

  const slippage = params.slippage || (
    poolInfo.tokens?.[0]?.symbol && poolInfo.tokens?.[1]?.symbol
      ? getDefaultSlippage(poolInfo.tokens[0].symbol, poolInfo.tokens[1].symbol, chain.slug)
      : getDefaultSlippage(tokenIn.symbol, "USDC", chain.slug)
  );

  return {
    tokenIn,
    amountInWei,
    poolInfo,
    poolMatchedBy: poolResolution.matchedBy,
    dex,
    range,
    slippage,
    warnings,
  };
}

export interface BuiltZapRoute {
  txData: NormalizedBuildZapResponse;
  warnings: string[];
}

export async function resolveZapOutContext(
  chain: ChainConfig,
  params: ZapOutContextParams,
): Promise<ResolvedZapOutContext> {
  const tokenOut = await resolveToken(params.tokenOut, chain);

  const poolResolution = await resolvePoolReference(chain, params.pool, {
    dex: params.dex,
    feeTier: params.feeTier,
    allowAutoSelect: false,
  });
  const poolInfo = poolResolution.pool;
  const warnings: string[] = [...poolResolution.warnings];

  const dex = normalizeZapDex(params.dex) || poolInfo.dex;
  if (!dex) {
    throw new Error(
      "Could not determine the pool DEX automatically. Please provide the dex parameter explicitly."
    );
  }

  const liquidityOut = normalizeLiquidityOut(params.liquidityOut);
  const slippage = params.slippage || (
    poolInfo.tokens?.[0]?.symbol && poolInfo.tokens?.[1]?.symbol
      ? getDefaultSlippage(poolInfo.tokens[0].symbol, poolInfo.tokens[1].symbol, chain.slug)
      : getDefaultSlippage(tokenOut.symbol, "USDC", chain.slug)
  );

  return {
    tokenOut,
    poolInfo,
    poolMatchedBy: poolResolution.matchedBy,
    dex,
    positionId: params.positionId,
    liquidityOut,
    burnNft: params.burnNft,
    slippage,
    warnings,
  };
}

export async function buildZapRoute(
  chain: ChainConfig,
  ctx: ResolvedZapContext,
  sender: string,
  positionId?: string,
): Promise<BuiltZapRoute> {
  const warnings: string[] = [];

  const routeRes = await getZapRoute(chain.slug, {
    tokenIn: ctx.tokenIn.address,
    amountIn: ctx.amountInWei,
    pool: ctx.poolInfo.address,
    tickLower: ctx.range.tickLower?.toString(),
    tickUpper: ctx.range.tickUpper?.toString(),
    positionId,
    dex: ctx.dex,
    slippage: ctx.slippage.toString(),
    sender,
  });

  const route = routeRes.data.route;
  await validateZapRouter(chain, routeRes.data.routerAddress, { pool: ctx.poolInfo, dex: ctx.dex });

  const buildRes = await buildZap(chain.slug, {
    route,
    sender,
    deadline: Math.floor(Date.now() / 1000) + 1200,
  });
  const txData = normalizeBuiltZapTransaction(buildRes);
  await validateZapRouter(chain, txData.routerAddress, { pool: ctx.poolInfo, dex: ctx.dex });

  if (txData.tokenTarget && txData.tokenTarget.toLowerCase() !== txData.routerAddress.toLowerCase()) {
    warnings.push(
      `Zap build returned an additional tokenTarget ${txData.tokenTarget}. ERC-20 approvals still target the router ${txData.routerAddress}.`
    );
  }

  return { txData, warnings };
}

export async function buildZapOutRoute(
  chain: ChainConfig,
  ctx: ResolvedZapOutContext,
  sender: string,
): Promise<BuiltZapRoute> {
  const warnings: string[] = [];

  const routeRes = await getZapOutRoute(chain.slug, {
    dexFrom: ctx.dex,
    pool: ctx.poolInfo.address,
    positionId: ctx.positionId,
    tokenOut: ctx.tokenOut.address,
    liquidityOut: ctx.liquidityOut,
    slippage: ctx.slippage.toString(),
    sender,
  });

  const route = routeRes.data.route;
  await validateZapRouter(chain, routeRes.data.routerAddress, { pool: ctx.poolInfo, dex: ctx.dex });

  const buildRes = await buildZapOut(chain.slug, {
    route,
    sender,
    deadline: Math.floor(Date.now() / 1000) + 1200,
    burnNft: ctx.burnNft,
  });
  const txData = normalizeBuiltZapTransaction(buildRes);
  await validateZapRouter(chain, txData.routerAddress, { pool: ctx.poolInfo, dex: ctx.dex });

  if (txData.tokenTarget && txData.tokenTarget.toLowerCase() !== txData.routerAddress.toLowerCase()) {
    warnings.push(
      `Zap-out build returned an additional tokenTarget ${txData.tokenTarget}. ` +
      `The main transaction target remains ${txData.routerAddress}.`
    );
  }

  return { txData, warnings };
}
