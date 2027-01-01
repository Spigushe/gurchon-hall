import type { components } from "../../api-client/schema.d.ts";
import type { Locale } from "../../i18n/locales";
import { newUuid, toLocalIso } from "../core/ids";
import {
  toDeckRef,
  toGameRef,
  toInventoryRef,
  toLoanRef,
  toParticipantRef,
  toPlayerRef,
  toTournamentRef,
  toVenueRef,
  type DeckArchetype,
  type DeckKey,
  type DeckPolicy,
  type DeckSelector,
  type EventTier,
  type FinalDeckRule,
  type InventoryColor,
  type InventoryIcon,
  type InventoryKind,
  type LoanDirection,
  type OperationOf,
  type ParticipantTarget,
  type ResourceTarget,
  type RoundType,
  type TournamentFormat,
  type TutorialStatus,
} from "./types";

/**
 * Constructeurs des opérations du contrat `POST /sync`.
 *
 * Purs et synchrones : ils tirent la clé d'idempotence (`operation_id`) et
 * l'instant (`recorded_at`) **au moment de la saisie**, et rendent l'opération
 * exactement telle qu'elle partira. Les champs non fournis sont **omis** (pas
 * `undefined`, pas `null`) : le serveur empreinte les seuls champs fournis, et
 * `null` explicite (effacer une note) diffère de « ne pas y toucher ».
 */

type Schemas = components["schemas"];

export interface OperationClock {
  newId: () => string;
  now: () => string;
}

export const systemClock: OperationClock = {
  newId: newUuid,
  now: () => toLocalIso(),
};

type DeckTarget = DeckSelector | DeckKey;

/** Ne garde que les champs définis (jamais `undefined` dans une charge utile). */
function defined<T extends object>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as T;
}

export interface StockInput {
  cardId: number;
  languageCode: string;
  /**
   * Extension de l'impression (`GET /extensions`), obligatoire depuis le
   * Lot 4 : le couple carte × extension doit être une impression du
   * catalogue, sinon 404 (`not_found` par `/sync`).
   */
  cardSetId: number;
  quantityOwned?: number;
  notes?: string | null;
  /**
   * Rangement de l'entrée (Lot 14) : un rangement du serveur, ou créé hors ligne.
   * Omis (ou `null`), l'opération vise « Non rangé », comme une opération saisie
   * avant le lot : le champ n'est alors pas écrit, l'empreinte reste celle
   * d'avant.
   */
  inventory?: ResourceTarget | null;
}

/** La désignation facultative d'un rangement : omise, « Non rangé » (A7). */
const inventoryField = (inventory: ResourceTarget | null | undefined) =>
  inventory == null ? undefined : toInventoryRef(inventory);

export function stockUpsert(
  clock: OperationClock,
  input: StockInput,
): OperationOf<"stock.upsert"> {
  return {
    type: "stock.upsert",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    data: defined({
      card_id: input.cardId,
      language_code: input.languageCode,
      card_set_id: input.cardSetId,
      quantity_owned: input.quantityOwned,
      notes: input.notes,
      inventory: inventoryField(input.inventory),
    }),
  };
}

export function stockDelete(
  clock: OperationClock,
  cardId: number,
  languageCode: string,
  cardSetId: number,
  inventory?: ResourceTarget | null,
): OperationOf<"stock.delete"> {
  return {
    type: "stock.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    card_id: cardId,
    language_code: languageCode,
    card_set_id: cardSetId,
    ...defined({ inventory: inventoryField(inventory) }),
  };
}

/**
 * Transfert d'exemplaires d'un rangement à un autre (Lot 14, A5). Un delta,
 * comme `bundleDeposit` : les deux rangements se désignent toujours, « Non
 * rangé » compris (par son identifiant, lu dans le miroir des rangements).
 */
export interface StockTransferInput {
  source: ResourceTarget;
  destination: ResourceTarget;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
}

export function stockTransfer(
  clock: OperationClock,
  input: StockTransferInput,
): OperationOf<"stock.transfer"> {
  return {
    type: "stock.transfer",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    data: {
      source: toInventoryRef(input.source),
      destination: toInventoryRef(input.destination),
      card_id: input.cardId,
      language_code: input.languageCode,
      card_set_id: input.cardSetId,
      quantity: input.quantity,
    },
  };
}

// --- Rangements (Lot 14) ----------------------------------------------------

export interface InventoryInput {
  name: string;
  /** `binder`, `box`, `drawer` ou `other` : `unsorted` est réservé à « Non rangé » (422). */
  kind: Exclude<InventoryKind, "unsorted">;
  /** Omis : le pictogramme du genre, posé par le serveur. */
  icon?: InventoryIcon;
  /** Omise : `violet`. */
  color?: InventoryColor;
  notes?: string | null;
}

