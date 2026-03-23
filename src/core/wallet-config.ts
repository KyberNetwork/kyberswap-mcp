import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import path from "path";
import { isRecord } from "../utils/guards.js";

export interface WalletConfigSource {
  privateKey?: string;
  keystorePath?: string;
  keystorePassword?: string;
  sourceLabels: string[];
}

const SERVER_KEYS = ["kyberswap"];
const SETTINGS_CANDIDATES = [
  ".claude/settings.local.json",
  ".claude/settings.json",
  ".codex/config.toml",
];

function getStringValue(
  record: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return undefined;
}

function getEnvWalletConfig(): WalletConfigSource {
  const privateKey = process.env.KYBERSWAP_PRIVATE_KEY || process.env.PRIVATE_KEY;
  const keystorePath = process.env.KYBERSWAP_KEYSTORE_PATH || process.env.KEYSTORE_PATH;
  const keystorePassword =
    process.env.KYBERSWAP_KEYSTORE_PASSWORD || process.env.KEYSTORE_PASSWORD;

  const sourceLabels: string[] = [];
  if (privateKey) sourceLabels.push("environment.PRIVATE_KEY");
  if (keystorePath) sourceLabels.push("environment.KEYSTORE_PATH");
  if (keystorePassword) sourceLabels.push("environment.KEYSTORE_PASSWORD");

  return {
    privateKey: privateKey || undefined,
    keystorePath: keystorePath || undefined,
    keystorePassword: keystorePassword || undefined,
    sourceLabels,
  };
}

function mergeWalletConfig(
  base: WalletConfigSource,
  next: WalletConfigSource,
): WalletConfigSource {
  return {
    privateKey: base.privateKey || next.privateKey,
    keystorePath: base.keystorePath || next.keystorePath,
    keystorePassword: base.keystorePassword || next.keystorePassword,
    sourceLabels: [...base.sourceLabels, ...next.sourceLabels],
  };
}

function unquoteTomlString(value: string): string {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    const inner = value.slice(1, -1);
    return value.startsWith("\"")
      ? inner
        .replace(/\\\\/g, "\\")
        .replace(/\\"/g, "\"")
        .replace(/\\n/g, "\n")
        .replace(/\\t/g, "\t")
      : inner;
  }
  return value;
}

function splitTomlPath(input: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: "\"" | "'" | null = null;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quote) {
      if (char === quote && input[i - 1] !== "\\") {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      quote = char;
      continue;
    }

    if (char === ".") {
      const value = current.trim();
      if (value) segments.push(value);
      current = "";
      continue;
    }

    current += char;
  }

  const value = current.trim();
  if (value) segments.push(value);
  return segments;
}

function findUnquotedChar(input: string, target: string): number {
  let quote: "\"" | "'" | null = null;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quote) {
      if (char === quote && input[i - 1] !== "\\") {
        quote = null;
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      quote = char;
      continue;
    }

    if (char === target) {
      return i;
    }
  }

  return -1;
}

function stripTomlComments(input: string): string {
  const commentIndex = findUnquotedChar(input, "#");
  return commentIndex >= 0 ? input.slice(0, commentIndex) : input;
}

function parseTomlValue(input: string): unknown {
  const value = input.trim();
  if (!value) return "";
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return unquoteTomlString(value);
  }
  if (value === "true") return true;
  if (value === "false") return false;
  const numberValue = Number(value);
  return Number.isNaN(numberValue) ? value : numberValue;
}

