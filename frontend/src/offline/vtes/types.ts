import type { Client } from "openapi-fetch";
import type { components, paths } from "../../api-client/schema.d.ts";

/** Client HTTP typé généré depuis le contrat (cf. `src/api-client`). */
export type ApiClient = Client<paths>;

type Schemas = components["schemas"];

/**
 * The five `/sync` types of Lot 23, in the contract since step A1 but not written by the
 * queue yet: the service comes with step B1 and the offline layer with step C1. Leaving
 * them out of the union keeps its exhaustiveness checks as they are; **C1 deletes this
 * exclusion**, and `tsc` then points at each place to complete (as in Lots 14 and 14b).
 */
type NotYetQueuedOperationType =
  | "scan.confirm_deck"
  | "scan.confirm_loan"
  | "scan.confirm_return"
  | "loan_draft.save"
  | "loan_draft.delete";

/** Une opération du contrat `POST /sync`, union discriminée par `type`. */
export type VtesOperation = Exclude<
  Schemas["SyncRequest"]["operations"][number],
  { type: NotYetQueuedOperationType }
>;
export type VtesOperationType = VtesOperation["type"];
export type OperationOf<T extends VtesOperationType> = Extract<VtesOperation, { type: T }>;

export type DeckStatus = Schemas["DeckStatus"];
export type CardCategory = Schemas["CardCategory"];

/** Issue d'un tutoriel (Lot 19) : `dismissed` (quitté) puis `completed` (terminé), dans cet ordre. */
export type TutorialStatus = Schemas["TutorialStatus"];

/** Archétype d'un deck, le mien ou celui d'un adversaire (Lot 8, P5) : six codes fermés. */
export type DeckArchetype = Schemas["DeckArchetype"];

/**
 * Les six archétypes, dans l'ordre où l'utilisateur les a donnés (A0, P5) :
 * l'ordre des puces des formulaires et des groupes du bilan.
 */
export const DECK_ARCHETYPES: readonly DeckArchetype[] = [
  "bleed",
  "vote",
  "wall",
  "toolbox",
  "rush",
  "combo",
];

/** Libellés affichés, en anglais comme les joueurs les disent (P5). */
export const DECK_ARCHETYPE_LABELS: Readonly<Record<DeckArchetype, string>> = {
  bleed: "Bleed",
  vote: "Vote",
  wall: "Wall",
  toolbox: "Toolbox",
  rush: "Rush",
  combo: "Combo",
};

/** Désignation d'un deck : identifiant serveur, ou référence client d'une création hors ligne. */
export type DeckSelector = { deckId: number } | { clientRef: string };

/**
 * Clé stable d'un deck côté UI : `ref:<uuid>` pour un deck créé hors ligne (la
 * clé ne change pas quand le serveur lui attribue un identifiant), `id:<n>`
 * pour un deck venu du serveur.
 */
export type DeckKey = `id:${number}` | `ref:${string}`;

export function deckKeyOf(selector: DeckSelector): DeckKey {
  return "deckId" in selector ? `id:${selector.deckId}` : `ref:${selector.clientRef}`;
}

export function parseDeckKey(key: DeckKey): DeckSelector {
  if (key.startsWith("ref:")) return { clientRef: key.slice(4) };
  return { deckId: Number(key.slice(3)) };
}

export function toDeckRef(target: DeckSelector | DeckKey): Schemas["DeckRef"] {
  const selector = typeof target === "string" ? parseDeckKey(target) : target;
  return "deckId" in selector
    ? { deck_id: selector.deckId }
    : { client_ref: selector.clientRef };
}

// --- Clés de surcouche (Lot 7) ---------------------------------------------
//
// Même patron que `DeckKey` pour les autres ressources saisies hors ligne : la
// clé ne change pas quand le serveur attribue un identifiant à une création
// (`ref:<uuid>` avant comme après), `id:<n>` pour ce qui vient du serveur. Les
// cinq alias ont la même forme, TypeScript ne les distingue donc pas : c'est la
// table où l'on cherche (joueurs, lieux, tournois, parties, decks) et le genre
// de la correspondance (`vtes/references.ts`) qui les distinguent. Ne jamais
// chercher une `PlayerKey` dans les decks, même si les chaînes se ressemblent.

/** Forme commune des clés de surcouche. */
export type ResourceKey = `id:${number}` | `ref:${string}`;
export type PlayerKey = ResourceKey;
export type VenueKey = ResourceKey;
export type TournamentKey = ResourceKey;
export type GameKey = ResourceKey;
/** Clé d'un rangement (Lot 14) : `id:<n>` du serveur, ou `ref:<uuid>` d'une création hors ligne. */
export type InventoryKey = ResourceKey;
/** Clé d'un prêt (Lot 14b) : `id:<n>` du serveur, ou `ref:<uuid>` d'un prêt saisi hors ligne. */
export type LoanKey = ResourceKey;

