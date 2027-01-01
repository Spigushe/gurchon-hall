import type { ReadResult } from "../../offline/vtes";
import type { ScanRequest, ScanResponse } from "./scanProtocol";
import type { AppScanCard } from "./scanCatalog";

/** The card reader seen from the page. */
export interface CardReader {
  read(photo: Blob): Promise<ReadResult>;
  close(): void;
}

type Unsent = ScanRequest extends infer R ? (R extends ScanRequest ? Omit<R, "id"> : never) : never;

const spawn = () => new Worker(new URL("./scan.worker.ts", import.meta.url), { type: "module" });

/**
 * Starts the worker and prepares the engine. Rejects if its files do not load: a first use
 * offline, most of the time.
 */
export async function openCardReader(cards: AppScanCard[], createWorker: () => Worker = spawn): Promise<CardReader> {
  const worker = createWorker();
  const waiting = new Map<number, { resolve: (value: ReadResult | null) => void; reject: (error: Error) => void }>();
  let next = 0;
  const failAll = () => {
    for (const { reject } of waiting.values()) reject(new Error("The reader stopped."));
    waiting.clear();
  };
  worker.addEventListener("message", ({ data }: MessageEvent<ScanResponse>) => {
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.ok) call?.resolve(data.value);
    else call?.reject(new Error("Reading failed."));
  });
  worker.addEventListener("error", failAll);
  const ask = (request: Unsent) =>
    new Promise<ReadResult | null>((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ ...request, id });
    });
  const close = () => {
    worker.terminate();
    failAll();
  };
  try {
    await ask({ type: "init", cards, base: new URL(__OCR_BASE__, window.location.origin).href });
  } catch (error) {
    close();
    throw error;
  }
  return {
    read: async (photo) => (await ask({ type: "read", photo })) ?? { reading: null },
    close,
  };
}
