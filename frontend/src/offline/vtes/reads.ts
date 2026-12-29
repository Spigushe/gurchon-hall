import { compareCodeUnits, compareFolded, compareFoldedKeys, foldText } from "../core/foldText";
import type { CardRow, CardSetRow, DeckVersionRow, ReportVersionRow, VtesOfflineDb } from "./db";
import {
  findByKey,
  project,
  type LocalDeck,
  type LocalDeckCard,
  type LocalGame,
  type LocalLoan,
  type LocalPlayer,
  type LocalStockEntry,
  type LocalTournament,
  type LocalVenue,
  type Projection,
  type Snapshot,
} from "./overlay";
import { INVENTORY_KIND_ORDER } from "./inventories";
import { isLoanOverdue, todayLocal } from "./loanRules";
import type { LocalInventory } from "./overlayInventory";
import { bindingsOfKind } from "./references";
import { createTutorialProjector, isTutorialOp } from "./overlayTutorial";
import { projectStockLines, type LocalStockLine } from "./stockLines";
import {
  parseDeckKey,
  type CardCategory,
  type DeckKey,
  type InventoryKey,
  type ResourceKey,
  type TutorialStatus,
  type VtesOperation,
} from "./types";

/**
 * Lectures locales : ce que l'UI affiche, en ligne comme hors ligne, sans
 * jamais toucher au réseau. Chaque lecture est une seule transaction de
 * lecture (instantané cohérent) et peut s'envelopper dans `liveQuery`
 * (Dexie) pour se remettre à jour toute seule.
 *
 * Les recherches `q` replient casse et accents comme le serveur
 * (`foldText`, parité testée) : « elan » trouve « Élan vital » dans les deux
 * mondes, « oe » ne trouve pas « Œuvre » dans aucun.
 */

/**
 * La projection locale. `after` : des écritures pas encore rangées, appliquées à
 * la suite de la file, pour contrôler un geste avant de l'y mettre (C41).
 */

export async function readProjection(
  db: VtesOfflineDb,
  after: readonly VtesOperation[] = [],
): Promise<Projection> {
  return db.transaction(
    "r",
    [
      db.stock,
      db.inventories,
      db.decks,
      db.deckCards,
      db.cards,
      db.players,
      db.venues,
      db.tournaments,
      db.games,
      db.loans,
      db.tutorialProgress,
      db.refs,
      db.outbox,
      db.settled,
    ],
    async () => {
      const [
        stock,
        inventories,
        decks,
        deckCards,
        cards,
        players,
        venues,
        tournaments,
        games,
        loans,
        tutorialProgress,
        refs,
        queued,
        settled,
      ] = await Promise.all([
          db.stock.toArray(),
          db.inventories.toArray(),
          db.decks.toArray(),
          db.deckCards.toArray(),
          db.cards.toArray(),
          db.players.toArray(),
          db.venues.toArray(),
          db.tournaments.toArray(),
          db.games.toArray(),
          db.loans.toArray(),
          db.tutorialProgress.toArray(),
          db.refs.toArray(),
          db.outbox.orderBy("rank").toArray(),
          db.settled.orderBy("seq").toArray(),
        ]);
      const snapshot: Snapshot = {
        stock,
        inventories,
        decks,
        deckCards,
        cards,
        refs,
        players,
        venues,
        tournaments,
        games,
        loans,
        tutorialProgress,
      };
      // Les refusées n'ont aucun effet (le serveur n'a rien écrit) ; les
      // `pending` et `sending` sont ce que l'utilisateur a saisi et attend de voir.
      const operations = queued
        .filter((entry) => entry.state !== "rejected")
        .map((entry) => entry.operation as VtesOperation);
      return project(
        snapshot,
        [...operations, ...after],
        settled.map((entry) => entry.operation as VtesOperation),
      );
    },
  );
}

/**
 * Comparaison par unités de code, pour les clés qui ne sont pas des noms
 * (langue, abréviation, date, discriminant). Les noms passent par
 * `compareFolded` (Lot 12, A7), comme `GET /cartes`, `/stock` et `/decks`.
 */
const compare = compareCodeUnits;

