import { assertNever } from "../core/assertNever";
import type { RefBinding } from "../core/types";
import type {
  CardRow,
  DeckCardRow,
  DeckRow,
  GameRow,
  InventoryRow,
  LoanRow,
  PlayerRow,
  StockRow,
  TournamentRow,
  TutorialProgressRow,
  VenueRow,
} from "./db";
import { laterIso } from "./isoInstant";
import { createTutorialProjector, isTutorialOp, type LocalTutorial } from "./overlayTutorial";
import {
  createInventoryProjector,
  isInventoryOp,
  type InventoryCounts,
  type LocalInventory,
  type StockMover,
} from "./overlayInventory";
import { createLoanProjector, deckLineKey, isLoanOp, type DeckFloor, type LocalLoan } from "./overlayLoan";
import { createStockProjector, pairKey, type LocalStockEntry } from "./overlayStock";
import {
  createPlayProjector,
  findByKey,
  type LocalGame,
  type LocalPlayer,
  type LocalTournament,
  type LocalVenue,
} from "./overlayPlay";
import { bindingsOfKind } from "./references";
import type {
  DeckArchetype,
  DeckKey,
  DeckStatus,
  InventoryKey,
  VtesOperation,
} from "./types";

export type { LocalStockEntry } from "./overlayStock";
export type { LocalInventory } from "./overlayInventory";
export type { LocalLoan, LocalLoanLine, LocalLoanReturn } from "./overlayLoan";
export type { LocalTutorial } from "./overlayTutorial";

export interface LocalDeck {
  /** Clé stable : `ref:<uuid>` pour un deck créé hors ligne, `id:<n>` sinon. */
  key: DeckKey;
  /** Identifiant serveur ; `null` tant qu'une création hors ligne n'est pas synchronisée. */
  id: number | null;
  /** Référence client d'un deck créé hors ligne, sinon `null`. */
  clientRef: string | null;
  name: string;
  /** Tiré par le serveur : `null` tant que le deck n'existe pas côté serveur. */
  discriminator: string | null;
  createdOn: string | null;
  /** Dernière modification : `updated_at` du serveur, avancée par les opérations de la file (Lot 15, D9). */
  modifiedAt: string | null;
  status: DeckStatus;
  /** Un des six archétypes (Lot 8, P5), ou rien. */
  archetype: DeckArchetype | null;
  notes: string | null;
  /** Autorisation de proxy du deck (Lot 4) : plus une propriété de l'entrée de collection. */
  proxyAllowed: boolean;
  archivedAt: string | null;
  /** Deck VDB dont ce deck est importé par son adresse (Lot 9), nul sinon : il se met à jour depuis VDB. */
  vdbDeckId: string | null;
  /**
   * Rangement d'où le deck puise ses exemplaires réels (Lot 14, A3) : « Non
   * rangé » pour tous les decks au Lot 14, le Lot 15 le fera choisir.
   */
  inventoryKey: InventoryKey;
  /**
   * Exemplaires prêtés depuis ce deck, non rendus, toutes lignes (Lot 14b, D12) :
   * le deck les garde comptés comme possédés. Au moins un, et le deck porte la
   * mention « avec au moins une carte prêtée » (C18) ; zéro quand rien ne court.
   */
  lentCount: number;
  /**
   * Exemplaires empruntés qui servent ce deck, non rendus, toutes lignes (Lot 14b,
   * D19) : la ligne du deck les compte parmi ses réels, à la place de proxies.
   * Zéro quand aucun ne court.
   */
  borrowedCount: number;
  pending: boolean;
}

export interface LocalDeckCard {
  cardId: number;
  languageCode: string;
  /** Extension de l'entrée de collection allouée (Lot 4). */
  cardSetId: number;
  quantity: number;
  proxyQuantity: number;
  cardName: string | null;
  /**
   * Exemplaires de la ligne prêtés et pas encore rendus (Lot 14b, D2, D12) : déjà
   * comptés dans `quantity` et dans les réels de la ligne, jamais en proxy. C'est
   * ce que l'icône « prêtée » de la ligne affiche. Absent quand rien n'est prêté
   * (lire `lentQuantity ?? 0`) : les lignes construites hors de la projection
   * (listes partagées, versions) n'ont pas à le porter.
   */
  lentQuantity?: number;
  /**
   * Exemplaires de la ligne qui sont des cartes empruntées, non rendues (Lot 14b,
   * D19) : déjà comptés dans `quantity` et dans les réels de la ligne
   * (`quantity - proxyQuantity`), mais pas possédés : la ligne ne les prélève pas
   * dans la collection et ne les prête pas. Absent quand rien n'est emprunté (lire
   * `borrowedQuantity ?? 0`).
   */
  borrowedQuantity?: number;
  pending: boolean;
}

