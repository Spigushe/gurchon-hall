import { t } from "../../i18n";
import { foldText } from "../core/foldText";
import { lastSettledSeq, pruneSettled } from "../core/settled";
import type { components } from "../../api-client/schema.d.ts";
import type {
  CardDetailRow,
  CardRow,
  CardSetRow,
  DeckCardRow,
  DeckRow,
  DeckVersionRow,
  GameRow,
  GameTableLineRow,
  InventoryRow,
  LanguageRow,
  LoanRow,
  PlayerRow,
  ReportVersionRow,
  StockRow,
  TournamentReportRow,
  TournamentRow,
  TutorialProgressRow,
  VenueRow,
  VtesOfflineDb,
} from "./db";
import {
  isDeckOperation,
  isGameOperation,
  isInventoryOperation,
  isLoanOperation,
  isPlayerOperation,
  isScanOperation,
  isStockOperation,
  isTournamentOperation,
  isAccountOperation,
  isTutorialOperation,
  isVenueOperation,
} from "./families";
import { readCatalogState } from "./reads";
import { mirrorScans, type ScansDb } from "./scans";
import type { ApiClient } from "./types";

type Schemas = components["schemas"];

/**
 * Rafraîchissement des miroirs de lecture depuis les `GET` existants.
 *
 * `/sync` ne fait descendre que des verdicts : c'est ici, en ligne, que
 * l'instantané se met à jour (docs/reference/sync.md). Chaque fonction lit
 * **tout** ce qu'elle doit lire avant d'écrire, puis remplace la table en une
 * transaction : un réseau qui coupe à mi-course laisse l'ancien instantané
 * intact plutôt qu'à moitié remplacé. Elles lèvent en cas d'échec ; `refresh`
 * (dans `runtime.ts`) les enveloppe.
 *
 * Les miroirs de stock et de decks reprennent aussi ce que le verdict du
 * serveur a déjà tranché : le curseur `lastSettledSeq` est relevé **avant** la
 * lecture, et les opérations tranchées jusqu'à lui sont effacées dans la
 * transaction qui remplace le miroir (cf. `core/settled.ts`). Une opération
 * tranchée pendant la lecture reste, et continue d'être projetée.
 */

const PAGE_SIZE = 200; // plafond `le=200` des listes paginées du contrat

class RefreshError extends Error {}

/**
 * Lot 6 : le `GET` a rendu 401 (pas de session, expirée ou révoquée). Un cas à
 * part de `RefreshError` : l'appelant (`runtime.ts`) ne doit ni l'afficher
 * comme une erreur de lecture ordinaire (rien n'est perdu, le miroir n'a pas
 * bougé : l'écriture n'a lieu qu'après avoir tout lu), ni laisser croire à une
 * perte de données — seulement signaler que l'authentification est requise.
 */
export class RefreshAuthError extends RefreshError {}

// Chaque miroir n'efface, des opérations tranchées, que la famille qu'il reflète
// (`families.ts`).

/**
 * Lot 4b : un `deck_card.upsert` qui acquiert des exemplaires touche les deux
 * miroirs (la ligne et l'entrée de stock) et ne peut sortir de `settled` qu'une
 * fois les deux à jour. Le miroir de stock, en se remplaçant, retire le champ
 * `acquired_quantity` de l'opération retenue (l'effet sur le stock est repris
 * par le miroir) ; le miroir de decks n'efface, lui, que les opérations qui ne
 * l'ont plus. Sans cela, l'un des deux effacerait l'opération pour l'autre et
 * la ligne (ou l'entrée de stock) disparaîtrait un instant.
 */
const acquires = (entry: { type: string; operation: unknown }) =>
  entry.type === "deck_card.upsert" &&
  ((entry.operation as { data?: { acquired_quantity?: number } }).data?.acquired_quantity ?? 0) > 0;

function unwrap<T>(result: { data?: T; error?: unknown; response: Response }, what: string): T {
  if (result.data === undefined) {
    if (result.response.status === 401) {
      throw new RefreshAuthError(t("offline.readAuthRequired", { request: what }));
    }
    throw new RefreshError(t("offline.readHttpError", { request: what, status: result.response.status }));
  }
  return result.data;
}

async function pages<T>(
  fetchPage: (offset: number) => Promise<T[]>,
): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await fetchPage(offset);
    all.push(...page);
    if (page.length < PAGE_SIZE) return all;
  }
}

