import type { CardRow, CardSetRow, DeckStatus, LocalStockEntry } from "./offline/vtes";
export type { DeckStatus };
import type { RejectionCode } from "./offline/core";
import { formatDate, intlTag, t } from "./i18n";

/** Interface labels of the contract values, in the active language. */

export const CATEGORY_LABELS = { crypt: t("common.categoryCrypt"), library: t("common.categoryLibrary") } as const;

export const DECK_STATUS_LABELS: Record<DeckStatus, string> = {
  draft: t("common.deckStatusDraft"),
  active: t("common.deckStatusActive"),
};

/** Motif d'un refus, en clair ; le texte du service (`message`) le précise. */
export const REJECTION_LABELS: Record<RejectionCode, string> = {
  not_found: t("common.rejectionNotFound"),
  conflict: t("common.rejectionConflict"),
  invalid: t("common.rejectionInvalid"),
  unresolved_client_ref: t("common.rejectionUnresolvedRef"),
  mismatched_replay: t("common.rejectionReplay"),
  invalid_request: t("common.rejectionRequest"),
};

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count > 1 ? many : one}`;
}

/** « Theo Bell (G2, Adv) » : le nom ne suffit pas à désigner un vampire (`docs/lots/00-02-socle/decisions.md`). */
export function cardLabel(card: Pick<CardRow, "name" | "groupCode" | "advanced" | "category">): string {
  if (card.category !== "crypt" || !card.groupCode) return card.name;
  return `${card.name} (${card.groupCode}${card.advanced ? ", Adv" : ""})`;
}

export function stockEntryLabel(entry: Pick<LocalStockEntry, "cardName" | "cardId">): string {
  return entry.cardName ?? t("common.cardNumber", { id: entry.cardId });
}

/** Libellé d'une extension du catalogue (Lot 4) : abréviation, puis nom complet s'il est connu. */
export function cardSetLabel(set: Pick<CardSetRow, "abbrev" | "fullName">): string {
  return set.fullName ? `${set.abbrev} — ${set.fullName}` : set.abbrev;
}

/** Libellé d'une extension à partir de son seul identifiant, tant que le miroir local n'a pas de nom. */
export function cardSetLabelById(id: number, sets: ReadonlyMap<number, CardSetRow>): string {
  const set = sets.get(id);
  return set ? cardSetLabel(set) : t("common.setNumber", { id });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(intlTag(), { dateStyle: "short", timeStyle: "short" });
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString(intlTag(), { timeStyle: "medium" });
}

/** « 24/10 » : jour et mois, pour les libellés de parties (Lot 7). */
export function formatDayMonth(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDate(date, { day: "2-digit", month: "2-digit" });
}
