import type { EnqueueItem } from "../core/outbox";
import { LoanRefusedError, canonicalDeck, checkLoanWrite, deckLabel } from "./loanChecks";
import { deckUpdate, loanUpdate, type BorrowIntent, type LoanLineInput, type OperationClock } from "./operations";
import { normalizeLanguageCode } from "./languages";
import { findByKey, type LocalLoan, type LocalLoanLine, type Projection } from "./overlay";
import { canonicalInventory } from "./reprint";
import {
  deckKeyOf,
  resourceKeyOf,
  type DeckKey,
  type DeckSelector,
  type InventoryKey,
  type LoanDirection,
  type ResourceKey,
  type ResourceTarget,
  type VtesOperation,
} from "./types";

/**
 * Faire servir un deck à des cartes empruntées (D19, C19 ; D24 de la v2.5.1) :
 * les lignes de `loan.update` qu'un geste écrit, et leur place dans la
 * transaction de la file. Rien ici ne range : `appendBorrows` rend les
 * écritures du geste, que le runtime passe d'un bloc à `Outbox.enqueueAll`.
 *
 * S'y trouve aussi la fusion ligne à ligne de D37 (`mergeLoanLines`, jumelle de
 * `merge_loan_lines` du serveur) : un `loan.update` dit par `base_lines` l'état
 * d'où ses lignes sont parties, et ne défait pas ce qui a changé ailleurs.
 */

type DeckTarget = DeckSelector | DeckKey;
type Impression = Pick<LocalLoanLine, "cardId" | "languageCode" | "cardSetId">;
type Item = EnqueueItem<VtesOperation>;

const samePrinting = (a: Impression, b: Impression) =>
  a.cardId === b.cardId && a.languageCode === b.languageCode && a.cardSetId === b.cardSetId;

/** Ce que la fusion et l'écriture lisent d'une ligne : son impression, sa source résolue et sa valeur. */
export type KeyedLine = Pick<
  LocalLoanLine,
  "cardId" | "languageCode" | "cardSetId" | "quantity" | "returns" | "inventoryKey" | "deckKey"
>;

