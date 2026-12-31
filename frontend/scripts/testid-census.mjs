// Census of the `data-testid` of frontend/src (Search lot, step E0).
//
// Usage, from frontend/:
//   node scripts/testid-census.mjs                       summary with figures
//   node scripts/testid-census.mjs --list                sorted list (baseline format)
//   node scripts/testid-census.mjs --check <baseline>    fails if an identifier has disappeared
//   node scripts/testid-census.mjs --list > <baseline>   regenerates the baseline
//
// Three families, counted separately:
//   static   `data-testid="x"` or `"data-testid": "x"`: literal. This is the figure
//            comparable to those of Lots 5 and 5c (193 at Lot 5c).
//   prop     literal passed through a prop ending in `testId` (`testId="x"`,
//            `primaryTestId="x"`, `testId: "x"`): the component that receives it sets
//            it as `data-testid`. A real identifier, but absent from the "static" figure.
//            Also counts each literal of an object prop ending in `testIds`
//            (`testIds={{ minus: "a", plus: "b" }}`, since v2.5.1, D32).
//   dynamic  template `data-testid={`a-${x}`}` or template prop: the real identifier
//            depends on a runtime value. Left out of the identifier totals and
//            counted separately as a pattern (`${…}` becomes `*`).
// A non-literal expression (`data-testid={testId}`) relays a prop: it is neither
// counted nor listed, like a literal inside a condition
// (`data-testid={desktop ? "x" : undefined}`, a single case). The `*.test.*` files of src/ are ignored.
//
// A baseline is a list of `family<TAB>identifier` lines. The check only looks at
// disappearances: a missing identifier may break the e2e tests, an extra one is the
// normal course of a lot.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

const STRING = String.raw`"([^"\n]*)"`;
const TEMPLATE = "`([^`\\n]*)`";
const ATTRIBUTE = String.raw`(?:data-testid|[A-Za-z]*[tT]estId)`;
const STATIC_RE = new RegExp(String.raw`["']?data-testid["']?\s*(?:=|:)\s*\{?\s*${STRING}`, "g");
const PROP_RE = new RegExp(String.raw`\b[A-Za-z]*[tT]estId\s*(?:=|:)\s*\{?\s*${STRING}`, "g");
const PROP_OBJECT_RE = /\b[A-Za-z]*[tT]estIds\s*=\s*\{\{([^}]*)\}\}/g;
const OBJECT_VALUE_RE = new RegExp(String.raw`:\s*${STRING}`, "g");
const DYNAMIC_RE = new RegExp(String.raw`${ATTRIBUTE}["']?\s*(?:=|:)\s*\{?\s*${TEMPLATE}`, "g");

function matches(regex, source) {
  return [...source.matchAll(regex)].map((m) => m[1]);
}

/** Identifiers of a source, by family, with duplicates (one entry per mention). */
export function scanSource(source) {
  const staticIds = matches(STATIC_RE, source);
  const propIds = matches(PROP_RE, source).concat(
    matches(PROP_OBJECT_RE, source).flatMap((body) => matches(OBJECT_VALUE_RE, body)),
  );
  const dynamic = matches(DYNAMIC_RE, source)
    .filter((template) => template.includes("${"))
    .map((template) => template.replace(/\$\{[^}]*\}/g, "*"));
  return { static: staticIds, prop: propIds, dynamic };
}

/** Adds up the mentions of several files. */
export function mergeScans(scans) {
  const merged = { static: [], prop: [], dynamic: [] };
  for (const scan of scans) {
    for (const family of Object.keys(merged)) merged[family].push(...scan[family]);
  }
  return merged;
}

/**
 * Raw mentions, sorted distinct ones, by family.
 * @returns {Record<string, { mentions: number, distinct: string[] }>}
 */
export function summarize(scan) {
  const out = {};
  for (const family of Object.keys(scan)) {
    out[family] = { mentions: scan[family].length, distinct: [...new Set(scan[family])].sort() };
  }
  return out;
}

export function formatList(summary) {
  const lines = [];
  for (const family of Object.keys(summary)) {
    for (const id of summary[family].distinct) lines.push(`${family}\t${id}`);
  }
  return lines.join("\n") + "\n";
}

export function parseList(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.startsWith("#"))
    .map((line) => line.trim());
}

/** Baseline lines that are no longer in the current list. */
export function missingFromCurrent(referenceLines, currentLines) {
  const current = new Set(currentLines);
  return referenceLines.filter((line) => !current.has(line));
}

function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(full);
  }
  return files.sort();
}

function censusOfSrc() {
  return summarize(mergeScans(sourceFiles(SRC_DIR).map((f) => scanSource(readFileSync(f, "utf8")))));
}

function describe(summary) {
  const rows = Object.entries(summary).map(
    ([family, { mentions, distinct }]) => `${family.padEnd(8)} ${distinct.length} distinct, ${mentions} mentions`,
  );
  return rows.join("\n") + "\n";
}

function main(argv) {
  const summary = censusOfSrc();
  const checkAt = argv.indexOf("--check");
  if (checkAt >= 0) {
    const reference = parseList(readFileSync(argv[checkAt + 1], "utf8"));
    const missing = missingFromCurrent(reference, parseList(formatList(summary)));
    if (missing.length === 0) {
      process.stdout.write(`No identifier has disappeared (${reference.length} in the baseline).\n`);
      return 0;
    }
    process.stderr.write(`Identifiers that have disappeared:\n${missing.join("\n")}\n`);
    return 1;
  }
  process.stdout.write(argv.includes("--list") ? formatList(summary) : describe(summary));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