/**
 * Création d'un rangement. Le serveur fait un **upsert par nom** (casse et
 * accents ignorés) : un nom connu lie la `client_ref` au rangement existant, qui
 * garde ses genre, pictogramme, couleur et notes. Le nom de « Non rangé » est
 * refusé (`conflict`).
 */
export function inventoryCreate(
  clock: OperationClock,
  clientRef: string,
  input: InventoryInput,
): OperationOf<"inventory.create"> {
  return {
    type: "inventory.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({
      name: input.name,
      kind: input.kind,
      icon: input.icon,
      color: input.color,
      notes: input.notes,
    }),
  };
}

export interface InventoryPatch {
  name?: string;
  kind?: Exclude<InventoryKind, "unsorted">;
  icon?: InventoryIcon;
  color?: InventoryColor;
  notes?: string | null;
}

/** Sur « Non rangé », seules les notes se modifient (le serveur refuse le reste, `conflict`). */
export function inventoryUpdate(
  clock: OperationClock,
  inventory: ResourceTarget,
  patch: InventoryPatch,
): OperationOf<"inventory.update"> {
  return {
    type: "inventory.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    inventory: toInventoryRef(inventory),
    data: defined({
      name: patch.name,
      kind: patch.kind,
      icon: patch.icon,
      color: patch.color,
      notes: patch.notes,
    }),
  };
}

/**
 * Suppression d'un rangement : son contenu est versé dans « Non rangé » (P6), en
 * une seule opération. Refusée (`conflict`) pour « Non rangé ».
 */
export function inventoryDelete(
  clock: OperationClock,
  inventory: ResourceTarget,
): OperationOf<"inventory.delete"> {
  return {
    type: "inventory.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    inventory: toInventoryRef(inventory),
  };
}

export interface DeckInput {
  name: string;
  createdOn?: string | null;
  /** Un des six archétypes (Lot 8, P5) : le serveur refuse tout autre texte, et le lot entier avec (422). */
  archetype?: DeckArchetype | null;
  notes?: string | null;
  /**
   * Autorise les proxies dans ce deck (Lot 4) : ce n'est plus une propriété
   * de l'entrée de collection. Interdit par défaut si omis.
   */
  proxyAllowed?: boolean;
  /**
   * Deck VDB dont ce deck est importé par son adresse (Lot 9, P7) : l'identifiant
   * rendu par `GET /vdb/decks/{id}`. Omis pour un deck créé autrement ; ne se
   * modifie plus ensuite (absent de `DeckPatch`).
   */
  vdbDeckId?: string | null;
}

export function deckCreate(
  clock: OperationClock,
  clientRef: string,
  input: DeckInput,
): OperationOf<"deck.create"> {
  return {
    type: "deck.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({
      name: input.name,
      created_on: input.createdOn,
      archetype: input.archetype,
      notes: input.notes,
      proxy_allowed: input.proxyAllowed,
      vdb_deck_id: input.vdbDeckId,
    }),
  };
}

export interface DeckPatch {
  name?: string;
  createdOn?: string | null;
  archetype?: DeckArchetype | null;
  notes?: string | null;
  /** Autorise (`true`) ou interdit (`false`) les proxies dans ce deck (Lot 4). */
  proxyAllowed?: boolean;
  /** `true` range le deck, `false` le sort de l'archive. */
  archived?: boolean;
}

export function deckUpdate(
  clock: OperationClock,
  deck: DeckTarget,
  patch: DeckPatch,
): OperationOf<"deck.update"> {
  return {
    type: "deck.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    deck: toDeckRef(deck),
    data: defined({
      name: patch.name,
      created_on: patch.createdOn,
      archetype: patch.archetype,
      notes: patch.notes,
      proxy_allowed: patch.proxyAllowed,
      archived: patch.archived,
    }),
  };
}

export function deckDelete(clock: OperationClock, deck: DeckTarget): OperationOf<"deck.delete"> {
  return {
    type: "deck.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    deck: toDeckRef(deck),
  };
}

export interface DeckCardInput {
  cardId: number;
  languageCode: string;
  /**
   * Extension de l'impression allouée (`GET /extensions`), obligatoire depuis
   * le Lot 4 : le couple carte × extension doit être une impression du
   * catalogue, sinon 404 (`not_found` par `/sync`).
   */
  cardSetId: number;
  quantity: number;
  proxyQuantity?: number;
  /**
   * Lot 4b : exemplaires physiques ajoutés à la collection (carte × langue ×
   * extension) par cette écriture, et consommés aussitôt par la ligne. Un
   * delta, borné par les exemplaires réels que l'écriture ajoute à la ligne
   * (`invalid` au-delà). Omis de la charge utile s'il vaut 0 ou n'est pas fourni.
   */
  acquiredQuantity?: number;
}

