import { createWorker, PSM } from "tesseract.js";
import type { ImageLike } from "tesseract.js";
import type { ImageInput, OcrEngine, OcrLine } from "../types.ts";

export interface TesseractEngineOptions {
  /**
   * Language models to load, in Tesseract's format (`eng`, `fra`…). `eng` is essential: a
   * translated card prints its English title under the translated one.
   */
  languages?: string[];
  /**
   * Where to find the models (`langPath` of Tesseract.js). In the PWA, a path served by the
   * application, cached on first use and kept out of the precache; when omitted, Tesseract.js
   * downloads them from its CDN.
   */
  langPath?: string;
}

function toImageLike(image: ImageInput): ImageLike {
  if (typeof image === "string" || image instanceof Blob) return image;
  // In Node, Tesseract.js expects a Buffer; in a browser, a Blob.
  return typeof Buffer === "undefined" ? new Blob([new Uint8Array(image)]) : Buffer.from(image);
}

/** Splits the text returned into non-empty lines. */
export function splitLines(text: string): OcrLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => ({ text: line, confidence: null }));
}

/**
 * Tesseract.js adapter. The worker is created once and serves a whole scanning session; `terminate`
 * releases it.
 */
export async function createTesseractEngine(options: TesseractEngineOptions = {}): Promise<OcrEngine> {
  const worker = await createWorker(
    options.languages ?? ["eng", "fra"],
    undefined,
    options.langPath ? { langPath: options.langPath } : {},
  );
  return {
    async recognize(image, { line = false } = {}) {
      // A block is the default of Tesseract.js, and what the bench measures.
      await worker.setParameters({ tessedit_pageseg_mode: line ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK });
      const { data } = await worker.recognize(toImageLike(image));
      return splitLines(data.text);
    },
    async terminate() {
      await worker.terminate();
    },
  };
}
