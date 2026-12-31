/**
 * Retrouver le deck d'une partie reçue (Lot 20, P4 et P5), en fonctions pures
 * sur les données locales : référence, puis identifiant VDB, puis la liste.
 *
 * La distance entre deux listes est la somme des valeurs absolues des écarts de
 * quantité (0 = identique, 2 = une carte remplacée). La distance d'un deck est la
 * plus petite entre sa liste actuelle et ses versions jouées.
 */
import type { DeckKey, DeckVersionCardRow, DeckVersionRow, LocalDeck, LocalDeckCard } from "../../offline/vtes";
import { versionChanges, type VersionChanges } from "../decks/deckVersionModel";
import type { CardIndex } from "../decks/import";
import { decklistOf, sameDecklist, type Decklist } from "./freezeModel";
import type { GameLink } from "./gameLink";
import { compareText } from "../../i18n/format";
import { t } from "../../i18n/translate";

/** Distance au-delà de laquelle une liste n'est plus « proche ». */
export const NEAR_DISTANCE = 10;
/** Écart minimal avec le deck suivant pour en préremplir un par sa liste proche. */
export const NEAR_MARGIN = 10;

export type DeckMatchBy =
  | "reference"
  | "vdb"
  /** Liste identique, un seul deck. */
  | "identical"
  /** Liste proche, sans concurrent. */
  | "near"
  /** Plusieurs decks possibles : au joueur de choisir. */
  | "ambiguous"
  /** « Deck non reconnu ». */
  | "unknown";

export interface DeckCandidate {
  deck: LocalDeck;
  /** `null` quand la liste n'a pas pu être comparée. */
  distance: number | null;
}

export interface DeckMatch {
  by: DeckMatchBy;
  deck: LocalDeck | null;
  /** La liste reçue a pu être comparée (liste lisible et catalogue présent). */
  compared: boolean;
  /** Distance à la liste **actuelle** du deck retenu. */
  distance: number | null;
  /** Trouvé par référence ou VDB, mais à plus de `NEAR_DISTANCE` de toutes ses listes. */
  farWarning: boolean;
  /** Les plus proches d'abord. */
  candidates: DeckCandidate[];
  /** Liste jouée par `cardId` ; `null` si absente ou si une carte est inconnue du catalogue. */
  played: DeckVersionCardRow[] | null;
  /** Identifiants VEKN absents du catalogue local. */
  unknownVeknIds: number[];
  /** De la liste actuelle (départ) à la liste jouée (arrivée) ; `null` sans deck ou sans `played`. */
  changes: VersionChanges | null;
}

export interface DeckMatchInput {
  link: Pick<GameLink, "origin" | "deck">;
  /** Tous les decks, archivés compris. */
  decks: readonly LocalDeck[];
  cardsByDeck: ReadonlyMap<DeckKey, readonly LocalDeckCard[]>;
  versions: readonly DeckVersionRow[];
  index: CardIndex;
}

/** Somme des valeurs absolues des écarts de quantité. */
export function decklistDistance(a: Decklist, b: Decklist): number {
  if (sameDecklist(a, b)) return 0;
  let distance = 0;
  for (const cardId of new Set([...a.keys(), ...b.keys()])) {
    distance += Math.abs((a.get(cardId) ?? 0) - (b.get(cardId) ?? 0));
  }
  return distance;
}

/** La liste reçue par `cardId` ; une carte inconnue garde une clé négative, pour compter dans la distance. */
function convertList(veknList: ReadonlyMap<number, number>, index: CardIndex) {
  const list = new Map<number, number>();
  const unknownVeknIds: number[] = [];
  for (const [veknId, quantity] of veknList) {
    const card = index.byVeknId.get(veknId);
    if (!card) unknownVeknIds.push(veknId);
    list.set(card?.id ?? -veknId, quantity);
  }
  return { list, unknownVeknIds };
}

const toRows = (list: Decklist): DeckVersionCardRow[] =>
  [...list].map(([cardId, quantity]) => ({ cardId, quantity })).sort((a, b) => a.cardId - b.cardId);

const currentList = (input: Pick<DeckMatchInput, "cardsByDeck">, deck: LocalDeck): Decklist =>
  decklistOf(input.cardsByDeck.get(deck.key) ?? []);

