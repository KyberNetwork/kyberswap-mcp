import type { ChainConfig } from "../config/chains.js";
import { isRecord } from "../utils/guards.js";

// ── Constants ────────────────────────────────────────────────────────────────

const FETCH_TIMEOUT_MS = 4_000;
const MAX_TRAVERSAL_DEPTH = 8;
const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const PANCAKE_INFINITY_CONFIG_BASE =
  "https://raw.githubusercontent.com/pancakeswap/infinity-periphery/main/script/config";
const UNISWAP_V4_NETWORKS_JSON =
  "https://raw.githubusercontent.com/Uniswap/v4-subgraph/main/networks.json";

const NETWORK_IDENTITY_FIELDS = [
  "network", "name", "slug", "chain", "chainId", "id",
];

const ADDRESS_CANDIDATE_FIELDS = [
  "address", "id", "contractAddress", "positionManager",
];

// ── Cache ────────────────────────────────────────────────────────────────────

const resolvedAddressCache = new Map<string, string>();
const inFlightLookups = new Map<string, Promise<string | null>>();

function withLookupCache(
  key: string,
  loader: () => Promise<string | null>,
): Promise<string | null> {
  const cached = resolvedAddressCache.get(key);
  if (cached) return Promise.resolve(cached);

  const inFlight = inFlightLookups.get(key);
  if (inFlight) return inFlight;

  const task = loader()
    .then((result) => {
      if (result) resolvedAddressCache.set(key, result);
      return result;
    })
    .finally(() => {
      inFlightLookups.delete(key);
    });

  inFlightLookups.set(key, task);
  return task;
}

// ── Type Guards & Validators ─────────────────────────────────────────────────

function normalizeIdentifier(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return EVM_ADDRESS_RE.test(trimmed) ? trimmed : null;
}

// ── Network I/O ──────────────────────────────────────────────────────────────

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// ── Fuzzy Matching ───────────────────────────────────────────────────────────

function fuzzyMatch(a: string, b: string): boolean {
  return a === b || a.includes(b) || b.includes(a);
}

function matchByAliases(value: unknown, aliases: Set<string>): boolean {
  if (typeof value === "string") {
    const normalized = normalizeIdentifier(value);
    for (const alias of aliases) {
      if (fuzzyMatch(normalized, alias)) return true;
    }
  }

  if (typeof value === "number") {
    return aliases.has(value.toString());
  }

  return false;
}

// ── Chain Alias Resolution ───────────────────────────────────────────────────

function getPancakeConfigCandidates(chain: ChainConfig): string[] {
  const candidates = new Set<string>();
  const slug = chain.slug.toLowerCase();

  candidates.add(`${slug}-mainnet`);
  candidates.add(slug);

  if (slug === "ethereum") {
    candidates.add("mainnet");
    candidates.add("ethereum-mainnet");
  }

  return Array.from(candidates).filter(Boolean);
}

function getUniswapV4NetworkAliases(chain: ChainConfig): string[] {
  const slug = chain.slug.toLowerCase();
  const aliases = new Set<string>([
    slug,
    `${slug}-mainnet`,
    chain.chainId.toString(),
  ]);

  switch (slug) {
    case "ethereum":
      aliases.add("mainnet");
      aliases.add("ethereum");
      break;
    case "arbitrum":
      aliases.add("arbitrum-one");
      break;
    case "polygon":
      aliases.add("polygon-pos");
      aliases.add("matic");
      break;
    case "avalanche":
      aliases.add("avalanche-c");
      break;
    case "bsc":
      aliases.add("bnb");
      aliases.add("bnb-chain");
      aliases.add("binancesmartchain");
      break;
  }

  return Array.from(aliases);
}

// ── Network Node Matching ────────────────────────────────────────────────────

function findMatchingNetworkNode(root: unknown, aliases: string[]): unknown | null {
  const normalizedAliases = new Set(aliases.map(normalizeIdentifier));

  if (Array.isArray(root)) {
    for (const item of root) {
      if (!isRecord(item)) continue;

      const markers = NETWORK_IDENTITY_FIELDS.map((field) => item[field]);
      if (markers.some((value) => matchByAliases(value, normalizedAliases))) {
        return item;
      }
    }
    return null;
  }

  if (!isRecord(root)) return null;

  for (const [key, value] of Object.entries(root)) {
    if (matchByAliases(key, normalizedAliases)) return value;
  }

  return null;
}

// ── Contract Address Extraction ──────────────────────────────────────────────

function extractAddressFromContractNode(node: unknown, depth = 0): string | null {
  if (depth > MAX_TRAVERSAL_DEPTH) return null;

  const direct = normalizeAddress(node);
  if (direct) return direct;

  if (Array.isArray(node)) {
    for (const item of node) {
      const nested = extractAddressFromContractNode(item, depth + 1);
      if (nested) return nested;
    }
    return null;
  }

  if (!isRecord(node)) return null;

  for (const field of ADDRESS_CANDIDATE_FIELDS) {
    const normalized = normalizeAddress(node[field]);
    if (normalized) return normalized;
  }

  for (const value of Object.values(node)) {
    const nested = extractAddressFromContractNode(value, depth + 1);
    if (nested) return nested;
  }

  return null;
}

function findContractAddress(root: unknown, keyPattern: RegExp, depth = 0): string | null {
  if (depth > MAX_TRAVERSAL_DEPTH) return null;

  if (Array.isArray(root)) {
    for (const item of root) {
      const nested = findContractAddress(item, keyPattern, depth + 1);
      if (nested) return nested;
    }
    return null;
  }

  if (!isRecord(root)) return null;

  for (const [key, value] of Object.entries(root)) {
    if (keyPattern.test(key)) {
      const direct = extractAddressFromContractNode(value, depth + 1);
      if (direct) return direct;
    }
  }

  for (const value of Object.values(root)) {
    const nested = findContractAddress(value, keyPattern, depth + 1);
    if (nested) return nested;
  }

  return null;
}

// ── Public API ───────────────────────────────────────────────────────────────

export async function discoverPancakeInfinityClPositionManager(
  chain: ChainConfig,
): Promise<string | null> {
  return withLookupCache(`pancake-infinity-cl:${chain.slug}`, async () => {
    for (const candidate of getPancakeConfigCandidates(chain)) {
      const json = await fetchJson(`${PANCAKE_INFINITY_CONFIG_BASE}/${candidate}.json`);
      if (!isRecord(json)) continue;

      const address = normalizeAddress(json.clPositionManager);
      if (address) return address;
    }

    return null;
  });
}

export async function discoverUniswapV4PositionManager(
  chain: ChainConfig,
): Promise<string | null> {
  return withLookupCache(`uniswap-v4:${chain.slug}`, async () => {
    const json = await fetchJson(UNISWAP_V4_NETWORKS_JSON);
    if (!json) return null;

    const networkNode = findMatchingNetworkNode(json, getUniswapV4NetworkAliases(chain));
    if (!networkNode) return null;

    return (
      findContractAddress(networkNode, /^PositionManager$/i) ||
      findContractAddress(networkNode, /positionmanager/i)
    );
  });
}