export function deckCardUpsert(
  clock: OperationClock,
  deck: DeckTarget,
  input: DeckCardInput,
): OperationOf<"deck_card.upsert"> {
  return {
    type: "deck_card.upsert",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    deck: toDeckRef(deck),
    data: defined({
      card_id: input.cardId,
      language_code: input.languageCode,
      card_set_id: input.cardSetId,
      quantity: input.quantity,
      proxy_quantity: input.proxyQuantity,
      acquired_quantity: input.acquiredQuantity || undefined,
    }),
  };
}

export function deckCardDelete(
  clock: OperationClock,
  deck: DeckTarget,
  cardId: number,
  languageCode: string,
  cardSetId: number,
): OperationOf<"deck_card.delete"> {
  return {
    type: "deck_card.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    deck: toDeckRef(deck),
    card_id: cardId,
    language_code: languageCode,
    card_set_id: cardSetId,
  };
}

/**
 * Des exemplaires empruntés à mettre dans un deck (D24, C41) : l'emprunt,
 * l'impression et le nombre. La couche calcule les lignes du `loan.update`.
 */
export interface BorrowIntent {
  loan: ResourceTarget;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
}

/** L'écriture d'une ligne par `saveDeckCard` : avec `borrows`, `proxyQuantity` compte les exemplaires empruntés. */
export type DeckCardSaveInput = DeckCardInput & { borrows?: readonly BorrowIntent[] };

/** Une ligne de deck désignée par sa clé carte × langue × extension. */
export interface DeckCardKey {
  cardId: number;
  languageCode: string;
  cardSetId: number;
}

/**
 * Changer l'impression d'une part d'une ligne de deck (Lot 18) : la ligne
 * d'origine (`from`), la nouvelle impression (`to`) et les parts qui y passent.
 * Un delta, comme `stock.transfer` : `proxyQuantity` proxies et `realQuantity`
 * exemplaires réels quittent la ligne d'origine.
 */
export interface DeckCardReprintInput {
  from: DeckCardKey;
  to: { languageCode: string; cardSetId: number };
  proxyQuantity?: number;
  realQuantity?: number;
}

export function deckCardReprint(
  clock: OperationClock,
  deck: DeckTarget,
  input: DeckCardReprintInput,
): OperationOf<"deck_card.reprint"> {
  return {
    type: "deck_card.reprint",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    deck: toDeckRef(deck),
    card_id: input.from.cardId,
    language_code: input.from.languageCode,
    card_set_id: input.from.cardSetId,
    data: {
      language_code: input.to.languageCode,
      card_set_id: input.to.cardSetId,
      proxy_quantity: input.proxyQuantity ?? 0,
      real_quantity: input.realQuantity ?? 0,
    },
  };
}

/**
 * Un transfert vers « Non rangé » (lot Import VDB) : la destination n'est pas
 * dans l'entrée, le runtime la lit dans le miroir des rangements (comme
 * `transferStock`, qui la reçoit de l'appelant).
 */
export type StockTransferLine = Omit<StockTransferInput, "destination">;

/**
 * Ce que l'import, la mise à jour et « Prendre dans la collection » ajoutent pour puiser
 * dans la collection (lot Import VDB, A2). Tous les champs sont facultatifs :
 * sans eux, les opérations rangées sont exactement celles d'avant le lot.
 *
 * Le planificateur du frontend en remplit l'ordre implicite ; le runtime range
 * les opérations dans cet ordre (`orderDeckWrites`) : lignes toutes en proxy
 * (`saved`), puis `transfers`, puis `takes`, puis le retrait de l'autorisation.
 *
 * Les lignes sont **calculées par l'appelant** (le planificateur du frontend), le
 * runtime ne les corrige pas : une ligne qui tient déjà des exemplaires réels
 * s'écrit q+n, proxies p+n (jamais toute en proxy, ce qui rendrait ses réels au
 * stock) ; la baisse d'une ligne d'origine retire des proxies (q-n, p-n) et ne
 * passe pas par `lowerLine` ; une ligne remplacée en entier va dans `dropped`.
 * Seule l'autorisation de proxy est assurée par le runtime : dès qu'une
 * ligne de `saved` (ou de `lines` à l'import) porte un proxy, `proxyAllowed: true` part en tête (`deck.create` ou
 * `deck.update`), même si le miroir la dit déjà donnée.
 */
