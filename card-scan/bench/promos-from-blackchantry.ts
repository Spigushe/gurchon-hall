// Construit `data/promos.json` depuis la page des promos de Black Chantry, et
// dit lesquelles krcg ne connaît pas.
//
//   node bench/promos-from-blackchantry.ts [--page <fichier.html>]
//        [--cards <vtes.json>] [--out <fichier>]
//
// Sans --page ni --cards, télécharge la page et le vtes.json de krcg.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import type { KrcgCard } from "./krcg.ts";
import { parsePromos } from "./promos.ts";
import type { PromoCard } from "./promos.ts";

const PAGE = "https://www.blackchantry.com/promo-cards/";
const CARDS = "https://static.krcg.org/data/v5/vtes.json";
/** En dessous, la page a sans doute changé de forme : rien n'est écrit. */
const FEWEST = 150;

const { values } = parseArgs({
  options: {
    page: { type: "string" },
    cards: { type: "string" },
    out: { type: "string", default: "data/promos.json" },
  },
});

async function load(url: string, file: string | undefined): Promise<string> {
  if (file) return readFile(file, "utf8");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
  return response.text();
}

const cards = JSON.parse(await load(CARDS, values.cards)) as (KrcgCard & PromoCard)[];
const { promos, unmatched } = parsePromos(await load(PAGE, values.page), cards);
if (promos.length < FEWEST) {
  throw new Error(`Seulement ${promos.length} promos lues (au moins ${FEWEST} attendues) : la page a-t-elle changé ?`);
}

// Ordre stable : un diff ne montre que ce qui a changé.
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
promos.sort((a, b) => a.cardId - b.cardId || compare(a.listed, b.listed) || compare(a.details.join(), b.details.join()));
await mkdir(dirname(values.out), { recursive: true });
await writeFile(values.out, `${JSON.stringify({ source: PAGE, promos, unmatched: unmatched.sort() }, null, 1)}\n`);

const inKrcg = new Set(
  cards.filter((card) => card.prints?.some((print) => /^(Promo|PP|POD)/.test(print.set.code))).map((card) => card.id),
);
const missing = new Set(promos.filter((promo) => !inKrcg.has(promo.cardId)).map((promo) => promo.cardId));
console.log(`${promos.length} promos écrites dans ${values.out}, ${unmatched.length} lignes non identifiées`);
console.log(`${missing.size} cartes avec une promo sur la page et aucune chez krcg`);
