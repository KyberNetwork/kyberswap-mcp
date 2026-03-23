export interface TokenApiResult {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  chainId: number;
  logoURI?: string;
  logoURL?: string;
  isWhitelisted?: boolean;
  isVerified?: boolean;
  isStable?: boolean;
  isFOT?: boolean;
  isHoneypot?: boolean;
  marketCap?: number;
  cmcRank?: number;
}

export interface HoneypotResult {
  isHoneypot: boolean;
  isFOT: boolean;
  tax?: number;
}

export interface TokenSearchResponse {
  code: number;
  message: string;
  data: {
    tokens: TokenApiResult[];
    pagination: { totalItems: number };
  };
}

export interface HoneypotResponse {
  code: number;
  message: string;
  data: Record<string, HoneypotResult>;
}
