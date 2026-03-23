import { z } from "zod";
import { NATIVE_TOKEN_SENTINEL, ZERO_ADDRESS } from "../config/contracts.js";

export const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Invalid Ethereum address");

export const chainSchema = z
  .string()
  .describe("Chain name (e.g. ethereum, arbitrum, base) or chain ID");

export const amountSchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .describe("Human-readable amount (e.g. '1.5', '100')");

export const slippageSchema = z
  .number()
  .min(1)
  .max(2000)
  .optional()
  .describe("Slippage tolerance in basis points (1-2000). Auto-detected if omitted.");

export function isValidAddress(addr: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(addr);
}

export function isNativeSentinel(addr: string): boolean {
  return addr.toLowerCase() === NATIVE_TOKEN_SENTINEL.toLowerCase();
}

export function isZeroAddress(addr: string): boolean {
  return addr.toLowerCase() === ZERO_ADDRESS.toLowerCase();
}

export function validateWalletAddressInput(addr: string, fieldName = "address"): void {
  if (!isValidAddress(addr)) {
    throw new Error(`Invalid ${fieldName}. Expected a 42-character 0x-prefixed hex address.`);
  }
  if (isZeroAddress(addr)) {
    throw new Error(`${fieldName} cannot be the zero address.`);
  }
  if (isNativeSentinel(addr)) {
    throw new Error(`${fieldName} must be a real wallet address, not the native token sentinel.`);
  }
}
