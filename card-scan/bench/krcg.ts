import type { ScanCard, ScanPrinting } from "../src/types.ts";

/** The fields of `vtes.json` (krcg, v5) that the conversion reads. */
export interface KrcgCard {
  id: number;
  printed_name: string;
  kind: string;
  group?: string | null;
  advanced?: boolean | null;
  text?: string | null;
  flavor?: string | null;
  i18n?: Record<string, { name: string; text?: string | null; flavor?: string | null }>;
  prints?: {
    set: { code: string };
    /** `bundle` designates the preconstructed deck (`PL`: Lasombra, `PH`: Hecata). */
    occurrences?: { date?: string | null; bundle?: string | null }[];
  }[];
}

/** The fields of `expansions.json` (krcg, v5) that the conversion reads. */
export interface KrcgExpansion {
  code: string;
  name: string;
  company?: string | null;
  release_date?: string | null;
}

/**
 * Reprints that krcg files under an older set without dating them: the Lasombra and Hecata decks of
 * Fifth Edition carry “© 2024”. Only the year matters; the day is not known.
 */
const LATER_PRECONS: Record<string, { bundles: string[]; date: string }> = {
  V5: { bundles: ["PL", "PH"], date: "2024-01-01" },
};

function printingOf(
  print: NonNullable<KrcgCard["prints"]>[number],
  expansions: Map<string, KrcgExpansion>,
): ScanPrinting {
  const expansion = expansions.get(print.set.code);
  const later = LATER_PRECONS[print.set.code];
  const reprinted = (print.occurrences ?? []).some((occurrence) => later?.bundles.includes(occurrence.bundle ?? ""));
  const dates = [
    reprinted ? later?.date : null,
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

/** The texts of a card by language, those that exist. */
function textsOf(card: KrcgCard): Record<string, string> {
  const versions = Object.entries({ en: card, ...card.i18n }).map(
    ([language, version]) => [language, [version.text, version.flavor].filter(Boolean).join("\n")] as const,
  );
  return Object.fromEntries(versions.filter(([, text]) => text));
}

/** Converts the krcg catalogue to the card-scan format. Pure. */
export function catalogFromKrcg(cards: KrcgCard[], expansionList: KrcgExpansion[]): ScanCard[] {
  const expansions = new Map(expansionList.map((expansion) => [expansion.code, expansion]));
  return cards.map((card) => {
    const texts = textsOf(card);
    return {
      id: card.id,
      name: card.printed_name,
      kind: card.kind === "Crypt" ? "crypt" : "library",
      group: card.group ?? null,
      advanced: Boolean(card.advanced),
      translatedNames: Object.fromEntries(
        Object.entries(card.i18n ?? {}).map(([language, translation]) => [language, translation.name]),
      ),
      printings: (card.prints ?? []).map((print) => printingOf(print, expansions)),
      ...(Object.keys(texts).length ? { texts } : {}),
    };
  });
}
