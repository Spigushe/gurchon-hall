#!/usr/bin/env node
/**
 * Checks that the documentation does not point at nothing.
 *
 * Two checks, on the files tracked by git:
 *
 * 1. In each Markdown file, every relative link `[text](target)` or image
 *    `![text](target)` leads to an existing file or directory. Addresses
 *    (`https:`, `mailto:`…) and lone anchors (`#section`) are not checked; the
 *    anchor of a link to a file is ignored.
 * 2. In every text file (Markdown, code, tests, scripts, CI), each path written
 *    `docs/…` names an existing file or directory.
 *
 * The second check ignores what cannot be a real path: a template
 * (`docs/lots/<lot>/decisions.md`, `docs/qa-baselines/lot9-*`), a truncated path
 * (`docs/incidents/lot4b-…`), and the former directory names quoted on purpose
 * in an account (`docs/design-handoff-mobile/`, `docs/design-handoff/`,
 * `docs/issues/`), which no living file may use as a reference any more.
 * Applied Alembic migrations, the generated contract and the generated client are
 * not read: they are not edited by hand.
 *
 * Usage, from the repository root or anywhere else:
 *   node scripts/check-docs-links.mjs
 * Output: the list of broken references, file:line, and exit code 1 if there are any.
 * No dependency: Node 18 or later is enough.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Files tracked by git, paths relative to the root, `/` separator. */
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
/** Former directories, renamed, that older accounts still name. */
const HISTORICAL = [/^docs\/design-handoff-mobile(\/|$)/, /^docs\/design-handoff(\/|$)/, /^docs\/issues(\/|$)/];

const MD_LINK = /!?\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const DOCS_PATH = /(?<![\w./-])docs\/[A-Za-z0-9_.\/-]*/g;

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/** Removes fenced code blocks, keeping the line breaks (so line numbers stay right). */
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
        problems.push(`${file}:${lineOf(body, match.index)}: link to "${raw}", not found`);
      }
    }
  }

  for (const match of text.matchAll(DOCS_PATH)) {
    let cited = match[0].replace(/[.,;:]+$/, "");
    const next = text[match.index + match[0].length] ?? "";
    // Template or truncated path: `docs/lots/<lot>/…`, `lot9-*`, `lot4b-…`.
    if ("<*…{".includes(next)) continue;
    if (HISTORICAL.some((re) => re.test(cited))) continue;
    if (cited === "docs" || cited === "docs/") continue;
    if (!exists(cited.replace(/\/$/, ""))) {
      problems.push(`${file}:${lineOf(text, match.index)}: path "${cited}", not found`);
    }
  }
}

if (problems.length > 0) {
  console.error(`Broken references in the documentation (${problems.length}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("Documentation: all relative links and docs/… paths exist.");
