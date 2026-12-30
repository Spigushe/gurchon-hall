// Banc de mesure : passe chaque photo du jeu d'étude dans le scan et compte.
//
//   node bench/run.ts --corpus <dossier> [--catalog scan-catalog.json]
//                     [--languages eng,fra] [--out reports/<date>.json]
//                     [--baseline <rapport.json>] [--photo-only]
//
// Le dossier du jeu d'étude contient les photos et un `labels.json` (format
// dans le README). Avec --baseline, le banc échoue si un taux baisse.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import jpeg from "jpeg-js";
import { createTesseractEngine } from "../src/engines/tesseract.ts";
import { cardImage, photoImage, toBmp } from "../src/locate/cardImage.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import { scanCard } from "../src/scan.ts";
import type { ScanCard } from "../src/types.ts";
import { computeMetrics, metricsByCapture, metricsByZoom, outcomeOf, regressions } from "./metrics.ts";
import type { BenchMetrics, CorpusLabel, SampleOutcome } from "./metrics.ts";

const { values } = parseArgs({
  options: {
    corpus: { type: "string" },
    catalog: { type: "string", default: "scan-catalog.json" },
    languages: { type: "string", default: "eng,fra" },
    out: { type: "string" },
    baseline: { type: "string" },
    // Lit la photo seule, sans localiser la carte : pour comparer.
    "photo-only": { type: "boolean", default: false },
  },
});

if (!values.corpus) {
  console.error("Indiquer le jeu d'étude : --corpus <dossier>");
  process.exit(2);
}

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, "utf8")) as T;

const catalog = await readJson<ScanCard[]>(values.catalog);
const labels = await readJson<CorpusLabel[]>(join(values.corpus, "labels.json"));
const index = buildCardIndex(catalog);
const engine = await createTesseractEngine({ languages: values.languages.split(",") });

/** La carte découpée et la photo réduite ; dans la PWA, le navigateur décodera. */
function imagesOf(photo: Buffer): { card: Uint8Array | undefined; reduced: Uint8Array } {
  const { width, height, data } = jpeg.decode(photo, { useTArray: true, maxMemoryUsageInMB: 1024 });
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
  }
  const image = { width, height, data: gray };
  const card = cardImage(image);
  return { card: card ? toBmp(card) : undefined, reduced: toBmp(photoImage(image)) };
}

const outcomes: SampleOutcome[] = [];
try {
  for (const label of labels) {
    const image = await readFile(join(values.corpus, label.file));
    const { card, reduced } = values["photo-only"] ? { card: undefined, reduced: image } : imagesOf(image);
    const result = await scanCard(reduced, engine, index, card ? { card } : {});
    const outcome = outcomeOf(label, result);
    outcomes.push({ ...outcome, lines: result.lines.map((line) => line.text) });
    const found = outcome.cardRank === null ? "absente" : `rang ${outcome.cardRank}`;
    console.log(`${label.file} : carte ${found}, lecture ${outcome.ocrMs} ms, rapprochement ${outcome.matchMs} ms`);
  }
} finally {
  await engine.terminate();
}

const metrics = computeMetrics(outcomes);
console.table(metrics);
const byCapture = metricsByCapture(outcomes);
console.table(byCapture);
const byZoom = metricsByZoom(outcomes);
console.table(byZoom);

const out = values.out ?? join("reports", `${new Date().toISOString().slice(0, 10)}.json`);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ languages: values.languages, metrics, byCapture, byZoom, outcomes }, null, 2));
console.log(`Rapport écrit dans ${out}`);

if (values.baseline) {
  const baseline = await readJson<{ metrics: BenchMetrics }>(values.baseline);
  const lower = regressions(metrics, baseline.metrics);
  if (lower.length > 0) {
    console.error(`En baisse par rapport à ${values.baseline} :\n  ${lower.join("\n  ")}`);
    process.exit(1);
  }
}
