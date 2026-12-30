// Ajoute des comptes de collecte, avec un mot de passe tiré au hasard.
//
//   npm run collector:accounts -- alice bruno [--admin] [--file <accounts.txt>]
//
// Écrit sur ce poste seulement : relancer le playbook pour la mise en ligne.
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { generatePassword, normalizeName, parseAccounts } from "./accounts.ts";
import type { Role } from "./accounts.ts";
import { ACCOUNTS_FILE } from "./pull-corpus.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { admin: { type: "boolean", default: false }, file: { type: "string", default: ACCOUNTS_FILE } },
});

try {
  if (positionals.length === 0) throw new Error("indiquer au moins un nom.");
  const current = await readFile(values.file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const role: Role = values.admin ? "admin" : "member";
  const added = positionals.map((name) => ({ role, name: normalizeName(name), password: generatePassword() }));
  const lines = added.map((account) => `${account.role} ${account.name} ${account.password}\n`);
  const next = (current === "" || current.endsWith("\n") ? current : `${current}\n`) + lines.join("");
  // Valide l'ensemble avant d'écrire : ni doublon, ni nom refusé.
  parseAccounts(next);
  await writeFile(values.file, next, { mode: 0o600 });
  for (const { name, password } of added) console.log(`${name} : ${password}`);
  console.log("Relancer le playbook card_scan_collector.yml pour les mettre en ligne.");
} catch (error) {
  console.error(`Aucun compte ajouté : ${(error as Error).message}`);
  process.exit(1);
}
