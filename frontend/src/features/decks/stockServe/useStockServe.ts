import { useCallback, useMemo, useState } from "react";
import { useLiveQuery } from "../../../offline/react";
import {
  INVENTORY_KIND_ORDER,
  UNSORTED_INVENTORY_NAME,
  availableStock,
  readCardSets,
  readProjection,
  useVtesOffline,
  type VtesOfflineDb,
} from "../../../offline/vtes";
import { planStockServe } from "./stockServePlan";
import { takeAllUnsorted } from "./stockServeSources";
import type { StockChoices, StockNeed, StockServePlan, StockSnapshot, StockSource } from "./stockServeTypes";

/**
 * Lit les exemplaires libres des cartes données dans **tous** les rangements
 * (lot Import VDB : les trois formulaires proposent aussi les autres
 * rangements), sur le miroir local file comprise, comme `useDeckStockAvailability`
 * mais sans le filtre sur le rangement du deck. « Libres » = possédés dans le
 * rangement moins ce que les decks qui y puisent allouent (`availableStock`).
 * Hors ligne, rien d'autre n'est requis.
 */
export async function readStockSnapshot(db: VtesOfflineDb, cardIds: readonly number[]): Promise<StockSnapshot> {
  const ids = new Set(cardIds);
  const projection = await readProjection(db);
  const sets = await readCardSets(db);
  const inventories = new Map(projection.inventories.map((inventory) => [inventory.key, inventory]));
  const sources: StockSource[] = [];
  for (const entry of projection.stock) {
    if (!ids.has(entry.cardId)) continue;
    const available = availableStock(projection, entry, undefined, entry.inventoryKey);
    const inventory = inventories.get(entry.inventoryKey);
    if (available <= 0 || !inventory) continue;
    sources.push({
      cardId: entry.cardId,
      languageCode: entry.languageCode,
      cardSetId: entry.cardSetId,
      inventoryKey: entry.inventoryKey,
      inventoryName: inventory.name,
      inventoryRank: INVENTORY_KIND_ORDER[inventory.kind],
      available,
    });
  }
  const unsorted = inventories.get(projection.unsortedKey);
  return {
    unsorted: { key: projection.unsortedKey, name: unsorted?.name ?? UNSORTED_INVENTORY_NAME },
    sources: sources.sort((a, b) => a.inventoryRank - b.inventoryRank || (a.inventoryName < b.inventoryName ? -1 : 1)),
    releasedOn: new Map(sets.map((set) => [set.id, set.releaseDate])),
  };
}

/**
 * Exemplaires libres d'une carte, tous rangements confondus, sur le miroir
 * local (P10 : le bouton « Prendre au stock » du détail d'une carte n'apparaît
 * que s'il y a quelque chose à prendre). `undefined` tant que rien n'est lu.
 */
export function useFreeCopies(cardId: number): number | undefined {
  const { db } = useVtesOffline();
  const read = useCallback(
    async () => (await readStockSnapshot(db, [cardId])).sources.reduce((sum, source) => sum + source.available, 0),
    [db, cardId],
  );
  return useLiveQuery(read);
}

export interface StockServeState {
  /** `undefined` tant que la collection n'est pas lue. */
  snapshot: StockSnapshot | undefined;
  choices: StockChoices;
  setChoice: (key: string, count: number) => void;
  takeAll: () => void;
  clear: () => void;
  plan: StockServePlan | null;
  /**
   * Le plan sur la collection à cet instant (relue), pour « Appliquer ». Les
   * besoins et les proxies hors service sont ceux de l'écriture qui se prépare
   * (relue elle aussi) ; à défaut, ceux de l'écran.
   */
  planNow: (fresh?: { needs: readonly StockNeed[]; otherProxies: number }) => Promise<StockServePlan>;
}

/**
 * État du formulaire de service : les compteurs, la collection lue en direct et
 * le plan qui en découle. Rien n'est choisi d'avance (P2) ; « Appliquer »
 * recalcule le plan sur la collection relue (`planNow`).
 */
export function useStockServe(needs: readonly StockNeed[], otherProxies: number): StockServeState {
  const { db } = useVtesOffline();
  const [choices, setChoices] = useState<StockChoices>({});
  const cardKey = needs.map((need) => need.cardId).join(",");
  const read = useCallback(
    () => readStockSnapshot(db, cardKey === "" ? [] : cardKey.split(",").map(Number)),
    [db, cardKey],
  );
  const snapshot = useLiveQuery(read);

  const plan = useMemo(
    () => (snapshot ? planStockServe({ needs, snapshot, choices, otherProxies }) : null),
    [needs, snapshot, choices, otherProxies],
  );
  const planNow = useCallback(
    async (fresh: { needs: readonly StockNeed[]; otherProxies: number } = { needs, otherProxies }) => {
      const ids = fresh.needs.map((need) => need.cardId);
      return planStockServe({ ...fresh, snapshot: await readStockSnapshot(db, ids), choices });
    },
    [db, needs, otherProxies, choices],
  );
  const setChoice = useCallback(
    (key: string, count: number) => setChoices((current) => ({ ...current, [key]: Math.max(0, count) })),
    [],
  );
  const takeAll = useCallback(() => {
    if (snapshot) setChoices(takeAllUnsorted(needs, snapshot));
  }, [needs, snapshot]);
  const clear = useCallback(() => setChoices({}), []);

  return { snapshot, choices, setChoice, takeAll, clear, plan, planNow };
}