export async function refreshLanguages(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const languages = unwrap(await client.GET("/langues"), "GET /langues");
  const rows: LanguageRow[] = languages.map((language) => ({
    code: language.code,
    label: language.label,
    sortOrder: language.sort_order,
  }));
  await db.transaction("rw", db.languages, async () => {
    await db.languages.clear();
    await db.languages.bulkPut(rows);
  });
  return rows.length;
}

/** Extensions du catalogue (miroir de `GET /extensions`, Lot 4). */
export async function refreshCardSets(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const cardSets = unwrap(await client.GET("/extensions"), "GET /extensions");
  const rows: CardSetRow[] = cardSets.map((cardSet) => ({
    id: cardSet.id,
    abbrev: cardSet.abbrev,
    fullName: cardSet.full_name,
    releaseDate: cardSet.release_date,
    company: cardSet.company,
    isPlaceholder: cardSet.is_placeholder,
  }));
  await db.transaction("rw", db.cardSets, async () => {
    await db.cardSets.clear();
    await db.cardSets.bulkPut(rows);
  });
  return rows.length;
}

/**
 * Rangements (miroir de `GET /inventaires`, Lot 14), « Non rangé » compris.
 * Lus avec le stock par `refreshStock` : les deux miroirs se remplacent dans
 * une seule transaction (cf. là).
 */
function inventoryRowOf(inventory: Schemas["InventoryRead"]): InventoryRow {
  return {
    id: inventory.id,
    name: inventory.name,
    foldedName: foldText(inventory.name),
    kind: inventory.kind,
    icon: inventory.icon,
    color: inventory.color,
    notes: inventory.notes,
    entryCount: inventory.entry_count,
    copyCount: inventory.copy_count,
    deckCount: inventory.deck_count,
  };
}

/**
 * Un serveur d'avant le Lot 14 rend des entrées sans `inventory_id` : écrites
 * telles quelles, elles viendraient ruiner la clé du miroir (rangement en tête)
 * et laisser croire à une collection faussée. On le reconnaît, on lève, et le
 * miroir reste ce qu'il était : une coquille neuve contre une API ancienne
 * (retour arrière du serveur) échoue proprement.
 */
function requireInventoryIds(entries: readonly Schemas["CardCopyRead"][]): void {
  const loose = entries as ReadonlyArray<Partial<Schemas["CardCopyRead"]>>;
  if (loose.some((entry) => typeof entry.inventory_id !== "number")) {
    throw new RefreshError(t("offline.stockNotFiled"));
  }
}

/**
 * Collection et rangements, **en un seul rafraîchissement** : `GET /inventaires`
 * puis `GET /stock` (toutes les entrées de tous les rangements, chacune avec son
 * `inventory_id`) sont lus avant la moindre écriture, puis `stock` et
 * `inventories` se remplacent dans la **même** transaction, qui retire aussi de
 * `settled` les opérations des deux familles. Un `inventory.delete` tranché
 * verse le contenu du rangement dans « Non rangé » : ne reprendre que l'un des
 * deux miroirs laisserait, un instant, des entrées dans un rangement disparu.
 */
export async function refreshStock(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const inventories = unwrap(await client.GET("/inventaires"), "GET /inventaires");
  const entries = await pages(async (offset) =>
    unwrap(
      await client.GET("/stock", { params: { query: { limit: PAGE_SIZE, offset } } }),
      "GET /stock",
    ),
  );
  requireInventoryIds(entries);
  const inventoryRows = inventories.map(inventoryRowOf);
  const rows: StockRow[] = entries.map((entry) => ({
    inventoryId: entry.inventory_id,
    cardId: entry.card_id,
    languageCode: entry.language_code,
    cardSetId: entry.card_set_id,
    quantityOwned: entry.quantity_owned,
    notes: entry.notes,
    cardName: entry.card?.name ?? null,
    foldedName: foldText(entry.card?.name ?? ""),
    category: entry.card?.category ?? null,
  }));
  await db.transaction("rw", db.stock, db.inventories, db.settled, async () => {
    await db.stock.clear();
    await db.stock.bulkPut(rows);
    await db.inventories.clear();
    await db.inventories.bulkPut(inventoryRows);
    await pruneSettled(
      db,
      settledUpTo,
      (type) => isStockOperation(type) || isInventoryOperation(type),
    );
    await db.settled
      .where("seq")
      .belowOrEqual(settledUpTo)
      .filter(acquires)
      .modify((entry) => {
        delete (entry.operation as { data?: { acquired_quantity?: number } }).data
          ?.acquired_quantity;
      });
  });
  return rows.length;
}

