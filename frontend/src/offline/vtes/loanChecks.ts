import { findByKey, type Projection } from "./overlay";
import { lentDeckIssues, type LoanSpan } from "./loanRules";
import type { LoanInput, LoanLineInput, LoanReturnInput } from "./operations";
import { canonicalInventory } from "./reprint";
import { availableStock, lentFromDeck } from "./stockLines";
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
 *   parties et de tournois).
 */

/** Écriture de prêt refusée localement : rien n'a été mis en file. Les raisons sont en français, prêtes à afficher. */
export class LoanRefusedError extends Error {
  readonly reasons: string[];
  constructor(reasons: readonly string[]) {
    super(reasons.join(" "));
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
    super(problems.join(" "));
    this.name = "LentDeckError";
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
    const already = lentFromDeck(projection.loans, deckKey, impression, excludeLoanKey);
    if (wanted + already > real) {
      return [
        `Le deck n'a que ${Math.max(real - already, 0)} exemplaire(s) réel(s) non prêté(s) de cette carte : ${wanted} demandé(s).`,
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

/**
 * D12 à rebours (C10) : aucune partie déjà saisie avec ce deck, dans un
 * tournoi de championnat, ne tombe pendant que la ligne court. Un retour,
 * qui ne fait que raccourcir un prêt, ne contrôle rien : seul un prêt qui
 * s'écrit ou s'allonge passe ici.
 */
function checkRecordedGames(
  projection: Pick<Projection, "decks" | "games" | "tournaments">,
  lentOn: string,
  lines: readonly (LoanWriteLine & { closedOn: string | null })[],
): string[] {
  const reasons: string[] = [];
  for (const line of lines) {
    if (line.deck == null) continue;
    const deckKey = canonicalDeck(projection.decks, line.deck);
    if (deckKey === undefined) continue;
    const deck = projection.decks.find((item) => item.key === deckKey);
    const label = deck ? `${deck.name}${deck.discriminator ? `#${deck.discriminator}` : ""}` : "Ce deck";
    const seen = new Set<ResourceKey>();
    for (const game of projection.games) {
      if (game.tournamentKey === null || game.me.deckKey !== deckKey) continue;
      const tournament = findByKey(projection.tournaments, game.tournamentKey);
      if (!tournament || seen.has(tournament.key)) continue;
      seen.add(tournament.key);
      const span: LoanSpan = { lentOn, closedOn: line.closedOn };
      for (const issue of lentDeckIssues(tournament.eventTier, tournament.startDate, tournament.endDate, [span], label)) {
        reasons.push(`Tournoi « ${tournament.name} » : ${issue}`);
      }
    }
  }
  return reasons;
}

/** Le jour où une ligne écrite est soldée (nul tant qu'elle court). */
function closedOnOf(line: LoanWriteLine): string | null {
  let remaining = line.quantity;
  const ordered = [...(line.returns ?? [])].sort((a, b) => (a.returnedOn < b.returnedOn ? -1 : 1));
  for (const item of ordered) {
    remaining -= item.quantity;
    if (remaining <= 0) return item.returnedOn;
  }
  return null;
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
  if (scope === "full" && input.direction === "out") {
    reasons.push(
      ...checkRecordedGames(
        projection,
        input.lentOn,
        input.lines.map((line) => ({ ...line, closedOn: closedOnOf(line) })),
      ),
    );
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
    const line = loan.lines.find(
      (item) =>
        item.cardId === given.cardId &&
        item.languageCode === given.languageCode &&
        item.cardSetId === given.cardSetId &&
        (loan.direction === "in" || (item.deckKey === deckKey && item.inventoryKey === inventoryKey)),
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
    const spans: LoanSpan[] = [];
    for (const loan of projection.loans) {
      if (loan.direction !== "out") continue;
      for (const line of loan.lines) {
        if (line.deckKey === deckKey) spans.push({ lentOn: loan.lentOn, closedOn: line.closedOn });
      }
    }
    const deck = projection.decks.find((item) => item.key === deckKey);
    const label = deck ? `${deck.name}${deck.discriminator ? `#${deck.discriminator}` : ""}` : "Ce deck";
    problems.push(...lentDeckIssues(tournament.eventTier, tournament.startDate, tournament.endDate, spans, label));
  }
  return problems;
}
