import type { RefBinding } from "../core/types";
import type { CardRow, LoanLineRow, LoanRow } from "./db";
import { mergeKeyedLines } from "./loanDeck";
import { loanLineClosedOn } from "./loanRules";
import type { InventoryProjector } from "./overlayInventory";
import { pairKey } from "./overlayStock";
import { Registry, type LocalResource } from "./overlayPlay";
import { bindingsOfKind } from "./references";
import type {
  LoanOperation,
  CardCategory,
  DeckKey,
  InventoryKey,
  LoanDirection,
  OperationOf,
  ResourceKey,
} from "./types";

/**
 * Projection des prêts de cartes (Lot 14b) : le miroir de `GET /prets`, plus les
 * opérations tranchées dont le miroir n'est pas à jour, plus la file. Même
 * patron que les rangements (`overlayInventory.ts`) : un prêt saisi hors ligne
 * porte la clé `ref:<uuid>` avant comme après sa synchronisation (pas d'upsert :
 * deux prêts identiques sont deux prêts).
 *
 * Comme le reste de la surcouche, elle applique chaque opération comme le
 * serveur le ferait, **sans** rejouer ses invariants de stock (libres du
 * rangement, réels du deck, D12) : ils sont contrôlés à la saisie par
 * `loanChecks.ts` et jugés au rejeu par le serveur, dont le refus retire
 * l'opération de la file. Elle ne retient que ce qui rend une opération
 * **inapplicable de façon certaine** : une personne, un rangement ou un deck
 * que rien ne désigne (création refusée ou supprimée plus haut), « Moi »
 * comme personne, un retour d'une ligne absente ou au-delà de ce qui court.
 *
 * Deux effets d'autres écritures, reproduits ici parce que le serveur les écrit
 * dans le même temps :
 *
 * - `moveInventory` : la suppression d'un rangement fait passer ses lignes
 *   prêtées sur « Non rangé », comme ses entrées (P6 du Lot 14) ;
 * - `releaseBeyondDeckLines` : une ligne de deck qui baisse en passe le surplus
 *   hors du deck, les prêts les plus récents d'abord, seuls les exemplaires non
 *   rendus se déplaçant (les retours restent sur la ligne d'origine). D'abord les
 *   empruntés (C23) : ils passent sur une ligne du même emprunt sans deck, et
 *   aucun proxy n'est remis. Puis les prêtés (D14, C7), contre les réels
 *   **possédés** qui restent : ils passent sur une ligne tirée du rangement d'où
 *   le deck puise.
 *
 * Un emprunt peut servir un deck (D19, C19) : sa ligne garde alors son `deck_id`,
 * et l'entrée ou la sortie de ses exemplaires remplace un proxy de la ligne du
 * deck par une carte, ou l'inverse (C20, C21). La projection des prêts ne touche
 * pas aux decks : elle rend ces variations à `LoanDeps.decks.borrow`, que la
 * surcouche des decks applique à `proxy_quantity` et à `proxy_allowed`.
 */

/** Un retour d'une ligne : un jour `AAAA-MM-JJ` et une quantité. */
export interface LocalLoanReturn {
  returnedOn: string;
  quantity: number;
}

export interface LocalLoanLine {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  cardName: string | null;
  category: CardCategory | null;
  /** Exemplaires prêtés sur cette ligne, rendus compris. */
  quantity: number;
  /** Retours par date croissante, un par jour. */
  returns: LocalLoanReturn[];
  returnedQuantity: number;
  /** Exemplaires encore prêtés (ou empruntés) : `quantity - returnedQuantity`. */
  outstanding: number;
  /** Jour où la ligne a été entièrement rendue (D12, C9), nul tant qu'elle court. */
  closedOn: string | null;
  /** Rangement source d'une ligne sortante tirée d'un rangement (« Non rangé » compris), nul sinon. */
  inventoryKey: InventoryKey | null;
  /**
   * Prêt sortant : le deck d'où la ligne est tirée (D12), nul sinon ; la ligne du
   * deck garde ces exemplaires. Emprunt : le deck que la ligne sert (D19, C19), nul
   * sinon ; la ligne du deck les compte parmi ses réels, à la place de proxies.
   */
  deckKey: DeckKey | null;
}