export interface DeckStockServe {
  /**
   * Cartes empruntées sans deck à faire entrer (D24, v2.5.1) : un `loan.update`
   * par emprunt touché, rangé après toutes les autres écritures. Les lignes du
   * deck (`lines`, `saved`, `takes`) comptent ces exemplaires **en proxy**.
   */
  borrows?: readonly BorrowIntent[];
  /**
   * Lignes d'origine remplacées en entier (lot Import VDB) : un `deck_card.delete`
   * rangé à l'étape 3, après les lignes écrites, pas avec les retraits de
   * l'étape 2. Jamais un upsert à quantité 0 (422, tout le lot refusé).
   */
  dropped?: readonly DeckCardKey[];
  /**
   * Transferts d'un autre rangement vers « Non rangé », avant les prises. Un
   * refus au rejeu (exemplaires partis) fait refuser la prise qui en dépend :
   * la ligne reste en proxy.
   */
  transfers?: readonly StockTransferLine[];
  /**
   * Prises : l'état final de chaque ligne servie (`quantity` inchangée,
   * `proxyQuantity` baissé du nombre d'exemplaires pris), sur la **même clé**
   * carte × langue × extension qu'une ligne de `saved` (ou qu'une ligne déjà
   * écrite du deck). Rangées après les transferts.
   */
  takes?: readonly DeckCardInput[];
}

/**
 * Import d'un deck (Lot 9, A4) : le deck, puis ses lignes, rangés en une seule
 * transaction de la file. Les lignes (`lines`) sont des états complets voulus,
 * comme `saveDeckCard` ; l'appelant (le plan d'import) les veut toutes en proxy
 * et pose `proxyAllowed` sur le deck, sans quoi le serveur les refuse. Avec
 * `transfers` et `takes` (lot Import VDB), les lignes servies
 * par la collection s'écrivent d'abord en proxy puis se prennent, voir
 * `DeckStockServe`.
 *
 * Exemple : `{ deck, lines: [{ cardId: 7, languageCode: "EN", cardSetId: 3,
 * quantity: 3, proxyQuantity: 3 }], takes: [{ cardId: 7, languageCode: "EN",
 * cardSetId: 3, quantity: 3, proxyQuantity: 1 }] }`.
 */
export interface DeckImportInput extends DeckStockServe {
  deck: DeckInput;
  lines: readonly DeckCardInput[];
}

/**
 * Mise à jour d'un deck depuis VDB (Lot 9, A4) : un patch du deck (le passage en
 * brouillon), des lignes retirées, puis des lignes écrites, en une seule
 * transaction de la file. Un patch vide n'envoie pas de `deck.update`. Même
 * extension que l'import pour puiser dans la collection (`DeckStockServe`).
 * Sert aussi « Prendre dans la collection » (`serveDeckFromStock`), sans `removed` ni
 * `saved` si les lignes à prendre existent déjà dans le deck.
 */
export interface DeckRefreshInput extends DeckStockServe {
  deck?: DeckPatch;
  removed?: readonly DeckCardKey[];
  saved?: readonly DeckCardInput[];
}

/** Entrée de `serveDeckFromStock` : celle de `refreshDeck`. */
export type DeckServeInput = DeckRefreshInput;

export function bundleDeposit(
  clock: OperationClock,
  bundleId: number,
  languageCode: string,
  count?: number,
  inventory?: ResourceTarget | null,
): OperationOf<"bundle.deposit"> {
  return {
    type: "bundle.deposit",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    bundle_id: bundleId,
    data: defined({ language_code: languageCode, count, inventory: inventoryField(inventory) }),
  };
}

/** The card the person recognises on a scan (Lot 22), and where its copy goes. */
export interface ScanAnswer {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  inventory?: ResourceTarget | null;
  /** The person agrees to be contacted about this photo, if it joins the study set. */
  contact?: boolean;
}

/** Adds one copy to the collection and closes the scan. */
export function scanConfirm(clock: OperationClock, scanId: string, answer: ScanAnswer): OperationOf<"scan.confirm"> {
  return {
    type: "scan.confirm",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    scan_id: scanId,
    data: defined({
      card_id: answer.cardId,
      card_set_id: answer.cardSetId,
      language_code: answer.languageCode,
      inventory: inventoryField(answer.inventory),
      contact: answer.contact,
    }),
  };
}

export function scanDelete(clock: OperationClock, scanId: string): OperationOf<"scan.delete"> {
  return { type: "scan.delete", operation_id: clock.newId(), recorded_at: clock.now(), scan_id: scanId };
}

/**
 * Issue d'un tutoriel (Lot 19, A7) : `completed` ou `dismissed`, pour la clé du
 * tutoriel. Un état monotone, pas un delta : le serveur garde le plus avancé,
 * si bien que l'opération est sans effet quand elle n'apporte rien.
 */
