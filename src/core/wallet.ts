import {
  createWalletClient,
  createPublicClient,
  http,
  type WalletClient,
  type PublicClient,
  type Account,
  type Chain,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Keystore } from "ox";
import { readFileSync } from "fs";
import { type ChainConfig, getRpcUrl } from "../config/chains.js";
import { resolveWalletConfig } from "./wallet-config.js";

let cachedAccount: ReturnType<typeof privateKeyToAccount> | null = null;

export function getAccount(): ReturnType<typeof privateKeyToAccount> {
  if (cachedAccount) return cachedAccount;

  const walletConfig = resolveWalletConfig();
  const keystorePath = walletConfig.keystorePath;
  const privateKey = walletConfig.privateKey;

  if (keystorePath) {
    // Foundry keystore mode
    const password = walletConfig.keystorePassword;
    if (!password) {
      throw new Error(
        "KEYSTORE_PASSWORD is required when using KEYSTORE_PATH. " +
        "Set it in your environment, .claude settings, or .codex settings file."
      );
    }

    const keystoreJson = JSON.parse(readFileSync(keystorePath, "utf-8"));
    const key = Keystore.toKey(keystoreJson, { password });
    const decryptedKey = Keystore.decrypt(keystoreJson, key);
    cachedAccount = privateKeyToAccount(decryptedKey);
  } else if (privateKey) {
    // Raw private key mode
    const hexKey = privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`;
    cachedAccount = privateKeyToAccount(hexKey as `0x${string}`);
  } else {
    throw new Error(
      "Wallet configuration required for transaction execution. " +
      "Set either PRIVATE_KEY or KEYSTORE_PATH + KEYSTORE_PASSWORD in your environment, " +
      ".claude settings, or .codex settings file."
    );
  }

  return cachedAccount;
}

function toViemChain(config: ChainConfig): Chain {
  return {
    id: config.chainId,
    name: config.slug,
    nativeCurrency: {
      name: config.nativeSymbol,
      symbol: config.nativeSymbol,
      decimals: 18,
    },
    rpcUrls: {
      default: { http: [getRpcUrl(config)] },
    },
  };
}

export interface WalletClients {
  wallet: WalletClient;
  public: PublicClient;
  account: ReturnType<typeof privateKeyToAccount>;
}

export function getClients(chainConfig: ChainConfig): WalletClients {
  const account = getAccount();
  const chain = toViemChain(chainConfig);
  const transport = http(getRpcUrl(chainConfig));

  const wallet = createWalletClient({
    account,
    chain,
    transport,
  });

  const publicClient = createPublicClient({
    chain,
    transport,
  });

  return { wallet, public: publicClient, account };
}

export function getPublicClient(chainConfig: ChainConfig): PublicClient {
  const chain = toViemChain(chainConfig);
  const transport = http(getRpcUrl(chainConfig));
  return createPublicClient({ chain, transport });
}
