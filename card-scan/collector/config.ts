/** Configuration du service de collecte, lue dans l'environnement. */
import { readFile } from "node:fs/promises";
import { AccountsError, parseAccounts } from "./accounts.ts";
import type { Account } from "./accounts.ts";

const DEFAULT_MAX_TOTAL_BYTES = 5 * 1024 ** 3;

export interface CollectorConfig {
  port: number;
  host: string;
  dataDir: string;
  catalogPath: string;
  accounts: Account[];
  secureCookie: boolean;
  maxTotalBytes: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`La variable ${name} est obligatoire.`);
  return value;
}

function integer(env: Env, name: string, fallback: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value > max) throw new ConfigError(`${name} doit être un entier entre 0 et ${max}.`);
  return value;
}

function boolean(env: Env, name: string, fallback: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (raw !== "true" && raw !== "false") throw new ConfigError(`${name} vaut true ou false.`);
  return raw === "true";
}

async function accountsFrom(path: string): Promise<Account[]> {
  const text = await readFile(path, "utf8").catch(() => {
    throw new ConfigError(`Fichier des comptes illisible : ${path}`);
  });
  try {
    return parseAccounts(text);
  } catch (error) {
    if (error instanceof AccountsError) throw new ConfigError(`Comptes : ${error.message}`);
    throw error;
  }
}

export async function readConfig(env: Env): Promise<CollectorConfig> {
  return {
    port: integer(env, "COLLECTOR_PORT", 8541, 65535),
    host: env.COLLECTOR_HOST?.trim() || "127.0.0.1",
    dataDir: required(env, "COLLECTOR_DATA_DIR"),
    catalogPath: required(env, "COLLECTOR_CATALOG"),
    accounts: await accountsFrom(required(env, "COLLECTOR_ACCOUNTS_FILE")),
    secureCookie: boolean(env, "COLLECTOR_SECURE_COOKIE", true),
    maxTotalBytes: integer(env, "COLLECTOR_MAX_TOTAL_BYTES", DEFAULT_MAX_TOTAL_BYTES, Number.MAX_SAFE_INTEGER),
  };
}
