import { kyberClient, API_BASES } from "../core/client.js";
import type {
  BuildZapResponse,
  GetZapRouteResponse,
} from "../interfaces/zap.js";

/**
 * Get optimal zap-in route for adding liquidity.
 * API: GET https://zap-api.kyberswap.com/{chain}/api/v1/in/route
 */
export async function getZapRoute(
  chainSlug: string,
  params: {
    tokenIn: string;
    amountIn: string;
    pool: string;
    tickLower?: string;
    tickUpper?: string;
    positionId?: string;
    dex?: string;
    slippage?: string;
    sender?: string;
  },
): Promise<GetZapRouteResponse> {
  const queryParams: Record<string, string> = {
    "tokensIn": params.tokenIn,
    "amountsIn": params.amountIn,
    "pool.id": params.pool,
  };
  if (params.tickLower) queryParams["position.tickLower"] = params.tickLower;
  if (params.tickUpper) queryParams["position.tickUpper"] = params.tickUpper;
  if (params.positionId) queryParams.positionId = params.positionId;
  if (params.dex) queryParams.dex = params.dex;
  if (params.slippage) queryParams.slippage = params.slippage;
  if (params.sender) queryParams.sender = params.sender;

  return kyberClient.get<GetZapRouteResponse>(
    API_BASES.zapApi,
    `/${chainSlug}/api/v1/in/route`,
    queryParams,
  );
}

/**
 * Build zap-in transaction calldata.
 * API: POST https://zap-api.kyberswap.com/{chain}/api/v1/in/route/build
 */
export async function buildZap(
  chainSlug: string,
  body: {
    route: any;
    sender: string;
    deadline?: number;
    source?: string;
  },
): Promise<BuildZapResponse> {
  return kyberClient.post<BuildZapResponse>(
    API_BASES.zapApi,
    `/${chainSlug}/api/v1/in/route/build`,
    {
      sender: body.sender,
      route: body.route,
      deadline: body.deadline,
      source: body.source || "ai-agent-mcp",
    },
  );
}

/**
 * Get zap-out route for removing liquidity.
 * API: GET https://zap-api.kyberswap.com/{chain}/api/v1/out/route
 */
export async function getZapOutRoute(
  chainSlug: string,
  params: {
    dexFrom: string;
    pool: string;
    positionId: string;
    tokenOut: string;
    liquidityOut?: string;
    slippage?: string;
    sender?: string;
  },
): Promise<GetZapRouteResponse> {
  const queryParams: Record<string, string> = {
    dexFrom: params.dexFrom,
    "poolFrom.id": params.pool,
    "positionFrom.id": params.positionId,
    tokenOut: params.tokenOut,
  };
  if (params.liquidityOut) queryParams.liquidityOut = params.liquidityOut;
  if (params.slippage) queryParams.slippage = params.slippage;
  if (params.sender) queryParams.sender = params.sender;

  return kyberClient.get<GetZapRouteResponse>(
    API_BASES.zapApi,
    `/${chainSlug}/api/v1/out/route`,
    queryParams,
  );
}

/**
 * Build zap-out transaction calldata.
 * API: POST https://zap-api.kyberswap.com/{chain}/api/v1/out/route/build
 */
export async function buildZapOut(
  chainSlug: string,
  body: {
    route: any;
    sender: string;
    deadline?: number;
    source?: string;
    burnNft?: boolean;
  },
): Promise<BuildZapResponse> {
  return kyberClient.post<BuildZapResponse>(
    API_BASES.zapApi,
    `/${chainSlug}/api/v1/out/route/build`,
    {
      sender: body.sender,
      route: body.route,
      deadline: body.deadline,
      source: body.source || "ai-agent-mcp",
      burnNft: body.burnNft,
    },
  );
}