interface DeckTables {
  decks: DeckRow[];
  deckCards: DeckCardRow[];
}

/** Lit la liste des decks puis le détail de chacun (la composition n'est servie que par le détail). */
async function readDecks(client: ApiClient): Promise<DeckTables> {
  const listed = unwrap(
    await client.GET("/decks", { params: { query: { state: "all" } } }),
    "GET /decks",
  );
  // La composition n'est servie que par le détail d'un deck.
  const details: Schemas["DeckDetailRead"][] = [];
  for (const deck of listed) {
    details.push(
      unwrap(
        await client.GET("/decks/{deck_id}", { params: { path: { deck_id: deck.id } } }),
        `GET /decks/${deck.id}`,
      ),
    );
  }
  const decks: DeckRow[] = details.map((deck) => ({
    id: deck.id,
    name: deck.name,
    foldedName: foldText(deck.name),
    discriminator: deck.discriminator,
    createdOn: deck.created_on,
    updatedAt: deck.updated_at,
    status: deck.status,
    archetype: deck.archetype,
    notes: deck.notes,
    proxyAllowed: deck.proxy_allowed,
    archivedAt: deck.archived_at,
    // Un serveur d'avant le Lot 14 ne le rend pas : « Non rangé », comme pour tous les decks.
    inventoryId: deck.inventory_id ?? null,
    vdbDeckId: deck.vdb_deck_id,
  }));
  const deckCards: DeckCardRow[] = details.flatMap((deck) =>
    deck.cards.map((line) => ({
      deckId: deck.id,
      cardId: line.card_id,
      languageCode: line.language_code,
      cardSetId: line.card_set_id,
      quantity: line.quantity,
      proxyQuantity: line.proxy_quantity,
      cardName: line.card?.name ?? null,
    })),
  );
  return { decks, deckCards };
}

/** Remplace les decks et leurs lignes, et retire de `settled` les opérations de decks jusqu'au curseur. */
async function replaceDecks(db: VtesOfflineDb, { decks, deckCards }: DeckTables, settledUpTo: number): Promise<void> {
  await db.decks.clear();
  await db.deckCards.clear();
  await db.decks.bulkPut(decks);
  await db.deckCards.bulkPut(deckCards);
  await pruneSettled(db, settledUpTo, (type, entry) => isDeckOperation(type) && !acquires(entry));
}

export async function refreshDecks(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const tables = await readDecks(client);
  await db.transaction("rw", db.decks, db.deckCards, db.settled, () => replaceDecks(db, tables, settledUpTo));
  return tables.decks.length;
}

/**
 * Decks et prêts **en une seule transaction** (Lot 14b, C2). Un emprunt qui sert un
 * deck change `proxy_quantity` de sa ligne : la projection applique les opérations
 * `loan.*` tranchées sur l'instantané des decks pour les y reporter. Si les deux
 * miroirs se remplaçaient l'un après l'autre, l'opération tranchée serait appliquée
 * deux fois (le miroir des decks la contient déjà) entre les deux transactions. Ici
 * ils sortent de `settled` ensemble, comme le stock et les rangements (`refreshStock`).
 *
 * `GET /decks` est lu d'abord, puis `GET /prets` : si ce dernier échoue (serveur
 * sans prêts, réseau), les decks sont quand même remplacés, comme avant le lot, et
 * l'erreur est levée ensuite pour que le rapport la porte ; le miroir des prêts garde
 * alors son état. Rend le nombre de decks et celui de prêts (nul si les prêts n'ont
 * pas pu être lus).
 */
export async function refreshDecksAndLoans(
  client: ApiClient,
  db: VtesOfflineDb,
): Promise<{ decks: number; loans: number; loansError: unknown }> {
  const settledUpTo = await lastSettledSeq(db);
  const tables = await readDecks(client);
  let loanRows: LoanRow[] | null = null;
  let loansError: unknown = null;
  try {
    loanRows = unwrap(await client.GET("/prets"), "GET /prets").map(loanRowOf);
  } catch (error) {
    loansError = error;
  }
  await db.transaction("rw", db.decks, db.deckCards, db.loans, db.settled, async () => {
    await replaceDecks(db, tables, settledUpTo);
    if (loanRows !== null) {
      await db.loans.clear();
      await db.loans.bulkPut(loanRows);
      await pruneSettled(db, settledUpTo, isLoanOperation);
    }
  });
  return { decks: tables.decks.length, loans: loanRows?.length ?? 0, loansError };
}

