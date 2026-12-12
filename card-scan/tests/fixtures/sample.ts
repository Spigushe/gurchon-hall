import { readFileSync } from "node:fs";
import { catalogFromKrcg } from "../../bench/krcg.ts";
import type { KrcgCard, KrcgExpansion } from "../../bench/krcg.ts";
import type { OcrLine, ScanCard } from "../../src/types.ts";

const raw = JSON.parse(readFileSync(new URL("./krcg-sample.json", import.meta.url), "utf8")) as {
  cards: KrcgCard[];
  expansions: KrcgExpansion[];
};

/** Neuf cartes réelles de krcg : les deux de la photo d'essai et des voisines de nom. */
export const sampleCatalog: ScanCard[] = catalogFromKrcg(raw.cards, raw.expansions);

export function card(name: string): ScanCard {
  const found = sampleCatalog.find((c) => c.name === name);
  if (!found) throw new Error(`Carte absente de l'échantillon : ${name}`);
  return found;
}

const lines = (texts: string[]): OcrLine[] => texts.map((text) => ({ text, confidence: null }));

/**
 * Lectures réelles de Tesseract.js (eng + fra) sur la photo d'essai du
 * 2026-12-12 : deux cartes françaises, recadrées une à une.
 */
export const ocrConditionnement = lines([
  "Conditionnement R",
  "Conditioning A LEAT ES. Éd ares",
  "© | |",
  "MODIICATHLN",
  "Seulement utilisable durant",
  "une action de morsure.",
  "NV +2 en morsure (limité).",
  "$ +3 en morsure (limité).",
  "Ths, Jot Bridges © MD Paras. event AE pd",
]);

export const ocrFiorenza = lines([
  "Fiorenza Savona H",
  "X 2",
  "k PONE, ee",
  "por ra 51 ous rez [ump",
  "© 54 RUE VOUS recevez + | voix, S;",
  "pres VO ue d'action politique",
  "pour . VOUS recevez + voi, 7",
  "es © WU Viatyy Interactive M (guy",
]);
