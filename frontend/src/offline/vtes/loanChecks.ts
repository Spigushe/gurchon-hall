import { findByKey, type Projection } from "./overlay";
import { lentDeckIssues, type LentCopies } from "./loanRules";
import { proxyDeckIssues, tournamentIsOver, type BorrowedCopies, type DeckProxyLine } from "./proxyRules";
import type { LoanInput, LoanLineInput, LoanReturnInput } from "./operations";
import { canonicalInventory } from "./reprint";
import { availableStock, borrowedInDeck, lentFromDeck } from "./stockLines";
import { deckKeyOf, type DeckKey, type EventTier, type InventoryKey, type ResourceKey } from "./types";

/**
 * Les refus locaux du Lot 14b : ce que le client sait refuser **de façon
 * certaine** avant de ranger une écriture, sur la projection (file comprise).
 * Le serveur reste seul juge au rejeu ; ces contrôles évitent de ranger une
 * saisie qu'il refuserait de toute façon (verdict `conflict` ou `invalid`).
 *
 * - une personne qui est « Moi » (422, C13) ;
 * - une date de retour prévue ou un retour avant le jour du prêt (422, B1) ;
 * - un prêt au-delà des libres d'un rangement, ou des réels non prêtés d'une
 *   ligne de deck (409, C5 et C6) ; un deck supprimé ne prête pas (409) ;
 * - D12, à rebours (C10) : un prêt depuis un deck qui court pendant une partie
 *   de championnat déjà saisie avec ce deck (409) ;
 * - D12 : une partie de championnat jouée avec un deck dont une carte est
 *   prêtée pendant le tournoi (`lentDeckProblems`, appelé par les écritures de
 *   parties et de tournois) ;
 * - un emprunt pour un deck (D19, C19) : un rangement sur un emprunt (R14, 422),
 *   un deck absent, supprimé ou archivé, ou sans assez de proxies de l'impression
 *   (409). Une sortie n'est jamais refusée (C21) ;
 * - D20 : une partie de championnat jouée avec un deck qui porte un proxy
 *   pendant le tournoi (`proxyDeckProblems`, même appel), sauf pour un tournoi
 *   déjà terminé au jour de l'appareil (D22).
 */

/**
 * Écriture de prêt refusée localement : rien n'a été mis en file. Les raisons sont
 * en français, prêtes à afficher ; le message les sépare par un saut de ligne
 * (C49), comme ceux des deux classes suivantes (`refusalLines` le découpe).
 */
export class LoanRefusedError extends Error {
  readonly reasons: string[];
  constructor(reasons: readonly string[]) {
    super(reasons.join("\n"));
    this.name = "LoanRefusedError";
    this.reasons = [...reasons];
  }
}

/**
 * D12 : une partie de championnat jouée avec un deck dont une carte est prêtée
 * pendant le tournoi (C9, D15, D16) est refusée localement, comme le serveur la
 * refuserait (`conflict`) : rien n'a été mis en file. Les messages nomment le deck.
 */
export class LentDeckError extends Error {
  readonly problems: string[];
  constructor(problems: readonly string[]) {
    super(problems.join("\n"));
    this.name = "LentDeckError";
    this.problems = [...problems];
  }
}

/**
 * D20 pour une partie ou un tournoi de championnat refusé localement : comme
 * `LentDeckError`, rien n'a été mis en file. Les messages nomment le deck, le
 * nombre de proxies et VEKN 4.5, comme ceux du serveur.
 */
export class ProxyDeckError extends Error {
  readonly problems: string[];
  constructor(problems: readonly string[]) {
    super(problems.join("\n"));
    this.name = "ProxyDeckError";
    this.problems = [...problems];
  }
}

type Checked = Pick<Projection, "stock" | "decks" | "deckCards" | "unsortedKey" | "inventories" | "loans" | "players">;

/** Ce qu'un prêt écrit (création, ou état voulu d'une modification) : le contrôle ne lit que ceci. */
export interface LoanWriteLine extends Pick<LoanLineInput, "cardId" | "languageCode" | "cardSetId" | "quantity"> {
  inventory?: LoanLineInput["inventory"];
  deck?: LoanLineInput["deck"];
  returns?: LoanLineInput["returns"];
}