type CardSearchItem = Schemas["CardSearchItem"];

/** Découpe un prérequis joint par `", "` (aucun nom de clan ni de voie n'a de virgule). */
const splitJoined = (value: string | null): string[] =>
  value
    ? value
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "")
    : [];

/**
 * Un serveur d'avant le lot Chercher rend `CardListItem` sans les champs
 * nouveaux. On le reconnaît à l'absence des listes qu'un serveur à jour rend
 * toujours (champs obligatoires en sortie, §7) : on ne fabrique alors aucun
 * détail, pour que le miroir reste « incomplet » plutôt que faussement complet.
 */
const hasDetails = (card: CardSearchItem): boolean => {
  const loose = card as Partial<CardSearchItem>;
  return (
    Array.isArray(loose.translated_names) &&
    Array.isArray(loose.discipline_links) &&
    Array.isArray(loose.types) &&
    Array.isArray(loose.required_sects)
  );
};

export function cardRowOf(card: CardSearchItem): CardRow {
  return {
    id: card.id,
    veknId: card.vekn_id,
    name: card.name,
    foldedName: foldText(card.name),
    category: card.category,
    clanName: card.clan?.name ?? null,
    capacity: card.capacity,
    groupCode: card.group_code,
    advanced: card.advanced,
    imageUrl: card.image_url,
    cardSetIds: card.card_set_ids,
    latestCardSetId: card.latest_card_set_id,
  };
}

export function cardDetailRowOf(card: CardSearchItem): CardDetailRow {
  const translatedNames = card.translated_names.map((translation) => ({
    languageCode: translation.language_code,
    name: translation.name,
  }));
  return {
    id: card.id,
    clanId: card.clan?.id ?? null,
    sect: card.sect?.name ?? null,
    title: card.title,
    path: card.path,
    costType: card.cost_type,
    costValue: card.cost_value,
    clanRequirements: splitJoined(card.clan_requirement),
    pathRequirements: splitJoined(card.path_requirement),
    disciplineRequirement: card.discipline_requirement,
    disciplines: card.discipline_links.map((link) => ({
      code: (link.discipline.abbrev ?? link.discipline.name).toLowerCase(),
      name: link.discipline.name,
      superior: link.superior,
    })),
    types: card.types.map((type) => type.name),
    libraryRequirement: card.library_requirement,
    requiredSects: card.required_sects,
    requiredTitles: card.required_titles,
    requiresTitled: card.requires_titled,
    requiresNonTitled: card.requires_non_titled,
    otherRequirements: card.other_requirements,
    cardText: card.card_text,
    foldedText: foldText(card.card_text ?? ""),
    bannedOn: card.banned_on,
    legalFrom: card.legal_from,
    translatedNames,
    foldedTranslatedNames: translatedNames.map((translation) => foldText(translation.name)),
  };
}

const CATALOG_VERSION_META_KEY = "catalogVersion";

async function readServerCatalogVersion(client: ApiClient): Promise<string | null> {
  // i18n-ignore: API path
  const response = await client.GET("/cartes/version");
  // i18n-ignore: request name
  return unwrap(response, "GET /cartes/version").version;
}

/**
 * Does the server have another catalogue than this device (Lot 22)? False for a catalogue that is
 * missing or incomplete, which `CatalogProvider` downloads, and for a server without a version.
 */
export async function isCatalogOutdated(client: ApiClient, db: VtesOfflineDb): Promise<boolean> {
  if (!(await readCatalogState(db)).complete) return false;
  const version = await readServerCatalogVersion(client);
  return version !== null && version !== (await db.meta.get(CATALOG_VERSION_META_KEY))?.value;
}

/**
 * Catalogue complet (environ 4 200 cartes), pour chercher et saisir hors ligne.
 *
 * Lot Chercher : deux magasins, `cards` (la ligne courte que relit toute
 * lecture) et `cardDetails` (ce que les filtres demandent). Toutes les pages
 * sont lues avant d'écrire, puis les deux magasins sont remplacés dans **une**
 * transaction : une lecture interrompue ne touche à aucun des deux. Face à un
 * serveur qui ne rend pas les champs nouveaux, `cards` est relu comme avant et
 * `cardDetails` n'est pas écrit : le miroir reste incomplet (`readCatalogState`).
 *
 * Lot 22: the version of the catalogue is read **before** the cards and written with them. An
 * import that lands between two pages therefore leaves an old version, and the next comparison
 * downloads the catalogue again.
 */