export function tutorialRecord(
  clock: OperationClock,
  tutorialKey: string,
  status: TutorialStatus,
): OperationOf<"tutorial.record"> {
  return {
    type: "tutorial.record",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    tutorial_key: tutorialKey,
    data: { status },
  };
}

/** Interface language of the account: a state, the last operation received wins. */
export function accountSetLocale(
  clock: OperationClock,
  locale: Locale,
): OperationOf<"account.set_locale"> {
  return {
    type: "account.set_locale",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    data: { locale },
  };
}

/** Default card language of the account: a state, like the interface language. */
export function accountSetCardLanguage(
  clock: OperationClock,
  languageCode: string,
): OperationOf<"account.set_card_language"> {
  return {
    type: "account.set_card_language",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    data: { language_code: languageCode },
  };
}

/** Whether the scanned photos may join the study set: a state, like the two above. */
export function accountSetScanSharing(
  clock: OperationClock,
  enabled: boolean,
): OperationOf<"account.set_scan_sharing"> {
  return {
    type: "account.set_scan_sharing",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    data: { enabled },
  };
}

// --- Pratique de jeu (Lot 7) -----------------------------------------------
//
// Mêmes règles que ci-dessus : champs non fournis omis, `null` explicite
// conservé (remettre à zéro une note, un lieu, une règle de finale). Une
// création prend sa `client_ref` en paramètre : l'appelant en tire une neuve
// par création (`newUuid()`), jamais deux fois la même dans un lot.

/** `null` reste `null` (effacer), `undefined` reste omis, sinon la désignation du contrat. */
function refField<T, R>(
  target: T | null | undefined,
  toRef: (value: T) => R,
): R | null | undefined {
  if (target === undefined) return undefined;
  return target === null ? null : toRef(target);
}

export interface PlayerInput {
  name: string;
}

/**
 * Le serveur traite une création de joueur en **upsert par nom** : un nom connu
 * (casse et accents ignorés) rend le joueur existant, `applied`, et la
 * `client_ref` se lie à lui. Un `applied` ne veut donc pas dire « créé ».
 */
export function playerCreate(
  clock: OperationClock,
  clientRef: string,
  input: PlayerInput,
): OperationOf<"player.create"> {
  return {
    type: "player.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: { name: input.name },
  };
}

export interface PlayerPatch {
  name?: string;
}

export function playerUpdate(
  clock: OperationClock,
  player: ResourceTarget,
  patch: PlayerPatch,
): OperationOf<"player.update"> {
  return {
    type: "player.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    player: toPlayerRef(player),
    data: defined({ name: patch.name }),
  };
}

export function playerDelete(
  clock: OperationClock,
  player: ResourceTarget,
): OperationOf<"player.delete"> {
  return {
    type: "player.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    player: toPlayerRef(player),
  };
}

export interface VenueInput {
  name: string;
  city?: string | null;
  notes?: string | null;
}

/** Upsert par nom, comme un joueur : un lieu connu garde sa ville et ses notes. */
export function venueCreate(
  clock: OperationClock,
  clientRef: string,
  input: VenueInput,
): OperationOf<"venue.create"> {
  return {
    type: "venue.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({ name: input.name, city: input.city, notes: input.notes }),
  };
}

export interface VenuePatch {
  name?: string;
  city?: string | null;
  notes?: string | null;
}

export function venueUpdate(
  clock: OperationClock,
  venue: ResourceTarget,
  patch: VenuePatch,
): OperationOf<"venue.update"> {
  return {
    type: "venue.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    venue: toVenueRef(venue),
    data: defined({ name: patch.name, city: patch.city, notes: patch.notes }),
  };
}

export function venueDelete(
  clock: OperationClock,
  venue: ResourceTarget,
): OperationOf<"venue.delete"> {
  return {
    type: "venue.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    venue: toVenueRef(venue),
  };
}

export interface TournamentInput {
  name: string;
  /** Date locale `AAAA-MM-JJ`. */
  startDate: string;
  endDate?: string | null;
  venue?: ResourceTarget | null;
  deckPolicy?: DeckPolicy;
  format?: TournamentFormat;
  eventTier?: EventTier;
  finalDeckRule?: FinalDeckRule | null;
  roundCount?: number | null;
  playerCount?: number | null;
  myRanking?: number | null;
  notes?: string | null;
}

export function tournamentCreate(
  clock: OperationClock,
  clientRef: string,
  input: TournamentInput,
): OperationOf<"tournament.create"> {
  return {
    type: "tournament.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({
      name: input.name,
      start_date: input.startDate,
      end_date: input.endDate,
      venue: refField(input.venue, toVenueRef),
      deck_policy: input.deckPolicy,
      format: input.format,
      event_tier: input.eventTier,
      final_deck_rule: input.finalDeckRule,
      round_count: input.roundCount,
      player_count: input.playerCount,
      my_ranking: input.myRanking,
      notes: input.notes,
    }),
  };
}