/** Distance d'un deck : la plus petite entre sa liste actuelle et ses versions jouées. */
export function closestDistance(
  input: Pick<DeckMatchInput, "cardsByDeck" | "versions">,
  deck: LocalDeck,
  played: Decklist,
): number {
  const lists = input.versions
    .filter((version) => version.deckId === deck.id)
    .map((version) => decklistOf(version.cards));
  return Math.min(...[currentList(input, deck), ...lists].map((list) => decklistDistance(list, played)));
}

function rank(input: DeckMatchInput, decks: readonly LocalDeck[], played: Decklist | null): DeckCandidate[] {
  return decks
    .map((deck) => ({ deck, distance: played ? closestDistance(input, deck, played) : null }))
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0) || compareText(a.deck.name, b.deck.name));
}

interface Found {
  by: DeckMatchBy;
  deck: LocalDeck | null;
  candidates: DeckCandidate[];
}

/** Étapes 1 et 2 de P4 ; `null` si la provenance ne désigne aucun deck d'ici. */
function findByOrigin(input: DeckMatchInput, played: Decklist | null): Found | null {
  const { gurchonId, vdbDeckId } = input.link.origin;
  const own = gurchonId === null ? undefined : input.decks.find((deck) => deck.id === gurchonId);
  if (own) return { by: "reference", deck: own, candidates: rank(input, input.decks, played) };
  if (vdbDeckId === null) return null;
  const linked = rank(
    input,
    input.decks.filter((deck) => deck.vdbDeckId === vdbDeckId),
    played,
  );
  if (linked.length === 0) return null;
  const tied = linked.length > 1 && linked[0].distance === linked[1].distance;
  if (tied) return { by: "ambiguous", deck: null, candidates: linked };
  return { by: "vdb", deck: linked[0].deck, candidates: linked };
}

/** Étape 3 de P4 : la seule liste. */
function findByList(input: DeckMatchInput, played: Decklist | null): Found {
  if (!played) return { by: "unknown", deck: null, candidates: [] };
  const candidates = rank(input, input.decks, played);
  const best = candidates[0]?.distance ?? Infinity;
  const next = candidates[1]?.distance ?? Infinity;
  if (best > NEAR_DISTANCE) return { by: "unknown", deck: null, candidates };
  if (best === 0 && next > 0) return { by: "identical", deck: candidates[0].deck, candidates };
  if (best > 0 && next - best >= NEAR_MARGIN) return { by: "near", deck: candidates[0].deck, candidates };
  return { by: "ambiguous", deck: null, candidates };
}

function isFar({ by, deck, candidates }: Found): boolean {
  if (by !== "reference" && by !== "vdb") return false;
  const distance = candidates.find((candidate) => candidate.deck === deck)?.distance ?? 0;
  return distance > NEAR_DISTANCE;
}

function compareToCurrent(input: DeckMatchInput, deck: LocalDeck | null, played: Decklist | null, complete: boolean) {
  if (!deck || !played) return { distance: null, changes: null };
  const current = currentList(input, deck);
  const nameOf = (cardId: number) => input.index.byId.get(cardId)?.name ?? t("games.cardFallback", { id: cardId });
  return {
    distance: decklistDistance(current, played),
    changes: complete ? versionChanges(toRows(current), toRows(played), nameOf) : null,
  };
}

/**
 * Le deck d'une partie reçue. Catalogue vide ou liste absente : seule la
 * provenance choisit, sans comparaison (P5).
 */
export function matchGameDeck(input: DeckMatchInput): DeckMatch {
  const veknList = input.index.byVeknId.size > 0 ? input.link.deck : null;
  const converted = veknList ? convertList(veknList, input.index) : null;
  const list = converted?.list ?? null;
  const unknownVeknIds = converted?.unknownVeknIds ?? [];
  const complete = unknownVeknIds.length === 0;
  const found = findByOrigin(input, list) ?? findByList(input, list);
  return {
    ...found,
    compared: list !== null,
    farWarning: isFar(found),
    played: list && complete ? toRows(list) : null,
    unknownVeknIds,
    ...compareToCurrent(input, found.deck, list, complete),
  };
}
