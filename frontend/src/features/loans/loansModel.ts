import { foldText } from "../../offline/core";
import {
  findByKey,
  isLoanOverdue,
  type DeckKey,
  type InventoryKey,
  type LoanDirection,
  type LocalDeck,
  type LocalDeckCard,
  type LocalInventory,
  type LocalLoan,
  type LocalLoanLine,
  type LocalPlayer,
} from "../../offline/vtes";

/**
 * « Mes prêts » (Lot 14b, D8, C17) : l'ordre de la vue, les libellés et les
 * comptes. Fonctions pures sur la projection des prêts ; le retard (D9) se juge
 * à la date locale de l'appareil, que l'appelant passe en `today`.
 */

export const DIRECTION_TITLES: Record<LoanDirection, string> = { out: "Prêtés", in: "Empruntés" };

/** « Prêté à Léa », « Emprunté à Léa » : le sens et la personne, sur la première ligne d'un prêt. */
export function loanTitle(direction: LoanDirection, person: string): string {
  return direction === "out" ? `Prêté à ${person}` : `Emprunté à ${person}`;
}

/** « 12 déc. 2026 » pour un jour `AAAA-MM-JJ` ; le texte brut si la date n'en est pas une. */
export function formatDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime())
    ? day
    : date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

/** Les prêts d'un sens, en cours puis rendus. */
export interface LoanGroup {
  direction: LoanDirection;
  running: LocalLoan[];
  returned: LocalLoan[];
}

/**
 * Ordre des prêts en cours (C17) : ceux en retard d'abord, puis par date de retour
 * prévue croissante, ceux sans date à la fin ; à égalité, le plus récent d'abord.
 */
export function compareRunning(today: string) {
  return (a: LocalLoan, b: LocalLoan): number => {
    const lateA = isLoanOverdue(a, today) ? 0 : 1;
    const lateB = isLoanOverdue(b, today) ? 0 : 1;
    if (lateA !== lateB) return lateA - lateB;
    if (a.dueOn !== b.dueOn) {
      if (a.dueOn === null) return 1;
      if (b.dueOn === null) return -1;
      return a.dueOn < b.dueOn ? -1 : 1;
    }
    if (a.lentOn !== b.lentOn) return a.lentOn < b.lentOn ? 1 : -1;
    return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
  };
}

/** Rendus : le plus récemment rendu d'abord (à défaut, le plus récemment prêté). */
function compareReturned(a: LocalLoan, b: LocalLoan): number {
  const dayA = a.returnedOn ?? a.lentOn;
  const dayB = b.returnedOn ?? b.lentOn;
  if (dayA !== dayB) return dayA < dayB ? 1 : -1;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

/** Sortants puis emprunts ; dans chaque sens, en cours (C17) puis rendus. Un sens sans prêt n'a pas de groupe. */
export function groupLoans(loans: readonly LocalLoan[], today: string): LoanGroup[] {
  return (["out", "in"] as const).flatMap((direction) => {
    const ofDirection = loans.filter((loan) => loan.direction === direction);
    if (ofDirection.length === 0) return [];
    return [
      {
        direction,
        running: ofDirection.filter((loan) => loan.running).sort(compareRunning(today)),
        returned: ofDirection.filter((loan) => !loan.running).sort(compareReturned),
      },
    ];
  });
}

export interface LoanTotals {
  running: number;
  overdue: number;
  /** Exemplaires encore prêtés, tous prêts sortants en cours. */
  lent: number;
  /** Exemplaires empruntés et pas encore rendus. */
  borrowed: number;
}

export function loanTotals(loans: readonly LocalLoan[], today: string): LoanTotals {
  const totals: LoanTotals = { running: 0, overdue: 0, lent: 0, borrowed: 0 };
  for (const loan of loans) {
    if (!loan.running) continue;
    totals.running += 1;
    if (isLoanOverdue(loan, today)) totals.overdue += 1;
    if (loan.direction === "out") totals.lent += loan.outstanding;
    else totals.borrowed += loan.outstanding;
  }
  return totals;
}

/** « 2 en cours · 1 en retard », « aucun prêt en cours ». */
export function totalsLabel(totals: LoanTotals): string {
  if (totals.running === 0) return "aucun prêt en cours";
  const running = `${totals.running} en cours`;
  return totals.overdue > 0 ? `${running} · ${totals.overdue} en retard` : running;
}

/** Nom de la personne d'un prêt, d'après le carnet ; « Personne inconnue » tant que le carnet n'est pas relu. */
export function personName(players: readonly LocalPlayer[] | undefined, loan: Pick<LocalLoan, "playerKey">): string {
  return (players && findByKey(players, loan.playerKey)?.name) || "Personne inconnue";
}

/** Retard d'un prêt : la phrase du badge, « En retard depuis le 12 déc. 2026 », sinon `null`. */
export function overdueLabel(loan: Pick<LocalLoan, "dueOn" | "outstanding">, today: string): string | null {
  return isLoanOverdue(loan, today) && loan.dueOn !== null ? `En retard depuis le ${formatDay(loan.dueOn)}` : null;
}

/** D'où vient une ligne prêtée : « Non rangé », un rangement, ou « Deck Banu Princes » ; `null` pour un emprunt. */
export function sourceLabel(
  line: Pick<LocalLoanLine, "inventoryKey" | "deckKey">,
  inventories: readonly LocalInventory[],
  deckNames: ReadonlyMap<DeckKey, string>,
): string | null {
  if (line.deckKey !== null) return `Deck ${deckNames.get(line.deckKey) ?? ""}`.trim();
  if (line.inventoryKey === null) return null;
  const inventory = inventories.find((item) => item.key === line.inventoryKey || item.aliases.includes(line.inventoryKey as InventoryKey));
  return inventory?.name ?? "Rangement";
}

/** Libellé d'une carte de ligne de prêt. */
export const lineCardName = (line: Pick<LocalLoanLine, "cardName" | "cardId">): string =>
  line.cardName ?? `Carte n° ${line.cardId}`;

/** Prêts qui désignent une personne : le plus grand du compteur serveur et de ce que la file montre (comme les parties du carnet). */
export function playerLoanCount(player: LocalPlayer, loans: readonly LocalLoan[]): number {
  const local = loans.filter((loan) => findByKey([player], loan.playerKey) !== undefined).length;
  return Math.max(player.loanCount, local);
}

/** Le texte tapé est-il le nom du « Moi » du carnet ? Un prêt à soi-même est refusé (C13). */
export function isMyName(players: readonly LocalPlayer[], typed: string): boolean {
  const folded = foldText(typed.trim());
  return folded !== "" && players.some((player) => player.isMe && foldText(player.name) === folded);
}

/** Exemplaires prêtés d'une ou plusieurs lignes d'un deck, non rendus (D2). */
export const lentQuantityOf = (lines: readonly Pick<LocalDeckCard, "lentQuantity">[]): number =>
  lines.reduce((total, line) => total + (line.lentQuantity ?? 0), 0);

export const LENT_DECK_LABEL = "avec au moins une carte prêtée";

/** La mention d'un deck, « avec au moins une carte prêtée » (D12, C18) ; `null` quand rien ne court. */
export function lentDeckNote(deck: Pick<LocalDeck, "lentCount">): string | null {
  return deck.lentCount > 0 ? LENT_DECK_LABEL : null;
}
