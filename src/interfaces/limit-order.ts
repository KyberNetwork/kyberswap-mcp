export interface EIP712SignMessage {
  domain: Record<string, any>;
  types: Record<string, any>;
  primaryType: string;
  message: Record<string, any>;
}

export interface LimitOrder {
  id: number;
  chainId: string;
  maker: string;
  makerAsset: string;
  takerAsset: string;
  makerAssetDecimals?: number;
  takerAssetDecimals?: number;
  makingAmount: string;
  takingAmount: string;
  filledMakingAmount: string;
  filledTakingAmount: string;
  status: string;
  createdAt: string;
  expiredAt: number;
  salt: string;
  signature: string;
  interactions?: string;
  makerAssetSymbol?: string;
  takerAssetSymbol?: string;
  orderHash?: string;
  transactions?: Array<{
    id: number;
    txHash: string;
    txTime: number;
    makingAmount: string;
    takingAmount: string;
    makingAmountUSD?: string;
    takingAmountUSD?: string;
  }>;
}

export interface SignMessageResponse {
  code: number;
  message: string;
  data: EIP712SignMessage;
}

export interface SubmitOrderResponse {
  code: number;
  message: string;
  data: { id: number };
}

export interface QueryOrdersResponse {
  code: number;
  message: string;
  data: {
    orders: LimitOrder[];
    pagination: { totalItems: number };
  };
}

export interface CancelResponse {
  code: number;
  message: string;
}

export interface EncodeCancelResponse {
  code: number;
  message: string;
  data: { data: string };
}