function setNestedValue(
  target: Record<string, unknown>,
  pathSegments: string[],
  value: unknown,
): void {
  let cursor: Record<string, unknown> = target;

  for (let i = 0; i < pathSegments.length - 1; i++) {
    const segment = pathSegments[i];
    const next = cursor[segment];
    if (!isRecord(next)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }

  cursor[pathSegments[pathSegments.length - 1]] = value;
}

function parseToml(content: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let currentPath: string[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const line = stripTomlComments(rawLine).trim();
    if (!line) continue;

    if (line.startsWith("[") && line.endsWith("]")) {
      const section = line.slice(1, -1).trim();
      currentPath = splitTomlPath(section);
      if (currentPath.length > 0) {
        setNestedValue(root, [...currentPath, "__placeholder__"], {});
        const parent = currentPath.slice(0, -1);
        let cursor: Record<string, unknown> = root;
        for (const segment of parent) {
          cursor = cursor[segment] as Record<string, unknown>;
        }
        const sectionName = currentPath[currentPath.length - 1];
        const sectionValue = cursor[sectionName];
        if (isRecord(sectionValue) && "__placeholder__" in sectionValue) {
          delete sectionValue.__placeholder__;
        }
      }
      continue;
    }

    const equalIndex = findUnquotedChar(line, "=");
    if (equalIndex < 0) continue;

    const keyPath = splitTomlPath(line.slice(0, equalIndex).trim());
    if (keyPath.length === 0) continue;

    const value = parseTomlValue(line.slice(equalIndex + 1));
    setNestedValue(root, [...currentPath, ...keyPath], value);
  }

  return root;
}

function extractWalletConfigFromObject(
  value: unknown,
  sourceLabel: string,
  filePath: string,
): WalletConfigSource {
  if (!isRecord(value)) {
    return { sourceLabels: [] };
  }

  const privateKey = getStringValue(value, [
    "KYBERSWAP_PRIVATE_KEY",
    "PRIVATE_KEY",
    "privateKey",
  ]);
  const keystorePathRaw = getStringValue(value, [
    "KYBERSWAP_KEYSTORE_PATH",
    "KEYSTORE_PATH",
    "keystorePath",
  ]);
  const keystorePassword = getStringValue(value, [
    "KYBERSWAP_KEYSTORE_PASSWORD",
    "KEYSTORE_PASSWORD",
    "keystorePassword",
  ]);

  const keystorePath = keystorePathRaw
    ? path.isAbsolute(keystorePathRaw)
      ? keystorePathRaw
      : path.resolve(path.dirname(filePath), keystorePathRaw)
    : undefined;

  const sourceLabels: string[] = [];
  if (privateKey) sourceLabels.push(`${sourceLabel}.PRIVATE_KEY`);
  if (keystorePath) sourceLabels.push(`${sourceLabel}.KEYSTORE_PATH`);
  if (keystorePassword) sourceLabels.push(`${sourceLabel}.KEYSTORE_PASSWORD`);

  return {
    privateKey,
    keystorePath,
    keystorePassword,
    sourceLabels,
  };
}

function extractWalletConfigFromSettingsFile(filePath: string): WalletConfigSource {
  try {
    const content = readFileSync(filePath, "utf-8");
    const raw = filePath.endsWith(".toml")
      ? parseToml(content)
      : JSON.parse(content);
    const configs: WalletConfigSource[] = [];

    configs.push(extractWalletConfigFromObject(raw, `${filePath}`, filePath));

    if (isRecord(raw)) {
      configs.push(extractWalletConfigFromObject(raw.env, `${filePath}#env`, filePath));
      configs.push(extractWalletConfigFromObject(raw.wallet, `${filePath}#wallet`, filePath));

      const mcpServers = isRecord(raw.mcpServers)
        ? raw.mcpServers
        : isRecord(raw.mcp_servers)
          ? raw.mcp_servers
          : null;
      if (mcpServers) {
        for (const serverKey of SERVER_KEYS) {
          const serverConfig = mcpServers[serverKey];
          configs.push(
            extractWalletConfigFromObject(
              serverConfig,
              `${filePath}#mcpServers.${serverKey}`,
              filePath,
            ),
          );
          if (isRecord(serverConfig)) {
            configs.push(
              extractWalletConfigFromObject(
                serverConfig.env,
                `${filePath}#mcpServers.${serverKey}.env`,
                filePath,
              ),
            );
          }
        }
      }

      const kyberswapConfig = raw.kyberswap;
      configs.push(
        extractWalletConfigFromObject(
          kyberswapConfig,
          `${filePath}#kyberswap`,
          filePath,
        ),
      );
      if (isRecord(kyberswapConfig)) {
        configs.push(
          extractWalletConfigFromObject(
            kyberswapConfig.env,
            `${filePath}#kyberswap.env`,
            filePath,
          ),
        );
      }
    }

    return configs.reduce(
      (merged, config) => mergeWalletConfig(merged, config),
      { sourceLabels: [] } as WalletConfigSource,
    );
  } catch {
    return { sourceLabels: [] };
  }
}

function getSearchRoots(): string[] {
  const roots = new Set<string>();

  let current = process.cwd();
  while (true) {
    roots.add(current);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  roots.add(homedir());
  return Array.from(roots);
}

function getSettingsWalletConfig(): WalletConfigSource {
  const roots = getSearchRoots();
  const config = roots.flatMap((root) =>
    SETTINGS_CANDIDATES.map((relativePath) => path.join(root, relativePath)),
  )
    .filter((candidate, index, all) => all.indexOf(candidate) === index)
    .filter((candidate) => existsSync(candidate))
    .map((candidate) => extractWalletConfigFromSettingsFile(candidate))
    .reduce(
      (merged, next) => mergeWalletConfig(merged, next),
      { sourceLabels: [] } as WalletConfigSource,
    );

  return config;
}

export function resolveWalletConfig(): WalletConfigSource {
  const envConfig = getEnvWalletConfig();
  const settingsConfig = getSettingsWalletConfig();
  return mergeWalletConfig(envConfig, settingsConfig);
}
