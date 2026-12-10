import { plural } from "../../labels";
import type { InventoryKey } from "../../offline/vtes";
import type { DeckMissing, MissingResult, TakeLine } from "./missingCards";

/** Textes de la page des manques (Lot 17), sans React. */

/** Rappel affiché avec les exports : le statut POD ne vaut que pour le dernier import du catalogue. */
export const DRIVE_THRU_REMINDER =
  "Le statut « disponible en POD » vient du catalogue importé, à jour de son dernier import : vérifiez chaque carte sur DriveThruCards au moment de commander.";

/** Titre de la vue d'un seul deck. */
export const SINGLE_DECK_EMPTY =
  "Ce deck ne joue aucun proxy, ou il est archivé : rien ne lui manque.";

export const ALL_DECKS_EMPTY =
  "Aucun deck non archivé ne joue de proxy : rien à prendre, rien à commander.";

/** « Non rangé : 2 · Classeur bleu : 1 » : où prendre les exemplaires d'une carte. */
export function takeDetail(line: TakeLine, nameOf: (key: InventoryKey) => string): string {
  return line.from.map((source) => `${nameOf(source.inventory)} : ${source.count}`).join(" · ");
}

/** Total d'exemplaires d'une liste de lignes. */
export const totalOf = (lines: ReadonlyArray<{ quantity: number }>) => lines.reduce((sum, line) => sum + line.quantity, 0);

/** « 4 exemplaires à prendre, 6 à commander » (la ligne sous le titre). */
export function summaryText(result: MissingResult): string {
  const take = totalOf(result.toTake);
  const order = totalOf(result.toOrder.pod) + totalOf(result.toOrder.notPod) + totalOf(result.toOrder.unknown);
  if (take === 0 && order === 0) return "Rien ne manque";
  const parts = [];
  if (take > 0) parts.push(`${plural(take, "exemplaire")} à prendre`);
  if (order > 0) parts.push(`${plural(order, "exemplaire")} à commander`);
  return parts.join(", ");
}

/** Ce qu'un deck prend et commande, tous ses proxies confondus. */
export function deckTotals(entry: DeckMissing): { take: number; order: number } {
  return entry.cards.reduce((sum, card) => ({ take: sum.take + card.take, order: sum.order + card.order }), {
    take: 0,
    order: 0,
  });
}

/** Une ligne d'export : « 3x Nom » ; le nombre de cartes distinctes et d'exemplaires d'un texte. */
export function exportCount(text: string): { cards: number; copies: number } {
  const lines = text === "" ? [] : text.split("\n");
  return {
    cards: lines.length,
    copies: lines.reduce((sum, line) => sum + Number(/^(\d+)x /.exec(line)?.[1] ?? 0), 0),
  };
}
