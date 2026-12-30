/**
 * Les comptes de l'outil, dans un fichier texte : une ligne par personne,
 * `<rôle> <nom> <mot de passe>`. Les lignes vides et celles qui commencent par
 * `#` sont ignorées. Pur, sauf la génération d'un mot de passe.
 */
import { randomInt } from "node:crypto";

export const PASSWORD_MIN = 12;
const NAME = /^[a-z0-9][a-z0-9-]{1,19}$/;
const ROLES = ["admin", "member"] as const;

export type Role = (typeof ROLES)[number];

export interface Account {
  name: string;
  role: Role;
  password: string;
}

/** Levée sans jamais citer le contenu de la ligne : elle porte un mot de passe. */
export class AccountsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountsError";
  }
}

/** « Alice » et « alice » désignent le même compte. */
export const normalizeName = (name: string): string => name.trim().toLowerCase();

function parseLine(line: string, number: number): Account {
  const [, role, rawName, password] = /^(\S+)\s+(\S+)\s+(.+)$/.exec(line) ?? [];
  if (!role || !rawName || !password) {
    throw new AccountsError(`Ligne ${number} : attendu « <rôle> <nom> <mot de passe> ».`);
  }
  if (!ROLES.includes(role as Role)) throw new AccountsError(`Ligne ${number} : le rôle est admin ou member.`);
  const name = normalizeName(rawName);
  if (!NAME.test(name)) {
    throw new AccountsError(`Ligne ${number} : un nom fait 2 à 20 lettres sans accent, chiffres ou tirets.`);
  }
  if (password.length < PASSWORD_MIN) {
    throw new AccountsError(`Ligne ${number} : le mot de passe doit faire au moins ${PASSWORD_MIN} caractères.`);
  }
  return { name, role: role as Role, password };
}

export function parseAccounts(text: string): Account[] {
  const accounts = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(({ line }) => line !== "" && !line.startsWith("#"))
    .map(({ line, number }) => parseLine(line, number));
  if (new Set(accounts.map((account) => account.name)).size !== accounts.length) {
    throw new AccountsError("Deux comptes portent le même nom.");
  }
  if (!accounts.some((account) => account.role === "admin")) throw new AccountsError("Il faut au moins un compte admin.");
  return accounts;
}

// Sans caractères qui se confondent (0/o, 1/l/i) : le mot de passe se recopie sur un téléphone.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Quatre groupes de quatre caractères, environ 79 bits. */
export function generatePassword(): string {
  const group = (): string => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return Array.from({ length: 4 }, group).join("-");
}
