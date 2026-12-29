import { plural } from "../../../labels";
import { borrowedSentence } from "../../loans/borrowedPick";
import type { StockServeSummary } from "./stockServeTypes";

/** Libellés du formulaire de service des cartes (lot Import VDB, A3), sans React. */

export const STOCK_SERVE_TITLE = "Prendre à la collection";

export const STOCK_SERVE_HINT =
  "Rien n'est pris sans votre choix. Montez le compteur d'une impression pour mettre ses exemplaires libres dans le deck à la place de proxies.";

export const STOCK_SERVE_NOTHING = "Rien n'est choisi : aucune carte n'est prise à la collection.";

/** Les exemplaires empruntés qui entrent dans le deck. */
export const borrowedCount = (summary: Pick<StockServeSummary, "borrowed">) =>
  (summary.borrowed ?? []).reduce((sum, item) => sum + item.count, 0);

/** Les proxies que le plan remplace : pris à la collection ou empruntés. */
export const servedCount = (summary: Pick<StockServeSummary, "taken" | "borrowed">) =>
  summary.taken + borrowedCount(summary);

/** « 31 cartes restent en proxy, rien de libre » (une carte seule : « 1 carte reste en proxy, rien de libre »). */
export function idleCardsLabel(count: number): string {
  return `${plural(count, "carte reste", "cartes restent")} en proxy, rien de libre`;
}

/** « 3 exemplaires déplacés de Classeur Toreador vers Non rangé » : une phrase par rangement d'origine. */
function movedText(summary: StockServeSummary, unsortedName: string): string {
  return summary.moved
    .map(({ inventoryName, count }) => `${plural(count, "exemplaire déplacé", "exemplaires déplacés")} de ${inventoryName} vers ${unsortedName}`)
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
  if (summary.taken > 0) lines.push(`${plural(summary.taken, "exemplaire pris", "exemplaires pris")} à la collection.`);
  if (summary.moved.length > 0) lines.push(`${movedText(summary, unsortedName)}.`);
  if (summary.borrowed) lines.push(borrowedSentence(summary.borrowed));
  lines.push(
    summary.remaining > 0
      ? `${plural(summary.remaining, "exemplaire reste", "exemplaires restent")} en proxy.`
      : "Plus aucun proxy à remplacer.",
  );
  return lines;
}

/** Ce que « Prendre au stock » dit quand rien n'est libre, pour ne pas laisser l'utilisateur sans explication. */
/** L'aide du bouton « Prendre au stock » du détail d'une carte (P10). */
export function takeCardHint(free: number, borrowed = 0): string {
  if (free === 0) {
    return `${plural(borrowed, "carte empruntée", "cartes empruntées")} sans deck : ${borrowed > 1 ? "elles remplacent" : "elle remplace"} des proxies de cette carte, sans retirer la ligne`;
  }
  return `${free} ${free > 1 ? "exemplaires libres" : "exemplaire libre"} en collection : ${free > 1 ? "ils remplacent" : "il remplace"} des proxies de cette carte, sans retirer la ligne`;
}

export const SERVE_NOTHING_FREE =
  "Aucun exemplaire libre de ces cartes dans votre collection : les proxies restent des proxies. Ajoutez des cartes à la collection ou libérez-en depuis un autre deck.";
