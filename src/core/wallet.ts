import {
  createPublicClient,
  http,
  type PublicClient,
  type Chain,
} from "viem";
import { type ChainConfig, getRpcUrl } from "../config/chains.js";

function toViemChain(config: ChainConfig): Chain {
  return {
    id: config.chainId,
    name: config.slug,
    nativeCurrency: {
      name: config.nativeSymbol,
      symbol: config.nativeSymbol,
      decimals: 18,
    },
    rpcUrls: {
      default: { http: [getRpcUrl(config)] },
    },
  };
}

export function getPublicClient(chainConfig: ChainConfig): PublicClient {
  const chain = toViemChain(chainConfig);
  const transport = http(getRpcUrl(chainConfig));
  return createPublicClient({ chain, transport });
}
