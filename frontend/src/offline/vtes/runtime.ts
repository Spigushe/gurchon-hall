import { t } from "../../i18n";
import { apiClient } from "../../api-client/client";
import type { Locale } from "../../i18n/locales";
import { foldText } from "../core/foldText";
import { newUuid } from "../core/ids";
import { Outbox, type EnqueueItem, type EnqueueOptions } from "../core/outbox";
import { SyncEngine, type SyncEngineOptions } from "../core/syncEngine";
import type { OutboxEntry } from "../core/types";
import type { OfflineRuntime } from "../react/context";
import { readLocalAccount, saveLocalAccount } from "./account";
import { CatalogMemory } from "./catalogMemory";
import { DEFAULT_DB_NAME, VtesOfflineDb } from "./db";
import {
  deckCardWrites,
  orderDeckWrites,
  type DeckLineState,
  type DeckWriteParts,
} from "./deckWrites";
import { findByKey, type LocalLoan, type Projection } from "./overlay";
import {
  LentDeckError,
  LoanRefusedError,
  ProxyDeckError,
  canonicalDeck,
  checkLoanReturn,
  checkLoanWrite,
  lentDeckProblems,
  proxyDeckProblems,
} from "./loanChecks";
import { appendBorrows, mergeLoanWrite, staleLoanMessage, writeLineOf, type BorrowEnv, type StaleLine } from "./loanDeck";
import { LENT_DECK_FORBIDDEN_TIERS } from "./loanRules";
import { PROXY_FORBIDDEN_TIERS } from "./proxyRules";
import { PROVISIONAL_UNSORTED_KEY } from "./overlayInventory";
import { readProjection, readTutorialProgress } from "./reads";
import { canonicalInventory, checkReprint, type DeckReprintInput } from "./reprint";
import { knownLanguageCodes, resolveLanguageCode } from "./languages";
import {
  accountSetCardLanguage,
  accountSetLocale,
  accountSetScanSharing,
  bundleDeposit,
  deckCardDelete,
  deckCardReprint,
  deckCardUpsert,
  deckCreate,
  deckDelete,
  deckUpdate,
  gameCreate,
  gameDelete,
  gameUpdate,
  inventoryCreate,
  inventoryDelete,
  inventoryUpdate,
  loanCreate,
  loanDelete,
  loanReturn,
  loanUpdate,
  playerCreate,
  playerDelete,
  playerUpdate,
  scanConfirm,
  scanDelete,
  stockDelete,
  stockTransfer,
  stockUpsert,
  systemClock,
  tournamentCreate,
  tournamentDelete,
  tournamentUpdate,
  tutorialRecord,
  venueCreate,
  venueDelete,
  venueUpdate,
  type BorrowIntent,
  type DeckCardInput,
  type DeckCardSaveInput,
  type DeckImportInput,
  type DeckInput,
  type DeckPatch,
  type DeckRefreshInput,
  type DeckServeInput,
  type GameInput,
  type GameUpdate,
  type InventoryInput,
  type InventoryPatch,
  type LoanInput,
  type ScanAnswer,
  type LoanPatch,
  type LoanReturnInput,
  type OperationClock,
  type PlayerInput,
  type PlayerPatch,
  type StockInput,
  type StockTransferInput,
  type StockTransferLine,
  type TournamentInput,
  type TournamentPatch,
  type VenueInput,
  type VenuePatch,
} from "./operations";
import {
  isCatalogOutdated,
  refreshCardSets,
  refreshCatalog,
  refreshDecksAndLoans,
  refreshDeckVersions,
  refreshReportVersions,
  refreshScans,
  refreshGames,
  refreshLanguages,
  refreshPlayers,
  refreshStock,
  refreshTournaments,
  refreshTutorialProgress,
  refreshVenues,
  RefreshAuthError,
} from "./refresh";
import { forgetAnsweredScans, scansDbOf, sendScans, type DeviceInfo } from "./scans";
import { createVtesSyncTransport } from "./transport";
import { mergeTutorialStatus } from "./tutorials";
import {
  deckKeyOf,
  parseResourceKey,
  resourceKeyOf,
  type ApiClient,
  type DeckKey,
  type DeckSelector,
  type EventTier,
  type ResourceKey,
  type ResourceTarget,
  type TutorialStatus,
  type VtesOperation,
} from "./types";

type DeckTarget = DeckSelector | DeckKey;
type Entry = OutboxEntry<VtesOperation>;

/**
 * Écritures de l'utilisateur. **Toutes** passent par la file : chaque méthode
 * tire la clé d'idempotence à l'instant de la saisie, range l'opération dans
 * IndexedDB et rend la main dès que c'est fait. Aucune n'attend le réseau ; le
 * rejeu part en arrière-plan si l'on est en ligne (§10 de CLAUDE.md).
 */
/** Une entrée de collection : carte × langue × extension, et son rangement (« Non rangé » si omis). */
export interface StockEntryRef {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  inventory?: ResourceTarget | null;
}

/** Une écriture d'une suppression groupée : retirer l'entrée, ou l'écrire à son nouvel état complet. */
export type StockWrite = ({ kind: "delete" } & StockEntryRef) | ({ kind: "save" } & StockInput);

export interface VtesActions {
  /**
   * Écrit l'état complet d'une entrée de collection (`input.inventory` : son
   * rangement, « Non rangé » si omis).
   */
  saveStock(input: StockInput): Promise<Entry>;
  /** Retire l'entrée d'un rangement (« Non rangé » si `inventory` est omis). */
  removeStock(
    cardId: number,
    languageCode: string,
    cardSetId: number,
    inventory?: ResourceTarget | null,
  ): Promise<Entry>;
  /**
   * Écrit plusieurs entrées d'un coup (suppression groupée de la Collection) :
   * un `stock.delete` ou un `stock.upsert` par écriture, **en une seule
   * transaction** de la file (`Outbox.enqueueAll`), dans l'ordre donné. Rien
   * n'est en file si la liste est vide.
   */
  writeStockEntries(writes: readonly StockWrite[]): Promise<Entry[]>;
  /** Le deck n'a pas d'identifiant serveur : la référence rendue le désigne d'ici là. */
  createDeck(input: DeckInput): Promise<{ clientRef: string; key: DeckKey; entry: Entry }>;
  updateDeck(deck: DeckTarget, patch: DeckPatch): Promise<Entry>;
  archiveDeck(deck: DeckTarget, archived?: boolean): Promise<Entry>;
  deleteDeck(deck: DeckTarget): Promise<Entry>;
  /**
   * Ajoute ou remplace une ligne de deck (état complet voulu). Avec
   * `acquiredQuantity` > 0 (Lot 4b), l'entrée de collection carte × langue ×
   * extension est créée ou incrémentée en même temps ; lève
   * `AcquisitionBoundError`, sans rien mettre en file, si l'acquisition dépasse
   * les exemplaires réels que l'écriture ajoute à la ligne. L'entrée de
   * collection n'est exigée que si la ligne consomme des exemplaires réels
   * (`quantity > proxyQuantity`) ; sans acquisition, une carte absente du
   * stock est alors refusée par le serveur (verdict `conflict`), mais une
   * ligne entièrement en proxy s'écrit sans entrée ni acquisition.
   *
   * Une écriture qui prend des exemplaires réels à la collection (hors
   * acquisition) part en deux temps, en une transaction (P11 du lot Import
   * VDB) : la ligne avec ces exemplaires en proxy, puis la prise. Une
   * `deck.update { proxyAllowed: true }` passe avant la ligne quand elle ajoute des
   * proxies, même si le miroir dit le deck autorisé. Une prise
   * refusée au rejeu laisse la ligne en proxy. L'entrée rendue est la prise.
   *
   * Avec `borrows` (D24) : `proxyQuantity` compte les exemplaires empruntés, et
   * un `loan.update` par emprunt suit dans la même transaction (voir
   * `importDeck`, `appendBorrows`). L'entrée rendue est la dernière écriture.
   * Lève `LoanRefusedError`, sans rien mettre en file.
   */
  saveDeckCard(deck: DeckTarget, input: DeckCardSaveInput): Promise<Entry>;
  /**
   * Un proxy devient une vraie carte : `count` proxies de la ligne deviennent
   * des exemplaires acquis (`proxy_quantity` diminue de `count`, la collection
   * gagne `count`). Lève `AcquisitionBoundError` si la ligne n'existe pas ou
   * n'a pas `count` proxies.
   */
  convertProxies(
    deck: DeckTarget,
    line: { cardId: number; languageCode: string; cardSetId: number },
    count: number,
  ): Promise<Entry>;
  /**
   * Convertit les proxies de plusieurs lignes d'un deck (D15 du Lot 18) : un
   * `deck_card.upsert` avec `acquired_quantity` par ligne, **en une seule
   * transaction** de la file (`Outbox.enqueueAll`), sans type `/sync` nouveau.
   * Lève `AcquisitionBoundError`, sans rien mettre en file, si une ligne est
   * absente ou n'a pas `count` proxies. Rien n'est en file si la liste est vide.
   */
  convertProxiesMany(
    deck: DeckTarget,
    conversions: ReadonlyArray<{
      line: { cardId: number; languageCode: string; cardSetId: number };
      count: number;
    }>,
  ): Promise<Entry[]>;
  removeDeckCard(
    deck: DeckTarget,
    cardId: number,
    languageCode: string,
    cardSetId: number,
  ): Promise<Entry>;
  depositBundle(
    bundleId: number,
    languageCode: string,
    count?: number,
    inventory?: ResourceTarget | null,
  ): Promise<Entry>;