export interface LocalLoan extends LocalResource {
  direction: LoanDirection;
  /** La personne du carnet (jamais « Moi »), par sa clé de surcouche. */
  playerKey: ResourceKey;
  /** Dates locales `AAAA-MM-JJ`. */
  lentOn: string;
  dueOn: string | null;
  notes: string | null;
  lines: LocalLoanLine[];
  /** Exemplaires encore prêtés (ou empruntés), toutes lignes. */
  outstanding: number;
  /** Le prêt court tant qu'un exemplaire n'est pas rendu (`outstanding > 0`). */
  running: boolean;
  /** Dernier jour de retour quand tout est rendu, nul tant que le prêt court. */
  returnedOn: string | null;
}

/** Désignation d'une ligne à rendre ou à écrire (les formes du contrat que la surcouche lit). */
interface DeckRefLike {
  deck_id?: number | null;
  client_ref?: string | null;
}
interface PlayerRefLike {
  player_id?: number | null;
  client_ref?: string | null;
}
interface LineWrite {
  card_id: number;
  language_code: string;
  card_set_id: number;
  quantity: number;
  inventory?: { inventory_id?: number | null; client_ref?: string | null } | null;
  deck?: DeckRefLike | null;
  returns?: ReadonlyArray<{ returned_on: string; quantity: number }>;
}

/** Ce que la surcouche des prêts lit des autres surcouches. */
export interface LoanDeps {
  cards: { get(id: number): Pick<CardRow, "name" | "category"> | undefined };
  inventories: Pick<InventoryProjector, "keyOfId" | "target" | "unsortedKey">;
  decks: {
    keyOfId(id: number): DeckKey | undefined;
    /** Le deck désigné, s'il existe encore dans la surcouche des decks (supprimé : `undefined`). */
    resolve(ref: DeckRefLike): DeckKey | undefined;
    /** La clé du deck désigné, même supprimé, si la surcouche la connaît. */
    find(ref: DeckRefLike): DeckKey | undefined;
    /**
     * Ce qu'une opération de prêt change aux exemplaires empruntés qui servent la
     * ligne `pair` du deck : positif à l'entrée (les proxies baissent), négatif à
     * la sortie (ils remontent, `proxy_allowed` est rendu, D21). `pending` : la
     * file n'a pas encore tranché l'opération.
     */
    borrow(deckKey: DeckKey, pair: string, change: number, pending: boolean): void;
  };
  players: {
    keyOfId(id: number): ResourceKey;
    lookup(ref: PlayerRefLike): { key: ResourceKey; isMe: boolean } | undefined;
  };
}

/** Ce qu'une ligne de deck garde, pour `releaseBeyondDeckLines`. */
export interface DeckFloor {
  /**
   * Le deck est connu de la surcouche des decks (ou vient d'y être supprimé).
   * Un deck que les lectures n'ont pas (miroir des decks pas encore relu) ne
   * déplace rien : ses exemplaires prêtés restent sur lui.
   */
  handles(deckKey: DeckKey): boolean;
  /** Exemplaires réels (`quantity - proxy_quantity`) de la ligne, 0 si elle n'existe plus. */
  realOf(deckKey: DeckKey, pair: string): number;
  /** Rangement d'où le deck puise ; « Non rangé » pour un deck supprimé. */
  inventoryOf(deckKey: DeckKey): InventoryKey;
}

export interface LoanProjector {
  apply(
    operation: OperationOf<"loan.create" | "loan.update" | "loan.return" | "loan.delete">,
    pending: boolean,
  ): void;
  /** Les lignes prêtées depuis un rangement supprimé passent sur « Non rangé » (P6). */
  moveInventory(from: InventoryKey, to: InventoryKey): void;
  /**
   * C23 puis D14 : le surplus d'une ligne de deck sous ses exemplaires empruntés
   * quitte le deck (ligne du même emprunt sans deck), puis celui qui reste sous ses
   * exemplaires prêtés passe sur le rangement du deck.
   */
  releaseBeyondDeckLines(floor: DeckFloor): void;
  /** Exemplaires non rendus prêtés depuis une ligne de deck, par `<deck>|<carte|langue|extension>`. */
  lentByDeckLine(): Map<string, number>;
  /** Exemplaires non rendus empruntés qui servent une ligne de deck (C19), par la même clé. */
  borrowedByDeckLine(): Map<string, number>;
  finish(): LocalLoan[];
}