/** Désignation d'une ressource : identifiant serveur, ou référence client d'une création hors ligne. */
export type ResourceSelector = { id: number } | { clientRef: string };

export function resourceKeyOf(selector: ResourceSelector): ResourceKey {
  return "id" in selector ? `id:${selector.id}` : `ref:${selector.clientRef}`;
}

export function parseResourceKey(key: ResourceKey): ResourceSelector {
  if (key.startsWith("ref:")) return { clientRef: key.slice(4) };
  return { id: Number(key.slice(3)) };
}

export const playerKeyOf: (selector: ResourceSelector) => PlayerKey = resourceKeyOf;
export const venueKeyOf: (selector: ResourceSelector) => VenueKey = resourceKeyOf;
export const tournamentKeyOf: (selector: ResourceSelector) => TournamentKey = resourceKeyOf;
export const gameKeyOf: (selector: ResourceSelector) => GameKey = resourceKeyOf;
export const inventoryKeyOf: (selector: ResourceSelector) => InventoryKey = resourceKeyOf;
export const loanKeyOf: (selector: ResourceSelector) => LoanKey = resourceKeyOf;

// --- Désignations du Lot 7 --------------------------------------------------

/**
 * Ce qu'on peut passer à une action ou à un constructeur pour désigner un
 * joueur, un lieu, un tournoi ou une partie : sa clé de surcouche
 * (`id:<n>` / `ref:<uuid>`) ou un sélecteur. Les deux mènent à la même
 * référence du contrat (`{player_id}` ou `{client_ref}`).
 */
export type ResourceTarget = ResourceKey | ResourceSelector;

/**
 * Un participant à une table : « moi », ou un joueur désigné. Une ligne
 * d'adversaire non nommé (Lot 8, P6) n'a pas de participant : elle omet le
 * champ (`ParticipationInput.player`).
 */
export type ParticipantTarget = "me" | ResourceTarget;

const selectorOf = (target: ResourceTarget): ResourceSelector =>
  typeof target === "string" ? parseResourceKey(target) : target;

export function toPlayerRef(target: ResourceTarget): Schemas["PlayerRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { player_id: selector.id } : { client_ref: selector.clientRef };
}

export function toVenueRef(target: ResourceTarget): Schemas["VenueRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { venue_id: selector.id } : { client_ref: selector.clientRef };
}

export function toTournamentRef(target: ResourceTarget): Schemas["TournamentRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { tournament_id: selector.id } : { client_ref: selector.clientRef };
}

export function toGameRef(target: ResourceTarget): Schemas["GameRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { game_id: selector.id } : { client_ref: selector.clientRef };
}

/**
 * Désignation d'un rangement (Lot 14, A6 et A7) : `{inventory_id}` pour un
 * rangement du serveur, `{client_ref}` pour un rangement créé hors ligne.
 */
export function toInventoryRef(target: ResourceTarget): Schemas["InventoryRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { inventory_id: selector.id } : { client_ref: selector.clientRef };
}

/**
 * Désignation d'un prêt (Lot 14b) : `{loan_id}` pour un prêt du serveur,
 * `{client_ref}` pour un prêt saisi hors ligne et pas encore synchronisé.
 */
export function toLoanRef(target: ResourceTarget): Schemas["LoanRef"] {
  const selector = selectorOf(target);
  return "id" in selector ? { loan_id: selector.id } : { client_ref: selector.clientRef };
}

export function toParticipantRef(target: ParticipantTarget): Schemas["ParticipantRef"] {
  if (target === "me") return { me: true };
  const selector = selectorOf(target);
  return "id" in selector ? { player_id: selector.id } : { client_ref: selector.clientRef };
}

// Les enums de la pratique de jeu viennent du contrat généré.
export type RoundType = Schemas["RoundType"];
export type DeckPolicy = Schemas["DeckPolicy"];
export type TournamentFormat = Schemas["TournamentFormat"];
export type EventTier = Schemas["EventTier"];
export type FinalDeckRule = Schemas["FinalDeckRule"];

/** Les enums des rangements viennent du contrat généré (Lot 14). */
export type InventoryKind = Schemas["InventoryKind"];
export type InventoryIcon = Schemas["InventoryIcon"];
export type InventoryColor = Schemas["InventoryColor"];

/** Sens d'un prêt (Lot 14b) : `out`, je prête ; `in`, on me prête. */
export type LoanDirection = Schemas["LoanDirection"];

/** Types d'opération des prêts (Lot 14b). */
export type LoanOperationType = Extract<VtesOperationType, `loan.${string}`>;
export type LoanOperation = OperationOf<LoanOperationType>;

/** Types d'opération de la pratique de jeu (Lot 7). */
export type PlayOperationType = Extract<
  VtesOperationType,
  `${"player" | "venue" | "tournament" | "game"}.${string}`
>;
export type PlayOperation = OperationOf<PlayOperationType>;
/** Créations : celles qui portent une `client_ref` à plat. */
export type CreationOperationType = Extract<VtesOperationType, `${string}.create`>;