  // --- Rangements (Lot 14) -------------------------------------------------

  /**
   * Crée un rangement. Le serveur fait un **upsert par nom** (casse et accents
   * ignorés) : un nom connu lie la référence au rangement existant. Le rangement
   * se lit aussitôt sous la clé `ref:<uuid>` rendue, avant comme après sa
   * synchronisation, et peut déjà recevoir des cartes (`saveStock`, `transferStock`).
   */
  createInventory(input: InventoryInput): Promise<CreatedResource>;
  /** Sur « Non rangé », seules les notes se modifient (le serveur refuse le reste). */
  updateInventory(inventory: ResourceTarget, patch: InventoryPatch): Promise<Entry>;
  /**
   * Supprime un rangement : son contenu est versé dans « Non rangé » (P6), en une
   * seule opération. La double confirmation est l'affaire de l'écran.
   */
  deleteInventory(inventory: ResourceTarget): Promise<Entry>;
  /** Transfère des exemplaires d'un rangement à un autre (delta, A5). */
  transferStock(input: StockTransferInput): Promise<Entry>;

  // --- Import de decks (Lot 9) ---------------------------------------------

  /**
   * Crée un deck et ses lignes (A4) : un `deck.create` puis un
   * `deck_card.upsert` par ligne, reliés par la `client_ref` du deck, rangés
   * **en une seule transaction** de la file (`Outbox.enqueueAll`). Rien n'est
   * rangé si une opération est refusée à l'entrée. Le deck se lit aussitôt sous
   * la clé rendue. Avec `transfers` et `takes` : voir
   * `DeckStockServe` ; sans eux, rien ne change. Avec `borrows` (D24), ici comme
   * à `refreshDeck` et `serveDeckFromStock` : les lignes du `loan.update` sont
   * calculées et contrôlées avant la file, et un refus (`LoanRefusedError`)
   * refuse tout le geste.
   */
  importDeck(input: DeckImportInput): Promise<{ clientRef: string; key: DeckKey; entries: Entry[] }>;
  /**
   * Met un deck à jour depuis VDB (A4) : `deck.update` si le patch n'est pas
   * vide, puis un `deck_card.delete` par ligne retirée, puis un
   * `deck_card.upsert` par ligne écrite, en une seule transaction de la file.
   * Les retraits passent avant les écritures : une carte en conflit (P7) voit
   * ses lignes retirées puis refaite en une ligne de proxies, même si celle-ci
   * a la clé d'une ligne retirée. Lève `DeckNotRefreshableError`, sans rien
   * mettre en file, pour un deck inconnu de l'appareil ou archivé. Rend la
   * liste vide sans rien ranger s'il n'y a rien à écrire. Avec `transfers`,
   * `takes` (lot Import VDB), les opérations suivent l'ordre fixe de
   * `orderDeckWrites` : lignes en proxy, transferts, prises.
   */
  refreshDeck(deck: DeckTarget, input: DeckRefreshInput): Promise<Entry[]>;
  /**
   * « Prendre dans la collection » (lot Import VDB) : même transaction et même ordre que
   * `refreshDeck`, mêmes refus (`DeckNotRefreshableError`, rien en file), pour un
   * deck qui remplace des proxies par des exemplaires de la collection.
   */
  serveDeckFromStock(deck: DeckTarget, input: DeckServeInput): Promise<Entry[]>;
  /**
   * Change l'impression d'une part d'une ligne de deck (Lot 18) : un
   * `stock.transfer` par rangement de `input.transfers` vers « Non rangé » (le
   * rangement d'où le deck puise), puis un `deck_card.reprint`, **en une seule
   * transaction** de la file, sans `deck.update`. Les transferts suivent le choix
   * de l'utilisateur (D10) : l'action n'en choisit jamais. Lève `DeckReprintError`,
   * sans rien mettre en file, si le deck est inconnu ou archivé, si la ligne ne tient
   * pas la part dans la projection, si l'impression est celle de la ligne, ou si les
   * libres du rangement du deck plus les transferts ne couvrent pas une part possédée.
   * Rend les entrées dans l'ordre de la file, le changement en dernier.
   */
  reprintDeckCard(deck: DeckTarget, input: DeckReprintInput): Promise<Entry[]>;

  // --- Pratique de jeu (Lot 7) ---------------------------------------------
  //
  // Une action par type d'opération, toutes par la file. Une création rend la
  // `client_ref` tirée et la clé `ref:<uuid>` sous laquelle la ressource se lit
  // aussitôt, avant comme après sa synchronisation.

  /**
   * Crée un joueur. Le serveur fait un **upsert par nom** : si le nom existe, la
   * référence se lie au joueur existant. Préférer `ensurePlayer` pour une saisie
   * « au fil de la frappe » : elle évite d'empiler une opération inutile.
   */
  createPlayer(input: PlayerInput): Promise<CreatedResource>;
  /**
   * Le joueur de ce nom (hors « Moi »), s'il existe sur l'appareil (file
   * comprise) : sa clé, sans rien mettre en file. Sinon le crée.
   */
  ensurePlayer(name: string): Promise<EnsuredResource>;
  updatePlayer(player: ResourceTarget, patch: PlayerPatch): Promise<Entry>;
  deletePlayer(player: ResourceTarget): Promise<Entry>;
  createVenue(input: VenueInput): Promise<CreatedResource>;
  /** Comme `ensurePlayer`, pour un lieu : un lieu connu garde sa ville et ses notes. */
  ensureVenue(name: string): Promise<EnsuredResource>;
  updateVenue(venue: ResourceTarget, patch: VenuePatch): Promise<Entry>;
  deleteVenue(venue: ResourceTarget): Promise<Entry>;
  createTournament(input: TournamentInput): Promise<CreatedResource>;
  /**
   * Passer à `deckPolicy: "mono"` envoie `final_deck_rule: null` en même temps
   * (sans cela le serveur refuse : la règle de finale n'a pas de sens en mono).
   */
  updateTournament(tournament: ResourceTarget, patch: TournamentPatch): Promise<Entry>;
  deleteTournament(tournament: ResourceTarget): Promise<Entry>;
  createGame(input: GameInput): Promise<CreatedResource>;
  /**
   * `fields` : champs de la partie. `table` : la table **complète**, réservée aux
   * tables connues ; lève `GameTableUnknownError`, sans rien mettre en file, si
   * la table de la partie est inconnue sur cet appareil (`LocalGame.table === null`)
   * ou si la partie est introuvable.
   */
  updateGame(game: ResourceTarget, update: GameUpdate): Promise<Entry>;
  deleteGame(game: ResourceTarget): Promise<Entry>;