/**
 * Demande faite au compte-rendu d'un tournoi (lot Compte-rendu, P5) : couper
 * une version (« Mettre à jour le compte-rendu »), en réglant au passage
 * l'inclusion des notes sur les adversaires (P4), ou le supprimer (P10).
 */
export type TournamentReportPatch =
  | { action: "update"; includeOpponentNotes?: boolean; includeMyNotes?: boolean }
  | { action: "delete" };

export type TournamentPatch = Partial<TournamentInput> & { report?: TournamentReportPatch };

/**
 * Passer un tournoi à `mono` sans dire ce que devient la règle de finale est un
 * refus du serveur (`invalid`) : elle n'a pas de sens en mono-deck et il ne
 * l'efface pas de lui-même. Le constructeur envoie donc `final_deck_rule: null`
 * en même temps, sauf si l'appelant a fourni une valeur (que le serveur jugera).
 */
export function tournamentUpdate(
  clock: OperationClock,
  tournament: ResourceTarget,
  patch: TournamentPatch,
): OperationOf<"tournament.update"> {
  const finalDeckRule =
    patch.deckPolicy === "mono" && patch.finalDeckRule === undefined ? null : patch.finalDeckRule;
  return {
    type: "tournament.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    tournament: toTournamentRef(tournament),
    data: defined({
      name: patch.name,
      start_date: patch.startDate,
      end_date: patch.endDate,
      venue: refField(patch.venue, toVenueRef),
      deck_policy: patch.deckPolicy,
      format: patch.format,
      event_tier: patch.eventTier,
      final_deck_rule: finalDeckRule,
      round_count: patch.roundCount,
      player_count: patch.playerCount,
      my_ranking: patch.myRanking,
      notes: patch.notes,
      report: patch.report === undefined ? undefined : reportField(patch.report),
    }),
  };
}

function reportField(report: TournamentReportPatch) {
  return report.action === "update"
    ? defined({ action: report.action, include_opponent_notes: report.includeOpponentNotes,
        include_my_notes: report.includeMyNotes,
      })
    : { action: report.action };
}

export function tournamentDelete(
  clock: OperationClock,
  tournament: ResourceTarget,
): OperationOf<"tournament.delete"> {
  return {
    type: "tournament.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    tournament: toTournamentRef(tournament),
  };
}

/**
 * Une ligne de la table d'une partie. Les adversaires n'ont ni VP ni GW (A13).
 *
 * Lot 8 : `player` omis (ou `null`) fait une ligne d'adversaire non nommé (P6),
 * qui doit porter un siège, un deck prêté ou un des trois champs du deck
 * adverse (P5), sans quoi le serveur la refuse (`invalid`). Ces trois champs ne
 * vont que sur une ligne d'adversaire sans deck prêté. Aucune version de deck :
 * le serveur la fige lui-même (P3).
 */
export interface ParticipationInput {
  /** `"me"` pour ma ligne, le joueur désigné par sa clé ou son sélecteur, ou rien pour un adversaire non nommé. */
  player?: ParticipantTarget | null;
  deck?: DeckTarget | null;
  seat?: number | null;
  victoryPoints?: number | null;
  gameWin?: boolean | null;
  /** Nom du deck adverse, pour mémoire (P5) ; n'entre dans aucun axe d'analyse. */
  opponentDeckName?: string | null;
  opponentDeckArchetype?: DeckArchetype | null;
  /** Clan principal du deck adverse, identifiant du catalogue (`readClans`). */
  opponentClanId?: number | null;
  notes?: string | null;
}

function participation(input: ParticipationInput): Schemas["ParticipationCreate"] {
  // Un adversaire non nommé **omet** `player` : c'est la forme que le contrat
  // documente, et une opération sans le champ garde l'empreinte la plus courte.
  return defined({
    player: input.player == null ? undefined : toParticipantRef(input.player),
    deck: refField(input.deck, toDeckRef),
    seat: input.seat,
    victory_points: input.victoryPoints,
    game_win: input.gameWin,
    opponent_deck_name: input.opponentDeckName,
    opponent_deck_archetype: input.opponentDeckArchetype,
    opponent_clan_id: input.opponentClanId,
    notes: input.notes,
  });
}

