/** Configuration du service de collecte, lue dans l'environnement. */
import { readFile } from "node:fs/promises";

export const ACCESS_CODE_MIN = 12;
const DEFAULT_MAX_TOTAL_BYTES = 5 * 1024 ** 3;

export interface CollectorConfig {
  port: number;
  host: string;
  dataDir: string;
  catalogPath: string;
  accessCode: string;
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

async function accessCode(path: string): Promise<string> {
  let code: string;
  try {
    code = (await readFile(path, "utf8")).trim();
  } catch {
    throw new ConfigError(`Fichier du code d'accès illisible : ${path}`);
  }
  if (code.length < ACCESS_CODE_MIN) {
    throw new ConfigError(`Le code d'accès doit faire au moins ${ACCESS_CODE_MIN} caractères.`);
  }
  return code;
}

export async function readConfig(env: Env): Promise<CollectorConfig> {
  return {
    port: integer(env, "COLLECTOR_PORT", 8541, 65535),
    host: env.COLLECTOR_HOST?.trim() || "127.0.0.1",
    dataDir: required(env, "COLLECTOR_DATA_DIR"),
    catalogPath: required(env, "COLLECTOR_CATALOG"),
    accessCode: await accessCode(required(env, "COLLECTOR_ACCESS_CODE_FILE")),
    secureCookie: boolean(env, "COLLECTOR_SECURE_COOKIE", true),
    maxTotalBytes: integer(env, "COLLECTOR_MAX_TOTAL_BYTES", DEFAULT_MAX_TOTAL_BYTES, Number.MAX_SAFE_INTEGER),
  };
}
