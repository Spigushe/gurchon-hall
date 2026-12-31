import { t } from "../../../i18n/translate";
import { UNSORTED_INVENTORY_LABEL } from "../../../offline/vtes/inventories";

/** Libellés du changement d'impression d'une ligne de deck (Lot 18, v2.4), sans React. */

export const REPRINT_BUTTON_TEXT = t("decks.printing");

/** Nom accessible du bouton de la ligne : « Changer l'impression de Pistol (FR) ». */
export const reprintButtonLabel = (who: string) => t("decks.changePrintingOf", { card: who });

export const REPRINT_PART_LEGEND = t("decks.whatChanges");

export const REPRINT_PART_LABELS = { proxy: t("decks.theProxies"), real: t("decks.theOwned") } as const;

export const REPRINT_OWNED_LEGEND = t("decks.inCollection");

export const REPRINT_OTHERS_LEGEND = t("decks.otherPrintings");

export const REPRINT_EXTENSION_LABEL = t("decks.set");

export const REPRINT_LANGUAGE_LABEL = t("decks.language");

export const REPRINT_EXTENSION_PLACEHOLDER = t("decks.pickSet");

/** La langue à choisir, quand l'extension est celle de la ligne et qu'aucune impression n'est encore choisie. */
export const REPRINT_LANGUAGE_PLACEHOLDER = t("decks.pickLanguage");

export const REPRINT_LOADING = t("decks.readingPrintings");

export const REPRINT_COUNT_LABEL = t("decks.howMany");

export const REPRINT_SUBMIT = t("decks.changePrinting");

export const REPRINT_CANCEL = t("decks.cancel");

export const REPRINT_SOURCES_LEGEND = t("decks.missingSourcesLegend");

/**
 * Rien à proposer : ni exemplaire libre ailleurs, ni autre impression (D16, 2026-12-13). Sur une ligne sans proxy,
 * l'explication ajoute que les proxies, eux, changent librement d'impression.
 */
export function emptyChoicesLabel(part: "proxy" | "real", lineHasProxies = true): string {
  if (part === "proxy") return t("decks.noOtherPrinting");
  const base = t("decks.noOwnedPrinting");
  return lineHasProxies ? base : `${base} ${t("decks.proxiesChangeFreely")}`;
}

/** « EN · KMW · 2 libres » : une impression de la collection (D13). */
export function ownedOptionLabel(languageCode: string, setLabel: string, free: number): string {
  return `${languageCode} · ${setLabel} · ${t("decks.freeCount", { count: free })}`;
}

/** Le nombre réglé dépassait ce que l'impression choisie a de libres (D11) : il est ramené. */
export function boundedNotice(count: number, printing: string): string {
  return t("decks.boundedNotice", { count, printing });
}

/** Ce qui manque avant de pouvoir valider (D10). */
export function missingSourcesLabel(missing: number): string {
  return t("decks.missingSources", { count: missing });
}

export const REPRINT_CHOOSE_PART = t("decks.choosePart");

export const REPRINT_CHOOSE_PRINTING = t("decks.choosePrinting");

/**
 * « Non rangé », d'où puise le deck (jusqu'au Lot 15, le rangement de tous les decks), n'en a pas assez :
 * combien il en couvre, combien viennent d'ailleurs. Nommé à l'écran depuis le 2026-12-13.
 */
export function transferHint(freeInDeck: number, need: number): string {
  return t("decks.transferHint", { unsorted: UNSORTED_INVENTORY_LABEL, count: freeInDeck, need });
}

/** La phrase qui précède la validation : ce qui va se passer. */
export function recapLabel(
  part: "proxy" | "real",
  count: number,
  target: string,
  taken: ReadonlyArray<{ name: string; quantity: number }>,
): string {
  const what = t(part === "proxy" ? "decks.proxyCount" : "decks.ownedCopyCount", { count });
  if (taken.length === 0) return t("decks.recap", { what, target, count });
  const from = taken.map(({ name, quantity }) => t("decks.quantityFrom", { quantity, name })).join(", ");
  return t("decks.recapMoved", { what, target, count, taken: from, unsorted: UNSORTED_INVENTORY_LABEL });
}