const impressionOf = (line: Pick<LoanWriteLine, "cardId" | "languageCode" | "cardSetId">) => ({
  cardId: line.cardId,
  languageCode: line.languageCode,
  cardSetId: line.cardSetId,
});

/** La clé canonique d'un deck désigné par clé ou sélecteur (ou par son identifiant quand le deck porte une référence). */
export function canonicalDeck(decks: Projection["decks"], target: Parameters<typeof deckKeyOf>[0] | DeckKey): DeckKey | undefined {
  const key = typeof target === "string" ? target : deckKeyOf(target);
  return decks.find((deck) => deck.key === key || (key.startsWith("id:") && deck.id === Number(key.slice(3))))?.key;
}

/** Exemplaires encore prêtés d'une ligne écrite. */
const outstanding = (line: LoanWriteLine) =>
  line.quantity - (line.returns ?? []).reduce((total, item) => total + item.quantity, 0);

function checkDates(input: { lentOn: string; dueOn?: string | null; lines: readonly LoanWriteLine[] }): string[] {
  const reasons: string[] = [];
  if (input.dueOn != null && input.dueOn < input.lentOn) {
    reasons.push("La date de retour prévue précède le jour du prêt.");
  }
  if (input.lines.some((line) => (line.returns ?? []).some((item) => item.returnedOn < input.lentOn))) {
    reasons.push("Un retour précède le jour du prêt.");
  }
  return reasons;
}

function checkPerson(projection: Pick<Projection, "players">, player: ResourceKey): string[] {
  const found = findByKey(projection.players, player);
  return found?.isMe ? ["On ne prête pas à « Moi » : choisir une autre personne du carnet."] : [];
}

/** Le prélèvement d'une ligne : libres du rangement source, ou réels non prêtés de la ligne du deck. */
function checkDraw(
  projection: Checked,
  line: LoanWriteLine,
  direction: LoanInput["direction"],
  excludeLoanKey: string | undefined,
): string[] {
  const wanted = outstanding(line);
  if (direction === "in" || wanted <= 0) return [];
  const impression = impressionOf(line);
  if (line.deck != null) {
    const deckKey = canonicalDeck(projection.decks, line.deck);
    if (deckKey === undefined) return ["Ce deck n'est pas sur cet appareil : il ne peut pas prêter de cartes."];
    const real = (projection.deckCards.get(deckKey) ?? [])
      .filter((item) => item.cardId === line.cardId && item.languageCode === line.languageCode && item.cardSetId === line.cardSetId)
      .reduce((total, item) => total + item.quantity - item.proxyQuantity, 0);
    // C20 : une carte empruntée est dans les réels de la ligne sans être possédée, et ne se prête pas.
    const possessed = real - borrowedInDeck(projection.loans, deckKey, impression);
    const already = lentFromDeck(projection.loans, deckKey, impression, excludeLoanKey);
    if (wanted + already > possessed) {
      return [
        `Le deck n'a que ${Math.max(possessed - already, 0)} exemplaire(s) réel(s) possédé(s) non prêté(s) de cette carte (une carte empruntée ne se prête pas) : ${wanted} demandé(s).`,
      ];
    }
    return [];
  }
  const inventory: InventoryKey | undefined =
    line.inventory == null ? projection.unsortedKey : canonicalInventory(projection.inventories, line.inventory);
  if (inventory === undefined) return ["Ce rangement n'existe pas sur cet appareil."];
  const free = availableStock(projection, impression, undefined, inventory, excludeLoanKey);
  if (wanted > free) {
    return [`Exemplaires libres insuffisants : ${wanted} à prêter, ${free} libre(s) dans ce rangement.`];
  }
  return [];
}

/** Le nom d'un deck dans un message : `nom#discriminant`, « Ce deck » s'il n'est pas connu. */
export function deckLabel(decks: Projection["decks"], deckKey: DeckKey): string {
  const deck = decks.find((item) => item.key === deckKey);
  return deck ? `${deck.name}${deck.discriminator ? `#${deck.discriminator}` : ""}` : "Ce deck";
}

