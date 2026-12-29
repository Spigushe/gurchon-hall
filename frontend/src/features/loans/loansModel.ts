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
export function groupLoans(
  loans: readonly LocalLoan[],
  today: string,
  key: LoanSortKey = "due",
  nameOf: (loan: LocalLoan) => string = () => "",
): LoanGroup[] {
  return (["out", "in"] as const).flatMap((direction) => {
    const ofDirection = loans.filter((loan) => loan.direction === direction);
    if (ofDirection.length === 0) return [];
    return [
      {
        direction,
        running: sortLoans(ofDirection.filter((loan) => loan.running), key, { today, nameOf }),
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

/** Ce qu'on lit à la place d'un nom tant que le carnet n'est pas lu : « Personne inconnue » serait faux. */
export const PERSON_LOADING = "…";

/**
 * Nom de la personne d'un prêt, d'après le carnet. Le carnet pas encore lu (`undefined`) donne `PERSON_LOADING`,
 * un libellé neutre ; « Personne inconnue » n'est dit que d'une personne réellement absente du carnet lu.
 */
export function personName(players: readonly LocalPlayer[] | undefined, loan: Pick<LocalLoan, "playerKey">): string {
  if (players === undefined) return PERSON_LOADING;
  return findByKey(players, loan.playerKey)?.name || "Personne inconnue";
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
export const BORROWED_DECK_LABEL = "avec au moins une carte empruntée";

/** Exemplaires empruntés qui servent une ou plusieurs lignes d'un deck, non rendus (D19). */
export const borrowedQuantityOf = (lines: readonly Pick<LocalDeckCard, "borrowedQuantity">[]): number =>
  lines.reduce((total, line) => total + (line.borrowedQuantity ?? 0), 0);

/** La mention d'un deck, « avec au moins une carte empruntée » (D19, C18) ; `null` quand aucun emprunt ne le sert. */
export function borrowedDeckNote(deck: Partial<Pick<LocalDeck, "borrowedCount">>): string | null {
  return (deck.borrowedCount ?? 0) > 0 ? BORROWED_DECK_LABEL : null;
}

/** La mention d'un deck, « avec au moins une carte prêtée » (D12, C18) ; `null` quand rien ne court. */
export function lentDeckNote(deck: Pick<LocalDeck, "lentCount">): string | null {
  return deck.lentCount > 0 ? LENT_DECK_LABEL : null;
}

/**
 * Combien d'exemplaires empruntés quittent le deck quand la ligne passe à `next` (C23) : ses
 * réels (`quantity - proxyQuantity`) tiennent d'abord les empruntés, et ce qu'ils ne tiennent
 * plus part dans « Mes prêts », sans proxy en remplacement. `next` nul : la ligne est retirée.
 */
export function borrowedLeaving(
  line: Pick<LocalDeckCard, "borrowedQuantity">,
  next: { quantity: number; proxyQuantity: number } | null,
): number {
  const borrowed = line.borrowedQuantity ?? 0;
  if (borrowed === 0) return 0;
  const real = next === null ? 0 : Math.max(0, next.quantity - Math.min(next.proxyQuantity, next.quantity));
  return Math.max(0, borrowed - real);
}

/**
 * L'avis d'une écriture de ligne qui fait sortir des empruntés du deck, un proxy à leur place (D23,
 * C35) ; `restored` ajoute que le deck autorise de nouveau les proxies (l'appareil le savait sans).
 */
export const borrowedLeavingNotice = (count: number, restored = false): string =>
  `${
    count > 1
      ? `${count} cartes empruntées quittent le deck, remplacées par ${count} proxies : elles restent dans « Mes prêts » jusqu'à leur retour.`
      : "1 carte empruntée quitte le deck, remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour."
  }${restored ? " Le deck autorise de nouveau les proxies." : ""}`;

/** Des cartes empruntées qui quittent le deck avec la ligne retirée : le nom de la carte et leur nombre. */
export interface RemovedBorrowed {
  name: string;
  count: number;
}

/** L'avis de tête de composition quand une ligne retirée tenait des empruntés (décision du 2026-12-23). */
export const removedBorrowedNotice = ({ name, count }: RemovedBorrowed): string =>
  count > 1
    ? `${count} cartes empruntées (${name}) quittent le deck : elles restent dans « Mes prêts ».`
    : `La carte empruntée ${name} quitte le deck : elle reste dans « Mes prêts ».`;

/** Un prêt clos : tous les exemplaires de toutes ses lignes sont rendus (il quitte « Mes prêts » pour le journal). */
export const isLoanClosed = (loan: Pick<LocalLoan, "running" | "lines">): boolean => !loan.running && loan.lines.length > 0;

/** Le jour où une ligne s'est close : son dernier retour. */
export const lineClosedDay = (line: Pick<LocalLoanLine, "closedOn" | "returns">): string | null =>
  line.closedOn ?? line.returns.reduce<string | null>((last, item) => (last === null || item.returnedOn > last ? item.returnedOn : last), null);

/** Le jour où un prêt s'est clos : le dernier retour de ses lignes. */
export function loanClosedDay(loan: Pick<LocalLoan, "lines" | "returnedOn">): string | null {
  return loan.lines.reduce<string | null>((last, line) => {
    const day = lineClosedDay(line);
    return day !== null && (last === null || day > last) ? day : last;
  }, loan.returnedOn);
}

/** Les prêts clos, du plus récemment clos au plus ancien : l'ordre par défaut du journal. */
export function journalLoans(
  loans: readonly LocalLoan[],
  key: LoanSortKey = "closed",
  nameOf: (loan: LocalLoan) => string = () => "",
): LocalLoan[] {
  return sortLoans(loans.filter(isLoanClosed), key, { today: "", nameOf, journal: true });
}

/** Les notes d'un prêt tronquées pour une ligne condensée. */
export function shortNotes(notes: string | null, max = 80): string {
  const flat = (notes ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/**
 * Les colonnes par lesquelles « Mes prêts » et le journal se trient (menu « Trier par »). `due`
 * (Échéance) ne vaut que pour « Mes prêts », `closed` (clôture) que pour le journal.
 */
export type LoanSortKey = "due" | "closed" | "lent" | "card" | "qty" | "person" | "direction" | "notes";

export const RUNNING_SORT_OPTIONS: ReadonlyArray<{ key: LoanSortKey; label: string }> = [
  { key: "due", label: "Échéance (retards d'abord)" },
  { key: "lent", label: "Date du prêt (récent d'abord)" },
  { key: "card", label: "Carte (A à Z)" },
  { key: "qty", label: "Quantité restante (la plus grande d'abord)" },
  { key: "person", label: "Personne (A à Z)" },
  { key: "direction", label: "Sens (prêtés, puis empruntés)" },
  { key: "notes", label: "Notes (A à Z)" },
];

export const JOURNAL_SORT_OPTIONS: ReadonlyArray<{ key: LoanSortKey; label: string }> = [
  { key: "closed", label: "Date de clôture (récent d'abord)" },
  { key: "lent", label: "Date du prêt (récent d'abord)" },
  { key: "card", label: "Carte (A à Z)" },
  { key: "qty", label: "Quantité (la plus grande d'abord)" },
  { key: "person", label: "Personne (A à Z)" },
  { key: "direction", label: "Sens (prêtés, puis empruntés)" },
  { key: "notes", label: "Notes (A à Z)" },
];

const text = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" });
const firstCard = (loan: LocalLoan) => (loan.lines[0] ? lineCardName(loan.lines[0]) : "");

/**
 * Trie des prêts selon une colonne, chacune dans son sens naturel (textes en `fr`, casse et accents
 * ignorés ; dates et quantités du plus grand au plus petit ; notes vides en dernier). À égalité :
 * pour « Mes prêts », l'ordre d'échéance (retards d'abord, sans échéance en dernier) puis la date du
 * prêt ; pour le journal, la date de clôture puis la date du prêt, la plus récente d'abord.
 */
export function sortLoans(
  loans: readonly LocalLoan[],
  key: LoanSortKey,
  context: { today: string; nameOf: (loan: LocalLoan) => string; journal?: boolean },
): LocalLoan[] {
  const closedView = context.journal === true;
  const base = closedView
    ? (a: LocalLoan, b: LocalLoan) => {
        const dayA = loanClosedDay(a) ?? "";
        const dayB = loanClosedDay(b) ?? "";
        if (dayA !== dayB) return dayA < dayB ? 1 : -1;
        if (a.lentOn !== b.lentOn) return a.lentOn < b.lentOn ? 1 : -1;
        return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
      }
    : compareRunning(context.today);
  const total = (loan: LocalLoan) => (closedView ? loan.lines.reduce((sum, line) => sum + line.quantity, 0) : loan.outstanding);
  const primary = (a: LocalLoan, b: LocalLoan): number => {
    switch (key) {
      case "lent":
        return a.lentOn === b.lentOn ? 0 : a.lentOn < b.lentOn ? 1 : -1;
      case "card":
        return text(firstCard(a), firstCard(b));
      case "qty":
        return total(b) - total(a);
      case "person":
        return text(context.nameOf(a), context.nameOf(b));
      case "direction":
        return (a.direction === "out" ? 0 : 1) - (b.direction === "out" ? 0 : 1);
      case "notes": {
        const noteA = (a.notes ?? "").trim();
        const noteB = (b.notes ?? "").trim();
        if (noteA === "" || noteB === "") return noteA === noteB ? 0 : noteA === "" ? 1 : -1;
        return text(noteA, noteB);
      }
      default:
        return 0;
    }
  };
  return [...loans].sort((a, b) => primary(a, b) || base(a, b));
}

/** La valeur de l'adresse si elle est une option de la vue, sinon le tri par défaut. */
export function resolveSort(
  raw: string | null,
  options: ReadonlyArray<{ key: LoanSortKey }>,
  fallback: LoanSortKey,
): LoanSortKey {
  return options.find((option) => option.key === raw)?.key ?? fallback;
}
