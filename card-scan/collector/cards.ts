/** Le catalogue côté collecte : chargement et recherche par nom. */
import { readFile } from "node:fs/promises";
import { foldText } from "../src/text/fold.ts";
import type { ScanCard } from "../src/types.ts";

export const SEARCH_LIMIT = 20;

/** Une carte telle que la page la reçoit. */
export interface PublicCard {
  id: number;
  name: string;
  translatedNames: Record<string, string>;
  kind: ScanCard["kind"];
  group: string | null;
  advanced: boolean;
  printings: { setCode: string; setName: string; dates: string[] }[];
}

export function publicCard(card: ScanCard): PublicCard {
  return {
    id: card.id,
    name: card.name,
    translatedNames: card.translatedNames,
    kind: card.kind,
    group: card.group,
    advanced: card.advanced,
    printings: card.printings.map(({ setCode, setName, dates }) => ({ setCode, setName, dates })),
  };
}

export async function loadCatalog(path: string): Promise<ScanCard[]> {
  const cards = JSON.parse(await readFile(path, "utf8")) as ScanCard[];
  const usable =
    Array.isArray(cards) &&
    cards.length > 0 &&
    cards.every((c) => typeof c?.id === "number" && typeof c.name === "string" && Array.isArray(c.printings));
  if (!usable) throw new Error("ce n'est pas un catalogue de cartes");
  return cards;
}

export type CardSearch = (query: string) => ScanCard[];

/** Recherche sur le nom anglais et les traductions, repliés ; les préfixes d'abord. */
export function createCardSearch(catalog: ScanCard[]): CardSearch {
  const index = [...catalog]
    .sort((a, b) => a.name.localeCompare(b.name, "en"))
    .map((card) => ({ card, names: [card.name, ...Object.values(card.translatedNames)].map(foldText) }));
  return (query) => {
    const needle = foldText(query);
    if (!needle) return [];
    const starting: ScanCard[] = [];
    const containing: ScanCard[] = [];
    for (const { card, names } of index) {
      if (names.some((name) => name.startsWith(needle))) starting.push(card);
      else if (names.some((name) => name.includes(needle))) containing.push(card);
    }
    return [...starting, ...containing].slice(0, SEARCH_LIMIT);
  };
}
