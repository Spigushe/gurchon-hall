import { useCallback } from "react";
import { useLiveQuery } from "../../../offline/react";
import { readProjection, useVtesOffline, type VtesOfflineDb } from "../../../offline/vtes";
import type { DeckKey, InventoryKey } from "../../../offline/vtes/types";

/**
 * Ce que la checklist lit en plus des lignes du deck (Lot 17, P6) : les
 * exemplaires libres de la collection qui couvrent des proxies (invite
 * « Prendre au stock »), et la disponibilité en impression à la demande.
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

export interface ChecklistSource {
  decks: readonly SourceDeck[];
  deckCards: ReadonlyMap<DeckKey, readonly SourceDeckLine[]>;
  stock: readonly SourceStockEntry[];
  unsortedKey: InventoryKey;
  cardSets: readonly SourceCardSet[];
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

/**
 * Pour chaque carte que le deck joue en proxy : combien d'exemplaires libres
 * dorment ailleurs dans la collection, plafonnés au nombre de proxies (impressions
 * et langues confondues, comme « Prendre au stock »). Un exemplaire que le stock
 * compte mais qu'un deck réserve n'est pas libre ; le plancher à zéro se prend
 * entrée par entrée. Rien pour un deck archivé.
 */
export function freeCover(source: ChecklistSource, deckKey: DeckKey): Map<number, number> {
  const deck = source.decks.find((candidate) => candidate.key === deckKey);
  const cover = new Map<number, number>();
  if (!deck || deck.archivedAt !== null) return cover;
  const wanted = proxiesByCard(source.deckCards.get(deckKey) ?? []);
  const reserved = reservedByEntry(source);
  const free = new Map<number, number>();
  for (const entry of source.stock) {
    if (!wanted.has(entry.cardId)) continue;
    const count = Math.max(0, entry.quantityOwned - (reserved.get(entryKey(entry.inventoryKey, entry)) ?? 0));
    if (count > 0) free.set(entry.cardId, (free.get(entry.cardId) ?? 0) + count);
  }
  for (const [cardId, proxies] of wanted) {
    const count = Math.min(proxies, free.get(cardId) ?? 0);
    if (count > 0) cover.set(cardId, count);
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
    decks: projection.decks,
    deckCards: projection.deckCards,
    stock: projection.stock,
    unsortedKey: projection.unsortedKey,
    cardSets,
  };
}

/** Lecture vivante : se remet à jour quand la base ou la file change. `undefined` tant que non lue. */
export function useChecklistSource(): ChecklistSource | undefined {
  const { db } = useVtesOffline();
  const querier = useCallback(() => readChecklistSource(db), [db]);
  return useLiveQuery(querier);
}