export async function refreshCatalog(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  // A server without the route, or a failure: no version kept, the catalogue is read all the same.
  const version = await readServerCatalogVersion(client).catch(() => null);
  const cards = await pages(async (offset) =>
    unwrap(
      // i18n-ignore: API path
      await client.GET("/cartes", { params: { query: { limit: PAGE_SIZE, offset } } }),
      // i18n-ignore: request name
      "GET /cartes",
    ),
  );
  const rows = cards.map(cardRowOf);
  const details = cards.length > 0 && cards.every(hasDetails) ? cards.map(cardDetailRowOf) : null;
  await db.transaction("rw", db.cards, db.cardDetails, db.meta, async () => {
    await db.meta.put({ key: CATALOG_VERSION_META_KEY, value: version });
    await db.cards.clear();
    await db.cards.bulkPut(rows);
    if (details) {
      await db.cardDetails.clear();
      await db.cardDetails.bulkPut(details);
    }
  });
  return rows.length;
}

/** Scans waiting for validation (Lot 22), whatever the device that sent them. */
export async function refreshScans(client: ApiClient, db: VtesOfflineDb, scans: ScansDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const since = Date.now();
  const list = unwrap(await client.GET("/scans"), "GET /scans");
  await mirrorScans(scans, list, since);
  await db.transaction("rw", db.settled, () => pruneSettled(db, settledUpTo, isScanOperation));
  return list.length;
}

// --- Pratique de jeu (Lot 7) -----------------------------------------------
//
// Ordre de rafraîchissement (`runtime.ts`) : joueurs, lieux, tournois, puis
// parties. Une partie tranchée sort de `settled` quand le miroir des parties est
// remplacé, et son tournoi doit alors déjà porter son bilan à jour ; un tournoi
// ou une partie qui désigne un joueur ou un lieu le trouve déjà en place.

export async function refreshPlayers(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const players = unwrap(await client.GET("/joueurs"), "GET /joueurs");
  const rows: PlayerRow[] = players.map((player) => ({
    id: player.id,
    name: player.name,
    foldedName: foldText(player.name),
    isMe: player.is_me,
    gameCount: player.game_count,
    // Un serveur d'avant le Lot 14b ne le rend pas : nul.
    loanCount: player.loan_count ?? 0,
  }));
  await db.transaction("rw", db.players, db.settled, async () => {
    await db.players.clear();
    await db.players.bulkPut(rows);
    await pruneSettled(db, settledUpTo, isPlayerOperation);
  });
  return rows.length;
}

/**
 * Prêts de cartes (miroir de `GET /prets`, Lot 14b), lignes et retours compris :
 * la liste les rend tous en une lecture, sans pagination. À lire **après** les
 * rangements, les decks et les joueurs, que leurs lignes désignent. Comme les
 * autres miroirs, il se remplace dans une transaction avec le retrait des
 * opérations `loan.*` tranchées jusqu'au curseur.
 */
export function loanRowOf(loan: Schemas["LoanRead"]): LoanRow {
  return {
    id: loan.id,
    direction: loan.direction,
    playerId: loan.player_id,
    lentOn: loan.lent_on,
    dueOn: loan.due_on,
    notes: loan.notes,
    lines: loan.lines.map((line) => ({
      cardId: line.card_id,
      languageCode: line.language_code,
      cardSetId: line.card_set_id,
      quantity: line.quantity,
      inventoryId: line.inventory_id,
      deckId: line.deck_id,
      returns: line.returns.map((item) => ({ returnedOn: item.returned_on, quantity: item.quantity })),
      cardName: line.card?.name ?? null,
      category: line.card?.category ?? null,
    })),
    createdAt: loan.created_at,
    updatedAt: loan.updated_at,
  };
}

export async function refreshLoans(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const loans = unwrap(await client.GET("/prets"), "GET /prets");
  const rows = loans.map(loanRowOf);
  await db.transaction("rw", db.loans, db.settled, async () => {
    await db.loans.clear();
    await db.loans.bulkPut(rows);
    await pruneSettled(db, settledUpTo, isLoanOperation);
  });
  return rows.length;
}

