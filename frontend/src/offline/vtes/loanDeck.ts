import type { EnqueueItem } from "../core/outbox";
import { LoanRefusedError, canonicalDeck, checkLoanWrite } from "./loanChecks";
import { deckUpdate, loanUpdate, type BorrowIntent, type LoanLineInput, type OperationClock } from "./operations";
import { findByKey, type LocalLoan, type LocalLoanLine, type Projection } from "./overlay";
import { resourceKeyOf, type DeckKey, type DeckSelector, type ResourceKey, type ResourceTarget, type VtesOperation } from "./types";

/**
 * Faire servir un deck à des cartes empruntées (D19, C19 ; D24 de la v2.5.1) :
 * les lignes de `loan.update` qu'un geste écrit, et leur place dans la
 * transaction de la file. Rien ici ne range : `appendBorrows` rend les
 * écritures du geste, que le runtime passe d'un bloc à `Outbox.enqueueAll`.
 */

type DeckTarget = DeckSelector | DeckKey;
type Impression = Pick<LocalLoanLine, "cardId" | "languageCode" | "cardSetId">;
type Item = EnqueueItem<VtesOperation>;

const samePrinting = (a: Impression, b: Impression) =>
  a.cardId === b.cardId && a.languageCode === b.languageCode && a.cardSetId === b.cardSetId;

/** La ligne d'un prêt relue comme une ligne écrite : l'état de départ d'une modification. */
export const writeLineOf = (line: LocalLoanLine): LoanLineInput => ({
  cardId: line.cardId,
  languageCode: line.languageCode,
  cardSetId: line.cardSetId,
  quantity: line.quantity,
  ...(line.deckKey !== null
    ? { deck: line.deckKey }
    : line.inventoryKey !== null
      ? { inventory: line.inventoryKey }
      : {}),
  ...(line.returns.length > 0
    ? { returns: line.returns.map((item) => ({ returnedOn: item.returnedOn, quantity: item.quantity })) }
    : {}),
});

/** Les lignes en cours d'un emprunt qui ne servent aucun deck, de cette carte : celles qu'on peut mettre dans un deck. */
export function unservedLines(
  loans: readonly LocalLoan[],
  cardId: number,
): { loan: LocalLoan; line: LocalLoanLine; index: number }[] {
  return loans.flatMap((loan) =>
    loan.direction !== "in" || !loan.running
      ? []
      : loan.lines.flatMap((line, index) =>
          line.cardId === cardId && line.deckKey === null && line.outstanding > 0 ? [{ loan, line, index }] : [],
        ),
  );
}

/**
 * Une carte empruntée proposable à un deck : un emprunt et une impression.
 * `loan`, `cardId`, `languageCode`, `cardSetId` et `quantity` (les exemplaires
 * sans deck) forment l'intention à passer, `quantity` ramenée au nombre choisi.
 */
export interface BorrowedSource extends BorrowIntent {
  loan: ResourceKey;
  playerKey: ResourceKey;
  lentOn: string;
}

/** L'emprunt le plus ancien d'abord (C37), un prêt pas encore au serveur en dernier. */
const oldestFirst = (a: LocalLoan, b: LocalLoan): number =>
  a.lentOn !== b.lentOn
    ? a.lentOn < b.lentOn
      ? -1
      : 1
    : (a.id ?? Number.MAX_SAFE_INTEGER) - (b.id ?? Number.MAX_SAFE_INTEGER);

/** Les exemplaires d'un emprunt sans deck pour une impression. */
const unservedCount = (loan: LocalLoan, printing: Impression) =>
  loan.lines
    .filter((line) => line.deckKey === null && samePrinting(line, printing))
    .reduce((total, line) => total + line.outstanding, 0);

/**
 * Les exemplaires empruntés sans deck, par emprunt et par impression, l'emprunt
 * le plus ancien d'abord. L'ordre des impressions reste à l'écran (C37).
 */