export interface Snapshot {
  stock: StockRow[];
  decks: DeckRow[];
  deckCards: DeckCardRow[];
  cards: CardRow[];
  refs: RefBinding[];
  /** Rangements (Lot 14). Facultatif : un instantané d'avant le Lot 14 n'en a pas, « Non rangé » seul s'y lit. */
  inventories?: InventoryRow[];
  /** Pratique de jeu (Lot 7). Facultatifs : un instantané d'avant le Lot 7 n'en a pas. */
  players?: PlayerRow[];
  venues?: VenueRow[];
  tournaments?: TournamentRow[];
  games?: GameRow[];
  /** Prêts (Lot 14b). Facultatif : un instantané d'avant le lot n'en a pas. */
  loans?: LoanRow[];
  /** Progression des tutoriels (Lot 19). Facultative : un instantané d'avant le Lot 19 n'en a pas. */
  tutorialProgress?: TutorialProgressRow[];
}

export interface Projection {
  /**
   * Entrées de collection **par rangement** (A2) : une carte × langue ×
   * extension a une entrée par rangement qui en contient. La ligne de la
   * Collection, qui les réunit, se lit par `projectStockLines` (`stockLines.ts`).
   */
  stock: LocalStockEntry[];
  /** Les rangements, « Non rangé » toujours présent (provisoire tant que le miroir n'est pas lu). */
  inventories: LocalInventory[];
  /** Clé de « Non rangé » : le rangement de toute opération qui n'en désigne aucun, et de tous les decks au Lot 14. */
  unsortedKey: InventoryKey;
  decks: LocalDeck[];
  /** Pratique de jeu (Lot 7) : voir `overlayPlay.ts`. */
  players: LocalPlayer[];
  venues: LocalVenue[];
  tournaments: LocalTournament[];
  games: LocalGame[];
  /**
   * Prêts de cartes (Lot 14b), dans l'ordre de `GET /prets` : sortants puis
   * emprunts, en cours avant rendus. Les exemplaires qu'ils prélèvent entrent
   * dans la projection par ligne (`stockLines.ts`), jamais dans `stock`.
   */
  loans: LocalLoan[];
  /** Composition par clé de deck. */
  deckCards: Map<DeckKey, LocalDeckCard[]>;
  /** Issue des tutoriels par clé de tutoriel (Lot 19) : la plus avancée du miroir et de la file. */
  tutorials: Map<string, LocalTutorial>;
}

/** Operations without effect on the local reading. */
const UNPROJECTED = [
  // The content of a product is not mirrored, see `project`.
  "bundle.deposit",
  // The local account copy (`account.ts`) is written with the entry.
  "account.set_locale",
  "account.set_card_language",
  "account.set_scan_sharing",
  // The list of scans hides it by itself (`scans.ts`).
  "scan.delete",
] as const satisfies readonly VtesOperation["type"][];

type UnprojectedOp = Extract<VtesOperation, { type: (typeof UNPROJECTED)[number] }>;

const isUnprojectedOp = (operation: VtesOperation): operation is UnprojectedOp =>
  (UNPROJECTED as readonly string[]).includes(operation.type);

/**
 * Lecture locale = instantané du serveur **plus** opérations tranchées dont le
 * miroir n'est pas à jour **plus** opérations en file.
 *
 * Fonction pure : `operations` sont celles qui ne sont ni tranchées ni refusées
 * (`pending` / `sending`), dans l'ordre de la file. `settled` sont celles que le
 * serveur a confirmées et qu'un rafraîchissement n'a pas encore reprises (table
 * `settled`) : sans elles, une opération qui quitte la file ferait disparaître
 * son effet jusqu'à la prochaine lecture du serveur (un deck créé hors ligne
 * s'évanouirait entre son verdict et le rafraîchissement). Elles s'appliquent
 * avant la file, sans marque `pending`. Chacune est appliquée comme
 * le serveur le ferait (dernière écriture gagnante), **sans** rejouer ses
 * invariants : ils restent l'affaire du serveur, dont le verdict arrivera. Un
 * refus fait donc simplement disparaître l'effet de l'opération au prochain
 * calcul, sans état local à défaire.
 *
 * Limite : `bundle.deposit` n'est pas projeté (le contenu du produit n'est pas
 * miroité) ; le stock correspondant apparaît au rafraîchissement suivant la
 * synchronisation.
 */