export async function refreshVenues(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const venues = unwrap(await client.GET("/lieux"), "GET /lieux");
  const rows: VenueRow[] = venues.map((venue) => ({
    id: venue.id,
    name: venue.name,
    foldedName: foldText(venue.name),
    city: venue.city,
    notes: venue.notes,
    gameCount: venue.game_count,
    tournamentCount: venue.tournament_count,
  }));
  await db.transaction("rw", db.venues, db.settled, async () => {
    await db.venues.clear();
    await db.venues.bulkPut(rows);
    await pruneSettled(db, settledUpTo, isVenueOperation);
  });
  return rows.length;
}

/**
 * Tournois, détail compris : le bilan et les decks admis en finale ne se lisent
 * que sur `GET /tournois/{id}`, et les decks admis changent quand une **partie**
 * change (sans que `updated_at` du tournoi bouge) : on relit donc le détail de
 * chaque tournoi à chaque rafraîchissement, comme les decks. Un tournoi supprimé
 * entre la liste et le détail (404) est simplement omis.
 */
export async function refreshTournaments(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const listed = unwrap(await client.GET("/tournois"), "GET /tournois");
  const rows: TournamentRow[] = [];
  for (const tournament of listed) {
    const result = await client.GET("/tournois/{tournament_id}", {
      params: { path: { tournament_id: tournament.id } },
    });
    if (result.data === undefined && result.response.status === 404) continue;
    const detail = unwrap(result, `GET /tournois/${tournament.id}`);
    rows.push({
      id: detail.id,
      name: detail.name,
      startDate: detail.start_date,
      endDate: detail.end_date,
      venueId: detail.venue_id,
      deckPolicy: detail.deck_policy,
      format: detail.format,
      eventTier: detail.event_tier,
      finalDeckRule: detail.final_deck_rule,
      roundCount: detail.round_count,
      playerCount: detail.player_count,
      myRanking: detail.my_ranking,
      summary: {
        preliminaryGameWins: detail.my_summary.preliminary_game_wins,
        preliminaryVictoryPoints: detail.my_summary.preliminary_victory_points,
        roundsPlayed: detail.my_summary.rounds_played,
        finalVictoryPoints: detail.my_summary.final_victory_points,
        finalGameWin: detail.my_summary.final_game_win,
      },
      admissibleFinalDecks: detail.admissible_final_decks,
      deckVersions: detail.deck_versions.map((version) => ({
        deckId: version.deck_id,
        deckVersionId: version.deck_version_id,
        deckVersionNumber: version.deck_version_number,
        frozenByGameId: version.frozen_by_game_id,
      })),
      notes: detail.notes,
      // Un serveur d'avant le lot Compte-rendu ne rend pas `report` : nul.
      report: detail.report ? reportRow(detail.report) : null,
      updatedAt: detail.updated_at,
    });
  }
  await db.transaction("rw", db.tournaments, db.settled, async () => {
    await db.tournaments.clear();
    await db.tournaments.bulkPut(rows);
    await pruneSettled(db, settledUpTo, isTournamentOperation);
  });
  return rows.length;
}

function reportRow(report: Schemas["TournamentReportRead"]): TournamentReportRow {
  return {
    includeOpponentNotes: report.include_opponent_notes,
    includeMyNotes: report.include_my_notes,
    showPreviousVersions: report.show_previous_versions,
    token: report.token,
    createdAt: report.created_at,
    versions: report.versions.map((version) => ({
      number: version.number,
      createdAt: version.created_at,
    })),
  };
}

function gameRow(game: Schemas["GameRead"], table: GameTableLineRow[] | null): GameRow {
  return {
    id: game.id,
    playedAt: game.played_at,
    venueId: game.venue_id,
    tournamentId: game.tournament_id,
    tournamentName: game.tournament_name,
    roundNumber: game.round_number,
    roundType: game.round_type,
    playerCount: game.player_count,
    me: {
      deckId: game.me.deck_id,
      deckVersionId: game.me.deck_version_id,
      deckVersionNumber: game.me.deck_version_number,
      seat: game.me.seat,
      victoryPoints: game.me.victory_points,
      gameWin: game.me.game_win,
    },
    notes: game.notes,
    updatedAt: game.updated_at,
    table,
  };
}

