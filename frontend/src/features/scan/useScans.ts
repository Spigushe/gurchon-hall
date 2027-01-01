import { createContext, useCallback, useContext, useMemo } from "react";
import { useLiveQuery } from "../../offline/react";
import { listScans, scansDbOf, useVtesOffline, type CardRow, type ScanRow, type ScansDb } from "../../offline/vtes";
import type { QueueState } from "./scanQueue";

export function useScansDb(): ScansDb {
  const { db } = useVtesOffline();
  return useMemo(() => scansDbOf(db.name), [db]);
}

/** The scans to review, the oldest first; `undefined` before the first read. */
export function useScans(): ScanRow[] | undefined {
  const { db } = useVtesOffline();
  const scans = useScansDb();
  return useLiveQuery(useCallback(() => listScans(db, scans), [db, scans]));
}

/** The cards proposed by the reading, in its order, from the catalogue mirror. */
export function useScanCards(scan: ScanRow): CardRow[] | undefined {
  const { db } = useVtesOffline();
  const key = scan.reading?.cardIds.join(",") ?? "";
  const query = useCallback(async () => {
    const rows = await db.cards.bulkGet(key === "" ? [] : key.split(",").map(Number));
    return rows.filter((row) => row !== undefined);
  }, [db, key]);
  return useLiveQuery(query);
}

/** The state of the reading, held by `ScansProvider` above every screen. */
export interface ScanQueueView {
  state: QueueState;
  retry: () => void;
}

export const ScanQueueContext = createContext<ScanQueueView>({ state: "idle", retry: () => {} });

export const useScanQueue = () => useContext(ScanQueueContext);