export function project(
  snapshot: Snapshot,
  operations: readonly VtesOperation[],
  settled: readonly VtesOperation[] = [],
): Projection {
  const cardsById = new Map(snapshot.cards.map((card) => [card.id, card]));
  // Les identifiants serveur se recouvrent d'un genre à l'autre (un joueur 12 et
  // un deck 12) : la carte inverse id -> référence ne lit que les decks.
  const deckBindings = bindingsOfKind(snapshot.refs, "deck");
  const refByDeckId = new Map(deckBindings.map((binding) => [binding.id, binding.ref]));
  const deckIdByRef = new Map(deckBindings.map((binding) => [binding.ref, binding.id]));

  // --- Instantané ---
  const inventories = createInventoryProjector(snapshot.inventories ?? [], snapshot.refs);
  const stock = createStockProjector(snapshot.stock, cardsById, inventories);

  const decks = new Map<DeckKey, LocalDeck>();
  const keyByDeckId = new Map<number, DeckKey>();
  const keyByRef = new Map<string, DeckKey>();
  for (const row of snapshot.decks) {
    const ref = refByDeckId.get(row.id) ?? null;
    const key: DeckKey = ref ? `ref:${ref}` : `id:${row.id}`;
    decks.set(key, {
      key,
      id: row.id,
      clientRef: ref,
      name: row.name,
      discriminator: row.discriminator,
      createdOn: row.createdOn,
      modifiedAt: row.updatedAt ?? null,
      status: row.status,
      archetype: row.archetype,
      notes: row.notes,
      proxyAllowed: row.proxyAllowed,
      archivedAt: row.archivedAt,
      vdbDeckId: row.vdbDeckId ?? null,
      inventoryKey: inventories.keyOfId(row.inventoryId),
      lentCount: 0,
      borrowedCount: 0,
      pending: false,
    });
    keyByDeckId.set(row.id, key);
    if (ref) keyByRef.set(ref, key);
  }

  const deckCards = new Map<DeckKey, Map<string, LocalDeckCard>>();
  for (const row of snapshot.deckCards) {
    const key = keyByDeckId.get(row.deckId);
    if (!key) continue;
    const cards = deckCards.get(key) ?? new Map<string, LocalDeckCard>();
    cards.set(pairKey(row.cardId, row.languageCode, row.cardSetId), {
      cardId: row.cardId,
      languageCode: row.languageCode,
      cardSetId: row.cardSetId,
      quantity: row.quantity,
      proxyQuantity: row.proxyQuantity,
      cardName: row.cardName ?? cardsById.get(row.cardId)?.name ?? null,
      pending: false,
    });
    deckCards.set(key, cards);
  }

  const resolveDeck = (ref: { deck_id?: number | null; client_ref?: string | null }) => {
    if (ref.deck_id != null) return keyByDeckId.get(ref.deck_id);
    if (ref.client_ref != null) {
      const direct = keyByRef.get(ref.client_ref);
      if (direct) return direct;
      const id = deckIdByRef.get(ref.client_ref);
      return id === undefined ? undefined : keyByDeckId.get(id);
    }
    return undefined;
  };

  // Pratique de jeu : sa projection a son propre module, mais résout les decks avec les mêmes tables.
  const play = createPlayProjector(
    {
      players: snapshot.players ?? [],
      venues: snapshot.venues ?? [],
      tournaments: snapshot.tournaments ?? [],
      games: snapshot.games ?? [],
      refs: snapshot.refs,
    },
    {
      keyOfId: (id) => keyByDeckId.get(id),
      resolve: (ref) => resolveDeck(ref),
    },
  );

  /**
   * Lot 14b, C20 et C21 : une carte empruntée qui entre dans une ligne de deck
   * (`change` > 0) prend la place de proxies, une qui en sort (`change` < 0) les
   * remet, avec `proxy_allowed` rendu d'office (D21). `quantity` ne change pas. Sans
   * la ligne (retirée plus tôt dans la file), le serveur ne touche à rien. Le deck
   * est marqué en attente, comme le serveur touche `updated_at`.
   *
   * Limite (Lot 17) : à l'entrée, le serveur retire l'autorisation de proxy d'un
   * deck que l'emprunt rend « Complet » ; le statut étant calculé par le serveur et
   * pas recalculé ici, l'appareil garde l'autorisation et le statut « En préparation »
   * jusqu'à la synchronisation.
   */
  const borrowIntoDeck = (deckKey: DeckKey, pair: string, change: number, pending: boolean) => {
    const deck = decks.get(deckKey);
    const line = deckCards.get(deckKey)?.get(pair);
    if (!deck || !line) return;
    const proxyQuantity = Math.min(Math.max(line.proxyQuantity - change, 0), line.quantity);
    deckCards.get(deckKey)?.set(pair, { ...line, proxyQuantity, pending: line.pending || pending });
    decks.set(deckKey, {
      ...deck,
      proxyAllowed: change < 0 ? true : deck.proxyAllowed,
      pending: deck.pending || pending,
    });
  };

  // Prêts (Lot 14b) : lisent les joueurs, les rangements et les decks déjà posés ci-dessus.
  const loanProjector = createLoanProjector(snapshot.loans ?? [], snapshot.refs, {
    cards: cardsById,
    inventories,
    decks: {
      keyOfId: (id) => keyByDeckId.get(id),
      resolve: (ref) => {
        const key = resolveDeck(ref);
        return key !== undefined && decks.has(key) ? key : undefined;
      },
      find: (ref) => resolveDeck(ref),
      borrow: (deckKey, pair, change, pending) => borrowIntoDeck(deckKey, pair, change, pending),
    },
    players: { keyOfId: (id) => play.playerKeyOfId(id), lookup: (ref) => play.lookupPlayer(ref) },
  });
  // Une ligne de deck qui baisse sous ses exemplaires prêtés en passe le surplus sur le rangement du deck (D14).
  const deckFloor = (deleted?: DeckKey): DeckFloor => ({
    handles: (deckKey) => deckKey === deleted || decks.has(deckKey),
    realOf: (deckKey, pair) => {
      const line = deckCards.get(deckKey)?.get(pair);
      return line ? Math.max(0, line.quantity - line.proxyQuantity) : 0;
    },
    inventoryOf: (deckKey) => decks.get(deckKey)?.inventoryKey ?? inventories.unsortedKey,
  });
  const stockAndLoans: StockMover = {
    moveAll(from, to, pending) {
      stock.moveAll(from, to, pending);
      loanProjector.moveInventory(from, to);
    },
  };

  // Un gestionnaire par type d'opération de la collection. `pending` :
  // l'opération est encore dans la file (le serveur ne l'a pas confirmée) ;
  // sinon elle est tranchée, seul le miroir n'est pas à jour.
  type Op<T extends VtesOperation["type"]> = Extract<VtesOperation, { type: T }>;

  const applyDeckCreate = (operation: Op<"deck.create">, pending: boolean) => {
    const key: DeckKey = `ref:${operation.client_ref}`;
    // Le miroir a déjà ce deck (rafraîchi après le verdict, avant l'effacement
    // de l'opération tranchée) : il fait foi, on ne le réécrit pas.
    if (decks.has(key)) return;
    const data = operation.data;
    // Une création tranchée a sa correspondance : l'identifiant serveur est connu.
    const id = deckIdByRef.get(operation.client_ref) ?? null;
    decks.set(key, {
      key,
      id,
      clientRef: operation.client_ref,
      name: data.name,
      discriminator: null,
      createdOn: data.created_on ?? null,
      modifiedAt: operation.recorded_at,
      // Lot 17 (P11) : le statut est calculé par le serveur. Un deck créé hors
      // ligne est en préparation jusqu'au rafraîchissement ; un `status` porté par
      // une opération d'avant la v2.3 est ignoré.
      status: "draft",
      archetype: data.archetype ?? null,
      notes: data.notes ?? null,
      proxyAllowed: data.proxy_allowed ?? false,
      archivedAt: null,
      vdbDeckId: data.vdb_deck_id ?? null,
      inventoryKey: inventories.unsortedKey,
      lentCount: 0,
      borrowedCount: 0,
      pending,
    });
    keyByRef.set(operation.client_ref, key);
    if (id !== null) keyByDeckId.set(id, key);
    deckCards.set(key, new Map());
  };

  /** Le deck visé, s'il est connu du miroir ou créé plus tôt dans la file. */
  const targetDeck = (ref: { deck_id?: number | null; client_ref?: string | null }) => {
    const key = resolveDeck(ref);
    const deck = key && decks.get(key);
    return key && deck ? { key, deck } : null;
  };

  const archivedAtAfter = (deck: LocalDeck, operation: Op<"deck.update">) => {
    const archived = operation.data.archived;
    if (archived === undefined) return deck.archivedAt;
    return archived ? (deck.archivedAt ?? operation.recorded_at) : null;
  };

  const applyDeckUpdate = (operation: Op<"deck.update">, pending: boolean) => {
    const target = targetDeck(operation.deck);
    if (!target) return;
    const { key, deck } = target;
    const data = operation.data;
    decks.set(key, {
      ...deck,
      name: data.name ?? deck.name,
      createdOn: data.created_on !== undefined ? data.created_on : deck.createdOn,
      modifiedAt: laterIso(deck.modifiedAt, operation.recorded_at),
      // Lot 17 (P11) : `data.status` d'une ancienne opération en file est ignoré,
      // l'appareil garde le dernier statut connu du serveur.
      status: deck.status,
      archetype: data.archetype !== undefined ? data.archetype : deck.archetype,
      notes: data.notes !== undefined ? data.notes : deck.notes,
      proxyAllowed: data.proxy_allowed ?? deck.proxyAllowed,
      archivedAt: archivedAtAfter(deck, operation),
      pending: deck.pending || pending,
    });
  };

  const applyDeckDelete = (operation: Op<"deck.delete">) => {
    const key = resolveDeck(operation.deck);
    if (!key) return;
    decks.delete(key);
    deckCards.delete(key);
    // Les exemplaires que le deck avait prêtés passent sur « Non rangé » (D14).
    loanProjector.releaseBeyondDeckLines(deckFloor(key));
  };

  const applyDeckCardUpsert = (operation: Op<"deck_card.upsert">, pending: boolean) => {
    const target = targetDeck(operation.deck);
    if (!target) return;
    const { key, deck } = target;
    const {
      card_id: cardId,
      language_code: languageCode,
      card_set_id: cardSetId,
      quantity,
      proxy_quantity,
      acquired_quantity: acquired,
    } = operation.data;
    const cards = deckCards.get(key) ?? new Map<string, LocalDeckCard>();
    const lineKey = pairKey(cardId, languageCode, cardSetId);
    cards.set(lineKey, {
      cardId,
      languageCode,
      cardSetId,
      quantity,
      proxyQuantity: proxy_quantity ?? 0,
      cardName: cardsById.get(cardId)?.name ?? cards.get(lineKey)?.cardName ?? null,
      pending,
    });
    deckCards.set(key, cards);
    decks.set(key, { ...deck, modifiedAt: laterIso(deck.modifiedAt, operation.recorded_at), pending: deck.pending || pending });
    // Lot 4b : l'acquisition entre en collection avec la ligne, dans le rangement du deck.
    if (acquired !== undefined && acquired > 0) {
      stock.acquire(operation.data, acquired, deck.inventoryKey, pending);
    }
  };

  const applyDeckCardDelete = (operation: Op<"deck_card.delete">, pending: boolean) => {
    const target = targetDeck(operation.deck);
    if (!target) return;
    const { key, deck } = target;
    deckCards.get(key)?.delete(pairKey(operation.card_id, operation.language_code, operation.card_set_id));
    decks.set(key, { ...deck, modifiedAt: laterIso(deck.modifiedAt, operation.recorded_at), pending: deck.pending || pending });
  };

  /**
   * Lot 18 : le delta du serveur, d'un bloc. La ligne d'origine baisse (retirée
   * si elle tombe à zéro), celle de la nouvelle impression est créée ou fusionnée,
   * possédés et proxies gardés séparés. Rien n'est écrit sur la collection : les
   * libres (`availableStock`) se recalculent sur les lignes. Une ligne qui ne tient
   * pas la part est laissée telle quelle, le serveur refuserait tout.
   */
  const applyDeckCardReprint = (operation: Op<"deck_card.reprint">, pending: boolean) => {
    const target = targetDeck(operation.deck);
    const cards = target && deckCards.get(target.key);
    if (!target || !cards) return;
    const { language_code: toLanguage, card_set_id: toSet } = operation.data;
    const proxies = operation.data.proxy_quantity ?? 0;
    const real = operation.data.real_quantity ?? 0;
    const fromKey = pairKey(operation.card_id, operation.language_code, operation.card_set_id);
    const toKey = pairKey(operation.card_id, toLanguage, toSet);
    const source = cards.get(fromKey);
    if (!source || fromKey === toKey || proxies + real === 0) return;
    if (proxies > source.proxyQuantity || real > source.quantity - source.proxyQuantity) return;
    const quantity = source.quantity - proxies - real;
    if (quantity > 0) cards.set(fromKey, { ...source, quantity, proxyQuantity: source.proxyQuantity - proxies, pending });
    else cards.delete(fromKey);
    const merged = cards.get(toKey);
    cards.set(toKey, {
      cardId: operation.card_id,
      languageCode: toLanguage,
      cardSetId: toSet,
      quantity: (merged?.quantity ?? 0) + proxies + real,
      proxyQuantity: (merged?.proxyQuantity ?? 0) + proxies,
      cardName: merged?.cardName ?? source.cardName,
      pending,
    });
    decks.set(target.key, {
      ...target.deck,
      modifiedAt: laterIso(target.deck.modifiedAt, operation.recorded_at),
      pending: target.deck.pending || pending,
    });
  };

  const tutorials = createTutorialProjector(snapshot.tutorialProgress ?? []);

  /** Une écriture de ligne de deck peut passer sous ses exemplaires prêtés (D14). */
  const applyDeckLine = (operation: VtesOperation, pending: boolean) => {
    switch (operation.type) {
      case "deck_card.upsert":
        applyDeckCardUpsert(operation, pending);
        break;
      case "deck_card.delete":
        applyDeckCardDelete(operation, pending);
        break;
      case "deck_card.reprint":
        applyDeckCardReprint(operation, pending);
        break;
    }
    loanProjector.releaseBeyondDeckLines(deckFloor());
  };

  const apply = (operation: VtesOperation, pending: boolean) => {
    if (isUnprojectedOp(operation)) return;
    if (isTutorialOp(operation)) return tutorials.apply(operation, pending);
    if (isInventoryOp(operation)) return inventories.apply(operation, pending, stockAndLoans);
    if (isLoanOp(operation)) return loanProjector.apply(operation, pending);
    switch (operation.type) {
      case "stock.upsert":
        return stock.upsert(operation, pending);
      case "stock.delete":
        return stock.remove(operation);
      case "stock.transfer":
        return stock.transfer(operation, pending);
      case "scan.confirm":
        return stock.confirmScan(operation, pending);
      case "deck.create":
        return applyDeckCreate(operation, pending);
      case "deck.update":
        return applyDeckUpdate(operation, pending);
      case "deck.delete":
        return applyDeckDelete(operation);
      case "deck_card.upsert":
      case "deck_card.delete":
      case "deck_card.reprint":
        return applyDeckLine(operation, pending);
      case "player.create":
      case "player.update":
      case "player.delete":
      case "venue.create":
      case "venue.update":
      case "venue.delete":
      case "tournament.create":
      case "tournament.update":
      case "tournament.delete":
      case "game.create":
      case "game.update":
      case "game.delete":
        return play.apply(operation, pending);
      default:
        assertNever(operation, "Operation type not projected");
    }
  };

  // --- Tranchées d'abord (plus anciennes), puis la file, chacune dans son ordre ---
  for (const operation of settled) apply(operation, false);
  for (const operation of operations) apply(operation, true);

  // Ce que le miroir des prêts et celui des decks ne disent pas du même instant
  // se rejoint ici : aucune ligne de deck ne garde moins que ce qu'elle a prêté.
  loanProjector.releaseBeyondDeckLines(deckFloor());
  markLoans(decks, deckCards, loanProjector);

  const entries = stock.entries();
  const localDecks = [...decks.values()];
  // Un rangement que seules des entrées ou des decks désignent (supprimé ailleurs,
  // miroir pas encore lu) garde ses exemplaires dans le total plutôt que de les perdre.
  for (const entry of entries) inventories.ensure(entry.inventoryKey);
  for (const deck of localDecks) inventories.ensure(deck.inventoryKey);
  const counts = inventoryCounts(entries, localDecks);

  return {
    stock: entries,
    inventories: inventories.finish((key) => counts.get(key) ?? NO_COUNTS),
    unsortedKey: inventories.unsortedKey,
    decks: localDecks,
    ...play.finish(),
    loans: loanProjector.finish(),
    deckCards: new Map(
      [...deckCards].map(([key, cards]) => [key, [...cards.values()]] as const),
    ),
    tutorials: tutorials.finish(),
  };
}