export interface GameInput {
  /** Instant ISO 8601 **avec fuseau** ; maintenant (heure locale) si omis. */
  playedAt?: string;
  venue?: ResourceTarget | null;
  tournament?: ResourceTarget | null;
  roundNumber?: number | null;
  roundType?: RoundType;
  playerCount: number;
  notes?: string | null;
  /** La table complète, avec ma ligne. */
  participations: readonly ParticipationInput[];
  /** Référence client imposée (Lot 20, `jeu-<id>`) ; un UUID neuf sans elle. */
  clientRef?: string;
  /** Liste réellement jouée avec le deck de ma ligne (Lot 20) : le serveur décide de la version. */
  playedDecklist?: ReadonlyArray<{ cardId: number; quantity: number }>;
}

export function gameCreate(
  clock: OperationClock,
  clientRef: string,
  input: GameInput,
): OperationOf<"game.create"> {
  return {
    type: "game.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({
      played_at: input.playedAt ?? clock.now(),
      venue: refField(input.venue, toVenueRef),
      tournament: refField(input.tournament, toTournamentRef),
      round_number: input.roundNumber,
      round_type: input.roundType,
      player_count: input.playerCount,
      notes: input.notes,
      participations: input.participations.map(participation),
      played_decklist: input.playedDecklist?.map(({ cardId, quantity }) => ({ card_id: cardId, quantity })),
    }),
  };
}

export interface GamePatch {
  playedAt?: string;
  venue?: ResourceTarget | null;
  tournament?: ResourceTarget | null;
  roundNumber?: number | null;
  roundType?: RoundType;
  playerCount?: number;
  notes?: string | null;
}

export interface GameUpdate {
  /** Champs de la partie. Omis : `data` est omis de l'opération (pas `{}`). */
  fields?: GamePatch;
  /**
   * « Figer sur la liste actuelle » (Lot 8, P3) : le serveur refige chaque deck
   * de la table sur sa liste courante, après les autres changements de la même
   * opération ; dans un tournoi, toutes les parties du tournoi jouées avec ces
   * decks. Seul `true` est écrit (`refreeze_decklists`, dans `data`) : `false`
   * et l'absence ont le même effet, et l'omettre garde l'empreinte d'une
   * opération écrite avant le lot.
   */
  refreezeDecklists?: boolean;
  /**
   * La table **complète** voulue, jamais une partie de table : le serveur la
   * remplace d'un bloc. À ne fournir que pour une table connue.
   */
  table?: readonly ParticipationInput[];
}

/**
 * `data` n'est écrit que si `fields` ou le regel est fourni, `table` que s'il
 * l'est : la file garde le corps exact, et `data: {}` et `data` omis ont deux
 * empreintes.
 */
export function gameUpdate(
  clock: OperationClock,
  game: ResourceTarget,
  update: GameUpdate,
): OperationOf<"game.update"> {
  const { fields, table } = update;
  const refreeze = update.refreezeDecklists === true;
  return {
    type: "game.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    game: toGameRef(game),
    ...(fields === undefined && !refreeze
      ? {}
      : {
          data: defined({
            played_at: fields?.playedAt,
            venue: refField(fields?.venue, toVenueRef),
            tournament: refField(fields?.tournament, toTournamentRef),
            round_number: fields?.roundNumber,
            round_type: fields?.roundType,
            player_count: fields?.playerCount,
            notes: fields?.notes,
            refreeze_decklists: refreeze ? true : undefined,
          }),
        }),
    ...(table === undefined ? {} : { table: { participations: table.map(participation) } }),
  };
}

export function gameDelete(clock: OperationClock, game: ResourceTarget): OperationOf<"game.delete"> {
  return {
    type: "game.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    game: toGameRef(game),
  };
}

// --- Prêts de cartes (Lot 14b) -----------------------------------------------
//
// Mêmes règles que ci-dessus : champs non fournis omis, `null` explicite conservé
// (effacer la date prévue ou les notes). Un prêt se crée par `loan.create` (une
// `client_ref`, pas d'upsert : deux prêts identiques sont deux prêts) ; il se
// modifie par `loan.update` (un état voulu, dont `lines` qui remplace toutes les
// lignes et leurs retours : la seule façon de corriger un retour), se rend par
// `loan.return` (un delta, comme `stock.transfer`) et se supprime par `loan.delete`.

/** Un retour déjà fait sur une ligne : combien d'exemplaires, quel jour (`AAAA-MM-JJ`). */
export interface LoanLineReturnInput {
  returnedOn: string;
  quantity: number;
}

/**
 * Une ligne d'un prêt : une impression et sa quantité. Pour un prêt **sortant**,
 * sa source : un rangement (`inventory`) ou un deck (`deck`), exclusifs ; les deux
 * omis, « Non rangé ». Un emprunt n'est jamais rangé : sa ligne peut seulement nommer le
 * deck qu'elle sert (`deck`, D19), à la place de proxies de la même impression ; un
 * rangement y est refusé (R14).
 */