export interface StockQuery {
  /** Texte cherché dans le nom de la carte (casse et accents ignorés). */
  q?: string;
  languageCode?: string;
  /** Extension de l'impression (Lot 4), comme le filtre `card_set_id` de `GET /stock`. */
  cardSetId?: number;
  category?: CardCategory;
  /**
   * Rangement des entrées lues (Lot 14) : « Non rangé » par défaut, `"all"` pour
   * les entrées de tous les rangements (plusieurs par carte × langue ×
   * extension). La ligne regroupée de la Collection se lit par `readStockLines`.
   */
  inventory?: InventoryKey | "all";
}

const matchesStock = (
  entry: { cardName: string | null; languageCode: string; cardSetId: number; category: CardCategory | null },
  query: StockQuery,
  needle: string,
  language?: string,
) =>
  (!needle || (foldText(entry.cardName) ?? "").includes(needle)) &&
  (!language || entry.languageCode === language) &&
  (query.cardSetId === undefined || entry.cardSetId === query.cardSetId) &&
  (!query.category || entry.category === query.category);

export async function readStock(
  db: VtesOfflineDb,
  query: StockQuery = {},
): Promise<LocalStockEntry[]> {
  const { stock, unsortedKey } = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  const language = query.languageCode?.trim().toUpperCase();
  const inventory = query.inventory ?? unsortedKey;
  return stock
    .filter(
      (entry) =>
        (inventory === "all" || entry.inventoryKey === inventory) &&
        matchesStock(entry, query, needle, language),
    )
    .sort(
      (a, b) =>
        compareFolded(a.cardName ?? "", b.cardName ?? "") ||
        compare(a.languageCode, b.languageCode) ||
        a.cardId - b.cardId ||
        a.cardSetId - b.cardSetId,
    );
}

/** Filtres de la Collection par ligne : ceux de `GET /stock`, sans rangement (voir `LocalStockLine.zones`). */
export type StockLineQuery = Pick<StockQuery, "q" | "languageCode" | "cardSetId" | "category">;

/**
 * La Collection par ligne carte × langue × extension (Lot 14, A10) : total
 * possédé et répartition en zones, file comprise. Le filtre par rangement et par
 * type de carte se fait sur le résultat (les zones, et le miroir du catalogue).
 */
export async function readStockLines(
  db: VtesOfflineDb,
  query: StockLineQuery = {},
): Promise<LocalStockLine[]> {
  const projection = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  const language = query.languageCode?.trim().toUpperCase();
  return projectStockLines(projection).filter((line) => matchesStock(line, query, needle, language));
}

/** Les rangements, file comprise : « Non rangé » en tête, puis les genres dans l'ordre, puis le nom. */
export async function readInventories(db: VtesOfflineDb): Promise<LocalInventory[]> {
  const { inventories } = await readProjection(db);
  return inventories.sort(
    (a, b) =>
      INVENTORY_KIND_ORDER[a.kind] - INVENTORY_KIND_ORDER[b.kind] ||
      compareFolded(a.name, b.name) ||
      compare(a.key, b.key),
  );
}

/** Un rangement par sa clé canonique ou par un alias (`id:<n>` / `ref:<uuid>`) ; `undefined` s'il n'existe pas. */
export async function readInventory(
  db: VtesOfflineDb,
  key: InventoryKey,
): Promise<LocalInventory | undefined> {
  const { inventories } = await readProjection(db);
  return findByKey(inventories, key);
}

export type DeckListState = "active" | "archived" | "all";

export interface DeckQuery {
  q?: string;
  /** Comme `GET /decks` : `active` (défaut), `archived` ou `all`. */
  state?: DeckListState;
  status?: "draft" | "active";
}

export async function readDecks(db: VtesOfflineDb, query: DeckQuery = {}): Promise<LocalDeck[]> {
  const { decks } = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  const state = query.state ?? "active";
  return decks
    .filter(
      (deck) =>
        (!needle || foldText(deck.name).includes(needle)) &&
        (state === "all" || (state === "archived") === (deck.archivedAt !== null)) &&
        (!query.status || deck.status === query.status),
    )
    .sort((a, b) => compareFolded(a.name, b.name) || compare(a.discriminator ?? "", b.discriminator ?? ""));
}