  // --- Prêts de cartes (Lot 14b) -------------------------------------------
  //
  // Toutes par la file, hors ligne comme en ligne. Les refus locaux (« Moi »,
  // dates, prélèvement au-delà des libres, D12 à rebours) lèvent
  // `LoanRefusedError`, sans rien mettre en file ; le serveur reste seul juge au
  // rejeu. Un prêt depuis un deck n'écrit rien d'autre que le prêt : la ligne du
  // deck ne change pas (D12).

  /**
   * Saisit un prêt (`loan.create`). `input.player` : une personne du carnet par sa
   * clé, ou `{ name }` : le joueur de ce nom (hors « Moi ») s'il existe sur
   * l'appareil, file comprise, sinon un `player.create` rangé **dans la même
   * transaction**, juste avant (D3). Le prêt se lit aussitôt sous la clé
   * `ref:<uuid>` rendue, avant comme après sa synchronisation ; `entries` : tout
   * ce qui a été mis en file, dans l'ordre, le prêt en dernier.
   */
  createLoan(input: LoanActionInput): Promise<CreatedResource & { entries: Entry[] }>;
  /**
   * Modifie un prêt (`loan.update`) : `lines`, s'il est fourni, est la liste
   * **complète** voulue, retours compris (la seule façon de corriger un retour).
   * Le sens ne se modifie pas. Les contrôles de prélèvement et de D12 ne se
   * refont que si `lines` ou `lentOn` change. Avec `lines` part leur base
   * (`baseLines`, D37 ; le prêt projeté à défaut) : une ligne changée des deux
   * côtés lève `LoanRefusedError`, les autres changements faits depuis sont gardés.
   */
  updateLoan(loan: ResourceTarget, patch: LoanPatch): Promise<Entry>;
  /**
   * Le seul contrôle de D37 d'un `updateLoan`, sans rien écrire : pour un geste
   * qui écrit autre chose avant le prêt (deck servi, personne nouvelle).
   */
  checkLoanBase(loan: ResourceTarget, patch: LoanPatch): Promise<void>;
  /** Rend tout ou partie des cartes d'un prêt à la date donnée (`loan.return`, un delta, D6). */
  returnLoan(loan: ResourceTarget, input: LoanReturnInput): Promise<Entry>;
  /** Supprime un prêt, en cours ou rendu (`loan.delete`, D11) : jamais refusé pour une règle. */
  deleteLoan(loan: ResourceTarget): Promise<Entry>;
  // --- Progression des tutoriels (Lot 19) ----------------------------------

  /**
   * Enregistre l'issue d'un tutoriel pour le compte (`completed` ou `dismissed`,
   * A3), **en une seule transaction** : le miroir `tutorialProgress` est fusionné
   * avec la règle du serveur (le plus avancé l'emporte, jamais de régression,
   * A4) et un `tutorial.record` est mis en file. Aucun appel réseau : l'état se lit
   * aussitôt (`useTutorialProgress`), le rejeu part en arrière-plan.
   *
   * Rend l'entrée mise en file, ou `null` sans rien mettre en file quand l'issue
   * n'apporte rien (le tutoriel est déjà à ce statut, ou à un plus avancé, miroir
   * et file compris) : un « quitté » après un « terminé » est sans effet. La clé
   * doit respecter `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 caractères au plus (A5) :
   * les constantes de `tutorials.ts` y répondent. Un refus du serveur (plafond de
   * 100 tutoriels par compte, `conflict`) laisse l'opération en « refusées » de
   * l'écran Synchronisation, sans aucun renvoi automatique.
   */
  recordTutorial(tutorialKey: string, status: TutorialStatus): Promise<Entry | null>;
  // --- Account --------------------------------------------------------------

  /**
   * Queues the interface language of the account (`account.set_locale`). Resolves
   * once the operation is stored in IndexedDB: only then may the page reload.
   */
  setAccountLocale(locale: Locale): Promise<Entry>;
  /**
   * Queues the default card language (`account.set_card_language`) and writes it in
   * the local account copy, in one transaction: forms follow at once, offline too.
   */
  setAccountCardLanguage(languageCode: string): Promise<Entry>;
  /**
   * Queues whether the scanned photos may join the study set (`account.set_scan_sharing`),
   * written in the local account copy like the card language.
   */
  setScanSharing(enabled: boolean): Promise<Entry>;

  // --- Card scan (Lot 22) ---------------------------------------------------

  /** Validates or corrects a scan: one more copy in the collection. */
  confirmScan(scanId: string, answer: ScanAnswer): Promise<Entry>;
  /** Discards a scan, without adding anything. */
  deleteScan(scanId: string): Promise<Entry>;
}

/** Entrée de `createLoan` : `LoanInput`, avec la personne désignée par sa clé ou créée à la volée par son nom. */
export type LoanActionInput = Omit<LoanInput, "player"> & {
  player: ResourceTarget | { name: string };
};

/** Ressource créée hors ligne : sa référence client et sa clé de surcouche. */
export interface CreatedResource {
  clientRef: string;
  key: ResourceKey;
  entry: Entry;
}

/** Résultat de `ensurePlayer` / `ensureVenue`. */
export type EnsuredResource =
  | { created: false; key: ResourceKey; clientRef: null; entry: null }
  | ({ created: true } & CreatedResource);

export interface RefreshOptions {
  /** Relire aussi le catalogue complet (~4 000 cartes) ; coûteux, à demander explicitement. */
  catalog?: boolean;
}

export interface RefreshReport {
  /** `false` si un échec, un rejeu concurrent ou un dépassement de délai a empêché de tout mettre à jour. */
  complete: boolean;
  refreshed: string[];
  errors: string[];
  /**
   * Lot 6 : au moins une lecture a rendu 401. Les miroirs concernés n'ont pas
   * bougé (rien n'est effacé avant d'avoir tout relu) : ce n'est pas une
   * erreur à afficher comme les autres (`errors`), seulement un signal
   * « reconnexion requise », cohérent avec la pause du moteur de rejeu
   * (`SyncEngine.status.authRequired`).
   */
  authRequired: boolean;
}

export interface VtesOfflineRuntime extends OfflineRuntime<VtesOperation> {
  db: VtesOfflineDb;
  actions: VtesActions;
  /**
   * Le catalogue joint et indexé en mémoire, pour Chercher (lot Chercher) : lu
   * au premier abonné, relu quand `cards` ou `cardDetails` changent, jeté par
   * `dispose()` et `purge()`.
   */
  catalog: CatalogMemory;
  /**
   * Relit les miroirs depuis les `GET` (en ligne seulement) ; ne lève jamais.
   * Un appel pendant une lecture en cours attend la lecture suivante (jamais une
   * lecture commencée avant lui) ; les options des appelants qui attendent la
   * même lecture s'additionnent.
   */
  refresh(options?: RefreshOptions): Promise<RefreshReport>;
  /** Sends the scanned photos already read (Lot 22), outside the queue; throws without network. */
  sendScans(device: DeviceInfo): Promise<void>;
  /** Ferme la base et les canaux (tests, démontage définitif). */
  dispose(): void;
  /**
   * Supprime en entier la base IndexedDB de ce compte : miroirs, file,
   * `settled`, correspondances `client_ref` (D3, Lot 6). À n'appeler
   * **qu'après** une réponse de `POST /deconnexion` (succès ou 401, qui dit
   * que la session était déjà morte côté serveur) — jamais avant, et jamais
   * sans cette réponse (sans quoi la session resterait active côté serveur
   * pendant que le client se croit déconnecté). Arrête le moteur et ferme la
   * base au passage ; le precache du service worker (coquille de l'appli)
   * n'est pas concerné et n'est pas touché.
   */
  purge(): Promise<void>;
}

