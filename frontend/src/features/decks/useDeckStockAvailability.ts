import { useCallback, useMemo } from "react";
import { useLiveQuery } from "../../offline/react";
import { availableStock, readProjection, useVtesOffline, type DeckKey } from "../../offline/vtes";
import type { StockAvailability } from "./deckTablesModel";

/**
 * Exemplaires encore libres de chaque entrée de collection des cartes données
 * (P3 : le `+` d'une ligne de deck prend au stock identique, ou fait choisir
 * entre les autres langues et extensions). Libres = possédés moins ce que
 * tous les decks vivants allouent, ce deck compris : c'est ce qu'un `+` peut
 * encore prendre. Même comptabilité que le serveur (`availableStock`).
 *
 * Lot 14 : un deck ne puise que dans son rangement (A4), « Non rangé » pour tous
 * les decks du Lot 14. `deckKey` désigne le deck dont on lit le rangement ; sans
 * lui, c'est « Non rangé ». Une carte rangée ailleurs n'est pas proposée.
 */
export function useDeckStockAvailability(
  cardIds: readonly number[],
  deckKey?: DeckKey,
): Map<number, StockAvailability[]> | undefined {
  const { db } = useVtesOffline();
  const key = useMemo(
    () =>
      Array.from(new Set(cardIds))
        .sort((a, b) => a - b)
        .join(","),
    [cardIds],
  );
  const querier = useCallback(async () => {
    const byCard = new Map<number, StockAvailability[]>();
    if (key === "") return byCard;
    const ids = new Set(key.split(",").map(Number));
    const projection = await readProjection(db);
    const inventory = projection.decks.find((deck) => deck.key === deckKey)?.inventoryKey ?? projection.unsortedKey;
    for (const entry of projection.stock) {
      if (!ids.has(entry.cardId) || entry.inventoryKey !== inventory) continue;
      const list = byCard.get(entry.cardId) ?? [];
      list.push({
        languageCode: entry.languageCode,
        cardSetId: entry.cardSetId,
        available: availableStock(projection, entry, undefined, inventory),
      });
      byCard.set(entry.cardId, list);
    }
    return byCard;
  }, [db, key, deckKey]);
  return useLiveQuery(querier);
}
