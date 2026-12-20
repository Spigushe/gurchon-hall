import { useCallback } from "react";
import { useLiveQuery } from "../react/useLiveQuery";
import { todayUtc } from "./cardLegality";
import { useVtesOffline } from "./context";
import type { VtesOfflineDb } from "./db";
import { deckLegality, type DeckLegalityCatalogEntry, type DeckLegalityResult } from "./deckLegality";
import { readProjection } from "./reads";
import type { DeckKey } from "./types";

/**
 * Légalité des decks lue dans le miroir local (Lot 15, D2, D4, D6), pour
 * l'accueil : aucun appel serveur, même verdict en ligne et hors ligne.
 *
 * ```ts
 * readDeckLegalities(db: VtesOfflineDb, on: string): Promise<Map<DeckKey, DeckLegalityResult>>
 * useDeckLegalities(on?: string): Map<DeckKey, DeckLegalityResult> | undefined
 * useDeckLegality(key: DeckKey, on?: string): DeckLegalityResult | undefined
 * ```
 *
 * - `on` : date d'évaluation `YYYY-MM-DD`, la date UTC du jour (`todayUtc()`)
 *   par défaut, comme le serveur ;
 * - la carte rend **chaque deck de la projection** (archivés compris, supprimés
 *   exclus), sous sa clé (`id:<n>` ou `ref:<uuid>`), un deck sans ligne
 *   compris (illégal : crypte et bibliothèque vides) ;
 * - lignes et decks viennent de la projection (instantané du serveur plus file
 *   en attente) : une saisie hors ligne change le verdict tout de suite ;
 * - cartes et dates viennent des magasins `cards` et `cardDetails`, lus pour
 *   les seules cartes des decks. Une carte absente de l'un ou de l'autre rend
 *   le deck `{ available: false }` (« indisponible »), jamais légal par défaut ;
 * - `undefined` tant que la première lecture n'a pas abouti ; ensuite la
 *   valeur se remet à jour quand la base ou la file change (`liveQuery`).
 *   `useDeckLegality` rend aussi `undefined` pour une clé inconnue.
 *
 * Le verdict lui-même est `deckLegality` (`deckLegality.ts`), jumelle de la
 * règle du serveur sur une table de cas commune. Le statut « Complet » ou « En
 * préparation » reste celui que rend le serveur (Lot 17) ; la page d'un deck
 * garde le verdict de `GET /decks/{id}/legalite`.
 */

async function readCatalogEntries(
  db: VtesOfflineDb,
  cardIds: number[],
): Promise<Map<number, DeckLegalityCatalogEntry>> {
  const [cards, details] = await db.transaction("r", db.cards, db.cardDetails, () =>
    Promise.all([db.cards.bulkGet(cardIds), db.cardDetails.bulkGet(cardIds)]),
  );
  const catalog = new Map<number, DeckLegalityCatalogEntry>();
  cards.forEach((card, index) => {
    if (card) catalog.set(card.id, { card, details: details[index] ?? null });
  });
  return catalog;
}

export async function readDeckLegalities(db: VtesOfflineDb, on: string): Promise<Map<DeckKey, DeckLegalityResult>> {
  const { decks, deckCards } = await readProjection(db);
  const cardIds = new Set<number>();
  for (const lines of deckCards.values()) for (const line of lines) cardIds.add(line.cardId);
  const catalog = await readCatalogEntries(db, [...cardIds]);
  return new Map(decks.map((deck) => [deck.key, deckLegality(deckCards.get(deck.key) ?? [], catalog, on)]));
}

export function useDeckLegalities(on?: string): Map<DeckKey, DeckLegalityResult> | undefined {
  const { db } = useVtesOffline();
  const day = on ?? todayUtc();
  const querier = useCallback(() => readDeckLegalities(db, day), [db, day]);
  return useLiveQuery(querier);
}

export function useDeckLegality(key: DeckKey, on?: string): DeckLegalityResult | undefined {
  return useDeckLegalities(on)?.get(key);
}