/** Clé de la ligne d'un deck dans `lentByDeckLine`. */
export const deckLineKey = (deckKey: DeckKey, pair: string) => `${deckKey}|${pair}`;

const lineKeyOf = (line: Pick<LocalLoanLine, "cardId" | "languageCode" | "cardSetId">) =>
  pairKey(line.cardId, line.languageCode, line.cardSetId);

const sameImpression = (
  a: Pick<LocalLoanLine, "cardId" | "languageCode" | "cardSetId">,
  b: Pick<LocalLoanLine, "cardId" | "languageCode" | "cardSetId">,
) => lineKeyOf(a) === lineKeyOf(b);

const sameSource = (
  a: Pick<LocalLoanLine, "inventoryKey" | "deckKey">,
  b: Pick<LocalLoanLine, "inventoryKey" | "deckKey">,
) => a.inventoryKey === b.inventoryKey && a.deckKey === b.deckKey;

/** Recalcule les champs dérivés d'une ligne à partir de sa quantité et de ses retours. */
function derived(
  line: Omit<LocalLoanLine, "returnedQuantity" | "outstanding" | "closedOn" | "returns"> & {
    returns: readonly LocalLoanReturn[];
  },
): LocalLoanLine {
  const returns = [...line.returns].sort((a, b) => (a.returnedOn < b.returnedOn ? -1 : a.returnedOn > b.returnedOn ? 1 : 0));
  const returnedQuantity = returns.reduce((total, item) => total + item.quantity, 0);
  return {
    ...line,
    returns,
    returnedQuantity,
    outstanding: Math.max(0, line.quantity - returnedQuantity),
    closedOn:
      line.quantity >= 1 ? loanLineClosedOn(line.quantity, returns.map((item) => [item.returnedOn, item.quantity])) : null,
  };
}

/** Les champs que le prêt tire de ses lignes. */
function withTotals(loan: Omit<LocalLoan, "outstanding" | "running" | "returnedOn">): LocalLoan {
  const outstanding = loan.lines.reduce((total, line) => total + line.outstanding, 0);
  const running = outstanding > 0;
  const closed = loan.lines.map((line) => line.closedOn);
  const returnedOn =
    running || closed.length === 0 || closed.some((day) => day === null)
      ? null
      : (closed as string[]).reduce((latest, day) => (day > latest ? day : latest));
  return { ...loan, outstanding, running, returnedOn };
}

/** Ordre de `GET /prets` (C12) : sortants puis emprunts, en cours avant rendus, plus récents d'abord. */
export function compareLoans(a: LocalLoan, b: LocalLoan): number {
  const rank = (loan: LocalLoan) => [loan.direction === "in" ? 1 : 0, loan.running ? 0 : 1] as const;
  const [dirA, runA] = rank(a);
  const [dirB, runB] = rank(b);
  if (dirA !== dirB) return dirA - dirB;
  if (runA !== runB) return runA - runB;
  if (a.lentOn !== b.lentOn) return a.lentOn < b.lentOn ? 1 : -1;
  return newestFirst(a, b);
}

