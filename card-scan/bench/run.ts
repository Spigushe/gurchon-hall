// Banc de mesure : passe chaque photo du jeu d'étude dans le scan et compte.
//
//   node bench/run.ts --corpus <dossier> [--catalog scan-catalog.json]
//                     [--languages eng,fra] [--out reports/<date>.json]
//                     [--baseline <rapport.json>]
//
// Le dossier du jeu d'étude contient les photos et un `labels.json` (format
// dans le README). Avec --baseline, le banc échoue si un taux baisse.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { createTesseractEngine } from "../src/engines/tesseract.ts";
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

const outcomes: SampleOutcome[] = [];
try {
  for (const label of labels) {
    const image = await readFile(join(values.corpus, label.file));
    const result = await scanCard(image, engine, index);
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
