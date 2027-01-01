import { useCallback } from "react";
import { useLiveQuery } from "../../../offline/react";
import { INVENTORY_KIND_ORDER, readProjection, useVtesOffline, type VtesOfflineDb } from "../../../offline/vtes";
import type { DeckKey, InventoryKey } from "../../../offline/vtes/types";

/**
 * Ce que la checklist lit en plus des lignes du deck (Lot 17, P6) : les
 * exemplaires libres de la collection qui couvrent des proxies (invite
 * « Prendre dans la collection »), et la disponibilité en impression à la demande.
 * Fonctions pures sur la projection hors ligne (instantané du serveur plus
 * file en attente, donc une saisie encore en file compte) et sur le miroir des
 * extensions ; ni route, ni contrat. Aucun appel réseau.
 */

export interface SourceDeck {
  key: DeckKey;
  archivedAt: string | null;
  /** Rangement où le deck puise ; « Non rangé » s'il est absent. */
  inventoryKey?: InventoryKey | null;
}

export interface SourceDeckLine {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
  proxyQuantity: number;
}

export interface SourceStockEntry {
  inventoryKey: InventoryKey;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantityOwned: number;
}

export interface SourceCardSet {
  id: number;
  abbrev: string;
}

export interface SourceInventory {
  key: InventoryKey;
  name: string;
  kind: keyof typeof INVENTORY_KIND_ORDER;
}

/**
 * Une ligne de prêt non rendue, prise dans un rangement (Lot 14b, C5, D13) : elle n'est plus
 * libre, comme ce que réserve un deck. Une ligne prêtée depuis un deck, ou un emprunt, n'a pas de rangement.
 */
export interface SourceLoanLine {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  inventoryKey: InventoryKey | null;
  outstanding: number;
}

export interface ChecklistSource {
  inventories: readonly SourceInventory[];
  decks: readonly SourceDeck[];
  deckCards: ReadonlyMap<DeckKey, readonly SourceDeckLine[]>;
  stock: readonly SourceStockEntry[];
  unsortedKey: InventoryKey;
  cardSets: readonly SourceCardSet[];
  /** Lignes de prêt (Lot 14b) ; omises, aucun prêt ne retient d'exemplaire. */
  loanLines?: readonly SourceLoanLine[];
}

/** L'abréviation de l'extension « Print on Demand » de krcg : la seule façon de la reconnaître (jamais son identifiant). */
export const POD_ABBREVIATION = "POD";

const entryKey = (inventory: InventoryKey, line: { cardId: number; languageCode: string; cardSetId: number }) =>
  `${inventory}|${line.cardId}|${line.languageCode}|${line.cardSetId}`;

/** Exemplaires réels que tous les decks vivants réservent, par entrée (rangement × carte × langue × extension). */
function reservedByEntry(source: ChecklistSource): Map<string, number> {
  const reserved = new Map<string, number>();
  for (const deck of source.decks) {
    const inventory = deck.inventoryKey ?? source.unsortedKey;
    for (const line of source.deckCards.get(deck.key) ?? []) {
      const real = line.quantity - line.proxyQuantity;
      if (real > 0) reserved.set(entryKey(inventory, line), (reserved.get(entryKey(inventory, line)) ?? 0) + real);
    }
  }
  // D13 : un exemplaire prêté depuis un rangement n'y est plus libre.
  for (const line of source.loanLines ?? []) {
    if (line.inventoryKey === null || line.outstanding <= 0) continue;
    reserved.set(entryKey(line.inventoryKey, line), (reserved.get(entryKey(line.inventoryKey, line)) ?? 0) + line.outstanding);
  }
  return reserved;
}

/** Proxies du deck par carte. */
function proxiesByCard(lines: readonly SourceDeckLine[]): Map<number, number> {
  const proxies = new Map<number, number>();
  for (const line of lines) {
    if (line.proxyQuantity > 0) proxies.set(line.cardId, (proxies.get(line.cardId) ?? 0) + line.proxyQuantity);
  }
  return proxies;
}

/** Exemplaires libres d'une carte pris dans un rangement pour couvrir des proxies. */
export interface FreeShare {
  inventoryKey: InventoryKey;
  name: string;
  count: number;
}