export interface VtesOfflineOptions {
  client?: ApiClient;
  dbName?: string;
  /** Options du moteur (backoff, taille de lot, verrou, connectivité injectée…). */
  engine?: Partial<Omit<SyncEngineOptions<VtesOperation>, "outbox" | "transport">>;
  /**
   * Rafraîchir les miroirs au démarrage, au retour du réseau et après chaque rejeu (défaut : oui),
   * et relire le catalogue quand celui du serveur a changé (Lot 22).
   */
  autoRefresh?: boolean;
  clock?: OperationClock;
  /** Délai au-delà duquel un rafraîchissement des miroirs est déclaré perdu (défaut : 60 s). */
  refreshTimeoutMs?: number;
  /**
   * Délai propre à la relecture du catalogue (défaut : 180 s, lot Chercher). Elle
   * part après les autres miroirs, hors de leur délai : environ 22 pages de 200
   * cartes, 500 Ko compressés, qu'une connexion lente de club ne lit pas en 60 s.
   */
  catalogTimeoutMs?: number;
}

const DEFAULT_REFRESH_TIMEOUT_MS = 60_000;
const DEFAULT_CATALOG_TIMEOUT_MS = 180_000;
/** After a background download of the catalogue that failed, the time before the next try. */
const CATALOG_RETRY_MS = 15 * 60_000;

/**
 * Édition de la table d'une partie dont la table est inconnue sur cet appareil
 * (Lot 7) : la remplacer d'un bloc effacerait les adversaires. Rien n'a été mis
 * en file.
 */
export class GameTableUnknownError extends Error {
  constructor(
    message = t("offline.gameTableUnknown"),
  ) {
    super(message);
    this.name = "GameTableUnknownError";
  }
}

/** Mise à jour depuis VDB d'un deck absent de l'appareil ou archivé (Lot 9) : rien n'a été mis en file. */
export class DeckNotRefreshableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeckNotRefreshableError";
  }
}

/** Acquisition incohérente avec la ligne écrite (Lot 4b) : rien n'a été mis en file. */
export class AcquisitionBoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcquisitionBoundError";
  }
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `acquiredQuantity`, s'il est donné, est un entier positif ou nul. */
function checkAcquiredFormat(acquired: number | undefined): void {
  if (acquired !== undefined && (!Number.isInteger(acquired) || acquired < 0)) {
    throw new AcquisitionBoundError(t("offline.acquiredNotInteger"));
  }
}

/**
 * Même borne que le serveur : l'acquisition ne peut pas dépasser les
 * exemplaires réels que l'écriture ajoute à la ligne.
 */
function checkAcquiredBound(before: DeckLineState | undefined, line: DeckCardInput): void {
  const acquired = line.acquiredQuantity ?? 0;
  if (acquired === 0) return;
  const realBefore = before ? before.quantity - before.proxyQuantity : 0;
  const added = line.quantity - (line.proxyQuantity ?? 0) - realBefore;
  if (acquired > added) {
    throw new AcquisitionBoundError(t("offline.acquiredTooMany", { count: acquired, added: Math.max(added, 0) }));
  }
}

/**
 * Assemble la couche offline VtES : base Dexie, file, moteur de rejeu vers
 * `POST /sync`, écritures et rafraîchissement des miroirs.
 *
 * C'est le seul endroit qui relie le cœur générique (`../core`) au domaine
 * VtES et au client d'API généré : le remplacer suffit pour brancher un autre
 * domaine (Barrin) sur le même cœur.
 */
