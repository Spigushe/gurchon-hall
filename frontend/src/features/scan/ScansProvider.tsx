import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useConnectivity } from "../../offline/react";
import { deleteExpiredScans, useVtesOffline, type ScanRow } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { deviceInfo } from "./deviceInfo";
import { scanCardsFrom } from "./scanCatalog";
import { openCardReader } from "./scanClient";
import { ScanQueue } from "./scanQueue";
import { ScanQueueContext, useScans, useScansDb } from "./useScans";

const HOUR_MS = 60 * 60 * 1000;
const RESEND_MS = HOUR_MS / 4;

const countOf = (scans: ScanRow[] | undefined, test: (scan: ScanRow) => boolean) => (scans ?? []).filter(test).length;

/** Deletes the scans past their time, when the application opens then every hour. */
function useExpiry(): void {
  const scans = useScansDb();
  useEffect(() => {
    // Database closed or refused by the browser: the next opening tries again.
    const clean = () => void deleteExpiredScans(scans).catch(() => {});
    clean();
    const timer = window.setInterval(clean, HOUR_MS);
    return () => window.clearInterval(timer);
  }, [scans]);
}

/** Sends what is read: at each new reading, when the network returns, and every quarter of an hour. */
function useSender(unsent: number): void {
  const runtime = useVtesOffline();
  const online = useConnectivity();
  const sending = useRef(false);
  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      await runtime.sendScans(await deviceInfo());
    } catch {
      // No network: the photos stay here until the next try.
    } finally {
      sending.current = false;
    }
  }, [runtime]);
  useEffect(() => {
    if (unsent === 0 || !online) return;
    void send();
    const timer = window.setInterval(() => void send(), RESEND_MS);
    return () => window.clearInterval(timer);
  }, [unsent, online, send]);
}

/**
 * Reads and sends the scanned photos behind every screen (Lot 22): a burst goes on being read
 * while the person does something else, offline too.
 */
export function ScansProvider({ children }: { children: ReactNode }) {
  const runtime = useVtesOffline();
  const db = useScansDb();
  const scans = useScans();
  const catalog = useCatalog();
  useExpiry();
  useSender(countOf(scans, (scan) => scan.status === "read" && scan.sentAt === null && !scan.refused));

  const queue = useMemo(
    () =>
      new ScanQueue(runtime.db, db, async () => {
        const [cards, sets] = await Promise.all([runtime.catalog.load(), runtime.db.cardSets.toArray()]);
        return openCardReader(scanCardsFrom(cards, new Map(sets.map((set) => [set.id, set]))));
      }),
    [db, runtime],
  );
  // Without a catalogue there is nothing to match: the photos wait.
  const ready = Boolean(catalog.count);
  useEffect(() => {
    if (!ready) return;
    const start = () => queue.start();
    const stop = () => queue.close();
    start();
    // Leaving the page stops the reading without blaming the photo.
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", start);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", start);
      stop();
    };
  }, [queue, ready]);

  const queued = countOf(scans, (scan) => scan.status === "queued");
  const online = useConnectivity();
  // `online`: an engine missing offline is tried again as soon as the network returns.
  useEffect(() => {
    if (queued > 0) void queue.wake();
  }, [queue, queued, online]);

  const state = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const view = useMemo(() => ({ state, retry: () => void queue.wake() }), [queue, state]);
  return <ScanQueueContext value={view}>{children}</ScanQueueContext>;
}
