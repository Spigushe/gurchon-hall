import { t } from "../../../i18n/translate";
import { borrowedSentence } from "../../loans/borrowedPick";
import type { StockServeSummary } from "./stockServeTypes";

/** Libellés du formulaire de service des cartes (lot Import VDB, A3), sans React. */

export const STOCK_SERVE_TITLE = t("decks.serveTitle");

export const STOCK_SERVE_HINT = t("decks.serveHint");

export const STOCK_SERVE_NOTHING = t("decks.serveNothing");

/** Les exemplaires empruntés qui entrent dans le deck. */
export const borrowedCount = (summary: Pick<StockServeSummary, "borrowed">) =>
  (summary.borrowed ?? []).reduce((sum, item) => sum + item.count, 0);

/** Les proxies que le plan remplace : pris à la collection ou empruntés. */
export const servedCount = (summary: Pick<StockServeSummary, "taken" | "borrowed">) =>
  summary.taken + borrowedCount(summary);

/** « 31 cartes restent en proxy, rien de libre » (une carte seule : « 1 carte reste en proxy, rien de libre »). */
export function idleCardsLabel(count: number): string {
  return t("decks.idleCards", { count });
}

/** « 3 exemplaires déplacés de Classeur Toreador vers Non rangé » : une phrase par rangement d'origine. */
function movedText(summary: StockServeSummary, unsortedName: string): string {
  return summary.moved
    .map(({ inventoryName, count }) => t("decks.movedCopies", { count, name: inventoryName, unsorted: unsortedName }))
    .join(", ");
}

/**
 * Le résumé avant d'écrire : ce qui est pris, ce qui est transféré et d'où, ce
 * qui reste en proxy. Une phrase par
 * entrée du tableau rendu.
 */
export function summaryLines(summary: StockServeSummary, unsortedName: string): string[] {
  if (servedCount(summary) === 0) return [STOCK_SERVE_NOTHING];
  const lines: string[] = [];
  if (summary.taken > 0) lines.push(t("decks.takenCopies", { count: summary.taken }));
  if (summary.moved.length > 0) lines.push(`${movedText(summary, unsortedName)}.`);
  if (summary.borrowed) lines.push(borrowedSentence(summary.borrowed));
  lines.push(
    summary.remaining > 0
      ? t("decks.remainingProxies", { count: summary.remaining })
      : t("decks.noProxyToReplace"),
  );
  return lines;
}

/** Ce que « Prendre dans la collection » dit quand rien n'est libre, pour ne pas laisser l'utilisateur sans explication. */
/** L'aide du bouton « Prendre dans la collection » du détail d'une carte (P10). */
export function takeCardHint(free: number, borrowed = 0): string {
  if (free === 0) return t("decks.takeHintBorrowed", { count: borrowed });
  return t("decks.takeHintFree", { count: free });
}

export const SERVE_NOTHING_FREE = t("decks.serveNothingFree");