/** Un deck par sa clé, quel que soit son état ; `undefined` s'il n'existe pas (ou plus). */
export async function readDeck(db: VtesOfflineDb, key: DeckKey): Promise<LocalDeck | undefined> {
  const { decks } = await readProjection(db);
  return decks.find((deck) => deck.key === key);
}

export async function readDeckCards(db: VtesOfflineDb, key: DeckKey): Promise<LocalDeckCard[]> {
  const { deckCards } = await readProjection(db);
  return (deckCards.get(key) ?? []).sort(
    (a, b) =>
      compareFolded(a.cardName ?? "", b.cardName ?? "") ||
      compare(a.languageCode, b.languageCode) ||
      a.cardId - b.cardId ||
      a.cardSetId - b.cardSetId,
  );
}

/**
 * Lignes de tous les decks vivants, par deck, en une lecture de la projection
 * (lot Affichage des decks, P7 : icônes de clan et comptes de la liste des
 * decks) plutôt qu'un abonnement par ligne de la liste. Ordre des lignes non
 * garanti : la liste n'en affiche que des agrégats.
 */
export async function readDeckCardsByDeck(db: VtesOfflineDb): Promise<Map<DeckKey, LocalDeckCard[]>> {
  const { deckCards } = await readProjection(db);
  return deckCards;
}

export interface CardQuery {
  q?: string;
  category?: CardCategory;
  limit?: number;
}

/** Recherche dans le miroir du catalogue (pour saisir une carte hors ligne). */
export async function searchCards(db: VtesOfflineDb, query: CardQuery = {}): Promise<CardRow[]> {
  const needle = query.q ? foldText(query.q) : "";
  const found = await db.cards
    .filter(
      (card) =>
        (!needle || card.foldedName.includes(needle)) &&
        (!query.category || card.category === query.category),
    )
    .toArray();
  found.sort((a, b) => compareFoldedKeys(a.foldedName, a.name, b.foldedName, b.name) || a.id - b.id);
  return found.slice(0, query.limit ?? 50);
}

/**
 * Nombre de decks (tous états, decks vivants seulement — un deck supprimé ne
 * figure déjà plus dans la projection) utilisant chaque carte, tous langue et
 * extension confondues. Calcul strictement local (Lot 5bis, étape 8, colonne
 * « Decks » de la vue tableau de la Collection, `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`
 * « d02 ») : lu sur la même projection que le reste de l'UI (instantané plus
 * file), donc une carte tout juste ajoutée à un deck hors ligne compte
 * immédiatement, sans attendre la synchronisation.
 */
export async function readDeckCountByCard(db: VtesOfflineDb): Promise<Map<number, number>> {
  const { deckCards } = await readProjection(db);
  const decksByCard = new Map<number, Set<DeckKey>>();
  for (const [deckKey, lines] of deckCards) {
    for (const line of lines) {
      const decks = decksByCard.get(line.cardId) ?? new Set<DeckKey>();
      decks.add(deckKey);
      decksByCard.set(line.cardId, decks);
    }
  }
  return new Map([...decksByCard].map(([cardId, decks]) => [cardId, decks.size]));
}

/** Ce que les filtres de statut de Chercher lisent dans la projection (P4). */
export interface CardSearchStatus {
  /** Cartes dont une entrée de collection a au moins un exemplaire. */
  ownedCardIds: Set<number>;
  /** Cartes du deck choisi, file comprise ; vide sans deck. */
  deckCardIds: Set<number>;
  /** Exemplaires possédés par carte, toutes langues et extensions (« 3 en collection »). */
  ownedCounts: Map<number, number>;
  /** Exemplaires par carte dans le deck choisi, proxies compris (« dans ce deck ×2 ») ; vide sans deck. */
  deckQuantities: Map<number, number>;
}

const sumBy = <T>(items: readonly T[], key: (item: T) => number, value: (item: T) => number) => {
  const totals = new Map<number, number>();
  for (const item of items) totals.set(key(item), (totals.get(key(item)) ?? 0) + value(item));
  return totals;
};

