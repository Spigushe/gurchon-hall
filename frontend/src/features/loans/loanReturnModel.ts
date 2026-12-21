import type { LoanReturnLineInput, LocalLoan, LocalLoanLine } from "../../offline/vtes";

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
  if (day === "") problems.push("Indiquez le jour du retour.");
  else if (day < loan.lentOn) problems.push("Le retour précède le jour du prêt.");
  if (total === 0) problems.push("Choisissez au moins une carte à rendre.");
  return problems;
}
