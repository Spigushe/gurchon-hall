import { foldText } from "../../offline/core";
import type { InventoryKey, LocalDeckCard, LocalLoan, LocalStockLine } from "../../offline/vtes";
import { lineIdentity, type DraftLine, type LineSource } from "./loanFormModel";
import { t } from "../../i18n";

/**
 * Ce qu'une source peut prêter (Lot 14b, D4) : les exemplaires libres d'un
 * rangement (le possédé moins ce que les decks et les autres prêts y prélèvent,
 * déjà calculé par la projection de la Collection), ou les réels d'un deck qui
 * ne sont pas déjà prêtés (D12). Indicatif : le refus qui compte est celui de la
 * couche hors ligne, à l'écriture.
 */
export interface Lendable {
  cardId: number;
  cardName: string;
  languageCode: string;
  cardSetId: number;
  /** Exemplaires encore prêtables depuis cette source. */
  available: number;
}

/** Les lignes de la Collection qui ont des exemplaires libres dans ce rangement. */
export function lendableFromInventory(lines: readonly LocalStockLine[], key: InventoryKey): Lendable[] {
  return lines.flatMap((line) => {
    const zone = line.zones.find((candidate) => candidate.kind === "inventory" && candidate.inventoryKey === key);
    if (!zone || zone.count <= 0) return [];
    return [
      {
        cardId: line.cardId,
        cardName: line.cardName ?? t("loans.cardNumber", { id: line.cardId }),
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        available: zone.count,
      },
    ];
  });
}

/** Les lignes d'un deck dont des exemplaires réels possédés ne sont pas déjà prêtés (une carte empruntée ne se prête pas, C20). */
export function lendableFromDeck(cards: readonly LocalDeckCard[]): Lendable[] {
  return cards.flatMap((card) => {
    const available = card.quantity - card.proxyQuantity - (card.lentQuantity ?? 0) - (card.borrowedQuantity ?? 0);
    if (available <= 0) return [];
    return [
      {
        cardId: card.cardId,
        cardName: card.cardName ?? t("loans.cardNumber", { id: card.cardId }),
        languageCode: card.languageCode,
        cardSetId: card.cardSetId,
        available,
      },
    ];
  });
}

/**
 * Ce qui reste à prêter une fois les lignes du brouillon prises en compte. En
 * modification, `ownOutstanding` rend ce que le prêt édité tient déjà sur cette
 * impression et cette source : il se libère si on le réécrit.
 */
export function remaining(
  entry: Lendable,
  source: LineSource,
  draft: readonly DraftLine[],
  ownOutstanding: ReadonlyMap<string, number>,
): number {
  const identity = lineIdentity({ ...entry, source });
  const taken = draft.filter((line) => lineIdentity(line) === identity).reduce((sum, line) => sum + line.quantity, 0);
  return Math.max(0, entry.available + (ownOutstanding.get(identity) ?? 0) - taken);
}

/** Entrées filtrées par un texte (casse et accents ignorés), dans l'ordre reçu. */
export function matching(entries: readonly Lendable[], term: string): Lendable[] {
  const wanted = foldText(term.trim());
  return wanted === "" ? [...entries] : entries.filter((entry) => foldText(entry.cardName).includes(wanted));
}

/** Les exemplaires que le prêt édité tient déjà, par impression et source : ils se libèrent si on le réécrit. */
export function ownOutstandingOf(loan: LocalLoan | undefined): Map<string, number> {
  const own = new Map<string, number>();
  for (const line of loan?.lines ?? []) {
    const source: LineSource | null =
      line.deckKey !== null
        ? { kind: "deck", key: line.deckKey }
        : line.inventoryKey !== null
          ? { kind: "inventory", key: line.inventoryKey }
          : null;
    const identity = lineIdentity({ ...line, source });
    own.set(identity, (own.get(identity) ?? 0) + line.outstanding);
  }
  return own;
}
