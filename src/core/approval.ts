import { type PublicClient, type WalletClient, maxUint256 } from "viem";
import { ERC20_ABI, NATIVE_TOKEN_SENTINEL } from "../config/contracts.js";

const ERC721_OPERATOR_ABI = [
  {
    name: "isApprovedForAll",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "operator", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "setApprovalForAll",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "approved", type: "bool" },
    ],
    outputs: [],
  },
] as const;

/**
 * Check if token has sufficient allowance for spender, and approve if not.
 * Returns the approval tx hash if approval was needed, null otherwise.
 */
export async function ensureApproval(
  publicClient: PublicClient,
  walletClient: WalletClient,
  tokenAddress: string,
  spender: string,
  requiredAmount: bigint,
  ownerAddress: string,
): Promise<string | null> {
  // Native tokens don't need approval
  if (tokenAddress.toLowerCase() === NATIVE_TOKEN_SENTINEL.toLowerCase()) {
    return null;
  }

  const allowance = (await publicClient.readContract({
    address: tokenAddress as `0x${string}`,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [ownerAddress as `0x${string}`, spender as `0x${string}`],
  })) as bigint;

  if (allowance >= requiredAmount) {
    return null;
  }

  // Approve max uint256
  const hash = await walletClient.writeContract({
    address: tokenAddress as `0x${string}`,
    abi: ERC20_ABI,
    functionName: "approve",
    args: [spender as `0x${string}`, maxUint256],
    chain: walletClient.chain,
    account: walletClient.account!,
  });

  // Wait for confirmation
  await publicClient.waitForTransactionReceipt({ hash });

  return hash;
}

/**
 * Ensure an operator is approved for all ERC-721 positions managed by a contract.
 * Returns the approval tx hash if approval was needed, null otherwise.
 */
export async function ensureApprovalForAll(
  publicClient: PublicClient,
  walletClient: WalletClient,
  nftManagerAddress: string,
  operator: string,
  ownerAddress: string,
): Promise<string | null> {
  const approved = (await publicClient.readContract({
    address: nftManagerAddress as `0x${string}`,
    abi: ERC721_OPERATOR_ABI,
    functionName: "isApprovedForAll",
    args: [ownerAddress as `0x${string}`, operator as `0x${string}`],
  })) as boolean;

  if (approved) {
    return null;
  }

  const hash = await walletClient.writeContract({
    address: nftManagerAddress as `0x${string}`,
    abi: ERC721_OPERATOR_ABI,
    functionName: "setApprovalForAll",
    args: [operator as `0x${string}`, true],
    chain: walletClient.chain,
    account: walletClient.account!,
  });

  await publicClient.waitForTransactionReceipt({ hash });

  return hash;
}
