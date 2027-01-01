import { createWorker, OEM, PSM } from "tesseract.js";
import type { OcrEngine } from "gurchon-card-scan";

/**
 * Tesseract.js, with all its files served by the application (`base`, see `ocrAssets.ts` at the
 * root of the front end): no call to its CDN. The service worker keeps these files at the first
 * reading, hence `cacheMethod: "none"`, which avoids a second copy in IndexedDB.
 */
export async function createOcrEngine(base: string): Promise<OcrEngine> {
  const worker = await createWorker(["eng", "fra"], OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    workerBlobURL: false,
    corePath: base,
    langPath: base,
    cacheMethod: "none",
  });
  return {
    async recognize(image, { line = false } = {}) {
      await worker.setParameters({ tessedit_pageseg_mode: line ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK });
      const { data } = await worker.recognize(new Blob([image as Uint8Array<ArrayBuffer>]));
      return data.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "")
        .map((text) => ({ text, confidence: null }));
    },
    async terminate() {
      await worker.terminate();
    },
  };
}
