import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { resolveChain } from "../config/chains.js";
import { resolveToken } from "../core/tokens.js";
import { searchTokens, getHoneypotInfo } from "../api/token-api.js";
import type { TokenApiResult } from "../interfaces/token-api.js";
import { formatUsd } from "../utils/format.js";
import { isNativeSentinel, isValidAddress } from "../utils/validation.js";
import { getTokenUsdQuote } from "../core/pricing.js";

async function getExtendedTokenInfo(
  chainId: string,
  input: string,
  resolvedAddress: string,
  resolvedSymbol: string,
): Promise<TokenApiResult | null> {
  const queries = [
    resolvedSymbol,
    input,
  ].filter((value, index, array) => value && array.indexOf(value) === index);

  for (const query of queries) {
    try {
      const results = await searchTokens(chainId, query);
      const exactAddress = results.find(
        (token) => token.address.toLowerCase() === resolvedAddress.toLowerCase(),
      );
      if (exactAddress) return exactAddress;

      const exactSymbol = results.find(
        (token) => token.symbol.toUpperCase() === resolvedSymbol.toUpperCase(),
      );
      if (exactSymbol) return exactSymbol;
    } catch {
      // Keep the tool usable even if metadata lookup fails.
    }
  }

  return null;
}

async function resolveSingleToken(chain: ReturnType<typeof resolveChain>, tokenInput: string) {
  const tokenInfo = await resolveToken(tokenInput, chain);
  const apiInfo = await getExtendedTokenInfo(
    chain.chainId.toString(),
    tokenInput,
    tokenInfo.address,
    tokenInfo.symbol,
  );

  let safety = null;
  if (!isNativeSentinel(tokenInfo.address)) {
    safety = await getHoneypotInfo(chain.chainId.toString(), tokenInfo.address);
  }

  const usdQuote = await getTokenUsdQuote(chain, tokenInfo);

  const result: Record<string, any> = {
    symbol: tokenInfo.symbol,
    name: tokenInfo.name || apiInfo?.name || tokenInfo.symbol,
    address: tokenInfo.address,
    decimals: tokenInfo.decimals,
    chain: chain.slug,
    chainId: chain.chainId,
    isAddressInput: isValidAddress(tokenInput.trim()),
  };

  if (usdQuote) {
    result.priceUsd = formatUsd(usdQuote.priceUsd);
    result.priceSource = usdQuote.quoteToken.symbol;
  } else {
    result.priceStatus = "Price unavailable";
  }

  if (apiInfo) {
    if (apiInfo.isWhitelisted !== undefined) result.isWhitelisted = apiInfo.isWhitelisted;
    if (apiInfo.isVerified !== undefined) result.isVerified = apiInfo.isVerified;
    if (apiInfo.isStable !== undefined) result.isStable = apiInfo.isStable;
    if (apiInfo.marketCap) result.marketCap = formatUsd(apiInfo.marketCap);
    if (apiInfo.cmcRank) result.cmcRank = apiInfo.cmcRank;
    if (apiInfo.logoURL || apiInfo.logoURI) result.logoUrl = apiInfo.logoURL || apiInfo.logoURI;
  }

  if (safety || apiInfo?.isHoneypot || apiInfo?.isFOT) {
    const isHoneypot = safety?.isHoneypot ?? apiInfo?.isHoneypot ?? false;
    const isFOT = safety?.isFOT ?? apiInfo?.isFOT ?? false;
    const taxPercent = safety?.tax ?? 0;

    result.safety = {
      isHoneypot,
      hasFeeOnTransfer: isFOT,
      taxPercent,
      warning: isHoneypot
        ? "WARNING: This token has been flagged as a honeypot. Do not trade."
        : isFOT
          ? `CAUTION: This token has a fee-on-transfer of ${taxPercent}%.`
          : "No safety issues detected.",
    };
  }

  return result;
}

export function registerTokenInfo(server: McpServer) {
  server.tool(
    "token-info",
    "Get token metadata, live pricing, and safety assessment (honeypot/fee-on-transfer check). Supports one token or a comma-separated token list.",
    {
      chain: z.string().describe("Chain name (e.g. ethereum, arbitrum) or chain ID"),
      token: z.string().describe("Token symbol/address, or a comma-separated list like 'USDC, WBTC, ETH'"),
    },
    async (params) => {
      try {
        const chain = resolveChain(params.chain);
        const tokenInputs = params.token
          .split(",")
          .map((token) => token.trim())
          .filter(Boolean);

        const tokens = await Promise.all(
          tokenInputs.map((tokenInput) => resolveSingleToken(chain, tokenInput)),
        );

        const result = tokenInputs.length === 1
          ? {
              type: "kyberswap-token-info",
              ...tokens[0],
            }
          : {
              type: "kyberswap-token-info",
              chain: chain.slug,
              chainId: chain.chainId,
              tokens,
            };

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text" as const, text: `Error getting token info: ${error.message}` }],
          isError: true,
        };
      }
    },
  );
}
