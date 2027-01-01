import type { ScanCard, ScanPrinting } from "gurchon-card-scan";
import type { CardSetRow, SearchCatalog } from "../../offline/vtes";

/** A printing with the identifier of its set in the application. */
export interface AppScanPrinting extends ScanPrinting {
  setId: number;
}

/** A card of the scan catalogue, with the VEKN identifier that links it to its translated texts. */
export interface AppScanCard extends ScanCard {
  veknId: number;
  printings: AppScanPrinting[];
}

/** Translated texts by VEKN identifier, then by language (`card-scan/data/translated-texts.json`). */
export type TranslatedTexts = Record<string, Record<string, string>>;

/** As on the server: a promo is never proposed before a real set. */
const isPromoSet = (set: CardSetRow | undefined) => /^promo/i.test(set?.fullName ?? "");

function printingOf(setId: number, set: CardSetRow | undefined): AppScanPrinting {
  return {
    setId,
    // The krcg code: set symbols are found by it.
    setCode: set?.abbrev ?? String(setId),
    setName: set?.fullName ?? "",
    company: set?.company ?? "",
    dates: set?.releaseDate ? [set.releaseDate] : [],
    promo: isPromoSet(set),
  };
}

/**
 * The catalogue of the local mirror in the format of gurchon-card-scan. The mirror only holds the
 * English texts; the worker adds the translated ones (`withTranslatedTexts`).
 */
export function scanCardsFrom(
  catalog: Pick<SearchCatalog, "cards">,
  sets: ReadonlyMap<number, CardSetRow>,
): AppScanCard[] {
  return catalog.cards.map(
    ({ card, details }): AppScanCard => ({
      id: card.id,
      veknId: card.veknId,
      name: card.name,
      kind: card.category,
      group: card.groupCode,
      advanced: card.advanced,
      translatedNames: Object.fromEntries(
        (details?.translatedNames ?? []).map(({ languageCode, name }) => [languageCode.toLowerCase(), name]),
      ),
      texts: details?.cardText ? { en: details.cardText } : {},
      printings: card.cardSetIds.map((id) => printingOf(id, sets.get(id))),
    }),
  );
}

export function withTranslatedTexts(cards: AppScanCard[], texts: TranslatedTexts): AppScanCard[] {
  return cards.map((card) => ({ ...card, texts: { ...card.texts, ...texts[String(card.veknId)] } }));
}
