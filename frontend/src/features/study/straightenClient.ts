import type { Straightened } from "./straightenPhoto";

const TIMEOUT_MS = 30_000;

const spawn = () => new Worker(new URL("./straighten.worker.ts", import.meta.url), { type: "module" });

/** Straightens a photo in a worker of its own. Never rejects: at worst the photo leaves as taken. */
export function straighten(photo: Blob, createWorker: () => Worker = spawn): Promise<Straightened> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    const finish = (result: Straightened) => {
      window.clearTimeout(timer);
      worker?.terminate();
      resolve(result);
    };
    const timer = window.setTimeout(() => finish({ status: "failed" }), TIMEOUT_MS);
    try {
      worker = createWorker();
      worker.addEventListener("message", ({ data }: MessageEvent<Straightened>) => finish(data));
      worker.addEventListener("error", () => finish({ status: "failed" }));
      worker.postMessage(photo);
    } catch {
      finish({ status: "failed" });
    }
  });
}
