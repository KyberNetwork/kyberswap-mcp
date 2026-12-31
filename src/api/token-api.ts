import { kyberClient, API_BASES } from "../core/client.js";
import type {
  HoneypotResponse,
  HoneypotResult,
  TokenApiResult,
  TokenSearchResponse,
} from "../interfaces/token-api.js";

function normalizeTokenResults(
  tokens: TokenApiResult[] | undefined,
  query: string,
  allowUntrusted = false,
): TokenApiResult[] {
  if (!tokens?.length) return [];

  const normalizedQuery = query.trim().toUpperCase();
  const exactMatches = tokens.filter((token) => token.symbol?.toUpperCase() === normalizedQuery);
  const candidates = exactMatches.length > 0 ? exactMatches : tokens;
  const trusted = allowUntrusted
    ? candidates
    : candidates.filter((token) => token.isVerified || token.marketCap);

  return (trusted.length > 0 ? trusted : candidates).sort(
    (a, b) => (b.marketCap || 0) - (a.marketCap || 0),
  );
}

/**
 * Search tokens on a specific chain.
 * Follows the skills repo resolution order:
 * 1. Search by symbol (whitelisted)
 * 2. Search by symbol (all)
 * 3. Search by name (whitelisted)
 * 4. Search by name (all)
 */
export async function searchTokens(
  chainId: string,
  query: string,
): Promise<TokenApiResult[]> {
  const searchAttempts: Array<Record<string, string>> = [
    { name: query, isWhitelisted: "true" },
    { symbol: query, isWhitelisted: "true" },
    { name: query },
    { symbol: query },
  ];

  for (const attempt of searchAttempts) {
    const response = await kyberClient.get<TokenSearchResponse>(
      API_BASES.token,
      "/api/v1/public/tokens",
      {
        chainIds: chainId,
        pageSize: "20",
        ...attempt,
      },
    );
    const normalized = normalizeTokenResults(
      response.data?.tokens,
      query,
      !attempt.isWhitelisted,
    );
    if (normalized.length > 0) {
      return normalized;
    }
  }

  for (let page = 1; page <= 3; page++) {
    const response = await kyberClient.get<TokenSearchResponse>(
      API_BASES.token,
      "/api/v1/public/tokens",
      {
        chainIds: chainId,
        page: page.toString(),
        pageSize: "100",
      },
    );
    const normalized = normalizeTokenResults(response.data?.tokens, query, false);
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return [];
}

/**
 * Look up a single token on a specific chain by exact contract address.
 */
export async function getTokenByAddress(
  chainId: string,
  address: string,
): Promise<TokenApiResult | null> {
  const normalizedAddress = address.trim();
  if (!normalizedAddress) return null;

  const response = await kyberClient.get<TokenSearchResponse>(
    API_BASES.token,
    "/api/v1/public/tokens",
    {
      chainIds: chainId,
      address: normalizedAddress,
    },
  );

  const targetAddress = normalizedAddress.toLowerCase();
  const targetChainId = String(chainId);

  return (
    response.data?.tokens?.find(
      (token) =>
        token.address?.toLowerCase() === targetAddress &&
        String(token.chainId) === targetChainId,
    ) ?? null
  );
}

/**
 * Check if a token is a honeypot or has fee-on-transfer.
 */
export async function getHoneypotInfo(
  chainId: string,
  address: string,
): Promise<HoneypotResult | null> {
  try {
    const res = await kyberClient.get<HoneypotResponse>(
      API_BASES.token,
      "/api/v1/public/tokens/honeypot-fot-info",
      {
        chainId: chainId,
        address: address,
      },
    );

    const key = Object.keys(res.data || {})[0];
    return key ? res.data[key] : null;
  } catch {
    return null;
  }
}
