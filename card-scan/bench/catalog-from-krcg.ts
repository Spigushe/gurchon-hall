// Construit `scan-catalog.json` depuis krcg.
//
//   node bench/catalog-from-krcg.ts [--from-dir <dossier>] [--out <fichier>]
//
// Sans --from-dir, télécharge vtes.json et expansions.json depuis
// static.krcg.org (les mêmes adresses que l'import du back) ; avec, lit les
// deux fichiers dans le dossier donné.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { catalogFromKrcg } from "./krcg.ts";
import type { KrcgCard, KrcgExpansion } from "./krcg.ts";

const SOURCES = {
  cards: "https://static.krcg.org/data/v5/vtes.json",
  expansions: "https://static.krcg.org/data/v5/expansions.json",
};

async function load<T>(url: string, fromDir: string | undefined, file: string): Promise<T> {
  if (fromDir) return JSON.parse(await readFile(join(fromDir, file), "utf8")) as T;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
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
const catalog = catalogFromKrcg(cards, expansions);
await writeFile(values.out, JSON.stringify(catalog));
console.log(`${catalog.length} cartes écrites dans ${values.out}`);