/** La ligne d'un prêt relue comme une ligne écrite : l'état de départ d'une modification. */
export const writeLineOf = (line: KeyedLine): LoanLineInput => ({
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

/** Une ligne pour la fusion (D37) : une clé canonique, une quantité et ses retours `[jour, exemplaires]`. */
export interface MergeLine {
  key: string;
  quantity: number;
  returns: ReadonlyArray<readonly [string, number]>;
}

export type MergeOutcome<T> = { merged: T[] } | { conflicts: string[] };

/** La valeur d'une ligne, sans tenir compte de l'ordre des retours ; `""` : pas de ligne. */
const valueOf = (line: MergeLine | undefined) =>
  line === undefined
    ? ""
    : `${line.quantity}|${line.returns
        .map(([day, count]) => `${day}:${count}`)
        .sort()
        .join(",")}`;

const byKey = <T extends MergeLine>(lines: readonly T[]) => new Map(lines.map((line) => [line.key, line] as const));

/**
 * D37, jumelle de `merge_loan_lines` (table commune `loan_merge_cases.json`) :
 * `base`, l'état d'où `target` a été calculé, et `current`, l'état sur lequel
 * écrire. Une ligne que le geste n'a pas touchée garde la version courante ; une
 * ligne touchée exige que la version courante soit celle de la base, ou déjà
 * celle de la cible. Les conflits sortent dans l'ordre de la base puis de la
 * cible ; la fusion, dans l'ordre de la cible puis des lignes que l'état courant
 * a seul.
 */
export function mergeLoanLines<T extends MergeLine>(
  base: readonly T[],
  target: readonly T[],
  current: readonly T[],
): MergeOutcome<T> {
  const before = byKey(base);
  const wanted = byKey(target);
  const now = byKey(current);
  const chosen = new Map<string, T | undefined>();
  const conflicts: string[] = [];
  for (const key of new Set([...before.keys(), ...wanted.keys()])) {
    const [from, to, held] = [before.get(key), wanted.get(key), now.get(key)];
    if (valueOf(from) === valueOf(to)) chosen.set(key, held);
    else if (valueOf(held) === valueOf(from) || valueOf(held) === valueOf(to)) chosen.set(key, to);
    else conflicts.push(key);
  }
  if (conflicts.length > 0) return { conflicts };
  const merged = [
    ...[...wanted.keys()].map((key) => chosen.get(key)),
    ...current.filter((line) => !chosen.has(line.key)),
  ].filter((line): line is T => line !== undefined);
  return { merged };
}

/** Une ligne résolue ; `lost` : sa désignation de source ne mène à rien. */
type SourcedLine = KeyedLine & { lost?: boolean };

/** Comme au serveur, les sources introuvables d'une même impression se confondent : nommées une seule fois. */
const sourceSlot = (line: SourcedLine) =>
  line.lost ? "lost" : line.deckKey !== null ? `deck:${line.deckKey}` : `inventory:${line.inventoryKey ?? ""}`;

/** La clé canonique d'une ligne dont les désignations sont déjà résolues. */
const mergeKey = (line: SourcedLine) =>
  `${line.cardId}|${normalizeLanguageCode(line.languageCode)}|${line.cardSetId}|${sourceSlot(line)}`;

const toMergeLine = <T extends SourcedLine>(line: T) => ({
  key: mergeKey(line),
  quantity: line.quantity,
  returns: line.returns.map((item) => [item.returnedOn, item.quantity] as const),
  line,
});

/**
 * La fusion sur des lignes résolues. Sont aussi en conflit, comme au serveur,
 * deux lignes de base de même clé, une ligne de base `lost` et, quand la fusion
 * ne laisserait aucune ligne (un prêt en a au moins une), les lignes de la base
 * que l'état courant n'a plus.
 */
export function mergeKeyedLines<T extends SourcedLine>(
  base: readonly T[],
  target: readonly T[],
  current: readonly T[],
): { merged: T[] } | { conflicts: T[] } {
  const [from, to, held] = [base.map(toMergeLine), target.map(toMergeLine), current.map(toMergeLine)];
  const outcome = mergeLoanLines(from, to, held);
  const keys = new Set([
    ...("conflicts" in outcome ? outcome.conflicts : []),
    ...from
      .filter((item, at) => item.line.lost || from.findIndex((other) => other.key === item.key) !== at)
      .map((item) => item.key),
  ]);
  if ("merged" in outcome && keys.size === 0) {
    if (outcome.merged.length > 0) return { merged: outcome.merged.map((item) => item.line) };
    const present = byKey(held);
    for (const item of from) if (!present.has(item.key)) keys.add(item.key);
  }
  const named = byKey([...to, ...from, ...held]);
  const order = [...new Set([...from, ...to].map((item) => item.key))];
  return { conflicts: order.filter((key) => keys.has(key)).map((key) => named.get(key)!.line) };
}

/** Le motif de D37, au même texte que le serveur ; `lines` : « carte (langue · extension), source ». */
export function staleLoanMessage(lines: readonly string[]): string {
  const which = lines.length > 1 ? "Lignes qui ont changé" : "Ligne qui a changé";
  return (
    "Ce prêt a changé depuis que cette modification a été préparée, par exemple par un retour saisi sur un autre appareil. " +
    `${which} : ${lines.join(" ; ")}. Rien n'est écrit : relire le prêt dans « Mes prêts » et refaire la modification.`
  );
}

/** Une ligne en conflit, à nommer dans le refus : le nom de la carte et de l'extension reste à lire. */
export interface StaleLine {
  cardId: number;
  cardName: string | null;
  languageCode: string;
  cardSetId: number;
  source: string;
}

type WriteProjection = Pick<Projection, "decks" | "inventories" | "unsortedKey">;
type ResolvedLine = KeyedLine & { cardName: string | null; lost: boolean };

/** La source d'une ligne écrite ; `lost` : elle ne mène à rien de ce que l'appareil et le prêt connaissent. */
function resolveSource(
  projection: WriteProjection,
  loan: LocalLoan,
  line: LoanLineInput,
): Pick<ResolvedLine, "inventoryKey" | "deckKey" | "lost"> {
  const misplaced = loan.direction === "in" && line.inventory != null;
  if (line.deck != null) {
    const raw = typeof line.deck === "string" ? line.deck : deckKeyOf(line.deck);
    const known = canonicalDeck(projection.decks, line.deck);
    // Un deck supprimé peut encore porter une ligne entièrement rendue du prêt.
    const lost = known === undefined && !loan.lines.some((held) => held.deckKey === raw);
    return { inventoryKey: null, deckKey: known ?? raw, lost: lost || misplaced };
  }
  if (line.inventory == null) {
    return { inventoryKey: loan.direction === "out" ? projection.unsortedKey : null, deckKey: null, lost: false };
  }
  const raw = typeof line.inventory === "string" ? line.inventory : resourceKeyOf(line.inventory);
  const known = canonicalInventory(projection.inventories, line.inventory);
  const lost = known === undefined && !loan.lines.some((held) => held.inventoryKey === raw);
  return { inventoryKey: known ?? (raw as InventoryKey), deckKey: null, lost: lost || misplaced };
}

function resolveLine(projection: WriteProjection, loan: LocalLoan, line: LoanLineInput): ResolvedLine {
  const { cardId, languageCode, cardSetId, quantity } = line;
  const returns = (line.returns ?? []).map((item) => ({ returnedOn: item.returnedOn, quantity: item.quantity }));
  const held = loan.lines.find((other) => other.cardId === cardId);
  const source = resolveSource(projection, loan, line);
  return { cardId, languageCode, cardSetId, quantity, returns, cardName: held?.cardName ?? null, ...source };
}

/** La source d'une ligne, comme le refus la nomme. */
function sourceLabel(projection: WriteProjection, direction: LoanDirection, line: ResolvedLine): string {
  if (line.lost) return "source introuvable";
  if (line.deckKey !== null) return `deck ${deckLabel(projection.decks, line.deckKey)}`;
  if (direction === "in") return "sans deck";
  if (line.inventoryKey === projection.unsortedKey) return "Non rangé";
  return `rangement ${projection.inventories.find((item) => item.key === line.inventoryKey)?.name ?? ""}`;
}

/**
 * Les lignes qu'un `loan.update` écrirait sur le prêt tel que l'appareil le
 * projette (D37) : la fusion, ou les lignes en conflit, à nommer.
 */
export function mergeLoanWrite(
  projection: WriteProjection,
  loan: LocalLoan,
  base: readonly LoanLineInput[],
  target: readonly LoanLineInput[],
): { lines: LoanLineInput[] } | { conflicts: StaleLine[] } {
  const resolve = (line: LoanLineInput) => resolveLine(projection, loan, line);
  const current: ResolvedLine[] = loan.lines.map((line) => ({ ...line, lost: false }));
  const outcome = mergeKeyedLines(base.map(resolve), target.map(resolve), current);
  if ("merged" in outcome) return { lines: outcome.merged.map(writeLineOf) };
  return {
    conflicts: outcome.conflicts.map((line) => ({
      cardId: line.cardId,
      cardName: line.cardName,
      languageCode: normalizeLanguageCode(line.languageCode),
      cardSetId: line.cardSetId,
      source: sourceLabel(projection, loan.direction, line),
    })),
  };
}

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
  // D37 : l'état d'où les lignes sont calculées part avec elles.
  const baseLines = loan.lines.map(writeLineOf);
  const lines = wants.reduce((current, want) => takeIntoDeck(current, want, deckKey), baseLines);
  const { direction, lentOn, dueOn, playerKey: player } = loan;
  checkLoanWrite(projection, { direction, lentOn, dueOn, player, lines }, loan.key);
  return { operation: loanUpdate(env.clock, loan.key, { lines, baseLines }) };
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
