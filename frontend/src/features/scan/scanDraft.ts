import type { CardRow, ScanRow } from "../../offline/vtes";

/** The fields of a card to confirm; the set is null as long as the card is not known. */
export interface ScanDraft {
  card: CardRow | null;
  languageCode: string;
  cardSetId: number | null;
}

/** Language proposed when the reading says nothing of it, whatever the account's choices. */
export const DEFAULT_SCAN_LANGUAGE = "EN";

const readLanguage = (row: ScanRow, languages: readonly string[]): string | null => {
  const code = row.reading?.languageCode;
  return code && languages.includes(code) ? code : null;
};

/** The chosen card with the set that was read if it belongs to it, else its default set. */
export function draftFor(card: CardRow, row: ScanRow, languages: readonly string[]): ScanDraft {
  const read = row.reading;
  const proposed = read?.cardIds[0] === card.id ? read.cardSetId : null;
  return {
    card,
    languageCode: readLanguage(row, languages) ?? DEFAULT_SCAN_LANGUAGE,
    cardSetId: proposed !== null && card.cardSetIds.includes(proposed) ? proposed : card.latestCardSetId,
  };
}

/** True if nothing of the proposal was right: neither the card, nor the language, nor the set. */
export function allWrong(proposed: ScanDraft | null, chosen: ScanDraft): boolean {
  return (
    proposed?.card?.id !== chosen.card?.id &&
    proposed?.languageCode !== chosen.languageCode &&
    proposed?.cardSetId !== chosen.cardSetId
  );
}

/** What the reading leaves uncertain, to check before confirming. */
export function doubtsOf(row: ScanRow, card: CardRow, languages: readonly string[]): "set" | "language" | "both" | null {
  const set = !row.reading?.setSure && card.cardSetIds.length > 1;
  const language = readLanguage(row, languages) === null;
  if (set) return language ? "both" : "set";
  return language ? "language" : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days left, the current one included, before the scan is deleted. */
export function daysLeft(takenAt: number, retentionMs: number, now: number): number {
  return Math.max(0, Math.ceil((takenAt + retentionMs - now) / DAY_MS));
}