/** Plus récent d'abord : identifiant décroissant, un prêt pas encore au serveur étant le plus récent. */
function newestFirst(a: LocalLoan, b: LocalLoan): number {
  const idA = a.id ?? Number.MAX_SAFE_INTEGER;
  const idB = b.id ?? Number.MAX_SAFE_INTEGER;
  if (idA !== idB) return idB - idA;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

/** The operations of the loan family (`loan.`). */
export const isLoanOp = (operation: { type: string }): operation is LoanOperation =>
  operation.type.startsWith("loan.");

export function createLoanProjector(
  rows: readonly LoanRow[],
  refs: readonly RefBinding[],
  deps: LoanDeps,
): LoanProjector {
  const loans = new Registry<LocalLoan>(bindingsOfKind(refs, "loan"));

  const cardOf = (cardId: number) => deps.cards.get(cardId);

  const lineOfRow = (row: LoanLineRow): LocalLoanLine => {
    const card = cardOf(row.cardId);
    return derived({
      cardId: row.cardId,
      languageCode: row.languageCode,
      cardSetId: row.cardSetId,
      cardName: row.cardName ?? card?.name ?? null,
      category: row.category ?? card?.category ?? null,
      quantity: row.quantity,
      returns: row.returns.map((item) => ({ returnedOn: item.returnedOn, quantity: item.quantity })),
      inventoryKey: row.inventoryId === null ? null : deps.inventories.keyOfId(row.inventoryId),
      deckKey: row.deckId === null ? null : (deps.decks.keyOfId(row.deckId) ?? `id:${row.deckId}`),
    });
  };

  loans.seed(rows, (row, base) =>
    withTotals({
      ...base,
      direction: row.direction,
      playerKey: deps.players.keyOfId(row.playerId),
      lentOn: row.lentOn,
      dueOn: row.dueOn,
      notes: row.notes,
      lines: row.lines.map(lineOfRow),
    }),
  );

  /**
   * Le deck supprimé qu'une ligne entièrement rendue nomme encore, prêt sortant
   * ou emprunt : le serveur la garde sur lui (N49), la projection aussi. Il se
   * reconnaît parmi les lignes que le prêt tient, sinon parmi les decks que la
   * surcouche a connus (prêt créé avec sa ligne déjà rendue).
   */
  const keptDeck = (held: readonly LocalLoanLine[], ref: DeckRefLike): DeckKey | undefined => {
    const known = deps.decks.find(ref);
    const names: Array<string | undefined> = [known];
    if (ref.client_ref != null) names.push(`ref:${ref.client_ref}`);
    if (ref.deck_id != null) names.push(`id:${ref.deck_id}`);
    return held.find((line) => line.deckKey !== null && names.includes(line.deckKey))?.deckKey ?? known;
  };

  /**
   * La source d'une ligne écrite : rangement ou deck pour un prêt sortant
   * (« Non rangé » si rien n'est désigné) ; pour un emprunt, le deck qu'elle sert
   * ou rien, jamais un rangement (R14, 422). `null` quand la désignation ne mène
   * à rien : le serveur refuserait l'opération entière. `returning` : une ligne de
   * retour, où le serveur ignore le rangement d'un emprunt (`_find_line`).
   */
  const sourceOf = (
    direction: LoanDirection,
    source: { inventory?: LineWrite["inventory"]; deck?: DeckRefLike | null },
    returning = false,
    /** Pour une ligne entièrement rendue : les lignes du prêt, où retrouver son deck supprimé. Nul si elle court. */
    held: readonly LocalLoanLine[] | null = null,
  ): Pick<LocalLoanLine, "inventoryKey" | "deckKey"> | null => {
    const deckOf = (ref: DeckRefLike) => deps.decks.resolve(ref) ?? (held === null ? undefined : keptDeck(held, ref));
    if (direction === "in") {
      if (!returning && source.inventory != null) return null;
      if (!source.deck) return { inventoryKey: null, deckKey: null };
      const served = deckOf(source.deck);
      return served === undefined ? null : { inventoryKey: null, deckKey: served };
    }
    if (source.deck) {
      const deckKey = deckOf(source.deck);
      return deckKey === undefined ? null : { inventoryKey: null, deckKey };
    }
    const inventoryKey = deps.inventories.target(source.inventory);
    return inventoryKey === undefined ? null : { inventoryKey, deckKey: null };
  };

  /** Les lignes d'un prêt écrit ; `null` si une source ne mène à rien. */
  const linesOf = (
    direction: LoanDirection,
    writes: readonly LineWrite[],
    held: readonly LocalLoanLine[] = [],
  ): LocalLoanLine[] | null => {
    const lines: LocalLoanLine[] = [];
    for (const write of writes) {
      const returned = (write.returns ?? []).reduce((total, item) => total + item.quantity, 0);
      const source = sourceOf(direction, write, false, returned >= write.quantity ? held : null);
      if (source === null) return null;
      const card = cardOf(write.card_id);
      lines.push(
        derived({
          cardId: write.card_id,
          languageCode: write.language_code,
          cardSetId: write.card_set_id,
          cardName: card?.name ?? null,
          category: card?.category ?? null,
          quantity: write.quantity,
          returns: (write.returns ?? []).map((item) => ({ returnedOn: item.returned_on, quantity: item.quantity })),
          ...source,
        }),
      );
    }
    return lines;
  };

  /** La personne désignée, hors « Moi » (refusé : `invalid`). */
  const playerOf = (ref: PlayerRefLike): ResourceKey | undefined => {
    const found = deps.players.lookup(ref);
    return found && !found.isMe ? found.key : undefined;
  };

  const keyOf = (ref: { loan_id?: number | null; client_ref?: string | null }): ResourceKey | undefined =>
    loans.resolve(ref.loan_id, ref.client_ref);

  const create = (operation: OperationOf<"loan.create">, pending: boolean) => {
    const ref = operation.client_ref;
    if (loans.knows(ref)) return; // déjà représenté : le miroir fait foi
    const data = operation.data;
    const playerKey = playerOf(data.player);
    const lines = linesOf(data.direction, data.lines);
    if (playerKey === undefined || lines === null) return;
    const id = loans.boundId(ref);
    loans.add(
      withTotals({
        key: `ref:${ref}`,
        id,
        clientRef: ref,
        aliases: id === null ? [] : [`id:${id}`],
        pending,
        direction: data.direction,
        playerKey,
        lentOn: data.lent_on,
        dueOn: data.due_on ?? null,
        notes: data.notes ?? null,
        lines,
      }),
    );
  };

  /**
   * Les lignes après un `loan.update` ; `null` quand le serveur le refusera.
   * Avec `base_lines` (D37), la fusion avec les lignes projetées à cette place de
   * la file ; sans elle (file d'une v2.5.0), `lines` remplace tout.
   */
  const rewrittenLines = (loan: LocalLoan, data: OperationOf<"loan.update">["data"]): LocalLoanLine[] | null => {
    if (data.lines === undefined) return loan.lines;
    const target = linesOf(loan.direction, data.lines, loan.lines);
    if (target === null || data.base_lines == null) return target;
    const base = linesOf(loan.direction, data.base_lines, loan.lines);
    if (base === null) return null;
    const outcome = mergeKeyedLines(base, target, loan.lines);
    return "merged" in outcome ? outcome.merged : null;
  };

  const update = (operation: OperationOf<"loan.update">, pending: boolean) => {
    const key = keyOf(operation.loan);
    const loan = key === undefined ? undefined : loans.items.get(key);
    if (!loan) return;
    const data = operation.data;
    const playerKey = data.player === undefined ? loan.playerKey : playerOf(data.player);
    const lines = rewrittenLines(loan, data);
    if (playerKey === undefined || lines === null) return;
    loans.items.set(
      loan.key,
      withTotals({
        ...loan,
        playerKey,
        lentOn: data.lent_on ?? loan.lentOn,
        dueOn: data.due_on !== undefined ? data.due_on : loan.dueOn,
        notes: data.notes !== undefined ? data.notes : loan.notes,
        lines,
        pending: loan.pending || pending,
      }),
    );
  };

  /** Le retour est un delta : ajouté au retour du même jour s'il existe, refusé tout entier s'il dépasse. */
  const giveBack = (operation: OperationOf<"loan.return">, pending: boolean) => {
    const key = keyOf(operation.loan);
    const loan = key === undefined ? undefined : loans.items.get(key);
    if (!loan) return;
    const { returned_on: returnedOn, lines: given } = operation.data;
    const lines = loan.lines.map((line) => ({ ...line, returns: [...line.returns] }));
    for (const write of given) {
      const source = sourceOf(loan.direction, write, true);
      const impression = { cardId: write.card_id, languageCode: write.language_code, cardSetId: write.card_set_id };
      const target = source && lines.find((line) => sameImpression(line, impression) && sameSource(line, source));
      const running = target ? target.quantity - target.returns.reduce((total, item) => total + item.quantity, 0) : 0;
      if (!target || write.quantity > running) return; // ligne absente ou retour au-delà de ce qui court : refusé en bloc
      const sameDay = target.returns.find((item) => item.returnedOn === returnedOn);
      if (sameDay) sameDay.quantity += write.quantity;
      else target.returns.push({ returnedOn, quantity: write.quantity });
    }
    loans.items.set(loan.key, withTotals({ ...loan, lines: lines.map(derived), pending: loan.pending || pending }));
  };

  const remove = (operation: OperationOf<"loan.delete">) => {
    const key = keyOf(operation.loan);
    if (key !== undefined) loans.items.delete(key);
  };

  const replaceLines = (loan: LocalLoan, lines: LocalLoanLine[]) =>
    loans.items.set(loan.key, withTotals({ ...loan, lines }));

  /**
   * Ajoute `count` exemplaires non rendus à la ligne du même prêt qui reçoit ce que
   * la ligne `origin` laisse partir, créée au besoin : celle du rangement `to` pour
   * un prêté (D14), celle sans deck ni rangement pour un emprunté (C23, `to` nul).
   */
  const credit = (lines: LocalLoanLine[], origin: LocalLoanLine, count: number, to: InventoryKey | null) => {
    const target = lines.find(
      (line) => sameImpression(line, origin) && line.inventoryKey === to && line.deckKey === null,
    );
    if (target) {
      const index = lines.indexOf(target);
      lines[index] = derived({ ...target, quantity: target.quantity + count });
    } else {
      lines.push(derived({ ...origin, quantity: count, returns: [], inventoryKey: to, deckKey: null }));
    }
  };

  /** Exemplaires non rendus des lignes d'un sens qui touchent la ligne `pair` du deck. */
  const outstandingOnDeckLine = (direction: LoanDirection, deckKey: DeckKey, pair: string) =>
    [...loans.items.values()]
      .filter((loan) => loan.direction === direction)
      .reduce(
        (total, loan) =>
          total +
          loan.lines
            .filter((line) => line.deckKey === deckKey && lineKeyOf(line) === pair)
            .reduce((sum, line) => sum + line.outstanding, 0),
        0,
      );

  /**
   * Fait partir `surplus` exemplaires non rendus des lignes d'un sens qui touchent la
   * ligne du deck, les prêts les plus récents d'abord (date décroissante, puis
   * identifiant décroissant) : sur le rangement `to` pour un prêt sortant, hors du
   * deck pour un emprunt (`to` nul).
   */
  const releaseSurplus = (
    direction: LoanDirection,
    deckKey: DeckKey,
    pair: string,
    surplus: number,
    to: InventoryKey | null,
  ) => {
    const candidates = [...loans.items.values()]
      .filter(
        (loan) =>
          loan.direction === direction &&
          loan.lines.some((line) => line.deckKey === deckKey && lineKeyOf(line) === pair && line.outstanding > 0),
      )
      .sort((a, b) => (a.lentOn !== b.lentOn ? (a.lentOn < b.lentOn ? 1 : -1) : newestFirst(a, b)));
    for (const loan of candidates) {
      if (surplus <= 0) break;
      const lines = [...loan.lines];
      for (let index = lines.length - 1; index >= 0 && surplus > 0; index--) {
        const line = lines[index];
        if (line.deckKey !== deckKey || lineKeyOf(line) !== pair || line.outstanding === 0) continue;
        const moved = Math.min(line.outstanding, surplus);
        credit(lines, line, moved, to);
        const remaining = derived({ ...line, quantity: line.quantity - moved });
        if (remaining.quantity === 0) lines.splice(index, 1);
        else lines[index] = remaining;
        surplus -= moved;
      }
      replaceLines(loan, lines);
    }
  };

  /** Exemplaires empruntés encore tenus par un prêt, par ligne de deck servie. */
  const heldOf = (loan: LocalLoan | undefined) => {
    const held = new Map<string, { deckKey: DeckKey; pair: string; count: number }>();
    if (!loan || loan.direction !== "in") return held;
    for (const line of loan.lines) {
      if (line.deckKey === null || line.outstanding === 0) continue;
      const pair = lineKeyOf(line);
      const key = deckLineKey(line.deckKey, pair);
      held.set(key, { deckKey: line.deckKey, pair, count: (held.get(key)?.count ?? 0) + line.outstanding });
    }
    return held;
  };

  const sumByDeckLine = (direction: LoanDirection) => {
    const sums = new Map<string, number>();
    for (const loan of loans.items.values()) {
      if (loan.direction !== direction) continue;
      for (const line of loan.lines) {
        if (line.deckKey === null || line.outstanding === 0) continue;
        const key = deckLineKey(line.deckKey, lineKeyOf(line));
        sums.set(key, (sums.get(key) ?? 0) + line.outstanding);
      }
    }
    return sums;
  };

  const run = (operation: Parameters<LoanProjector["apply"]>[0], pending: boolean) => {
    switch (operation.type) {
      case "loan.create":
        return create(operation, pending);
      case "loan.update":
        return update(operation, pending);
      case "loan.return":
        return giveBack(operation, pending);
      case "loan.delete":
        return remove(operation);
    }
  };

  return {
    apply(operation, pending) {
      const key: ResourceKey | undefined =
        operation.type === "loan.create" ? (`ref:${operation.client_ref}` as ResourceKey) : keyOf(operation.loan);
      const before = heldOf(key === undefined ? undefined : loans.items.get(key));
      run(operation, pending);
      const after = heldOf(key === undefined ? undefined : loans.items.get(key));
      // Ce que l'opération a changé aux emprunts qui servent un deck : le serveur
      // baisse ou remonte `proxy_quantity` dans le même temps (C20, C21).
      for (const slot of new Set([...before.keys(), ...after.keys()])) {
        const change = (after.get(slot)?.count ?? 0) - (before.get(slot)?.count ?? 0);
        const { deckKey, pair } = (after.get(slot) ?? before.get(slot))!;
        if (change !== 0) deps.decks.borrow(deckKey, pair, change, pending);
      }
    },

    moveInventory(from, to) {
      for (const loan of [...loans.items.values()]) {
        if (loan.direction === "in" || !loan.lines.some((line) => line.inventoryKey === from)) continue;
        // Les lignes qui restent d'abord : un jumeau déjà tiré de `to` reçoit celles qui arrivent, où qu'il soit dans la liste.
        const lines = loan.lines.filter((line) => line.inventoryKey !== from);
        for (const line of loan.lines.filter((item) => item.inventoryKey === from)) {
          const twin = lines.find((item) => sameImpression(item, line) && item.inventoryKey === to && item.deckKey === null);
          if (!twin) {
            lines.push(derived({ ...line, inventoryKey: to }));
            continue;
          }
          const returns = [...twin.returns];
          for (const given of line.returns) {
            const sameDay = returns.find((item) => item.returnedOn === given.returnedOn);
            if (sameDay) returns[returns.indexOf(sameDay)] = { ...sameDay, quantity: sameDay.quantity + given.quantity };
            else returns.push({ ...given });
          }
          lines[lines.indexOf(twin)] = derived({ ...twin, quantity: twin.quantity + line.quantity, returns });
        }
        replaceLines(loan, lines);
      }
    },

    releaseBeyondDeckLines(floor) {
      const groups = new Map<string, { deckKey: DeckKey; pair: string }>();
      for (const loan of loans.items.values()) {
        for (const line of loan.lines) {
          if (line.deckKey === null || line.outstanding === 0) continue;
          const pair = lineKeyOf(line);
          groups.set(deckLineKey(line.deckKey, pair), { deckKey: line.deckKey, pair });
        }
      }
      for (const { deckKey, pair } of groups.values()) {
        if (!floor.handles(deckKey)) continue;
        const real = floor.realOf(deckKey, pair);
        // C23 : les empruntés gardent leur place avant les prêtés (ils sont dans le deck, les prêtés n'y sont pas).
        const borrowed = outstandingOnDeckLine("in", deckKey, pair);
        if (borrowed > real) releaseSurplus("in", deckKey, pair, borrowed - real, null);
        // D14, contre les réels possédés : les réels moins les empruntés qui restent.
        const possessed = real - Math.min(borrowed, real);
        const surplus = outstandingOnDeckLine("out", deckKey, pair) - possessed;
        if (surplus > 0) releaseSurplus("out", deckKey, pair, surplus, floor.inventoryOf(deckKey));
      }
    },

    lentByDeckLine: () => sumByDeckLine("out"),
    borrowedByDeckLine: () => sumByDeckLine("in"),

    finish() {
      return [...loans.items.values()].sort(compareLoans);
    },
  };
}
