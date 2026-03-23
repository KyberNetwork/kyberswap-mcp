export interface RouteSummary {
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  amountInUsd: string;
  amountOutUsd: string;
  gas: string;
  gasUsd: string;
  l1FeeUsd?: string;
  gasPrice: string;
  route: any[];
  routerAddress: string;
  extra?: any;
}

export interface GetRoutesResponse {
  code: number;
  message: string;
  data: {
    routeSummary: RouteSummary;
    routerAddress: string;
  };
}

export interface BuildRouteResponse {
  code: number;
  message: string;
  data: {
    amountIn: string;
    amountInUsd?: string;
    amountOut: string;
    amountOutUsd?: string;
    data: string;
    routerAddress: string;
    gas: string;
    gasUsd?: string;
    transactionValue: string;
    additionalCostUsd?: string;
    additionalCostMessage?: string;
    outputChange?: {
      amount: string;
      percent: number;
      level: number;
    };
  };
}