export async function readCardSearchStatus(db: VtesOfflineDb, deckKey?: DeckKey | null): Promise<CardSearchStatus> {
  const { stock, deckCards } = await readProjection(db);
  const lines = deckKey ? (deckCards.get(deckKey) ?? []) : [];
  const owned = stock.filter((entry) => entry.quantityOwned > 0);
  return {
    ownedCardIds: new Set(owned.map((entry) => entry.cardId)),
    deckCardIds: new Set(lines.map((line) => line.cardId)),
    ownedCounts: sumBy(owned, (entry) => entry.cardId, (entry) => entry.quantityOwned),
    deckQuantities: sumBy(lines, (line) => line.cardId, (line) => line.quantity),
  };
}

/** Exemplaires d'une carte pour une langue et une extension, réunis sur les rangements. */
export interface CardCopyTotal {
  languageCode: string;
  cardSetId: number;
  quantityOwned: number;
}

/** Ce que la fiche d'une carte montre de la collection et des decks (Chercher, D1c). */
export interface CardUsage {
  /**
   * Exemplaires de la carte, langue puis extension, **tous rangements réunis**
   * (au moins un exemplaire) : ce que « Mes exemplaires » affiche.
   */
  copies: CardCopyTotal[];
  /**
   * Les mêmes, dans « Non rangé » seul : la base de l'état complet qu'écrit un
   * `stock.upsert` sans rangement (ajout depuis Chercher).
   */
  unsortedCopies: CardCopyTotal[];
  /** Decks vivants qui jouent la carte, avec leurs exemplaires (proxies compris), par nom. */
  decks: Array<{ deck: LocalDeck; quantity: number }>;
}

function copyTotals(entries: readonly LocalStockEntry[]): CardCopyTotal[] {
  const totals = new Map<string, CardCopyTotal>();
  for (const entry of entries) {
    const key = `${entry.languageCode}|${entry.cardSetId}`;
    const total = totals.get(key) ?? {
      languageCode: entry.languageCode,
      cardSetId: entry.cardSetId,
      quantityOwned: 0,
    };
    total.quantityOwned += entry.quantityOwned;
    totals.set(key, total);
  }
  return [...totals.values()]
    .filter((total) => total.quantityOwned > 0)
    .sort((a, b) => compare(a.languageCode, b.languageCode) || a.cardSetId - b.cardSetId);
}

export async function readCardUsage(db: VtesOfflineDb, cardId: number): Promise<CardUsage> {
  const { stock, decks, deckCards, unsortedKey } = await readProjection(db);
  const entries = stock.filter((entry) => entry.cardId === cardId);
  const playing = decks
    .map((deck) => ({
      deck,
      quantity: (deckCards.get(deck.key) ?? [])
        .filter((line) => line.cardId === cardId)
        .reduce((total, line) => total + line.quantity, 0),
    }))
    .filter((usage) => usage.quantity > 0)
    .sort((a, b) => compareFolded(a.deck.name, b.deck.name));
  return {
    copies: copyTotals(entries),
    unsortedCopies: copyTotals(entries.filter((entry) => entry.inventoryKey === unsortedKey)),
    decks: playing,
  };
}

/** Où en est le miroir du catalogue (lot Chercher). */
export interface CatalogMirrorState {
  /** Lignes de `cards`. */
  cards: number;
  /** Lignes de `cardDetails`. */
  details: number;
  /**
   * Détails présents pour tout le catalogue. « Incomplet » se lit sans
   * marqueur : `cardDetails` vide ou plus court que `cards` (montée de la
   * version 5, ancien serveur, catalogue jamais relu depuis le lot Chercher).
   * Un catalogue vide n'est pas complet.
   */
  complete: boolean;
}

export async function readCatalogState(db: VtesOfflineDb): Promise<CatalogMirrorState> {
  return db.transaction("r", db.cards, db.cardDetails, async () => {
    const [cards, details] = await Promise.all([db.cards.count(), db.cardDetails.count()]);
    return { cards, details, complete: cards > 0 && details >= cards };
  });
}

