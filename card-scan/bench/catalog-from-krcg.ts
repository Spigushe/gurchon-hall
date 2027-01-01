// Builds `scan-catalog.json` from krcg.
//
//   node bench/catalog-from-krcg.ts [--from-dir <folder>] [--out <file>]
//
// Without --from-dir, downloads vtes.json and expansions.json from static.krcg.org (the same
// addresses as the back end's import); with it, reads both files from the given folder. The
// promos of `data/promos.json`, which krcg does not have, are added.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { catalogFromKrcg } from "./krcg.ts";
import type { KrcgCard, KrcgExpansion } from "./krcg.ts";
import { withPromos } from "./promos.ts";
import type { Promo } from "./promos.ts";

const SOURCES = {
  cards: "https://static.krcg.org/data/v5/vtes.json",
  expansions: "https://static.krcg.org/data/v5/expansions.json",
};

async function load<T>(url: string, fromDir: string | undefined, file: string): Promise<T> {
  if (fromDir) return JSON.parse(await readFile(join(fromDir, file), "utf8")) as T;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

const { values } = parseArgs({
  options: {
    "from-dir": { type: "string" },
    out: { type: "string", default: "scan-catalog.json" },
  },
});

const cards = await load<KrcgCard[]>(SOURCES.cards, values["from-dir"], "vtes.json");
const expansions = await load<KrcgExpansion[]>(SOURCES.expansions, values["from-dir"], "expansions.json");
const { promos } = JSON.parse(await readFile(new URL("../data/promos.json", import.meta.url), "utf8")) as { promos: Promo[] };
const catalog = withPromos(catalogFromKrcg(cards, expansions), promos);
await writeFile(values.out, JSON.stringify(catalog));
console.log(`${catalog.length} cards written to ${values.out}`);
