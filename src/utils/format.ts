import { parseUnits } from "viem";

function expandScientificNotation(value: string): string {
  const [mantissa, exponentPart] = value.toLowerCase().split("e");
  if (!mantissa || exponentPart === undefined) {
    throw new Error(`Invalid numeric amount: ${value}`);
  }

  const exponent = Number.parseInt(exponentPart, 10);
  if (!Number.isFinite(exponent)) {
    throw new Error(`Invalid numeric amount: ${value}`);
  }

  const [rawIntPart, rawFracPart = ""] = mantissa.split(".");
  if (
    !/^(\d+)?$/.test(rawIntPart) ||
    (rawIntPart === "" && rawFracPart === "") ||
    (rawFracPart !== "" && !/^\d+$/.test(rawFracPart))
  ) {
    throw new Error(`Invalid numeric amount: ${value}`);
  }

  const digits = `${rawIntPart}${rawFracPart}`;
  if (!/[1-9]/.test(digits)) {
    return "0";
  }

  const decimalIndex = rawIntPart.length + exponent;
  if (decimalIndex <= 0) {
    return `0.${"0".repeat(Math.abs(decimalIndex))}${digits.replace(/^0+/, "")}`;
  }

  if (decimalIndex >= digits.length) {
    return `${digits}${"0".repeat(decimalIndex - digits.length)}`;
  }

  return `${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`;
}

export function normalizeDecimalAmount(amount: string | number): string {
  const raw = typeof amount === "number"
    ? (Number.isFinite(amount) ? amount.toString() : "")
    : amount.trim();
  const sanitized = raw.replace(/,/g, "");

  if (!sanitized) {
    throw new Error("Amount is required.");
  }

  if (sanitized.startsWith("-")) {
    throw new Error(`Amount must be non-negative: ${amount}`);
  }

  const unsigned = sanitized.startsWith("+") ? sanitized.slice(1) : sanitized;
  const expanded = /[eE]/.test(unsigned) ? expandScientificNotation(unsigned) : unsigned;

  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(expanded)) {
    throw new Error(`Invalid numeric amount: ${amount}`);
  }

  const [intPartRaw, fracPartRaw = ""] = expanded.split(".");
  const intPart = intPartRaw.replace(/^0+(?=\d)/, "") || "0";

  if (!fracPartRaw) {
    return intPart;
  }

  return `${intPart}.${fracPartRaw}`;
}

/**
 * Convert human-readable amount to wei string (no scientific notation).
 * Normalizes scientific notation and validates decimal input before conversion.
 */
export function toWei(amount: string | number, decimals: number): string {
  const normalized = normalizeDecimalAmount(amount);
  try {
    return parseUnits(normalized, decimals).toString();
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown parse error";
    throw new Error(`Invalid amount ${amount} for token with ${decimals} decimals: ${detail}`);
  }
}

/**
 * Convert wei string to human-readable amount.
 */
export function fromWei(wei: string, decimals: number): string {
  if (decimals === 0) return wei;

  const padded = wei.padStart(decimals + 1, "0");
  const intPart = padded.slice(0, padded.length - decimals);
  const fracPart = padded.slice(padded.length - decimals);
  // Trim trailing zeros from fractional part
  const trimmedFrac = fracPart.replace(/0+$/, "");
  return trimmedFrac ? `${intPart}.${trimmedFrac}` : intPart;
}

/**
 * Format a number as USD string.
 */
export function formatUsd(value: string | number): string {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) return "$0.00";
  return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Format a BigInt-compatible string for display (add commas).
 */
export function formatNumber(value: string | number, maxDecimals = 6): string {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) return "0";
  return num.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
}
