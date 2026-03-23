export interface GetZapRouteResponse {
  code: number;
  message: string;
  data: {
    route: any;
    routerAddress: string;
    gas?: string;
    gasUsd?: string;
    routerPermitAddress?: string;
  };
}

export interface BuildZapResponse {
  code: number;
  message: string;
  data: {
    routerAddress: string;
    callData?: string;
    value?: string;
    gas?: string;
    gasUsd?: string;
    tokenTarget?: string;
    data?: string;
    transactionValue?: string;
  };
}

export interface NormalizedBuildZapResponse {
  routerAddress: string;
  data: string;
  value: string;
  gas?: string;
  gasUsd?: string;
  approvalTarget: string;
  tokenTarget?: string;
}
