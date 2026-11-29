#!/usr/bin/env node
/**
 * Vérifie que la documentation ne pointe pas dans le vide.
 *
 * Deux contrôles, sur les fichiers suivis par git :
 *
 * 1. Dans chaque fichier Markdown, tout lien relatif `[texte](cible)` ou image
 *    `![texte](cible)` mène à un fichier ou un dossier qui existe. Les adresses
 *    (`https:`, `mailto:`…) et les ancres seules (`#section`) ne sont pas
 *    vérifiées ; l'ancre d'un lien vers un fichier est ignorée.
 * 2. Dans tout fichier texte (Markdown, code, tests, scripts, CI), chaque chemin
 *    écrit `docs/…` désigne un fichier ou un dossier qui existe.
 *
 * Le second contrôle ignore ce qui ne peut pas être un vrai chemin : un gabarit
 * (`docs/lots/<lot>/decisions.md`, `docs/qa-baselines/lot9-*`), un chemin coupé
 * (`docs/incidents/lot4b-…`), et les anciens noms de dossiers cités exprès
 * dans un récit (`docs/design-handoff-mobile/`, `docs/design-handoff/`,
 * `docs/issues/`), qu'aucun fichier vivant ne doit plus utiliser comme renvoi.
 * Les migrations Alembic appliquées, le contrat généré et le client généré ne
 * sont pas lus : on ne les modifie pas à la main.
 *
 * Usage, depuis la racine du dépôt ou d'ailleurs :
 *   node scripts/check-docs-links.mjs
 * Sortie : la liste des renvois cassés, fichier:ligne, et le code 1 s'il y en a.
 * Aucune dépendance : Node 18 ou plus suffit.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Fichiers suivis par git, chemins relatifs à la racine, séparateur `/`. */
function trackedFiles() {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

const TEXT_FILE = /\.(md|py|ts|tsx|mjs|js|cjs|json|yml|yaml|sh|ps1|css|html|toml|txt|cfg|ini|j2)$|(^|\/)\.env[^/]*$/;
const NOT_READ = [
  /^backend\/migrations\/versions\//,
  /^contracts\/openapi\.json$/,
  /^frontend\/src\/api-client\/schema\.d\.ts$/,
  /(^|\/)package-lock\.json$/,
  /^docs\/qa-baselines\/.*\.txt$/,
];
/** Anciens dossiers, renommés, que les récits d'époque nomment encore. */
const HISTORICAL = [/^docs\/design-handoff-mobile(\/|$)/, /^docs\/design-handoff(\/|$)/, /^docs\/issues(\/|$)/];

const MD_LINK = /!?\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const DOCS_PATH = /(?<![\w./-])docs\/[A-Za-z0-9_.\/-]*/g;

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/** Retire les blocs de code clôturés, en gardant les sauts de ligne (numéros justes). */
function withoutFences(text) {
  return text.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, " "));
}

const problems = [];
const exists = (p) => existsSync(path.join(repoRoot, p));

for (const file of trackedFiles()) {
  if (!TEXT_FILE.test(file) || NOT_READ.some((re) => re.test(file))) continue;
  if (!exists(file)) continue;
  const text = readFileSync(path.join(repoRoot, file), "utf8");

  if (file.endsWith(".md")) {
    const body = withoutFences(text);
    for (const match of body.matchAll(MD_LINK)) {
      const raw = match[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("#") || raw.startsWith("/")) continue;
      const target = decodeURI(raw.split("#")[0]);
      if (!target) continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      if (!exists(resolved)) {
        problems.push(`${file}:${lineOf(body, match.index)} : lien vers « ${raw} », introuvable`);
      }
    }
  }

  for (const match of text.matchAll(DOCS_PATH)) {
    let cited = match[0].replace(/[.,;:]+$/, "");
    const next = text[match.index + match[0].length] ?? "";
    // Gabarit ou chemin coupé : `docs/lots/<lot>/…`, `lot9-*`, `lot4b-…`.
    if ("<*…{".includes(next)) continue;
    if (HISTORICAL.some((re) => re.test(cited))) continue;
    if (cited === "docs" || cited === "docs/") continue;
    if (!exists(cited.replace(/\/$/, ""))) {
      problems.push(`${file}:${lineOf(text, match.index)} : chemin « ${cited} », introuvable`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Renvois cassés dans la documentation (${problems.length}) :`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("Documentation : liens relatifs et chemins docs/… tous présents.");