function tableLine(line: Schemas["ParticipationRead"]): GameTableLineRow {
  return {
    playerId: line.player_id,
    isMe: line.is_me,
    deckId: line.deck_id,
    deckVersionId: line.deck_version_id,
    deckVersionNumber: line.deck_version_number,
    seat: line.seat,
    victoryPoints: line.victory_points,
    gameWin: line.game_win,
    opponentDeckName: line.opponent_deck_name,
    opponentDeckArchetype: line.opponent_deck_archetype,
    opponentClanId: line.opponent_clan_id,
    notes: line.notes,
  };
}

/**
 * Parties, tables comprises, **de façon incrémentale** (choix validé le
 * 2026-10-29, `docs/lots/07-parties/plan.md`) : la liste ne rend que mon résumé, la
 * table d'une partie se lit par `GET /parties/{id}`. Une partie déjà connue avec sa
 * table, dont `updated_at` n'a pas changé, n'est pas relue (le serveur pose
 * `updated_at` aussi quand seule la table change). Une partie disparue entre la
 * liste et le détail (404) est omise. Toute autre erreur annule le
 * rafraîchissement, l'ancien miroir restant intact.
 */
export async function refreshGames(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  // i18n-ignore: API path and request name
  const listed = unwrap(await client.GET("/parties"), "GET /parties");
  const known = new Map((await db.games.toArray()).map((row) => [row.id, row]));
  const rows: GameRow[] = [];
  for (const game of listed) {
    const previous = known.get(game.id);
    if (previous && previous.table !== null && previous.updatedAt === game.updated_at) {
      rows.push(gameRow(game, previous.table));
      continue;
    }
    // i18n-ignore: API path
    const result = await client.GET("/parties/{game_id}", {
      params: { path: { game_id: game.id } },
    });
    if (result.data === undefined && result.response.status === 404) continue;
    // i18n-ignore: request name
    const detail = unwrap(result, `GET /parties/${game.id}`);
    rows.push(gameRow(detail, detail.participations.map(tableLine)));
  }
  await db.transaction("rw", db.games, db.settled, async () => {
    await db.games.clear();
    await db.games.bulkPut(rows);
    await pruneSettled(db, settledUpTo, isGameOperation);
  });
  return rows.length;
}

// --- Versions de deck jouées (Lot 8) ----------------------------------------

/** Versions que le miroir des parties et des tournois désigne, par deck : identifiant → numéro porté. */
async function referencedVersions(db: VtesOfflineDb): Promise<Map<number, Map<number, number | null>>> {
  const byDeck = new Map<number, Map<number, number | null>>();
  const note = (
    deckId: number | null,
    versionId: number | null | undefined,
    number: number | null | undefined,
  ) => {
    if (deckId === null) return;
    const versions = byDeck.get(deckId) ?? new Map<number, number | null>();
    if (versionId != null) versions.set(versionId, number ?? null);
    byDeck.set(deckId, versions);
  };
  const [games, tournaments] = await Promise.all([db.games.toArray(), db.tournaments.toArray()]);
  for (const game of games) {
    note(game.me.deckId, game.me.deckVersionId, game.me.deckVersionNumber);
    for (const line of game.table ?? []) note(line.deckId, line.deckVersionId, line.deckVersionNumber);
  }
  for (const tournament of tournaments) {
    for (const version of tournament.deckVersions ?? []) {
      note(version.deckId, version.deckVersionId, version.deckVersionNumber);
    }
  }
  return byDeck;
}

function deckVersionRow(version: Schemas["DeckVersionRead"]): DeckVersionRow {
  return {
    id: version.id,
    deckId: version.deck_id,
    number: version.number,
    createdAt: version.created_at,
    cryptCount: version.crypt_count,
    libraryCount: version.library_count,
    cards: version.cards.map((card) => ({ cardId: card.card_id, quantity: card.quantity })),
  };
}

/**
 * Versions des decks joués (A6), lues par `GET /decks/{id}/versions` pour les
 * seuls decks que désignent les parties ou les tournois du miroir : à appeler
 * **après** eux (`runtime.ts`). La liste d'une version ne change jamais ; son
 * numéro peut avancer d'un quand une liste reçue d'une partie prend sa place
 * (Lot 20, cas D). Un deck dont toutes les versions désignées sont au miroir
 * sous le même numéro n'est donc pas relu ; une version inconnue ou un numéro
 * différent le fait relire en entier. Un deck
 * qui n'est plus joué sort du magasin. Un deck introuvable (404) est omis,
 * comme une partie disparue entre la liste et le détail ; toute autre erreur
 * annule le rafraîchissement, l'ancien miroir restant intact.
 */