/**
 * Un emprunt pour un deck (D19, C19) : refusé comme le serveur le refuse (409),
 * sur la différence entre les exemplaires non rendus que les lignes voulues y
 * mettent et ceux que le prêt modifié y tenait (`loanKey`). Seule une hausse se
 * contrôle : deck présent, non archivé, et assez de proxies de la même impression
 * (la projection compte déjà ce que le prêt tient, comme le serveur). Une ligne
 * entièrement rendue ne demande rien : son deck peut avoir été supprimé. Un
 * rangement sur une ligne d'emprunt est refusé d'avance (R14, 422).
 */
function checkBorrowing(
  projection: Pick<Projection, "decks" | "deckCards" | "loans">,
  direction: LoanInput["direction"],
  lines: readonly LoanWriteLine[],
  loanKey: string | undefined,
): string[] {
  if (direction !== "in") return [];
  const reasons: string[] = [];
  if (lines.some((line) => line.inventory != null)) {
    reasons.push("Un emprunt ne se range dans aucun rangement : il peut seulement servir un deck.");
  }
  const changes = new Map<string, { deckKey: DeckKey; line: LoanWriteLine; change: number }>();
  const note = (deckKey: DeckKey, line: Pick<LoanWriteLine, "cardId" | "languageCode" | "cardSetId">, count: number) => {
    const slot = `${deckKey}|${line.cardId}|${line.languageCode}|${line.cardSetId}`;
    const found = changes.get(slot);
    if (found) found.change += count;
    else changes.set(slot, { deckKey, line: line as LoanWriteLine, change: count });
  };
  for (const line of lines) {
    if (line.deck == null || outstanding(line) <= 0) continue;
    const deckKey = canonicalDeck(projection.decks, line.deck);
    if (deckKey === undefined) {
      reasons.push("Ce deck n'est pas sur cet appareil (supprimé ?) : il ne peut pas recevoir de carte empruntée.");
      continue;
    }
    note(deckKey, line, outstanding(line));
  }
  const before = loanKey === undefined ? undefined : findByKey(projection.loans, loanKey as ResourceKey);
  for (const line of before?.lines ?? []) if (line.deckKey !== null) note(line.deckKey, line, -line.outstanding);
  for (const { deckKey, line, change } of changes.values()) {
    if (change <= 0) continue;
    const deck = projection.decks.find((item) => item.key === deckKey)!;
    const name = deckLabel(projection.decks, deckKey);
    if (deck.archivedAt !== null) {
      reasons.push(`Le deck ${name} est archivé : le désarchiver avant d'y mettre une carte empruntée.`);
      continue;
    }
    const proxies = (projection.deckCards.get(deckKey) ?? [])
      .filter((item) => item.cardId === line.cardId && item.languageCode === line.languageCode && item.cardSetId === line.cardSetId)
      .reduce((total, item) => total + item.proxyQuantity, 0);
    if (change > proxies) {
      reasons.push(
        `Le deck ${name} n'a que ${proxies} proxy(s) de cette impression à remplacer : ${change} carte(s) empruntée(s) demandée(s).`,
      );
    }
  }
  return reasons;
}

/** Les retours d'une ligne écrite, au format des règles : `[jour, exemplaires]`. */
const returnPairs = (line: LoanWriteLine) =>
  (line.returns ?? []).map((item) => [item.returnedOn, item.quantity] as const);

/** Les lignes d'un prêt écrit, par deck source ; celles d'un rangement ou d'un deck inconnu n'y sont pas. */
function lentByDeck(
  decks: Projection["decks"],
  lentOn: string,
  lines: readonly LoanWriteLine[],
): Map<DeckKey, LentCopies[]> {
  const byDeck = new Map<DeckKey, LentCopies[]>();
  for (const line of lines) {
    if (line.deck == null) continue;
    const deckKey = canonicalDeck(decks, line.deck);
    if (deckKey === undefined) continue;
    const copies = byDeck.get(deckKey) ?? [];
    copies.push({ lentOn, quantity: line.quantity, returns: returnPairs(line) });
    byDeck.set(deckKey, copies);
  }
  return byDeck;
}

/** Les tournois où ma ligne joue ce deck, chacun une fois. */
function tournamentsPlayed(
  projection: Pick<Projection, "games" | "tournaments">,
  deckKey: DeckKey,
): Projection["tournaments"] {
  const played = new Map<ResourceKey, Projection["tournaments"][number]>();
  for (const game of projection.games) {
    if (game.tournamentKey === null || game.me.deckKey !== deckKey) continue;
    const tournament = findByKey(projection.tournaments, game.tournamentKey);
    if (tournament) played.set(tournament.key, tournament);
  }
  return [...played.values()];
}

