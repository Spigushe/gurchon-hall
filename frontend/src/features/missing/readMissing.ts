import { useCallback } from "react";
import { useLiveQuery } from "../../offline/react";
import { readProjection, useVtesOffline, type VtesOfflineDb } from "../../offline/vtes";
import type { MissingInput } from "./missingCards";

/**
 * Ce que le calcul des manques lit (Lot 17, P1) : la projection hors ligne
 * (instantané du serveur plus file en attente, donc une saisie encore en file
 * compte) et le miroir du catalogue, pour les impressions de chaque carte
 * (`cardSetIds`) et l'abréviation de chaque extension. Aucun appel réseau.
 */
export async function readMissingInput(db: VtesOfflineDb): Promise<MissingInput> {
  const [projection, cards, cardSets] = await Promise.all([
    readProjection(db),
    db.cards.toArray(),
    db.cardSets.toArray(),
  ]);
  return {
    decks: projection.decks,
    deckCards: projection.deckCards,
    stock: projection.stock,
    inventories: projection.inventories,
    unsortedKey: projection.unsortedKey,
    cards: new Map(cards.map((card) => [card.id, card])),
    cardSets,
  };
}

/** Lecture vivante des manques : se remet à jour quand la base ou la file change. `undefined` tant que non lue. */
export function useMissingInput(): MissingInput | undefined {
  const { db } = useVtesOffline();
  const querier = useCallback(() => readMissingInput(db), [db]);
  return useLiveQuery(querier);
}
