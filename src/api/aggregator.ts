import { kyberClient, API_BASES } from "../core/client.js";
import type {
  BuildRouteResponse,
  GetRoutesResponse,
  RouteSummary,
} from "../interfaces/aggregator.js";

/**
 * Get optimal swap routes from KyberSwap Aggregator.
 */
export async function getRoutes(
  chainSlug: string,
  params: {
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    gasInclude?: string;
    saveGas?: string;
    source?: string;
    origin?: string;
  },
): Promise<GetRoutesResponse> {
  const queryParams: Record<string, string> = {
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    amountIn: params.amountIn,
    gasInclude: params.gasInclude || "true",
    saveGas: params.saveGas || "0",
    source: params.source || "ai-agent-mcp",
  };
  if (params.origin) queryParams.origin = params.origin;

  return kyberClient.get<GetRoutesResponse>(
    API_BASES.aggregator,
    `/${chainSlug}/api/v1/routes`,
    queryParams,
  );
}

/**
 * Build swap transaction calldata from a route.
 */
export async function buildRoute(
  chainSlug: string,
  body: {
    routeSummary: RouteSummary;
    sender: string;
    recipient: string;
    slippageTolerance: number;
    deadline?: number;
    enableGasEstimation?: boolean;
    source?: string;
  },
): Promise<BuildRouteResponse> {
  return kyberClient.post<BuildRouteResponse>(
    API_BASES.aggregator,
    `/${chainSlug}/api/v1/route/build`,
    {
      ...body,
      origin: body.sender,
      source: body.source || "ai-agent-mcp",
    },
  );
}
