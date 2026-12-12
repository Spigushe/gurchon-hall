import type { ScanCard, ScanPrinting } from "../src/types.ts";

/** Les champs de `vtes.json` (krcg, v5) que la conversion lit. */
export interface KrcgCard {
  id: number;
  printed_name: string;
  kind: string;
  group?: string | null;
  advanced?: boolean | null;
  i18n?: Record<string, { name: string }>;
  prints?: {
    set: { code: string };
    occurrences?: { date?: string | null }[];
  }[];
}

/** Les champs de `expansions.json` (krcg, v5) que la conversion lit. */
export interface KrcgExpansion {
  code: string;
  name: string;
  company?: string | null;
  release_date?: string | null;
}

function printingOf(
  print: NonNullable<KrcgCard["prints"]>[number],
  expansions: Map<string, KrcgExpansion>,
): ScanPrinting {
  const expansion = expansions.get(print.set.code);
  const dates = [
    expansion?.release_date,
    ...(print.occurrences ?? []).map((occurrence) => occurrence.date),
  ].filter((date): date is string => Boolean(date));
  return {
    setCode: print.set.code,
    setName: expansion?.name ?? print.set.code,
    company: expansion?.company ?? "",
    dates: [...new Set(dates)].sort(),
  };
}

/** Convertit le catalogue de krcg au format de card-scan. Pure. */
export function catalogFromKrcg(cards: KrcgCard[], expansionList: KrcgExpansion[]): ScanCard[] {
  const expansions = new Map(expansionList.map((expansion) => [expansion.code, expansion]));
  return cards.map((card) => ({
    id: card.id,
    name: card.printed_name,
    kind: card.kind === "Crypt" ? "crypt" : "library",
    group: card.group ?? null,
    advanced: Boolean(card.advanced),
    translatedNames: Object.fromEntries(
      Object.entries(card.i18n ?? {}).map(([language, translation]) => [language, translation.name]),
    ),
    printings: (card.prints ?? []).map((print) => printingOf(print, expansions)),
  }));
}