export interface LoanLineInput {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
  inventory?: ResourceTarget | null;
  deck?: DeckTarget | null;
  /** Retours déjà faits, un par jour : à fournir en entier quand `lines` remplace les lignes d'un prêt. */
  returns?: readonly LoanLineReturnInput[];
}

function loanLine(line: LoanLineInput): Schemas["LoanLineWrite"] {
  return defined({
    card_id: line.cardId,
    language_code: line.languageCode,
    card_set_id: line.cardSetId,
    quantity: line.quantity,
    inventory: inventoryField(line.inventory),
    deck: line.deck == null ? undefined : toDeckRef(line.deck),
    returns: line.returns?.length
      ? line.returns.map((item) => ({ returned_on: item.returnedOn, quantity: item.quantity }))
      : undefined,
  });
}

export interface LoanInput {
  direction: LoanDirection;
  /** La personne du carnet (jamais « Moi »), par sa clé : `ref:<uuid>` si elle vient d'être créée plus haut dans la file. */
  player: ResourceTarget;
  /** Jour du prêt, date locale `AAAA-MM-JJ`. */
  lentOn: string;
  /** Jour de retour prévu, facultatif ; pas avant le prêt. */
  dueOn?: string | null;
  notes?: string | null;
  lines: readonly LoanLineInput[];
}

export function loanCreate(
  clock: OperationClock,
  clientRef: string,
  input: LoanInput,
): OperationOf<"loan.create"> {
  return {
    type: "loan.create",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    client_ref: clientRef,
    data: defined({
      direction: input.direction,
      player: toPlayerRef(input.player),
      lent_on: input.lentOn,
      due_on: input.dueOn,
      notes: input.notes,
      lines: input.lines.map(loanLine),
    }),
  };
}

/** Le sens ne se modifie pas (champ inconnu, 422) : il n'est pas dans le patch. */
export interface LoanPatch {
  player?: ResourceTarget;
  lentOn?: string;
  dueOn?: string | null;
  notes?: string | null;
  /** La liste **complète** voulue, retours compris : elle remplace celle du prêt. */
  lines?: readonly LoanLineInput[];
  /**
   * D37 : les lignes et leurs retours tels que vus quand `lines` a été calculé.
   * Le serveur ne réécrit que les lignes changées. N'accompagne que `lines`.
   */
  baseLines?: readonly LoanLineInput[];
}

export function loanUpdate(
  clock: OperationClock,
  loan: ResourceTarget,
  patch: LoanPatch,
): OperationOf<"loan.update"> {
  return {
    type: "loan.update",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    loan: toLoanRef(loan),
    data: defined({
      player: patch.player === undefined ? undefined : toPlayerRef(patch.player),
      lent_on: patch.lentOn,
      due_on: patch.dueOn,
      notes: patch.notes,
      lines: patch.lines?.map(loanLine),
      base_lines: patch.baseLines?.map(loanLine),
    }),
  };
}

/** Ce qu'on rend d'une ligne d'un prêt : désignée par son impression et sa source, comme à la saisie. */
export interface LoanReturnLineInput {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
  inventory?: ResourceTarget | null;
  deck?: DeckTarget | null;
}

export interface LoanReturnInput {
  /** Jour du retour `AAAA-MM-JJ` : le jour même par défaut dans l'interface (D6). */
  returnedOn: string;
  lines: readonly LoanReturnLineInput[];
}

/**
 * Un retour, partiel ou complet : un **delta** (« ces exemplaires reviennent ce
 * jour-là »), ajouté au retour du même jour s'il existe. La clé d'idempotence
 * empêche de le compter deux fois au rejeu.
 */
export function loanReturn(
  clock: OperationClock,
  loan: ResourceTarget,
  input: LoanReturnInput,
): OperationOf<"loan.return"> {
  return {
    type: "loan.return",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    loan: toLoanRef(loan),
    data: {
      returned_on: input.returnedOn,
      lines: input.lines.map((line) =>
        defined({
          card_id: line.cardId,
          language_code: line.languageCode,
          card_set_id: line.cardSetId,
          quantity: line.quantity,
          inventory: inventoryField(line.inventory),
          deck: line.deck == null ? undefined : toDeckRef(line.deck),
        }),
      ),
    },
  };
}

/** Supprime un prêt, en cours ou rendu (D11) : jamais refusé pour une règle. */
export function loanDelete(clock: OperationClock, loan: ResourceTarget): OperationOf<"loan.delete"> {
  return {
    type: "loan.delete",
    operation_id: clock.newId(),
    recorded_at: clock.now(),
    loan: toLoanRef(loan),
  };
}