/** Ordre des rangements, celui de la collection : « Non rangé », puis par genre, puis par nom. */
function compareInventories(a: SourceInventory, b: SourceInventory): number {
  return INVENTORY_KIND_ORDER[a.kind] - INVENTORY_KIND_ORDER[b.kind] || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/** Libres par carte puis par rangement, plancher à zéro pris entrée par entrée. */
function freeByInventory(source: ChecklistSource, wanted: ReadonlyMap<number, number>): Map<number, Map<InventoryKey, number>> {
  const reserved = reservedByEntry(source);
  const free = new Map<number, Map<InventoryKey, number>>();
  for (const entry of source.stock) {
    if (!wanted.has(entry.cardId)) continue;
    const count = Math.max(0, entry.quantityOwned - (reserved.get(entryKey(entry.inventoryKey, entry)) ?? 0));
    if (count <= 0) continue;
    const inventories = free.get(entry.cardId) ?? new Map<InventoryKey, number>();
    inventories.set(entry.inventoryKey, (inventories.get(entry.inventoryKey) ?? 0) + count);
    free.set(entry.cardId, inventories);
  }
  return free;
}

/** Répartit `limit` exemplaires sur les rangements, dans l'ordre de la collection : un libre ne sert qu'une fois. */
function shareOut(free: ReadonlyMap<InventoryKey, number>, limit: number, ordered: readonly SourceInventory[]): FreeShare[] {
  const shares: FreeShare[] = [];
  let left = limit;
  for (const inventory of ordered) {
    const available = free.get(inventory.key) ?? 0;
    const count = Math.min(available, left);
    if (count <= 0) continue;
    shares.push({ inventoryKey: inventory.key, name: inventory.name, count });
    left -= count;
  }
  return shares;
}

/**
 * Pour chaque carte que le deck joue en proxy : où dorment les exemplaires libres
 * qui peuvent la remplacer, rangement par rangement (ordre de la collection),
 * plafonnés au nombre de proxies au total (impressions et langues confondues,
 * comme « Prendre dans la collection »). Un exemplaire que le stock compte mais qu'un deck
 * réserve n'est pas libre. Rien pour un deck archivé.
 */
export function freeCoverByInventory(source: ChecklistSource, deckKey: DeckKey): Map<number, FreeShare[]> {
  const deck = source.decks.find((candidate) => candidate.key === deckKey);
  const cover = new Map<number, FreeShare[]>();
  if (!deck || deck.archivedAt !== null) return cover;
  const wanted = proxiesByCard(source.deckCards.get(deckKey) ?? []);
  const ordered = [...source.inventories].sort(compareInventories);
  for (const [cardId, free] of freeByInventory(source, wanted)) {
    const shares = shareOut(free, wanted.get(cardId) ?? 0, ordered);
    if (shares.length > 0) cover.set(cardId, shares);
  }
  return cover;
}

/** Pour chaque carte jouée en proxy : combien de libres la couvrent, au plus autant que de proxies. */
export function freeCover(source: ChecklistSource, deckKey: DeckKey): Map<number, number> {
  const cover = new Map<number, number>();
  for (const [cardId, shares] of freeCoverByInventory(source, deckKey)) {
    cover.set(cardId, shares.reduce((sum, share) => sum + share.count, 0));
  }
  return cover;
}

/** Extensions POD du miroir, par abréviation ; `null` sans extension POD (statut inconnu, aucune mention). */
export function podSetIds(cardSets: readonly SourceCardSet[]): ReadonlySet<number> | null {
  const ids = cardSets.filter((set) => set.abbrev === POD_ABBREVIATION).map((set) => set.id);
  return ids.length === 0 ? null : new Set(ids);
}

export async function readChecklistSource(db: VtesOfflineDb): Promise<ChecklistSource> {
  const [projection, cardSets] = await Promise.all([readProjection(db), db.cardSets.toArray()]);
  return {
    inventories: projection.inventories.map((inventory) => ({ key: inventory.key, name: inventory.name, kind: inventory.kind })),
    decks: projection.decks,
    deckCards: projection.deckCards,
    stock: projection.stock,
    unsortedKey: projection.unsortedKey,
    cardSets,
    loanLines: projection.loans.flatMap((loan) => loan.lines),
  };
}

/** Lecture vivante : se remet à jour quand la base ou la file change. `undefined` tant que non lue. */
export function useChecklistSource(): ChecklistSource | undefined {
  const { db } = useVtesOffline();
  const querier = useCallback(() => readChecklistSource(db), [db]);
  return useLiveQuery(querier);
}