/**
 * Extensions du catalogue (miroir de `GET /extensions`), triées comme le
 * serveur : date de sortie, les extensions sans date en dernier, puis
 * abréviation (CLAUDE.md §7, Lot 4).
 */
export async function readCardSets(db: VtesOfflineDb): Promise<CardSetRow[]> {
  const found = await db.cardSets.toArray();
  found.sort((a, b) => {
    if (a.releaseDate !== b.releaseDate) {
      if (a.releaseDate === null) return 1;
      if (b.releaseDate === null) return -1;
      return compare(a.releaseDate, b.releaseDate);
    }
    return compare(a.abbrev, b.abbrev);
  });
  return found;
}

// --- Pratique de jeu (Lot 7) -----------------------------------------------
//
// Mêmes lectures locales que les decks : instantané, opérations tranchées pas
// encore reprises, puis file. Une ressource se retrouve par sa clé canonique ou
// par l'un de ses alias (`id:<n>` ou `ref:<uuid>`).

export interface PlayerQuery {
  /** Texte cherché dans le nom (casse et accents ignorés). */
  q?: string;
}

/** Le « Moi » en tête, puis l'ordre alphabétique des noms. */
export async function readPlayers(db: VtesOfflineDb, query: PlayerQuery = {}): Promise<LocalPlayer[]> {
  const { players } = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  return players
    .filter((player) => !needle || foldText(player.name).includes(needle))
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || compareFolded(a.name, b.name));
}

export async function readPlayer(db: VtesOfflineDb, key: ResourceKey): Promise<LocalPlayer | undefined> {
  const { players } = await readProjection(db);
  return findByKey(players, key);
}

export async function readVenues(db: VtesOfflineDb, query: PlayerQuery = {}): Promise<LocalVenue[]> {
  const { venues } = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  return venues
    .filter((venue) => !needle || foldText(venue.name).includes(needle))
    .sort((a, b) => compareFolded(a.name, b.name));
}

export async function readVenue(db: VtesOfflineDb, key: ResourceKey): Promise<LocalVenue | undefined> {
  const { venues } = await readProjection(db);
  return findByKey(venues, key);
}

export interface TournamentQuery {
  q?: string;
  /** Dates locales `AAAA-MM-JJ`, bornes incluses, sur la date de début (comme `GET /tournois`). */
  from?: string;
  to?: string;
}

/** Du plus récent au plus ancien. */
export async function readTournaments(
  db: VtesOfflineDb,
  query: TournamentQuery = {},
): Promise<LocalTournament[]> {
  const { tournaments } = await readProjection(db);
  const needle = query.q ? foldText(query.q) : "";
  return tournaments
    .filter(
      (tournament) =>
        (!needle || foldText(tournament.name).includes(needle)) &&
        (!query.from || tournament.startDate >= query.from) &&
        (!query.to || tournament.startDate <= query.to),
    )
    .sort((a, b) => compare(b.startDate, a.startDate) || compareFolded(a.name, b.name));
}

export async function readTournament(
  db: VtesOfflineDb,
  key: ResourceKey,
): Promise<LocalTournament | undefined> {
  const { tournaments } = await readProjection(db);
  return findByKey(tournaments, key);
}

export interface GameQuery {
  /** Les parties d'un tournoi (clé canonique ou alias). */
  tournamentKey?: ResourceKey;
  /** Vrai : les seules amicales ; faux : les seules parties de tournoi. */
  casual?: boolean;
  /** Le deck que j'ai joué (clé canonique ou alias). */
  deckKey?: DeckKey;
  venueKey?: ResourceKey;
  /** Instants ISO avec fuseau, bornes incluses. */
  from?: string;
  to?: string;
}

/**
 * Du plus récent au plus ancien. Les filtres par ressource liée se comparent à
 * sa clé canonique, quel que soit l'alias demandé.
 */