/**
 * Écrit sur les lignes de deck et sur les decks ce que les prêts en disent (Lot 14b) :
 * exemplaires prêtés depuis la ligne (`lentQuantity`, `lentCount`) et exemplaires empruntés
 * qui la servent (`borrowedQuantity`, `borrowedCount`). Sans prêt ni emprunt, rien n'est écrit.
 */
function markLoans(
  decks: Map<DeckKey, LocalDeck>,
  deckCards: Map<DeckKey, Map<string, LocalDeckCard>>,
  loans: Pick<ReturnType<typeof createLoanProjector>, "lentByDeckLine" | "borrowedByDeckLine">,
): void {
  const lent = loans.lentByDeckLine();
  const borrowed = loans.borrowedByDeckLine();
  const perDeck = (sums: Map<string, number>) => {
    const totals = new Map<DeckKey, number>();
    for (const [lineKey, count] of sums) {
      const deckKey = lineKey.slice(0, lineKey.indexOf("|")) as DeckKey;
      totals.set(deckKey, (totals.get(deckKey) ?? 0) + count);
    }
    return totals;
  };
  const lentCountOf = perDeck(lent);
  const borrowedCountOf = perDeck(borrowed);
  for (const [deckKey, cards] of deckCards) {
    for (const [pair, line] of cards) {
      const lentCount = lent.get(deckLineKey(deckKey, pair));
      const borrowedCount = borrowed.get(deckLineKey(deckKey, pair));
      if (lentCount === undefined && borrowedCount === undefined) continue;
      cards.set(pair, {
        ...line,
        ...(lentCount !== undefined ? { lentQuantity: lentCount } : {}),
        ...(borrowedCount !== undefined ? { borrowedQuantity: borrowedCount } : {}),
      });
    }
  }
  for (const [deckKey, deck] of decks) {
    const lentCount = lentCountOf.get(deckKey);
    const borrowedCount = borrowedCountOf.get(deckKey);
    if (lentCount === undefined && borrowedCount === undefined) continue;
    decks.set(deckKey, { ...deck, lentCount: lentCount ?? 0, borrowedCount: borrowedCount ?? 0 });
  }
}

