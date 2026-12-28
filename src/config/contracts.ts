export const AGGREGATOR_ROUTER = "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";
export const DSLO_PROTOCOL = "0xcab2FA2eeab7065B45CBcF6E3936dDE2506b4f6C";
export const ZAP_ROUTER = "0x0e97c887b61ccd952a53578b04763e7134429e05";
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export const NATIVE_TOKEN_SENTINEL = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

export const ZAP_V4_POSITION_MANAGERS: Record<string, string> = {
  bsc: "0x7a4a5c919ae2541aed11041a1aeee68f1287f95b",
  ethereum: "0xbd216513d74c8cf14cf4747e6aaa6420ff64ee9e",
  unichain: "0x4529a01c7a0410167c5740c487a8de60232617bf",
  optimism: "0x3c3ea4b57a46241e54610e5f022e5c45859a1017",
  base: "0x7c5f5a4bbd8fd63184577525326123b519429bdc",
  arbitrum: "0xd88f38f930b7952f2db2432cb002e7abbf3dd869",
  tempo: "0x3fc79444f8eacc1894775493ff3fa41f1e35ce11",
  polygon: "0x1ec2ebf4f37e7363fdfe3551602425af0b3ceef9",
  avalanche: "0xb74b1f14d2754acfcbbe1a221023a5cf50ab8acd",
  celo:"0xf7965f3981e4d5bc383bfbcb61501763e9068ca9",
  monad:"0x5b7ec4a94ff9bedb700fb82ab09d5846972f4016",
  robinhood: "0x58daec3116aae6d93017baaea7749052e8a04fa7",
};

export const PANCAKE_INFINITY_CL_POSITION_MANAGERS: Record<string, string> = {
  bsc: "0x55f4c8abA71A1e923edC303eb4fEfF14608cC226",
  base: "0x55f4c8abA71A1e923edC303eb4fEfF14608cC226",
};

export const ERC20_ABI = [
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;