export function borrowedSources(loans: readonly LocalLoan[]): BorrowedSource[] {
  return loans
    .filter((loan) => loan.direction === "in" && loan.running)
    .sort(oldestFirst)
    .flatMap((loan) =>
      loan.lines
        .filter(
          (line, index) =>
            line.deckKey === null &&
            loan.lines.findIndex((other) => other.deckKey === null && samePrinting(other, line)) === index,
        )
        .map((line) => ({
          loan: loan.key,
          playerKey: loan.playerKey,
          lentOn: loan.lentOn,
          cardId: line.cardId,
          languageCode: line.languageCode,
          cardSetId: line.cardSetId,
          quantity: unservedCount(loan, line),
        }))
        .filter((source) => source.quantity > 0),
    );
}

const outstandingOf = (line: LoanLineInput) =>
  line.quantity - (line.returns ?? []).reduce((total, item) => total + item.quantity, 0);

/**
 * Met `count` exemplaires de la ligne `index` dans le deck : la ligne sans deck
 * coupée en deux, les retours restant sur elle. La part qui entre s'ajoute à la
 * ligne de même impression qui sert déjà ce deck : deux lignes de même
 * impression et de même deck font refuser le lot (422).
 */
function moveIntoDeck(lines: readonly LoanLineInput[], index: number, count: number, deck: DeckKey): LoanLineInput[] {
  const origin = lines[index];
  const kept = { ...origin, quantity: origin.quantity - count };
  const rest = lines.flatMap((line, at) => (at !== index ? [line] : kept.quantity > 0 ? [kept] : []));
  const served = rest.findIndex((line) => line.deck === deck && samePrinting(line, origin));
  if (served < 0) {
    const { cardId, languageCode, cardSetId } = origin;
    return [...rest, { cardId, languageCode, cardSetId, quantity: count, deck }];
  }
  return rest.map((line, at) => (at === served ? { ...line, quantity: line.quantity + count } : line));
}

/**
 * La liste complète des lignes d'un emprunt une fois `count` exemplaires de la ligne `index`
 * mis dans le deck (`loan.update` remplace toutes les lignes, C19).
 */
export function splitIntoDeck(loan: LocalLoan, index: number, count: number, deck: DeckKey): LoanLineInput[] {
  return moveIntoDeck(loan.lines.map(writeLineOf), index, count, deck);
}

/** Met dans le deck les exemplaires voulus d'une impression, pris sur les lignes sans deck. */
function takeIntoDeck(lines: readonly LoanLineInput[], want: BorrowIntent, deck: DeckKey): LoanLineInput[] {
  let result = [...lines];
  let left = want.quantity;
  while (left > 0) {
    const index = result.findIndex(
      (line) => line.deck === undefined && samePrinting(line, want) && outstandingOf(line) > 0,
    );
    if (index < 0) break;
    const count = Math.min(left, outstandingOf(result[index]));
    result = moveIntoDeck(result, index, count, deck);
    left -= count;
  }
  return result;
}

const loanKeyFrom = (target: ResourceTarget): ResourceKey =>
  typeof target === "string" ? target : resourceKeyOf(target);

/** Pourquoi une intention ne peut pas être servie par la projection d'avant le geste, sinon `null`. */
function refusalOf(loan: LocalLoan | undefined, want: BorrowIntent, asked: number): string | null {
  if (!loan || loan.direction !== "in") return "Cet emprunt n'est pas sur cet appareil.";
  if (!Number.isInteger(want.quantity) || want.quantity < 1) {
    return "Le nombre de cartes empruntées est un entier, 1 ou plus.";
  }
  const free = unservedCount(loan, want);
  return asked > free
    ? `Cet emprunt n'a que ${free} exemplaire(s) de cette impression sans deck : ${asked} demandé(s).`
    : null;
}

/**
 * Les intentions réunies par emprunt (clé canonique). Elles se lisent sur la
 * projection d'**avant** le geste (C41) : une carte que la même transaction fait
 * sortir du deck n'est pas encore proposée.
 */
