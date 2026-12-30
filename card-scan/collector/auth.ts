/** Sessions des comptes : un cookie dérivé du mot de passe, sans état côté serveur. */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { normalizeName } from "./accounts.ts";
import type { Account, Role } from "./accounts.ts";

export const COOKIE_NAME = "collector_session";
const MAX_AGE = 90 * 24 * 60 * 60;

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

/** Comparaison à temps constant, quelle que soit la longueur reçue. */
const sameSecret = (a: string, b: string): boolean => timingSafeEqual(digest(a), digest(b));

/** Changer un mot de passe ou retirer un compte ne ferme que ses sessions. */
const tokenOf = ({ name, password }: Account): string =>
  createHmac("sha256", password).update(`card-scan-collector/session/v2/${name}`).digest("hex");

/** La personne connectée, sans son mot de passe. */
export interface User {
  name: string;
  role: Role;
}

export interface Auth {
  login(name: unknown, password: unknown): User | null;
  user(cookieHeader: string | undefined): User | null;
  sessionCookie(user: User): string;
  clearedCookie(): string;
}

export function createAuth(accounts: Account[], secure: boolean): Auth {
  const byName = new Map(accounts.map((account) => [account.name, { account, token: tokenOf(account) }]));
  // Comparé quand le nom est inconnu, pour répondre pareil dans les deux cas.
  const nobody = randomBytes(32).toString("hex");
  const cookie = (value: string, maxAge: number): string =>
    `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
  const shown = ({ name, role }: Account): User => ({ name, role });
  const fromToken = (value: string): User | null => {
    const [name = "", token = ""] = value.split(".");
    const entry = byName.get(name);
    return sameSecret(token, entry?.token ?? nobody) && entry ? shown(entry.account) : null;
  };
  return {
    login(name, password) {
      if (typeof name !== "string" || typeof password !== "string") return null;
      const entry = byName.get(normalizeName(name));
      return sameSecret(password.trim(), entry?.account.password ?? nobody) && entry ? shown(entry.account) : null;
    },
    user: (header) =>
      (header ?? "")
        .split(";")
        .map((part) => part.trim())
        .filter((part) => part.startsWith(`${COOKIE_NAME}=`))
        .map((part) => fromToken(part.slice(COOKIE_NAME.length + 1)))
        .find((user) => user !== null) ?? null,
    sessionCookie: ({ name }) => cookie(`${name}.${byName.get(name)!.token}`, MAX_AGE),
    clearedCookie: () => cookie("", 0),
  };
}