const NO_COUNTS: InventoryCounts = { entryCount: 0, copyCount: 0, deckCount: 0 };

/**
 * Compteurs de chaque rangement, calculés sur la projection (file comprise) :
 * ceux du serveur ne suivent pas ce qui est encore en file. Les exemplaires
 * comptés sont les possédés, decks compris, comme `copy_count` du serveur.
 */
function inventoryCounts(
  entries: readonly LocalStockEntry[],
  decks: readonly LocalDeck[],
): Map<InventoryKey, InventoryCounts> {
  const counts = new Map<InventoryKey, InventoryCounts>();
  const of = (key: InventoryKey) => {
    const current = counts.get(key) ?? { ...NO_COUNTS };
    counts.set(key, current);
    return current;
  };
  for (const entry of entries) {
    const count = of(entry.inventoryKey);
    count.entryCount += 1;
    count.copyCount += entry.quantityOwned;
  }
  for (const deck of decks) of(deck.inventoryKey).deckCount += 1;
  return counts;
}

export { availableStock } from "./stockLines";
export { findByKey };
export type {
  LocalGame,
  LocalGameMe,
  LocalPlayer,
  LocalResource,
  LocalTableLine,
  LocalTournament,
  LocalTournamentDeckVersion,
  LocalTournamentSummary,
  LocalVenue,
  PlayedVersion,
} from "./overlayPlay";