export async function readGames(db: VtesOfflineDb, query: GameQuery = {}): Promise<LocalGame[]> {
  const projection = await readProjection(db);
  const tournament =
    query.tournamentKey && (findByKey(projection.tournaments, query.tournamentKey)?.key ?? query.tournamentKey);
  const venue = query.venueKey && (findByKey(projection.venues, query.venueKey)?.key ?? query.venueKey);
  const deck =
    query.deckKey && (projection.decks.find((item) => item.key === query.deckKey)?.key ?? query.deckKey);
  const from = query.from ? Date.parse(query.from) : null;
  const to = query.to ? Date.parse(query.to) : null;
  return projection.games
    .filter((game) => {
      const at = Date.parse(game.playedAt);
      return (
        (!tournament || game.tournamentKey === tournament) &&
        (query.casual === undefined || (game.tournamentKey === null) === query.casual) &&
        (!deck || game.me.deckKey === deck) &&
        (!venue || game.venueKey === venue) &&
        (from === null || at >= from) &&
        (to === null || at <= to)
      );
    })
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt) || compare(b.key, a.key));
}

export async function readGame(db: VtesOfflineDb, key: ResourceKey): Promise<LocalGame | undefined> {
  const { games } = await readProjection(db);
  return findByKey(games, key);
}

// --- Versions de deck jouées et clans (Lot 8) -------------------------------

/**
 * Identifiant serveur d'un deck, sans passer par la projection : un deck
 * supprimé n'y figure plus, mais ses versions restent lisibles (la partie qui
 * l'a joué les désigne). `null` pour un deck créé hors ligne pas encore
 * synchronisé, qui n'a donc aucune version.
 */
async function deckIdOf(db: VtesOfflineDb, key: DeckKey): Promise<number | null> {
  const selector = parseDeckKey(key);
  if ("deckId" in selector) return selector.deckId;
  const binding = bindingsOfKind(await db.refs.toArray(), "deck").find((item) => item.ref === selector.clientRef);
  return binding?.id ?? null;
}

/** Versions jouées d'un deck, par numéro croissant ; vide pour un deck jamais joué (ou pas encore relu). */
export async function readDeckVersions(db: VtesOfflineDb, key: DeckKey): Promise<DeckVersionRow[]> {
  return db.transaction("r", db.refs, db.deckVersions, async () => {
    const deckId = await deckIdOf(db, key);
    if (deckId === null) return [];
    const versions = await db.deckVersions.where("deckId").equals(deckId).toArray();
    return versions.sort((a, b) => a.number - b.number);
  });
}

/** Toutes les versions jouées du miroir (bilan du Lot 8 : clan principal et prêts). */
export async function readAllDeckVersions(db: VtesOfflineDb): Promise<DeckVersionRow[]> {
  return db.deckVersions.toArray();
}

/**
 * Versions d'un compte-rendu au miroir (lot Compte-rendu), par numéro
 * croissant ; vide pour un tournoi sans compte-rendu ou pas encore relu.
 */
export async function readReportVersions(db: VtesOfflineDb, tournamentId: number): Promise<ReportVersionRow[]> {
  const versions = await db.reportVersions.where("tournamentId").equals(tournamentId).toArray();
  return versions.sort((a, b) => a.number - b.number);
}

/** Une version par son identifiant ; `undefined` si le miroir ne l'a pas (encore) lue. */
export async function readDeckVersion(db: VtesOfflineDb, id: number): Promise<DeckVersionRow | undefined> {
  return db.deckVersions.get(id);
}

/** Un clan du catalogue, tel que le formulaire de partie le propose (clan principal d'un adversaire, P5). */
export interface ClanOption {
  id: number;
  name: string;
}

/**
 * Clans du catalogue, déduits des cartes de crypte (le contrat n'a pas de route
 * des clans), triés par nom. Vide tant que les détails du catalogue n'ont pas
 * été lus avec `clanId` (version 7 de la base).
 */
export async function readClans(db: VtesOfflineDb): Promise<ClanOption[]> {
  return db.transaction("r", db.cards, db.cardDetails, async () => {
    const names = new Map<number, string>();
    const details = await db.cardDetails.toArray();
    const withClan = details.filter((detail) => detail.clanId != null);
    const cards = await db.cards.bulkGet(withClan.map((detail) => detail.id));
    withClan.forEach((detail, index) => {
      const name = cards[index]?.clanName;
      if (name && !names.has(detail.clanId as number)) names.set(detail.clanId as number, name);
    });
    return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => compareFolded(a.name, b.name));
  });
}

