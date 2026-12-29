import { plural } from "../../labels";
import type { DeckKey, LocalDeck, LocalDeckCard, LocalLoan, LocalLoanLine } from "../../offline/vtes";
import { lineIdentity, type DraftLine, type LineSource } from "./loanFormModel";

/**
 * Faire servir un deck à une carte empruntée (Lot 14b, D19, C19) : la carte prend la
 * place de proxies de **même impression** dans la ligne du deck. Fonctions pures sur
 * les lignes du deck : de quoi proposer les decks et dire ce qu'il faut écrire d'abord
 * (changer l'impression des proxies, ajouter des proxies). La coupe d'une ligne d'emprunt
 * en cours est dans la couche hors ligne (`splitIntoDeck`, `loanDeck.ts`). Les refus qui comptent sont
 * ceux de la couche hors ligne (`checkLoanWrite`), à l'écriture.
 */

export interface PrintingKey {
  cardId: number;
  languageCode: string;
  cardSetId: number;
}

const samePrinting = (a: PrintingKey, b: PrintingKey) =>
  a.cardId === b.cardId && a.languageCode === b.languageCode && a.cardSetId === b.cardSetId;

/**
 * Ce qu'il faut écrire dans le deck avant l'emprunt :
 * - `ready` : la ligne de la même impression a assez de proxies ;
 * - `reprint` : `count` proxies d'une autre impression de la carte passent à celle de l'emprunt
 *   (`deck_card.reprint`, librement, C19) ;
 * - `add-proxy` : la carte (ou des proxies de plus) s'ajoute en proxy, le deck les autorisant ;
 * - `null` : le deck ne peut pas servir.
 */
export type DeckPlan =
  | { kind: "ready" }
  | { kind: "reprint"; from: PrintingKey; count: number }
  | { kind: "add-proxy"; count: number };

/** Le plan d'un deck pour `need` exemplaires de plus de cette impression ; `null` s'il ne peut pas servir. */
export function planDeck(
  lines: readonly LocalDeckCard[],
  deck: Pick<LocalDeck, "proxyAllowed" | "archivedAt">,
  card: PrintingKey,
  need: number,
): DeckPlan | null {
  if (deck.archivedAt !== null) return null;
  if (need <= 0) return { kind: "ready" };
  const same = lines.find((line) => samePrinting(line, card));
  const missing = need - (same?.proxyQuantity ?? 0);
  if (missing <= 0) return { kind: "ready" };
  const other = lines
    .filter((line) => line.cardId === card.cardId && !samePrinting(line, card) && line.proxyQuantity >= missing)
    .sort((a, b) => b.proxyQuantity - a.proxyQuantity)[0];
  if (other) return { kind: "reprint", from: { cardId: other.cardId, languageCode: other.languageCode, cardSetId: other.cardSetId }, count: missing };
  return deck.proxyAllowed ? { kind: "add-proxy", count: missing } : null;
}

/** Ce que le plan écrit, en une phrase pour le choix du deck. */
export function planLabel(plan: DeckPlan, need: number, setLabel: (cardSetId: number) => string): string {
  if (plan.kind === "ready") return plural(need, "proxy", "proxies");
  if (plan.kind === "reprint") {
    return `${plural(plan.count, "proxy", "proxies")} ${plan.from.languageCode} · ${setLabel(plan.from.cardSetId)} changé d'impression`;
  }
  return `ajoute ${plural(plan.count, "proxy", "proxies")} au deck`;
}

export interface DeckOffer {
  deck: LocalDeck;
  plan: DeckPlan;
}

/**
 * Les decks que l'on peut proposer pour une ligne d'emprunt : pas archivés, et dont la
 * ligne de cette carte a des proxies (ou qui peuvent en recevoir). `held` : ce que le prêt édité
 * sert déjà dans ce deck pour cette impression, qui ne compte pas dans le besoin.
 */
export function deckOffers(
  decks: readonly LocalDeck[],
  deckCards: ReadonlyMap<DeckKey, readonly LocalDeckCard[]>,
  card: PrintingKey,
  quantity: number,
  held: (deck: DeckKey) => number = () => 0,
): DeckOffer[] {
  return decks.flatMap((deck) => {
    const plan = planDeck(deckCards.get(deck.key) ?? [], deck, card, quantity - held(deck.key));
    return plan === null ? [] : [{ deck, plan }];
  });
}

/**
 * Ce qu'une ligne du brouillon d'un emprunt demande à un deck, ou `null` si elle ne sert
 * aucun deck. Les exemplaires rendus ne demandent rien : le deck d'une ligne
 * entièrement rendue peut avoir été supprimé.
 */
export function deckDemand(line: DraftLine): { deck: DeckKey; card: PrintingKey; need: number } | null {
  const need = line.quantity - line.returns.reduce((total, item) => total + item.quantity, 0);
  if (line.source?.kind !== "deck" || need <= 0) return null;
  return {
    deck: line.source.key,
    card: { cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId },
    need,
  };
}

/** Change le deck d'une ligne d'emprunt ; deux lignes qui désignent alors la même impression et le même deck s'additionnent. */
export function setLineDeck(lines: readonly DraftLine[], uid: string, deck: DeckKey | null): DraftLine[] {
  const source: LineSource | null = deck === null ? null : { kind: "deck", key: deck };
  const target = lines.find((line) => line.uid === uid);
  if (!target) return [...lines];
  const rest = lines.filter((line) => line.uid !== uid);
  const moved: DraftLine = { ...target, source };
  const merge = rest.find((line) => lineIdentity(line) === lineIdentity(moved));
  if (!merge) return lines.map((line) => (line.uid === uid ? moved : line));
  return rest.map((line) =>
    line === merge ? { ...line, quantity: line.quantity + moved.quantity, returns: [...line.returns, ...moved.returns] } : line,
  );
}

/** Les exemplaires qu'un prêt tient déjà dans un deck pour une impression : ils ne comptent pas dans le besoin d'une réécriture. */
export function heldInDeck(loan: LocalLoan | undefined, deck: DeckKey, card: PrintingKey): number {
  return (loan?.lines ?? [])
    .filter((line) => line.deckKey === deck && samePrinting(line, card))
    .reduce((total, line) => total + line.outstanding, 0);
}

/** Les emprunts en cours qui servent cette ligne du deck, avec la ligne d'emprunt concernée. */
export function loansServing(
  loans: readonly LocalLoan[],
  deck: Pick<LocalDeck, "key">,
  card: Pick<LocalDeckCard, "cardId" | "languageCode" | "cardSetId">,
): { loan: LocalLoan; line: LocalLoanLine }[] {
  return loans.flatMap((loan) => {
    if (loan.direction !== "in" || !loan.running) return [];
    const line = loan.lines.find(
      (item) =>
        item.deckKey === deck.key &&
        item.cardId === card.cardId &&
        item.languageCode === card.languageCode &&
        item.cardSetId === card.cardSetId &&
        item.outstanding > 0,
    );
    return line ? [{ loan, line }] : [];
  });
}

