import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * The files that read a card (Lot 22), served by the application under
 * `assets/ocr/<hash>/`: the Tesseract.js worker, its core (one variant per processor, a device
 * loads only one), its English and French models, the translated card texts and the set symbols.
 *
 * The hash changes with their content, so the service worker can keep them without ever checking
 * them again. They stay out of the precache: about ten megabytes, for scan users only.
 */
const require = createRequire(import.meta.url);
const inPackage = (name: string, file: string) => path.join(path.dirname(require.resolve(`${name}/package.json`)), file);
const inCardScan = (file: string) => path.join(import.meta.dirname, "../card-scan/data", file);

const FILES: Record<string, string> = {
  "worker.min.js": inPackage("tesseract.js", "dist/worker.min.js"),
  "tesseract-core-lstm.wasm.js": inPackage("tesseract.js-core", "tesseract-core-lstm.wasm.js"),
  "tesseract-core-simd-lstm.wasm.js": inPackage("tesseract.js-core", "tesseract-core-simd-lstm.wasm.js"),
  "tesseract-core-relaxedsimd-lstm.wasm.js": inPackage("tesseract.js-core", "tesseract-core-relaxedsimd-lstm.wasm.js"),
  "eng.traineddata.gz": inPackage("@tesseract.js-data/eng", "4.0.0_best_int/eng.traineddata.gz"),
  "fra.traineddata.gz": inPackage("@tesseract.js-data/fra", "4.0.0_best_int/fra.traineddata.gz"),
  "translated-texts.json": inCardScan("translated-texts.json"),
  "symbols.json": inCardScan("symbols.json"),
};

const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".json": "application/json",
  ".gz": "application/octet-stream",
};

/** Folder of these files in `dist/`, without the hash. */
export const OCR_DIR = "assets/ocr";

/** What one device loads: the worker, one core, two models, the texts and the symbols. */
export const OCR_FILES_PER_DEVICE = 6;

export function ocrAssets(): Plugin {
  const contents = Object.entries(FILES).map(([name, file]) => [name, readFileSync(file)] as const);
  const hash = createHash("sha256");
  for (const [name, body] of contents) hash.update(name).update(body);
  const base = `${OCR_DIR}/${hash.digest("hex").slice(0, 12)}`;
  return {
    name: "gurchon-ocr-assets",
    config: () => ({ define: { __OCR_BASE__: JSON.stringify(`/${base}`) } }),
    generateBundle() {
      for (const [name, source] of contents) this.emitFile({ type: "asset", fileName: `${base}/${name}`, source });
    },
    // `npm run dev` does not go through the bundle.
    configureServer(server) {
      const served = new Map(contents.map(([name, body]) => [`/${base}/${name}`, body]));
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        const body = served.get(url);
        if (!body) return next();
        res.setHeader("Content-Type", TYPES[path.extname(url)]);
        res.end(body);
      });
    },
  };
}