export function createVtesOffline(options: VtesOfflineOptions = {}): VtesOfflineRuntime {
  const client = options.client ?? apiClient;
  const clock = options.clock ?? systemClock;
  const autoRefresh = options.autoRefresh ?? true;
  const refreshTimeoutMs = options.refreshTimeoutMs ?? DEFAULT_REFRESH_TIMEOUT_MS;
  const catalogTimeoutMs = options.catalogTimeoutMs ?? DEFAULT_CATALOG_TIMEOUT_MS;

  const db = new VtesOfflineDb(options.dbName ?? DEFAULT_DB_NAME);
  // `retainSettled` : une opération tranchée reste projetée jusqu'au rafraîchissement
  // qui la reprend, sinon son effet disparaîtrait entre le verdict et la relecture.
  const outbox = new Outbox<VtesOperation>(db, { retainSettled: true });
  const catalog = new CatalogMemory(db);

  const isOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine);

  /** Les miroirs qui suivent la file (tout sauf le catalogue), relus jusqu'à trois fois. */
  const runMirrors = async (): Promise<RefreshReport> => {
    if (!isOnline()) return { complete: false, refreshed: [], errors: [t("offline.noNetwork")], authRequired: false };

    // Les decks et les prêts se lisent et se remplacent d'un seul tenant (voir plus bas) : le second
    // pas du rapport relit le résultat du premier.
    let decksAndLoans: ReturnType<typeof refreshDecksAndLoans> | undefined;
    const steps: Array<[string, () => Promise<number>]> = [
      ["languages", () => refreshLanguages(client, db)],
      ["cardSets", () => refreshCardSets(client, db)],
      [
        "stock",
        async () => {
          // Lot 22: before `settled` loses the answers that designate them.
          await forgetAnsweredScans(db, scansDbOf(db.name));
          return refreshStock(client, db);
        },
      ],
      // After the stock: a scan validated since leaves the list and enters the stock.
      ["scans", () => refreshScans(client, db, scansDbOf(db.name))],
      // Pratique de jeu : joueurs et lieux d'abord, puis les tournois (leur bilan
      // doit être à jour avant que les parties tranchées sortent de `settled`),
      // puis les parties.
      ["players", () => refreshPlayers(client, db)],
      ["venues", () => refreshVenues(client, db)],
      // Lot 14b (C2) : les decks et les prêts d'un seul tenant, une fois lus les rangements et les
      // joueurs que leurs lignes désignent. Un emprunt qui sert un deck change `proxy_quantity` de
      // sa ligne : les deux miroirs et leurs opérations tranchées sortent de `settled` ensemble,
      // sinon une opération `loan.*` tranchée s'appliquerait deux fois sur un instantané des decks
      // qui la contient déjà.
      [
        "decks",
        async () => {
          decksAndLoans = refreshDecksAndLoans(client, db);
          return (await decksAndLoans).decks;
        },
      ],
      [
        "loans",
        async () => {
          // Si les decks n'ont pas pu être lus, rien n'a été remplacé : la même erreur.
          const read = await decksAndLoans!;
          if (read.loansError) throw read.loansError;
          return read.loans;
        },
      ],
      ["tournaments", () => refreshTournaments(client, db)],
      ["games", () => refreshGames(client, db)],
      // Lot 8 : les versions que les parties et les tournois désignent, une
      // fois ces deux miroirs relus.
      ["deckVersions", () => refreshDeckVersions(client, db)],
      // Lot Compte-rendu : les instantanés que les tournois désignent.
      ["reportVersions", () => refreshReportVersions(client, db)],
      // Lot 19 : l'issue des tutoriels, en dernier : sa lecture n'a aucune
      // dépendance, et son échec n'empêche aucun autre miroir.
      ["tutorialProgress", () => refreshTutorialProgress(client, db)],
    ];
    let report: RefreshReport = { complete: false, refreshed: [], errors: [], authRequired: false };
    // Un verdict tombé pendant la lecture rendrait l'instantané périmé (une
    // opération tranchée sortirait de la file avant que le serveur qu'on a lu
    // ne la contienne) : on relit, au plus trois fois.
    for (let attempt = 0; attempt < 3; attempt++) {
      // Un rejeu en cours va changer ce que le serveur contient : on attend la
      // fin de son envoi. Surtout pas `whenIdle()` : il attend aussi `onFlushed`,
      // qui appelle `refresh()`, qui attendrait ce rejeu (interblocage).
      await engine.whenDrained();
      const epoch = outbox.settleEpoch;
      report = { complete: true, refreshed: [], errors: [], authRequired: false };
      let tournamentsFailed = false;
      for (const [name, step] of steps) {
        // Les parties tranchées ne sortent de `settled` qu'avec un bilan de
        // tournoi à jour : si les tournois n'ont pas pu être lus, on ne touche
        // pas aux parties dans ce passage (rafraîchissement incomplet, erreur
        // déjà rapportée à l'étape des tournois).
        if (name === "games" && tournamentsFailed) {
          report.complete = false;
          continue;
        }
        try {
          await step();
          report.refreshed.push(name);
        } catch (error) {
          report.complete = false;
          if (name === "tournaments") tournamentsFailed = true;
          // 401 (Lot 6) : pas une erreur de lecture ordinaire, un signal de
          // reconnexion. Le miroir `name` n'a pas bougé (unwrap lève avant
          // toute écriture) : rien à annoncer comme une perte de données.
          if (error instanceof RefreshAuthError) report.authRequired = true;
          else report.errors.push(t("offline.refreshStepError", { step: name, error: describe(error) }));
        }
      }
      if (outbox.settleEpoch === epoch) return report;
      report.complete = false;
      report.errors.push(t("offline.settledDuringRead"));
    }
    return report;
  };

  /**
   * Garde-fou : un rafraîchissement qui ne finit pas (réseau qui ne répond
   * jamais, attente qui ne se dénoue pas) rendrait tous les suivants muets,
   * puisqu'ils se fondent dans lui. Passé le délai, on rend un rapport d'échec et
   * on libère la place ; la lecture abandonnée, si elle finit un jour, écrit
   * comme n'importe quelle lecture.
   */
  const guarded = (
    run: Promise<RefreshReport>,
    timeoutMs: number = refreshTimeoutMs,
    timeoutKey: "offline.refreshTimeout" | "offline.catalogTimeout" = "offline.refreshTimeout",
  ): Promise<RefreshReport> =>
    new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({
          complete: false,
          refreshed: [],
          errors: [t(timeoutKey, { ms: timeoutMs })],
          authRequired: false,
        });
      }, timeoutMs);
      run.then(
        (report) => {
          clearTimeout(timer);
          resolve(report);
        },
        (error) => {
          clearTimeout(timer);
          resolve({ complete: false, refreshed: [], errors: [describe(error)], authRequired: false });
        },
      );
    });

  /**
   * Le catalogue (lot Chercher) : après les autres miroirs, avec son propre délai,
   * et **sans** relecture si un verdict de sync tombe en route — il ne dépend
   * pas de la file, un rejeu ne le rend pas périmé.
   */
  const readCatalog = async (): Promise<RefreshReport> => {
    try {
      await refreshCatalog(client, db);
      return { complete: true, refreshed: ["catalog"], errors: [], authRequired: false };
    } catch (error) {
      const authRequired = error instanceof RefreshAuthError;
      return {
        complete: false,
        refreshed: [],
        errors: authRequired ? [] : [t("offline.refreshStepError", { step: "catalog", error: describe(error) })],
        authRequired,
      };
    }
  };

  // One download at a time: “Update” pressed during a background download joins it.
  let catalogRun: Promise<RefreshReport> | null = null;
  const runCatalog = (): Promise<RefreshReport> => {
    catalogRun ??= guarded(readCatalog(), catalogTimeoutMs, "offline.catalogTimeout").finally(() => {
      catalogRun = null;
    });
    return catalogRun;
  };

  /**
   * Downloads the catalogue again when the server has another version (Lot 22): new sets and promos
   * arrive by themselves. Outside `refresh`, which does not wait for it: the old copy serves until
   * the new one replaces it, in one transaction. A failure stays silent and tries again later.
   */
  let followingCatalog = false;
  let catalogRetryAt = 0;
  const followCatalog = async (): Promise<void> => {
    if (followingCatalog || catalogRun || Date.now() < catalogRetryAt) return;
    followingCatalog = true;
    try {
      if ((await isCatalogOutdated(client, db)) && !(await runCatalog()).complete) {
        catalogRetryAt = Date.now() + CATALOG_RETRY_MS;
      }
    } catch {
      // No network, older server or closed database: the next refresh compares again.
    } finally {
      followingCatalog = false;
    }
  };

  const merge = (a: RefreshReport, b: RefreshReport): RefreshReport => ({
    complete: a.complete && b.complete,
    refreshed: [...a.refreshed, ...b.refreshed],
    errors: [...a.errors, ...b.errors],
    authRequired: a.authRequired || b.authRequired,
  });

  const runRefresh = async (opts: RefreshOptions): Promise<RefreshReport> => {
    const mirrors = await guarded(runMirrors());
    if (!isOnline()) return mirrors;
    if (opts.catalog) return merge(mirrors, await runCatalog());
    if (autoRefresh) void followCatalog();
    return mirrors;
  };

  // Coalescence : un rafraîchissement en cours, et au plus un derrière lui.
  // Un appel qui arrive pendant une lecture ne s'y fond pas : cette lecture a
  // commencé avant lui et peut ne pas voir ce qui vient de se passer (typiquement
  // le rejeu qui appelle `refresh` dans `onFlushed`). Il attend donc le suivant,
  // qui part quand le premier a fini et réunit les options de tous ses appelants.
  let active: Promise<RefreshReport> | null = null;
  let trailing: { catalog: boolean; promise: Promise<RefreshReport> } | null = null;

  const launch = (opts: RefreshOptions): Promise<RefreshReport> => {
    const run: Promise<RefreshReport> = runRefresh(opts).finally(() => {
      // Si un suivant attend, c'est lui qui prend la place (pas de trou où deux
      // lectures se croiseraient).
      if (!trailing && active === run) active = null;
    });
    active = run;
    return run;
  };

  const refresh = (opts: RefreshOptions = {}): Promise<RefreshReport> => {
    if (!active) return launch(opts);
    if (!trailing) {
      const next: { catalog: boolean; promise: Promise<RefreshReport> } = {
        catalog: false,
        promise: null as unknown as Promise<RefreshReport>,
      };
      next.promise = active.then(() => {
        trailing = null;
        return launch({ catalog: next.catalog });
      });
      trailing = next;
    }
    if (opts.catalog) trailing.catalog = true;
    return trailing.promise;
  };

  const engine = new SyncEngine<VtesOperation>({
    ...options.engine,
    outbox,
    transport: createVtesSyncTransport(client),
    onFlushed: async (summary) => {
      await options.engine?.onFlushed?.(summary);
      if (autoRefresh) await refresh();
    },
  });

  const enqueue = (operation: VtesOperation, enqueueOptions?: EnqueueOptions) =>
    outbox.enqueue(operation, enqueueOptions);

  /** A setting of the account: queued and written in its local copy at once, in one transaction. */
  const enqueueSetting = (operation: VtesOperation): Promise<Entry> =>
    db.transaction("rw", [db.meta, db.outbox, db.refs, db.settled], async () => {
      const account = await readLocalAccount(db);
      const entry = await enqueue(operation);
      if (account) await saveLocalAccount(db, account);
      return entry;
    });

  const enqueueAll = (items: EnqueueItem<VtesOperation>[]) => outbox.enqueueAll(items);

  const language = async (code: string) =>
    resolveLanguageCode(code, await knownLanguageCodes(db));

  const created = async (operation: VtesOperation, clientRef: string): Promise<CreatedResource> => {
    const entry = await enqueue(operation, { createsRef: clientRef });
    return { clientRef, key: `ref:${clientRef}`, entry };
  };

  const sameName = (a: string, b: string) => foldText(a.trim()) === foldText(b.trim());

  /** Les lignes d'un lot avec leur langue résolue, comme `saveDeckCard`. */
  const withLanguages = async <T extends { languageCode: string }>(lines: readonly T[]): Promise<T[]> => {
    const known = await knownLanguageCodes(db);
    return lines.map((line) => ({ ...line, languageCode: resolveLanguageCode(line.languageCode, known) }));
  };

  /**
   * Le deck à mettre à jour depuis VDB : connu de l'appareil (file comprise) et pas
   * archivé. Le retrait de l'autorisation de proxy n'est pas
   * écrit ici : le serveur le fait (P12, révision du 2026-12-12).
   */
  const refreshableDeck = async (deck: DeckTarget) => {
    const key = typeof deck === "string" ? deck : deckKeyOf(deck);
    const { decks, deckCards } = await readProjection(db);
    const known = decks.find((item) => item.key === key);
    if (!known) throw new DeckNotRefreshableError(t("offline.deckMissing"));
    if (known.archivedAt !== null) {
      throw new DeckNotRefreshableError(t("offline.unarchiveToUpdate"));
    }
    return { lines: deckCards.get(key) ?? [], allowed: known.proxyAllowed };
  };

  /** Les lignes et transferts d'un lot avec leur langue résolue, comme `saveDeckCard`. */
  const resolvedParts = async (parts: DeckWriteParts): Promise<DeckWriteParts> => ({
    ...parts,
    removed: await withLanguages(parts.removed ?? []),
    dropped: await withLanguages(parts.dropped ?? []),
    saved: await withLanguages(parts.saved ?? []),
    transfers: await withLanguages<StockTransferLine>(parts.transfers ?? []),
    takes: await withLanguages(parts.takes ?? []),
  });

  /** « Non rangé », lu dans le miroir des rangements : seulement s'il y a des transferts. */
  const unsortedTarget = async (parts: DeckWriteParts): Promise<ResourceTarget> =>
    parts.transfers?.length ? (await readProjection(db)).unsortedKey : PROVISIONAL_UNSORTED_KEY;

  /** La projection augmentée des écritures du geste (C41). */
  const borrowEnv: BorrowEnv = { clock, read: (after) => readProjection(db, after) };

  const withBorrows = async (
    deck: DeckTarget,
    items: EnqueueItem<VtesOperation>[],
    borrows: readonly BorrowIntent[] | undefined,
  ) => appendBorrows(borrowEnv, deck, items, borrows && (await withLanguages(borrows)));

  /** Une transaction pour un deck existant : refus d'un deck inconnu ou archivé, rien en file si rien à écrire. */
  const rewriteDeck = async (deck: DeckTarget, input: DeckRefreshInput): Promise<Entry[]> => {
    await refreshableDeck(deck);
    const resolved = await resolvedParts({ ...input, patch: input.deck });
    const items = orderDeckWrites(clock, deck, resolved, await unsortedTarget(resolved));
    return enqueueAll(await withBorrows(deck, items, input.borrows));
  };

  /** L'écriture qui convertit `count` proxies d'une ligne, bornée par la ligne telle que la file la projette. */
  const conversionWrite = async (
    deck: DeckTarget,
    line: { cardId: number; languageCode: string; cardSetId: number },
    count: number,
  ): Promise<DeckCardInput> => {
    const languageCode = await language(line.languageCode);
    const key = typeof deck === "string" ? deck : deckKeyOf(deck);
    const { deckCards } = await readProjection(db);
    const current = (deckCards.get(key) ?? []).find(
      (item) =>
        item.cardId === line.cardId && item.languageCode === languageCode && item.cardSetId === line.cardSetId,
    );
    if (!current) throw new AcquisitionBoundError(t("offline.cardNotInDeck"));
    if (!Number.isInteger(count) || count < 1 || count > current.proxyQuantity) {
      throw new AcquisitionBoundError(t("offline.convertTooMany", { count, held: current.proxyQuantity }));
    }
    return {
      cardId: line.cardId,
      languageCode,
      cardSetId: line.cardSetId,
      quantity: current.quantity,
      proxyQuantity: current.proxyQuantity - count,
      acquiredQuantity: count,
    };
  };

  // --- Prêts de cartes (Lot 14b) ---------------------------------------------

  const targetKey = (target: ResourceTarget): ResourceKey =>
    typeof target === "string" ? target : resourceKeyOf(target);

  /** Le prêt tel que la file le projette ; refusé s'il n'est pas sur l'appareil. */
  const knownLoan = async (loan: ResourceTarget) => {
    const projection = await readProjection(db);
    const found = findByKey(projection.loans, targetKey(loan));
    if (!found) throw new LoanRefusedError([t("offline.loanMissing")]);
    return { projection, found };
  };

  /** « carte (langue · extension), source » : une ligne en conflit, comme le serveur la nomme (D37). */
  const staleLabel = async (line: StaleLine) => {
    const name = line.cardName ?? (await db.cards.get(line.cardId))?.name ?? t("offline.unknownCard", { id: line.cardId });
    const set = (await db.cardSets.get(line.cardSetId))?.abbrev ?? t("offline.unknownSet", { id: line.cardSetId });
    return `${name} (${line.languageCode} · ${set}), ${line.source}`;
  };

  /**
   * D37 : les lignes d'une modification et la base d'où elles sont parties (celle
   * du prêt projeté à défaut), avec leur fusion sur ce prêt. Refuse avant la file
   * une ligne touchée qui a changé depuis la base.
   */
  const mergedUpdate = async (projection: Projection, found: LocalLoan, patch: LoanPatch) => {
    if (patch.lines === undefined) return undefined;
    const lines = await withLanguages(patch.lines);
    const baseLines = await withLanguages(patch.baseLines ?? found.lines.map(writeLineOf));
    const outcome = mergeLoanWrite(projection, found, baseLines, lines);
    if ("conflicts" in outcome) {
      const labels = await Promise.all(outcome.conflicts.map(staleLabel));
      throw new LoanRefusedError([staleLoanMessage(labels)]);
    }
    return { sent: { lines, baseLines }, merged: outcome.lines };
  };

  /** Le jour de l'appareil `AAAA-MM-JJ` : la date locale de l'horloge (D22). */
  const today = () => clock.now().slice(0, 10);

  /**
   * D12 et D20 (Lot 14b) : refuse, sans rien mettre en file, une partie ou un tournoi
   * de championnat joué avec un deck que le serveur refuserait (verdict `conflict`).
   * `decks` : les decks de **ma ligne** à juger (D16), lus dans la projection ;
   * `checks` dit lesquelles des deux règles se jugent pour cette écriture (C26, C27).
   * D12 se juge sur l'historique des retours ; D20 sur l'état projeté du deck, sauf
   * pour un tournoi terminé au jour de l'appareil (D22). Si les deux refusent, D12
   * lève avec les messages des deux. Sans prêt sur l'appareil, D12 ne lit rien de plus.
   */
  const guardChampionship = async (
    tournament: { eventTier: EventTier; startDate: string; endDate: string | null },
    decks: (projection: Projection) => Iterable<DeckKey | null>,
    checks: { lent: boolean; proxies: boolean },
  ) => {
    const lentTier = checks.lent && LENT_DECK_FORBIDDEN_TIERS.has(tournament.eventTier);
    const proxyTier = checks.proxies && PROXY_FORBIDDEN_TIERS.has(tournament.eventTier);
    if (!lentTier && !proxyTier) return;
    const projection = await readProjection(db);
    const judged = [...decks(projection)];
    const lent = lentTier && projection.loans.length > 0 ? lentDeckProblems(projection, judged, tournament) : [];
    const proxies = proxyTier ? proxyDeckProblems(projection, judged, tournament, today()) : [];
    if (lent.length > 0) throw new LentDeckError([...lent, ...proxies]);
    if (proxies.length > 0) throw new ProxyDeckError(proxies);
  };

  /** Les decks de ma ligne dans les parties d'un tournoi (toutes ses rondes), pour D12 et D20 quand le tournoi change. */
  const decksOfTournament = (projection: Projection, tournamentKey: ResourceKey) =>
    projection.games
      .filter((game) => game.tournamentKey !== null && findByKey(projection.tournaments, game.tournamentKey)?.key === tournamentKey)
      .map((game) => game.me.deckKey);

  /** Le tournoi désigné et sa clé canonique, tels que la projection les lit ; `undefined` s'il est inconnu. */
  const tournamentOf = async (target: ResourceTarget | null | undefined) => {
    if (target == null) return undefined;
    const { tournaments } = await readProjection(db);
    return findByKey(tournaments, targetKey(target));
  };

  const myDeckOf = (participations: ReadonlyArray<{ player?: unknown; deck?: DeckSelector | DeckKey | null }>, decks: Projection["decks"]) => {
    const mine = participations.find((line) => line.player === "me");
    return mine?.deck == null ? null : (canonicalDeck(decks, mine.deck) ?? null);
  };

  const actions: VtesActions = {
    async saveStock(input) {
      return enqueue(
        stockUpsert(clock, { ...input, languageCode: await language(input.languageCode) }),
      );
    },
    async removeStock(cardId, languageCode, cardSetId, inventory) {
      return enqueue(stockDelete(clock, cardId, await language(languageCode), cardSetId, inventory));
    },
    async writeStockEntries(writes) {
      if (writes.length === 0) return [];
      const items: EnqueueItem<VtesOperation>[] = [];
      for (const write of writes) {
        const languageCode = await language(write.languageCode);
        if (write.kind === "delete") {
          items.push({ operation: stockDelete(clock, write.cardId, languageCode, write.cardSetId, write.inventory) });
        } else {
          items.push({
            operation: stockUpsert(clock, {
              cardId: write.cardId,
              languageCode,
              cardSetId: write.cardSetId,
              quantityOwned: write.quantityOwned,
              notes: write.notes,
              inventory: write.inventory,
            }),
          });
        }
      }
      return enqueueAll(items);
    },
    async createDeck(input) {
      const clientRef = newUuid();
      const entry = await enqueue(deckCreate(clock, clientRef, input), { createsRef: clientRef });
      return { clientRef, key: `ref:${clientRef}`, entry };
    },
    async updateDeck(deck, patch) {
      return enqueue(deckUpdate(clock, deck, patch));
    },
    async archiveDeck(deck, archived = true) {
      return enqueue(deckUpdate(clock, deck, { archived }));
    },
    async deleteDeck(deck) {
      return enqueue(deckDelete(clock, deck));
    },
    async saveDeckCard(deck, input) {
      const { borrows, ...card } = input;
      const line = { ...card, languageCode: await language(card.languageCode) };
      checkAcquiredFormat(line.acquiredQuantity);
      // État d'avant lu dans la projection, file comprise : borne de
      // l'acquisition, et exemplaires pris au stock (P11).
      const key = typeof deck === "string" ? deck : deckKeyOf(deck);
      const { deckCards, decks } = await readProjection(db);
      const before = (deckCards.get(key) ?? []).find(
        (item) =>
          item.cardId === line.cardId && item.languageCode === line.languageCode && item.cardSetId === line.cardSetId,
      );
      checkAcquiredBound(before, line);
      const items = deckCardWrites(clock, deck, before, line, {
        proxyAllowed: decks.find((item) => item.key === key)?.proxyAllowed ?? false,
        borrowing: Boolean(borrows?.length),
      });
      // Proxy d'abord, prise, emprunts, en une transaction ; l'entrée rendue est la dernière.
      const entries = await enqueueAll(await withBorrows(deck, items, borrows));
      return entries[entries.length - 1];
    },
    async convertProxies(deck, line, count) {
      return actions.saveDeckCard(deck, await conversionWrite(deck, line, count));
    },
    async convertProxiesMany(deck, conversions) {
      if (conversions.length === 0) return [];
      // Toutes les lignes sont vérifiées avant d'en ranger une : rien n'est en file si l'une est refusée.
      const writes: DeckCardInput[] = [];
      for (const { line, count } of conversions) writes.push(await conversionWrite(deck, line, count));
      return enqueueAll(writes.map((write) => ({ operation: deckCardUpsert(clock, deck, write) })));
    },
    async removeDeckCard(deck, cardId, languageCode, cardSetId) {
      const resolved = await language(languageCode);
      const removal = deckCardDelete(clock, deck, cardId, resolved, cardSetId);
      return enqueue(removal);
    },
    async depositBundle(bundleId, languageCode, count, inventory) {
      return enqueue(bundleDeposit(clock, bundleId, await language(languageCode), count, inventory));
    },

    async createInventory(input) {
      const clientRef = newUuid();
      return created(inventoryCreate(clock, clientRef, input), clientRef);
    },
    async updateInventory(inventory, patch) {
      return enqueue(inventoryUpdate(clock, inventory, patch));
    },
    async deleteInventory(inventory) {
      return enqueue(inventoryDelete(clock, inventory));
    },
    async transferStock(input) {
      return enqueue(stockTransfer(clock, { ...input, languageCode: await language(input.languageCode) }));
    },

    async importDeck(input) {
      const clientRef = newUuid();
      const resolved = await resolvedParts({
        create: { clientRef, deck: input.deck },
        saved: input.lines,
        dropped: input.dropped,
        transfers: input.transfers,
        takes: input.takes,
      });
      const items = orderDeckWrites(clock, { clientRef }, resolved, await unsortedTarget(resolved));
      const entries = await enqueueAll(await withBorrows({ clientRef }, items, input.borrows));
      return { clientRef, key: `ref:${clientRef}`, entries };
    },
    async refreshDeck(deck, input) {
      return rewriteDeck(deck, input);
    },
    async serveDeckFromStock(deck, input) {
      return rewriteDeck(deck, input);
    },
    async reprintDeckCard(deck, input) {
      const line = { ...input.line, languageCode: await language(input.line.languageCode) };
      const target = { ...input.target, languageCode: await language(input.target.languageCode) };
      const key = typeof deck === "string" ? deck : deckKeyOf(deck);
      const projection = await readProjection(db);
      checkReprint(projection, key, { ...input, line, target });
      const unsorted = projection.decks.find((item) => item.key === key)?.inventoryKey ?? projection.unsortedKey;
      const transfers = (input.transfers ?? []).map((transfer) =>
        stockTransfer(clock, {
          source: canonicalInventory(projection.inventories, transfer.source) ?? transfer.source,
          destination: unsorted,
          cardId: line.cardId,
          languageCode: target.languageCode,
          cardSetId: target.cardSetId,
          quantity: transfer.quantity,
        }),
      );
      const change = deckCardReprint(clock, deck, {
        from: line,
        to: target,
        proxyQuantity: input.part === "proxy" ? input.count : 0,
        realQuantity: input.part === "real" ? input.count : 0,
      });
      return enqueueAll([...transfers, change].map((operation) => ({ operation })));
    },

    async createPlayer(input) {
      const clientRef = newUuid();
      return created(playerCreate(clock, clientRef, input), clientRef);
    },
    async ensurePlayer(name) {
      const { players } = await readProjection(db);
      const known = players.find((player) => !player.isMe && sameName(player.name, name));
      if (known) return { created: false, key: known.key, clientRef: null, entry: null };
      return { created: true, ...(await actions.createPlayer({ name })) };
    },
    async updatePlayer(player, patch) {
      return enqueue(playerUpdate(clock, player, patch));
    },
    async deletePlayer(player) {
      return enqueue(playerDelete(clock, player));
    },
    async createVenue(input) {
      const clientRef = newUuid();
      return created(venueCreate(clock, clientRef, input), clientRef);
    },
    async ensureVenue(name) {
      const { venues } = await readProjection(db);
      const known = venues.find((venue) => sameName(venue.name, name));
      if (known) return { created: false, key: known.key, clientRef: null, entry: null };
      return { created: true, ...(await actions.createVenue({ name })) };
    },
    async updateVenue(venue, patch) {
      return enqueue(venueUpdate(clock, venue, patch));
    },
    async deleteVenue(venue) {
      return enqueue(venueDelete(clock, venue));
    },
    async createTournament(input) {
      const clientRef = newUuid();
      return created(tournamentCreate(clock, clientRef, input), clientRef);
    },
    async updateTournament(tournament, patch) {
      // D12 : un niveau ou des dates qui changent peuvent mettre une partie déjà saisie hors règle.
      // D20 (C26) : seul un niveau qui entre dans les trois championnats rejuge mes parties.
      const movesTerms = patch.eventTier !== undefined || patch.startDate !== undefined || patch.endDate !== undefined;
      if (movesTerms) {
        const known = await tournamentOf(tournament);
        if (known) {
          const enters =
            patch.eventTier !== undefined &&
            !PROXY_FORBIDDEN_TIERS.has(known.eventTier) &&
            PROXY_FORBIDDEN_TIERS.has(patch.eventTier);
          await guardChampionship(
            {
              eventTier: patch.eventTier ?? known.eventTier,
              startDate: patch.startDate ?? known.startDate,
              endDate: patch.endDate !== undefined ? patch.endDate : known.endDate,
            },
            (projection) => decksOfTournament(projection, known.key),
            { lent: true, proxies: enters },
          );
        }
      }
      return enqueue(tournamentUpdate(clock, tournament, patch));
    },
    async deleteTournament(tournament) {
      return enqueue(tournamentDelete(clock, tournament));
    },
    async createGame(input) {
      const tournament = await tournamentOf(input.tournament);
      if (tournament) {
        const { decks } = await readProjection(db);
        // Création : la paire (deck de ma ligne, tournoi) est nouvelle, D12 et D20 se jugent (C26, C27).
        const myDeck = myDeckOf(input.participations, decks);
        await guardChampionship(tournament, () => [myDeck], { lent: true, proxies: true });
      }
      const clientRef = input.clientRef ?? newUuid();
      return created(gameCreate(clock, clientRef, input), clientRef);
    },
    async updateGame(game, update) {
      const key = resourceKeyOf(typeof game === "string" ? parseResourceKey(game) : game);
      const projection = await readProjection(db);
      const known = findByKey(projection.games, key);
      if (update.table !== undefined && (!known || known.table === null)) throw new GameTableUnknownError();
      // D12 et D20 ne se jugent que si la paire (deck de ma ligne, tournoi) est nouvelle (C26, C27) :
      // entrée dans un tournoi, changement de tournoi ou changement du deck de ma ligne.
      // Une correction de notes, de date ou de VP qui garde la paire ne rejuge rien.
      const movesTournament = update.fields?.tournament !== undefined;
      if (known && (update.table !== undefined || movesTournament)) {
        const target = movesTournament ? update.fields?.tournament : known.tournamentKey;
        const tournament = await tournamentOf(target);
        if (tournament) {
          const myDeck =
            update.table !== undefined ? myDeckOf(update.table, projection.decks) : known.me.deckKey;
          const knownTournament =
            known.tournamentKey === null ? undefined : findByKey(projection.tournaments, known.tournamentKey)?.key;
          if (knownTournament !== tournament.key || known.me.deckKey !== myDeck) {
            await guardChampionship(tournament, () => [myDeck], { lent: true, proxies: true });
          }
        }
      }
      return enqueue(gameUpdate(clock, game, update));
    },
    async deleteGame(game) {
      return enqueue(gameDelete(clock, game));
    },

    async createLoan(input) {
      const projection = await readProjection(db);
      const lines = await withLanguages(input.lines);
      const items: EnqueueItem<VtesOperation>[] = [];
      let player: ResourceTarget;
      if (typeof input.player === "object" && "name" in input.player) {
        const wanted = input.player.name;
        const known = projection.players.find((item) => !item.isMe && sameName(item.name, wanted));
        if (known) player = known.key;
        else {
          const playerRef = newUuid();
          items.push({ operation: playerCreate(clock, playerRef, { name: wanted }), createsRef: playerRef });
          player = `ref:${playerRef}`;
        }
      } else {
        player = input.player;
      }
      const fields = { direction: input.direction, lentOn: input.lentOn, dueOn: input.dueOn };
      checkLoanWrite(projection, { ...fields, player: targetKey(player), lines });
      const clientRef = newUuid();
      items.push({
        operation: loanCreate(clock, clientRef, { ...input, player, lines }),
        createsRef: clientRef,
      });
      const entries = await enqueueAll(items);
      return { clientRef, key: `ref:${clientRef}`, entry: entries[entries.length - 1], entries };
    },
    async checkLoanBase(loan, patch) {
      const { projection, found } = await knownLoan(loan);
      await mergedUpdate(projection, found, patch);
    },
    async updateLoan(loan, patch) {
      const { projection, found } = await knownLoan(loan);
      const written = await mergedUpdate(projection, found, patch);
      checkLoanWrite(
        projection,
        {
          direction: found.direction,
          lentOn: patch.lentOn ?? found.lentOn,
          dueOn: patch.dueOn !== undefined ? patch.dueOn : found.dueOn,
          player: patch.player === undefined ? found.playerKey : targetKey(patch.player),
          lines: written?.merged ?? found.lines.map(writeLineOf),
        },
        found.key,
        written !== undefined || patch.lentOn !== undefined ? "full" : "light",
      );
      // La base d'origine et le brouillon partent tels quels : le serveur refait la fusion.
      return enqueue(loanUpdate(clock, loan, { ...patch, baseLines: undefined, ...written?.sent }));
    },
    async returnLoan(loan, input) {
      const { projection, found } = await knownLoan(loan);
      const resolved: LoanReturnInput = { ...input, lines: await withLanguages(input.lines) };
      checkLoanReturn(projection, found.key, resolved);
      return enqueue(loanReturn(clock, loan, resolved));
    },
    async deleteLoan(loan) {
      return enqueue(loanDelete(clock, loan));
    },
    async recordTutorial(tutorialKey, status) {
      // Miroir et file dans la même transaction (A9) : rien de partiel si l'une des
      // deux écritures échoue. L'état courant se lit file comprise, pour ne rien
      // mettre en file quand une opération en attente a déjà cette issue.
      return db.transaction("rw", [db.tutorialProgress, db.outbox, db.refs, db.settled], async () => {
        const current = (await readTutorialProgress(db)).get(tutorialKey);
        if (current !== undefined && mergeTutorialStatus(current, status) === current) return null;
        const operation = tutorialRecord(clock, tutorialKey, status);
        const mirrored = await db.tutorialProgress.get(tutorialKey);
        await db.tutorialProgress.put({
          tutorialKey,
          status: mergeTutorialStatus(mirrored?.status, status),
          createdAt: mirrored?.createdAt ?? operation.recorded_at,
          updatedAt: operation.recorded_at,
        });
        return enqueue(operation);
      });
    },
    setAccountLocale(locale) {
      return enqueue(accountSetLocale(clock, locale));
    },
    setAccountCardLanguage: (languageCode) => enqueueSetting(accountSetCardLanguage(clock, languageCode)),
    setScanSharing: (enabled) => enqueueSetting(accountSetScanSharing(clock, enabled)),
    async confirmScan(scanId, answer) {
      return enqueue(scanConfirm(clock, scanId, { ...answer, languageCode: await language(answer.languageCode) }));
    },
    deleteScan(scanId) {
      return enqueue(scanDelete(clock, scanId));
    },
  };

  let onlineListener: (() => void) | null = null;

  return {
    db,
    outbox,
    engine,
    actions,
    catalog,
    refresh,
    sendScans: (device) => sendScans(client, db, scansDbOf(db.name), device),
    start() {
      engine.start();
      if (autoRefresh && !onlineListener && typeof window !== "undefined") {
        // Retour du réseau : le rejeu part de son côté (moteur), on relit
        // ensuite ; `refresh` attend la fin du rejeu.
        onlineListener = () => void refresh();
        window.addEventListener("online", onlineListener);
      }
      if (autoRefresh) void refresh();
    },
    stop() {
      engine.stop();
      if (onlineListener && typeof window !== "undefined") {
        window.removeEventListener("online", onlineListener);
      }
      onlineListener = null;
    },
    dispose() {
      this.stop();
      catalog.close();
      outbox.close();
      db.close();
    },
    async purge() {
      // Pas de dépendance à `this` (appelable après déstructuration) : on
      // reprend ce que `stop()`/`dispose()` font, puis on supprime la base.
      engine.stop();
      if (onlineListener && typeof window !== "undefined") {
        window.removeEventListener("online", onlineListener);
      }
      onlineListener = null;
      catalog.close();
      outbox.close();
      // `Dexie#delete()` ferme la base si elle est encore ouverte, puis
      // supprime la base IndexedDB entière (miroirs, file, `settled`, `refs`).
      await db.delete();
    },
  };
}
