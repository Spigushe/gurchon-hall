// Measurement bench: runs each photo of the study set through the scan and counts.
//
//   node bench/run.ts --corpus <folder> [--catalog scan-catalog.json]
//                     [--languages eng,fra] [--out reports/<date>.json]
//                     [--baseline <report.json>] [--photo-only]
//                     [--symbols symbols.json] [--no-titles]
//
// The study set folder holds the photos and a `labels.json` (format in the README). With
// --baseline, the bench fails if a rate drops. With --symbols, the set symbol is recognised on
// the flattened card.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import jpeg from "jpeg-js";
import { createTesseractEngine } from "../src/engines/tesseract.ts";
import { cardImage, photoImage, toBmp } from "../src/locate/cardImage.ts";
import { titleBands } from "../src/locate/titleBand.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import type { GrayImage } from "../src/locate/locateCard.ts";
import { symbolTemplates } from "../src/symbols/templates.ts";
import type { SymbolCutout } from "../src/symbols/templates.ts";
import { scanCard } from "../src/scan.ts";
import type { ScanCard } from "../src/types.ts";
import { computeMetrics, deviceReadings, metricsBy, metricsByCapture, metricsByZoom, outcomeOf, regressions } from "./metrics.ts";
import type { BenchMetrics, CorpusLabel, SampleOutcome } from "./metrics.ts";

const { values } = parseArgs({
  options: {
    corpus: { type: "string" },
    catalog: { type: "string", default: "scan-catalog.json" },
    languages: { type: "string", default: "eng,fra" },
    out: { type: "string" },
    baseline: { type: "string" },
    // Reads the photo alone, without locating the card: for comparison.
    "photo-only": { type: "boolean", default: false },
    symbols: { type: "string" },
    // Without the second reading of the title: for comparison.
    "no-titles": { type: "boolean", default: false },
  },
});

if (!values.corpus) {
  console.error("Name the study set: --corpus <folder>");
  process.exit(2);
}

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, "utf8")) as T;

const catalog = await readJson<ScanCard[]>(values.catalog);
const labels = await readJson<CorpusLabel[]>(join(values.corpus, "labels.json"));
const index = buildCardIndex(catalog);
const templates = values.symbols ? symbolTemplates(await readJson<SymbolCutout[]>(values.symbols)) : undefined;
const engine = await createTesseractEngine({ languages: values.languages.split(",") });

/** The cut-out card and the reduced photo; in the PWA, the browser does the decoding. */
function imagesOf(photo: Buffer): { card: Uint8Array | undefined; flat: GrayImage | null; reduced: Uint8Array } {
  const { width, height, data } = jpeg.decode(photo, { useTArray: true, maxMemoryUsageInMB: 1024 });
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
  }
  const image = { width, height, data: gray };
  const card = cardImage(image);
  return { card: card ? toBmp(card) : undefined, flat: card, reduced: toBmp(photoImage(image)) };
}

const outcomes: SampleOutcome[] = [];
try {
  for (const label of labels) {
    const image = await readFile(join(values.corpus, label.file));
    const { card, flat, reduced } = values["photo-only"] ? { card: undefined, flat: null, reduced: image } : imagesOf(image);
    const result = await scanCard(reduced, engine, index, {
      ...(card ? { card } : {}),
      ...(flat && !values["no-titles"] ? { titles: () => titleBands(flat).map(toBmp) } : {}),
      ...(flat && templates ? { symbols: { card: flat, templates } } : {}),
    });
    const outcome = outcomeOf(label, result);
    outcomes.push({ ...outcome, lines: result.lines.map((line) => line.text) });
    const found = outcome.cardRank === null ? "missing" : `rank ${outcome.cardRank}`;
    console.log(`${label.file}: card ${found}, reading ${outcome.ocrMs} ms, matching ${outcome.matchMs} ms`);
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
const bySource = metricsBy(outcomes, "source");
console.table(bySource);
const byDevice = metricsBy(outcomes, "device");
console.table(byDevice);
const onDevice = deviceReadings(labels);
if (onDevice.samples > 0) console.table({ "on phones": onDevice });

const out = values.out ?? join("reports", `${new Date().toISOString().slice(0, 10)}.json`);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ languages: values.languages, metrics, byCapture, byZoom, bySource, byDevice, onDevice, outcomes }, null, 2));
console.log(`Report written to ${out}`);

if (values.baseline) {
  const baseline = await readJson<{ metrics: BenchMetrics }>(values.baseline);
  const lower = regressions(metrics, baseline.metrics);
  if (lower.length > 0) {
    console.error(`Lower than in ${values.baseline}:\n  ${lower.join("\n  ")}`);
    process.exit(1);
  }
}