// --- Prêts de cartes (Lot 14b) -----------------------------------------------

export interface LoanQuery {
  /** `out` : mes prêts ; `in` : mes emprunts ; omis : les deux. */
  direction?: LocalLoan["direction"];
  /** `running` : il reste des exemplaires à rendre ; `returned` : tout est rendu ; omis : tous. */
  state?: "running" | "returned";
  /** Les prêts qui désignent cette personne du carnet (clé de surcouche). */
  playerKey?: ResourceKey;
}

/**
 * Les prêts, file comprise, dans l'ordre de `GET /prets` (C12) : sortants puis
 * emprunts, en cours avant rendus, par date de prêt décroissante. L'ordre de
 * l'écran « Mes prêts » (C17, retards d'abord) est l'affaire de la vue : un
 * retard se calcule à la date de l'appareil (`readOverdueLoans`).
 */
export async function readLoans(db: VtesOfflineDb, query: LoanQuery = {}): Promise<LocalLoan[]> {
  const { loans } = await readProjection(db);
  return loans.filter(
    (loan) =>
      (query.direction === undefined || loan.direction === query.direction) &&
      (query.state === undefined || loan.running === (query.state === "running")) &&
      (query.playerKey === undefined || loan.playerKey === query.playerKey),
  );
}

/** Un prêt par sa clé canonique ou par un alias (`id:<n>` / `ref:<uuid>`) ; `undefined` s'il n'existe pas (ou plus). */
export async function readLoan(db: VtesOfflineDb, key: ResourceKey): Promise<LocalLoan | undefined> {
  const { loans } = await readProjection(db);
  return findByKey(loans, key);
}

/**
 * Les prêts en retard à la date locale `today` (D9) : une date de retour prévue
 * strictement passée et des exemplaires encore à rendre, prêts sortants comme
 * emprunts. Les plus anciennes échéances d'abord, puis par identifiant. Le
 * serveur ne rend aucun champ qui dépende du jour : le retard est calculé ici,
 * à la date de l'appareil.
 */
export async function readOverdueLoans(db: VtesOfflineDb, today: string = todayLocal()): Promise<LocalLoan[]> {
  return overdueLoans(await readLoans(db), today);
}

/** Version pure de `readOverdueLoans`, pour trier ce que la vue a déjà lu. */
export function overdueLoans(loans: readonly LocalLoan[], today: string): LocalLoan[] {
  return loans
    .filter((loan) => isLoanOverdue(loan, today))
    .sort(
      (a, b) =>
        compare(a.dueOn ?? "", b.dueOn ?? "") ||
        compare(a.lentOn, b.lentOn) ||
        compare(a.key, b.key),
    );
}

// --- Progression des tutoriels (Lot 19) -------------------------------------

/**
 * Issue de chaque tutoriel qui en a une, par clé de tutoriel : le miroir de
 * `GET /moi/tutoriels`, plus les `tutorial.record` tranchés pas encore repris,
 * plus ceux de la file (refusés exclus), le plus avancé l'emporte. Une lecture
 * légère (trois magasins, pas la projection entière) : l'accueil la relit à chaque
 * changement de la file. Un tutoriel sans issue n'a pas d'entrée.
 */
export async function readTutorialProgress(db: VtesOfflineDb): Promise<Map<string, TutorialStatus>> {
  return db.transaction("r", db.tutorialProgress, db.outbox, db.settled, async () => {
    const [rows, queued, settled] = await Promise.all([
      db.tutorialProgress.toArray(),
      db.outbox.orderBy("rank").toArray(),
      db.settled.orderBy("seq").toArray(),
    ]);
    const projector = createTutorialProjector(rows);
    for (const entry of settled) {
      if (isTutorialOp(entry.operation)) projector.apply(entry.operation, false);
    }
    for (const entry of queued) {
      if (entry.state !== "rejected" && isTutorialOp(entry.operation)) {
        projector.apply(entry.operation, true);
      }
    }
    return new Map([...projector.finish()].map(([key, tutorial]) => [key, tutorial.status] as const));
  });
}
