import { kyberClient, API_BASES } from "../core/client.js";
import type {
  CancelResponse,
  EIP712SignMessage,
  LimitOrder,
  QueryOrdersResponse,
  SignMessageResponse,
  SubmitOrderResponse,
} from "../interfaces/limit-order.js";

export async function getSignMessage(params: {
  chainId: string;
  makerAsset: string;
  takerAsset: string;
  maker: string;
  makingAmount: string;
  takingAmount: string;
  expiredAt: number;
  receiver?: string;
}): Promise<EIP712SignMessage> {
  const res = await kyberClient.post<SignMessageResponse>(
    API_BASES.limitOrder,
    "/write/api/v1/orders/sign-message",
    params,
  );
  return res.data;
}

export async function submitOrder(params: {
  chainId: string;
  makerAsset: string;
  takerAsset: string;
  maker: string;
  makingAmount: string;
  takingAmount: string;
  expiredAt: number;
  salt: string;
  signature: string;
  receiver?: string;
}): Promise<number> {
  const res = await kyberClient.post<SubmitOrderResponse>(
    API_BASES.limitOrder,
    "/write/api/v1/orders",
    params,
  );
  return res.data.id;
}

export async function getCancelSignMessage(params: {
  chainId: string;
  maker: string;
  orderIds: number[];
}): Promise<any> {
  const res = await kyberClient.post<any>(
    API_BASES.limitOrder,
    "/write/api/v1/orders/cancel-sign",
    params,
  );
  return res.data;
}

export async function cancelOrder(params: {
  chainId: string;
  maker: string;
  orderIds: number[];
  signature: string;
}): Promise<void> {
  await kyberClient.post<CancelResponse>(
    API_BASES.limitOrder,
    "/write/api/v1/orders/cancel",
    params,
  );
}

/**
 * Query limit orders with filters.
 */
export async function queryOrders(params: {
  chainId: string;
  maker?: string;
  status?: string;
  page?: string;
  pageSize?: string;
}): Promise<{ orders: LimitOrder[]; totalItems: number }> {
  const queryParams: Record<string, string> = {
    chainId: params.chainId,
  };
  if (params.maker) queryParams.maker = params.maker;
  if (params.status) queryParams.status = params.status;
  if (params.page) queryParams.page = params.page;
  if (params.pageSize) queryParams.pageSize = params.pageSize;

  const res = await kyberClient.get<QueryOrdersResponse>(
    API_BASES.limitOrder,
    "/read-ks/api/v1/orders",
    queryParams,
  );
  return {
    orders: res.data?.orders || [],
    totalItems: res.data?.pagination?.totalItems || 0,
  };
}
