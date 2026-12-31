import type { DeckKey, LoanReturnLineInput, LocalLoan, LocalLoanLine } from "../../offline/vtes";
import { t } from "../../i18n";

/** Le retour d'un prêt (Lot 14b, D6) : les lignes à rendre et ce qui empêche de l'enregistrer. */

export const keyOf = (line: LocalLoanLine) =>
  `${line.cardId}|${line.languageCode}|${line.cardSetId}|${line.deckKey ?? line.inventoryKey ?? "-"}`;

/** Les lignes à rendre : ce qui court encore, désigné comme à la saisie (impression et source). */
export function returnLinesOf(loan: LocalLoan, counts: ReadonlyMap<string, number>): LoanReturnLineInput[] {
  return loan.lines.flatMap((line) => {
    const quantity = counts.get(keyOf(line)) ?? 0;
    if (quantity <= 0) return [];
    return [
      {
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantity,
        ...(line.deckKey !== null ? { deck: line.deckKey } : {}),
        ...(line.deckKey === null && line.inventoryKey !== null ? { inventory: line.inventoryKey } : {}),
      },
    ];
  });
}

/** Ce que le retour pose comme problème, sans rien écrire. */
export function returnProblems(loan: LocalLoan, day: string, total: number): string[] {
  const problems: string[] = [];
  if (day === "") problems.push(t("loans.problemNoReturnDay"));
  else if (day < loan.lentOn) problems.push(t("loans.problemReturnEarly"));
  if (total === 0) problems.push(t("loans.problemNothingReturned"));
  return problems;
}

/**
 * Pour un emprunt qui sert des decks (D19) : combien de proxies chaque deck retrouve au retour
 * (C21). Un deck par entrée, dans l'ordre des lignes ; rien pour un prêt sortant ou une ligne sans deck.
 */
export function proxiesReturned(loan: LocalLoan, counts: ReadonlyMap<string, number>): { deck: DeckKey; count: number }[] {
  if (loan.direction !== "in") return [];
  const found = new Map<DeckKey, number>();
  for (const line of loan.lines) {
    const quantity = counts.get(keyOf(line)) ?? 0;
    if (line.deckKey === null || quantity <= 0) continue;
    found.set(line.deckKey, (found.get(line.deckKey) ?? 0) + quantity);
  }
  return [...found].map(([deck, count]) => ({ deck, count }));
}
