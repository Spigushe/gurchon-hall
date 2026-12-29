import { useMemo, useState } from "react";
import {
  borrowedSources,
  useLocalLoans,
  useLocalPlayers,
  type BorrowIntent,
  type BorrowedSource,
} from "../../offline/vtes";
import { personName } from "./loansModel";

/**
 * Les cartes empruntées proposées à un deck (v2.5.1, D24, C45) : un emprunt et une
 * impression, avec le nom du prêteur. Lecture locale (`borrowedSources`) ; le choix
 * reste à l'utilisateur, les libres d'abord (C37).
 */

export interface BorrowedOption extends BorrowedSource {
  lender: string;
}

/** Ce qu'une phrase dit d'un prêteur : son nom et les exemplaires qu'il prête à ce geste. */
export interface LenderCount {
  lender: string;
  count: number;
}

interface Impression {
  languageCode: string;
  cardSetId: number;
}

/** Toutes les cartes empruntées sans deck, `undefined` tant que les prêts ne sont pas lus. */
export function useBorrowedOptions(): BorrowedOption[] | undefined {
  const loans = useLocalLoans({ direction: "in", state: "running" });
  const players = useLocalPlayers();
  return useMemo(
    () => loans && borrowedSources(loans).map((source) => ({ ...source, lender: personName(players, source) })),
    [loans, players],
  );
}

/** Les cartes empruntées d'une carte choisie, et le nombre voulu pour ce geste (picker et Chercher). */
export function useBorrowedChoice(cardId: number | null) {
  const all = useBorrowedOptions();
  const [lent, setLent] = useState(0);
  const options = useMemo(() => (all ?? []).filter((option) => option.cardId === cardId), [all, cardId]);
  return { options, lent, setLent };
}

export const printingOptions = (options: readonly BorrowedOption[], printing: Impression) =>
  options.filter(
    (option) => option.languageCode === printing.languageCode && option.cardSetId === printing.cardSetId,
  );

export const availableBorrowed = (options: readonly BorrowedOption[]) =>
  options.reduce((sum, option) => sum + option.quantity, 0);

/** L'intention d'un nombre d'exemplaires d'une source. */
export const intentOf = (source: BorrowedSource, quantity: number): BorrowIntent => ({
  loan: source.loan,
  cardId: source.cardId,
  languageCode: source.languageCode,
  cardSetId: source.cardSetId,
  quantity,
});

/** `count` exemplaires répartis sur les emprunts d'une même impression, le plus ancien d'abord. */
export function allocateBorrows(
  options: readonly BorrowedOption[],
  count: number,
): { borrows: BorrowIntent[]; lenders: LenderCount[] } {
  const borrows: BorrowIntent[] = [];
  const lenders: LenderCount[] = [];
  let left = count;
  for (const option of options) {
    const taken = Math.min(left, option.quantity);
    if (taken <= 0) continue;
    borrows.push(intentOf(option, taken));
    lenders.push({ lender: option.lender, count: taken });
    left -= taken;
  }
  return { borrows, lenders };
}

/** Les exemplaires par prêteur, du plus grand nombre au plus petit, puis par nom (D35). */
function byLender(lenders: readonly LenderCount[]): LenderCount[] {
  const totals = new Map<string, number>();
  for (const { lender, count } of lenders) totals.set(lender, (totals.get(lender) ?? 0) + count);
  return [...totals]
    .map(([lender, count]) => ({ lender, count }))
    .sort((a, b) => b.count - a.count || a.lender.localeCompare(b.lender, "fr"));
}

/** « 1 carte empruntée à Paul entre dans le deck à la place d'un proxy : … » (C45, D35). */
export function borrowedSentence(lenders: readonly LenderCount[]): string {
  const sorted = byLender(lenders);
  const total = sorted.reduce((sum, item) => sum + item.count, 0);
  if (total === 1) {
    return `1 carte empruntée à ${sorted[0].lender} entre dans le deck à la place d'un proxy : elle reste dans « Mes prêts » jusqu'à son retour.`;
  }
  const who =
    sorted.length === 1
      ? `à ${sorted[0].lender}`
      : `(${sorted.map(({ lender, count }) => `${count} à ${lender}`).join(", ")})`;
  return `${total} cartes empruntées ${who} entrent dans le deck à la place de proxies : elles restent dans « Mes prêts » jusqu'à leur retour.`;
}
