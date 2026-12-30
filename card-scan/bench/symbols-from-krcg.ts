// Construit `symbols.json`, les modèles des symboles d'extension, depuis les
// scans de krcg. Le fichier reste hors du dépôt : ce sont des morceaux de cartes.
//
//   node bench/symbols-from-krcg.ts [--exclude <labels.json>] [--out symbols.json]
//
// --exclude écarte les cartes d'un jeu d'étude, pour ne pas mesurer une photo
// contre le scan de sa propre carte.
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import jpeg from "jpeg-js";
import { crop, outline, SCAN_HEIGHT, SCAN_WIDTH, SYMBOL_PLACE, SYMBOL_SIZE, symbolOf } from "../src/symbols/setSymbol.ts";
import type { SymbolTemplate } from "../src/symbols/setSymbol.ts";
import type { CardKind } from "../src/types.ts";

const CARDS = "https://static.krcg.org/data/v5/vtes.json";
/** Scans par extension et par type de carte. */
const PER_SET = 3;
/** La taille du symbole varie un peu d'une impression à l'autre. */
const SCALES = [0.9, 1, 1.1];

interface Card {
  id: number;
  kind: string;
  prints?: { set: { code: string }; url?: string | null }[];
}

const { values } = parseArgs({
  options: { exclude: { type: "string" }, out: { type: "string", default: "symbols.json" } },
});

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
  return response;
}

const excluded = new Set<number>(
  values.exclude ? (JSON.parse(await readFile(values.exclude, "utf8")) as { cardId: number }[]).map((l) => l.cardId) : [],
);
const cards = ((await (await get(CARDS)).json()) as Card[]).filter((card) => !excluded.has(card.id));
cards.sort((a, b) => a.id - b.id);

// Des cartes réparties sur toute l'extension, les mêmes d'une fois sur l'autre.
const pools = new Map<string, { setCode: string; kind: CardKind; urls: string[] }>();
for (const card of cards) {
  const kind: CardKind = card.kind === "Crypt" ? "crypt" : "library";
  for (const print of card.prints ?? []) {
    if (!print.url || !symbolOf(print.set.code)) continue;
    const key = `${print.set.code} ${kind}`;
    const pool = pools.get(key) ?? { setCode: print.set.code, kind, urls: [] };
    pool.urls.push(print.url);
    pools.set(key, pool);
  }
}

const templates: SymbolTemplate[] = [];
for (const { setCode, kind, urls } of pools.values()) {
  const step = Math.max(1, Math.floor(urls.length / PER_SET));
  for (const url of urls.filter((_, i) => i % step === 0).slice(0, PER_SET)) {
    const { width, height, data } = jpeg.decode(Buffer.from(await (await get(url)).arrayBuffer()), { useTArray: true });
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i += 1) {
      gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
    }
    const [sx, sy] = [width / SCAN_WIDTH, height / SCAN_HEIGHT];
    const place = SYMBOL_PLACE[kind];
    const patch = crop(
      { width, height, data: gray },
      {
        x: (place.x * SCAN_WIDTH - SYMBOL_SIZE.width / 2) * sx,
        y: (place.y * SCAN_HEIGHT - SYMBOL_SIZE.height / 2) * sy,
        width: SYMBOL_SIZE.width * sx,
        height: SYMBOL_SIZE.height * sy,
      },
      SYMBOL_SIZE.width,
      SYMBOL_SIZE.height,
    );
    for (const scale of SCALES) {
      const sized = crop(patch, { x: 0, y: 0, width: patch.width, height: patch.height }, Math.round(patch.width * scale), Math.round(patch.height * scale));
      const values = outline(sized).map((value) => Math.round(value * 1e5) / 1e5);
      templates.push({ symbol: symbolOf(setCode)!, kind, width: sized.width, height: sized.height, values });
    }
  }
}
await writeFile(values.out, JSON.stringify(templates));
console.log(`${templates.length} modèles écrits dans ${values.out}`);