function wantedByLoan(before: Projection, borrows: readonly BorrowIntent[]): Map<ResourceKey, BorrowIntent[]> {
  const wanted = new Map<ResourceKey, BorrowIntent[]>();
  const reasons = new Set<string>();
  for (const want of borrows) {
    const loan = findByKey(before.loans, loanKeyFrom(want.loan));
    const key = loan?.key ?? loanKeyFrom(want.loan);
    const list = [...(wanted.get(key) ?? []), want];
    wanted.set(key, list);
    const asked = list.filter((other) => samePrinting(other, want)).reduce((sum, other) => sum + other.quantity, 0);
    const reason = refusalOf(loan, want, asked);
    if (reason !== null) reasons.add(reason);
  }
  if (reasons.size > 0) throw new LoanRefusedError([...reasons]);
  return wanted;
}

export interface BorrowEnv {
  clock: OperationClock;
  /** La projection locale augmentée des opérations qui précèdent dans la transaction. */
  read(after: readonly VtesOperation[]): Promise<Projection>;
}

const operationsOf = (items: readonly Item[]) => items.map((item) => item.operation);

/**
 * Le `loan.update` d'un emprunt : toutes les coupes du geste d'un seul tenant
 * (C40), calculées et contrôlées sur la projection augmentée des écritures qui
 * le précèdent (C41). Lève `LoanRefusedError`.
 */
async function loanWrite(
  env: BorrowEnv,
  deck: DeckTarget,
  items: readonly Item[],
  loanKey: ResourceKey,
  wants: readonly BorrowIntent[],
): Promise<Item> {
  const projection = await env.read(operationsOf(items));
  const deckKey = canonicalDeck(projection.decks, deck);
  const loan = findByKey(projection.loans, loanKey);
  if (deckKey === undefined || !loan) {
    throw new LoanRefusedError(["Ce deck n'est pas sur cet appareil : il ne peut pas recevoir de carte empruntée."]);
  }
  const lines = wants.reduce((current, want) => takeIntoDeck(current, want, deckKey), loan.lines.map(writeLineOf));
  const { direction, lentOn, dueOn, playerKey: player } = loan;
  checkLoanWrite(projection, { direction, lentOn, dueOn, player, lines }, loan.key);
  return { operation: loanUpdate(env.clock, loan.key, { lines }) };
}

/** C42 : un deck qui n'autorisait pas les proxies avant le geste, et qui n'en garde aucun, se referme. */
async function closingItems(env: BorrowEnv, before: Projection, deck: DeckTarget, items: readonly Item[]): Promise<Item[]> {
  const key = canonicalDeck(before.decks, deck);
  const known = before.decks.find((item) => item.key === key);
  // Un deck créé par le geste lui-même (import) n'a pas d'autorisation à rétablir (D21 suffit).
  if (!known || known.proxyAllowed) return [];
  const after = await env.read(operationsOf(items));
  const proxies = (after.deckCards.get(known.key) ?? []).some((line) => line.proxyQuantity > 0);
  return proxies ? [] : [{ operation: deckUpdate(env.clock, deck, { proxyAllowed: false }) }];
}

/**
 * La transaction d'un geste qui met des cartes empruntées dans un deck (C39) :
 * les écritures du deck (`items`), puis un `loan.update` par emprunt touché, en
 * dernier sur sa ligne, puis la fermeture de l'autorisation de proxy (C42). Sans
 * intention, `items` tel quel. Un refus lève avant que rien ne soit rangé.
 */
export async function appendBorrows(
  env: BorrowEnv,
  deck: DeckTarget,
  items: readonly Item[],
  borrows: readonly BorrowIntent[] | undefined,
): Promise<Item[]> {
  if (!borrows?.length) return [...items];
  const before = await env.read([]);
  const written = [...items];
  for (const [loanKey, wants] of wantedByLoan(before, borrows)) {
    written.push(await loanWrite(env, deck, written, loanKey, wants));
  }
  return [...written, ...(await closingItems(env, before, deck, written))];
}