export async function refreshDeckVersions(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const referenced = await referencedVersions(db);
  const known = await db.deckVersions.toArray();
  const knownNumbers = new Map(known.map((row) => [row.id, row.number]));
  const rows: DeckVersionRow[] = [];
  for (const [deckId, versions] of referenced) {
    // Une ligne sans version (partie d'avant le gel) n'oblige pas à relire le deck.
    const upToDate = [...versions].every(
      ([id, number]) => knownNumbers.has(id) && (number === null || knownNumbers.get(id) === number),
    );
    if (upToDate) {
      rows.push(...known.filter((row) => row.deckId === deckId));
      continue;
    }
    const result = await client.GET("/decks/{deck_id}/versions", {
      params: { path: { deck_id: deckId } },
    });
    if (result.data === undefined && result.response.status === 404) continue;
    rows.push(...unwrap(result, `GET /decks/${deckId}/versions`).map(deckVersionRow));
  }
  await db.transaction("rw", db.deckVersions, async () => {
    await db.deckVersions.clear();
    await db.deckVersions.bulkPut(rows);
  });
  return rows.length;
}

// --- Versions des comptes-rendus (lot Compte-rendu) --------------------------

export const reportVersionKey = (tournamentId: number, number: number): string =>
  `${tournamentId}:${number}`;

/**
 * Instantanés des versions des comptes-rendus, lus par
 * `GET /tournois/{id}/compte-rendu/versions/{n}` pour les seules versions que
 * les tournois du miroir désignent et que le magasin n'a pas : à appeler
 * **après** les tournois (`runtime.ts`). Une version ne change jamais. Une
 * version qui n'est plus désignée (compte-rendu supprimé) sort du magasin ;
 * une version introuvable (404) est omise ; toute autre erreur annule le
 * rafraîchissement, l'ancien miroir restant intact.
 */
export async function refreshReportVersions(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const tournaments = await db.tournaments.toArray();
  const known = new Map((await db.reportVersions.toArray()).map((row) => [row.key, row]));
  const rows: ReportVersionRow[] = [];
  for (const tournament of tournaments) {
    for (const version of tournament.report?.versions ?? []) {
      const key = reportVersionKey(tournament.id, version.number);
      const existing = known.get(key);
      if (existing) {
        rows.push(existing);
        continue;
      }
      const result = await client.GET("/tournois/{tournament_id}/compte-rendu/versions/{number}", {
        params: { path: { tournament_id: tournament.id, number: version.number } },
      });
      if (result.data === undefined && result.response.status === 404) continue;
      const read = unwrap(result, `GET /tournois/${tournament.id}/compte-rendu/versions/${version.number}`);
      rows.push({
        key,
        tournamentId: tournament.id,
        number: read.number,
        createdAt: read.created_at,
        snapshot: read.snapshot,
      });
    }
  }
  await db.transaction("rw", db.reportVersions, async () => {
    await db.reportVersions.clear();
    await db.reportVersions.bulkPut(rows);
  });
  return rows.length;
}

// --- Progression des tutoriels (Lot 19) -------------------------------------

/**
 * Progression des tutoriels, lue par `GET /moi/tutoriels` (toutes les lignes du
 * compte, par clé croissante) et rangée **telle que le serveur la rend** : le
 * miroir est un instantané, la file se lit par-dessus (`overlayTutorial.ts`). Les
 * opérations `tutorial.record` tranchées jusqu'au curseur sortent de `settled` dans
 * la même transaction. Une lecture qui échoue (401 compris) ne touche à rien.
 */
export async function refreshTutorialProgress(client: ApiClient, db: VtesOfflineDb): Promise<number> {
  const settledUpTo = await lastSettledSeq(db);
  const progress = unwrap(await client.GET("/moi/tutoriels"), "GET /moi/tutoriels");
  const rows: TutorialProgressRow[] = progress.map((item) => ({
    tutorialKey: item.tutorial_key,
    status: item.status,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
  }));
  await db.transaction("rw", db.tutorialProgress, db.settled, async () => {
    await db.tutorialProgress.clear();
    await db.tutorialProgress.bulkPut(rows);
    // No mirror holds the account language: its settled operations leave with these.
    await pruneSettled(db, settledUpTo, (type) => isTutorialOperation(type) || isAccountOperation(type));
  });
  return rows.length;
}