/**
 * D12 à rebours (C10) : aucune partie déjà saisie avec ce deck, dans un
 * tournoi de championnat, ne tombe pendant que ses lignes courent. Un motif par
 * deck et par tournoi, qui compte les seules lignes du prêt écrit (C52), comme au
 * serveur. Un retour, qui ne fait que raccourcir un prêt, ne contrôle rien : seul
 * un prêt qui s'écrit ou s'allonge passe ici.
 */
function checkRecordedGames(
  projection: Pick<Projection, "decks" | "games" | "tournaments">,
  lentOn: string,
  lines: readonly LoanWriteLine[],
): string[] {
  const reasons: string[] = [];
  for (const [deckKey, copies] of lentByDeck(projection.decks, lentOn, lines)) {
    const label = deckLabel(projection.decks, deckKey);
    for (const tournament of tournamentsPlayed(projection, deckKey)) {
      for (const issue of lentDeckIssues(tournament.eventTier, tournament.startDate, tournament.endDate, copies, label)) {
        reasons.push(`Tournoi « ${tournament.name} » : ${issue}`);
      }
    }
  }
  return reasons;
}

/**
 * Contrôle un prêt avant de le ranger : création (`LoanInput`) ou état final d'une
 * modification (`loanKey` : le prêt modifié, dont les propres lignes ne comptent
 * pas dans ce qui est déjà prélevé). Lève `LoanRefusedError` avec toutes les raisons.
 */
export function checkLoanWrite(
  projection: Projection,
  input: Pick<LoanInput, "direction" | "lentOn" | "dueOn"> & {
    player: ResourceKey;
    lines: readonly LoanWriteLine[];
  },
  loanKey?: string,
  scope: "full" | "light" = "full",
): void {
  const reasons = [...checkPerson(projection, input.player), ...checkDates(input)];
  // « light » : une modification qui ne touche ni aux lignes ni au jour du prêt
  // (notes, personne, date prévue) ne refait pas le prélèvement : elle ne doit
  // pas être bloquée par un état que la file n'a pas encore tranché.
  if (scope === "full") {
    reasons.push(...input.lines.flatMap((line) => checkDraw(projection, line, input.direction, loanKey)));
  }
  if (scope === "full") reasons.push(...checkBorrowing(projection, input.direction, input.lines, loanKey));
  if (scope === "full" && input.direction === "out") {
    reasons.push(...checkRecordedGames(projection, input.lentOn, input.lines));
  }
  if (reasons.length > 0) throw new LoanRefusedError(reasons);
}

/**
 * Les contrôles d'un retour : le prêt est connu, le retour ne précède pas le
 * jour du prêt, et chaque ligne désignée (impression et source, comme à la
 * saisie) existe et ne rend pas plus que ce qui court encore.
 */
export function checkLoanReturn(
  projection: Pick<Projection, "loans" | "decks" | "inventories" | "unsortedKey">,
  loanKey: ResourceKey,
  input: LoanReturnInput,
): void {
  const loan = findByKey(projection.loans, loanKey);
  if (!loan) throw new LoanRefusedError(["Ce prêt n'est pas sur cet appareil."]);
  const reasons: string[] = [];
  if (input.returnedOn < loan.lentOn) reasons.push("Un retour précède le jour du prêt.");
  for (const given of input.lines) {
    const deckKey = given.deck == null ? null : canonicalDeck(projection.decks, given.deck);
    const inventoryKey =
      given.deck != null
        ? null
        : given.inventory == null
          ? projection.unsortedKey
          : canonicalInventory(projection.inventories, given.inventory);
    // Un emprunt se désigne par le deck qu'il sert (C24), jamais par un rangement ; un prêt, par sa source.
    const line = loan.lines.find(
      (item) =>
        item.cardId === given.cardId &&
        item.languageCode === given.languageCode &&
        item.cardSetId === given.cardSetId &&
        item.deckKey === deckKey &&
        (loan.direction === "in" || item.inventoryKey === inventoryKey),
    );
    if (!line) reasons.push("Cette ligne n'est pas dans le prêt.");
    else if (given.quantity > line.outstanding) {
      reasons.push(`${given.quantity} exemplaire(s) rendu(s) pour ${line.outstanding} encore prêté(s).`);
    }
  }
  if (reasons.length > 0) throw new LoanRefusedError(reasons);
}

/**
 * D12 pour une partie de tournoi (C9, C10, D15, D16) : un message par deck de
 * **ma ligne** dont une ligne prêtée depuis lui court pendant le tournoi, `[]`
 * hors des trois niveaux de championnat. `decks` : les decks que ma ligne joue
 * dans le tournoi (toutes ses rondes, comme le serveur, après l'écriture).
 */
export function lentDeckProblems(
  projection: Pick<Projection, "loans" | "decks">,
  decks: Iterable<DeckKey | null>,
  tournament: { eventTier: EventTier; startDate: string; endDate: string | null },
): string[] {
  const problems: string[] = [];
  for (const deckKey of new Set(decks)) {
    if (deckKey === null) continue;
    const copies = lentCopiesOf(projection.loans, deckKey);
    const label = deckLabel(projection.decks, deckKey);
    problems.push(...lentDeckIssues(tournament.eventTier, tournament.startDate, tournament.endDate, copies, label));
  }
  return problems;
}

/** Les lignes de prêt tirées d'un deck, rendues ou non (`LentCopies` de D12). */
function lentCopiesOf(loans: Projection["loans"], deckKey: DeckKey): LentCopies[] {
  return loans
    .filter((loan) => loan.direction === "out")
    .flatMap((loan) =>
      loan.lines
        .filter((line) => line.deckKey === deckKey)
        .map((line) => ({
          lentOn: loan.lentOn,
          quantity: line.quantity,
          returns: line.returns.map((given) => [given.returnedOn, given.quantity] as const),
        })),
    );
}

/**
 * D20 pour une partie ou un tournoi (C25, C26, D22) : un message par deck de **ma
 * ligne** qui joue un proxy pendant le tournoi, `[]` hors des trois niveaux de
 * championnat et pour un tournoi terminé au jour de l'appareil `today` (D22, pas de
 * contrôle rétroactif). Chaque deck se lit dans son **état projeté** (file comprise) :
 * ses lignes, leurs proxies d'aujourd'hui et les lignes d'emprunt, rendues ou non,
 * qui les servent. Un deck inconnu de l'appareil (supprimé) n'est pas contrôlé : ses
 * lignes figées sont au serveur, qui le juge au rejeu.
 */
export function proxyDeckProblems(
  projection: Pick<Projection, "loans" | "decks" | "deckCards">,
  decks: Iterable<DeckKey | null>,
  tournament: { eventTier: EventTier; startDate: string; endDate: string | null },
  today: string,
): string[] {
  if (tournamentIsOver(tournament, today)) return [];
  const problems: string[] = [];
  for (const deckKey of new Set(decks)) {
    if (deckKey === null || !projection.decks.some((item) => item.key === deckKey)) continue;
    const lines: DeckProxyLine[] = (projection.deckCards.get(deckKey) ?? []).map((line) => ({
      proxyQuantity: line.proxyQuantity,
      borrowed: borrowedCopiesOf(projection.loans, deckKey, line),
    }));
    problems.push(
      ...proxyDeckIssues(tournament.eventTier, tournament.startDate, tournament.endDate, lines, deckLabel(projection.decks, deckKey)),
    );
  }
  return problems;
}

/** Les lignes d'emprunt, rendues ou non, qui servent la ligne d'un deck (`BorrowedCopies` de D20). */
function borrowedCopiesOf(
  loans: Projection["loans"],
  deckKey: DeckKey,
  line: Pick<LoanWriteLine, "cardId" | "languageCode" | "cardSetId">,
): BorrowedCopies[] {
  const copies: BorrowedCopies[] = [];
  for (const loan of loans) {
    if (loan.direction !== "in") continue;
    for (const item of loan.lines) {
      if (
        item.deckKey === deckKey &&
        item.cardId === line.cardId &&
        item.languageCode === line.languageCode &&
        item.cardSetId === line.cardSetId
      ) {
        copies.push({
          lentOn: loan.lentOn,
          quantity: item.quantity,
          returns: item.returns.map((given) => [given.returnedOn, given.quantity] as const),
        });
      }
    }
  }
  return copies;
}
