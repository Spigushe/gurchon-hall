import type { ScanResult } from "../src/types.ts";

/**
 * How the photo was taken: automatic shutter, aiming screen button, the phone's camera app or the
 * gallery.
 */
export const CAPTURES = ["auto", "shutter", "camera", "gallery"] as const;
export type Capture = (typeof CAPTURES)[number];

/** Where the photo comes from: taken for the study, or a scan given by a user. */
export const SOURCES = ["study", "user-submitted"] as const;
export type Source = (typeof SOURCES)[number];

/** What the user did with the reading proposed by their phone. */
export const VERDICTS = ["validated", "corrected"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** A photo of the study set and what should be found in it (`labels.json`). */
export interface CorpusLabel {
  file: string;
  /** VEKN identifier of the photographed card. */
  cardId: number;
  /** krcg code of the set, null if unknown. */
  setCode?: string | null;
  /** Language code (`en`, `fr`…), null if unknown. */
  language?: string | null;
  note?: string;
  /** Absent on photos taken before this mark existed. */
  capture?: Capture;
  /** Zoom of the shot; absent when unknown. */
  zoom?: number;
  /** Angle applied before sending, in degrees; absent on a photo sent as it was. */
  straightened?: number;
  /** Absent on the photos of the former collection tool: taken for the study. */
  source?: Source;
  /** Phone model and browser, when known. */
  device?: string;
  browser?: string;
  /** A user's scan: their verdict, what the device proposed and how long it took. */
  verdict?: Verdict;
  reading?: { cardId: number | null; setCode: string | null; language: string | null };
  readMs?: number;
}

export interface SampleOutcome {
  /** The lines read, to replay the interpretation without reading the photo again. */
  lines?: string[];
  file: string;
  cardId: number;
  /** Rank of the right card among the proposals (1 = first), null if absent. */
  cardRank: number | null;
  expectedSet: string | null;
  /** Rank of the right set among the proposed printings, null if absent or not measurable. */
  setRank: number | null;
  copyrightYear: number | null;
  expectedLanguage: string | null;
  languageHint: string | null;
  ocrMs: number;
  matchMs: number;
  capture?: Capture;
  zoom?: number;
  source?: Source;
  device?: string;
}

export interface BenchMetrics {
  samples: number;
  cardTop1: number;
  cardTop3: number;
  /** Measured on the photos whose set is known and whose card came first. */
  setSamples: number;
  setTop1: number;
  copyrightRead: number;
  languageSamples: number;
  languageCorrect: number;
  ocrMsMean: number;
  ocrMsMax: number;
  matchMsMean: number;
  matchMsMax: number;
}

function rankOf<T>(items: T[], predicate: (item: T) => boolean): number | null {
  const index = items.findIndex(predicate);
  return index < 0 ? null : index + 1;
}

/** Compares a scan result with its label. Pure. */
export function outcomeOf(label: CorpusLabel, result: ScanResult): SampleOutcome {
  const cardRank = rankOf(result.candidates, (candidate) => candidate.card.id === label.cardId);
  const expectedSet = label.setCode ?? null;
  const setRank =
    cardRank === 1 && expectedSet
      ? rankOf(result.printings, (proposal) => proposal.printing.setCode === expectedSet)
      : null;
  return {
    file: label.file,
    cardId: label.cardId,
    cardRank,
    expectedSet,
    setRank,
    copyrightYear: result.copyright?.year ?? null,
    expectedLanguage: label.language ?? null,
    languageHint: result.languageHint,
    ocrMs: Math.round(result.ocrMs),
    matchMs: Math.round(result.matchMs),
    ...(label.capture ? { capture: label.capture } : {}),
    ...(label.zoom ? { zoom: label.zoom } : {}),
    ...(label.source ? { source: label.source } : {}),
    ...(label.device ? { device: label.device } : {}),
  };
}

function rate(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 1000) / 1000;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

/** Aggregates the results into rates from 0 to 1. Pure. */
export function computeMetrics(outcomes: SampleOutcome[]): BenchMetrics {
  const total = outcomes.length;
  const setMeasured = outcomes.filter((o) => o.cardRank === 1 && o.expectedSet);
  const languageMeasured = outcomes.filter((o) => o.expectedLanguage);
  const times = outcomes.map((o) => o.ocrMs);
  const matchTimes = outcomes.map((o) => o.matchMs);
  return {
    samples: total,
    cardTop1: rate(outcomes.filter((o) => o.cardRank === 1).length, total),
    cardTop3: rate(outcomes.filter((o) => o.cardRank !== null && o.cardRank <= 3).length, total),
    setSamples: setMeasured.length,
    setTop1: rate(setMeasured.filter((o) => o.setRank === 1).length, setMeasured.length),
    copyrightRead: rate(outcomes.filter((o) => o.copyrightYear !== null).length, total),
    languageSamples: languageMeasured.length,
    languageCorrect: rate(
      languageMeasured.filter((o) => o.languageHint === o.expectedLanguage).length,
      languageMeasured.length,
    ),
    ocrMsMean: total === 0 ? 0 : Math.round(times.reduce((sum, t) => sum + t, 0) / total),
    ocrMsMax: total === 0 ? 0 : Math.max(...times),
    matchMsMean: mean(matchTimes),
    matchMsMax: total === 0 ? 0 : Math.max(...matchTimes),
  };
}

/** The same rates, split by capture mode; `unknown` without a mark. Pure. */
export function metricsByCapture(outcomes: SampleOutcome[]): Record<string, BenchMetrics> {
  const groups = [...CAPTURES, undefined].map(
    (capture) => [capture ?? "unknown", outcomes.filter((o) => o.capture === capture)] as const,
  );
  return Object.fromEntries(
    groups.filter(([, group]) => group.length > 0).map(([name, group]) => [name, computeMetrics(group)]),
  );
}

/** The same rates by zoom value (`2x`), `unknown` without a value. Pure. */
export function metricsByZoom(outcomes: SampleOutcome[]): Record<string, BenchMetrics> {
  const zooms = [...new Set(outcomes.map((o) => o.zoom))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  return Object.fromEntries(
    zooms.map((zoom) => [zoom ? `${zoom}x` : "unknown", computeMetrics(outcomes.filter((o) => o.zoom === zoom))]),
  );
}

/** The same rates by value of a field, `unknown` without a value. Pure. */
export function metricsBy(outcomes: SampleOutcome[], field: "source" | "device"): Record<string, BenchMetrics> {
  const values = [...new Set(outcomes.map((outcome) => outcome[field] ?? "unknown"))].sort();
  return Object.fromEntries(
    values.map((value) => [value, computeMetrics(outcomes.filter((outcome) => (outcome[field] ?? "unknown") === value))]),
  );
}

/**
 * A photo given stands for several: one correction in two and one validation in three join the
 * study. Without this weight, reading errors would count too much in the rates observed on phones.
 */
const WEIGHTS: Record<Verdict, number> = { corrected: 2, validated: 3 };

export interface DeviceReadings {
  samples: number;
  /** Share of the readings where the proposed card, language or set was the right one. */
  card: number;
  language: number;
  set: number;
  readMsMean: number;
  readMsMax: number;
}

/** What the users' phones read, compared with their answer. Pure. */
export function deviceReadings(labels: CorpusLabel[]): DeviceReadings {
  const given = labels.flatMap(({ verdict, reading, ...label }) => (verdict && reading ? [{ ...label, reading, verdict }] : []));
  const total = given.reduce((sum, { verdict }) => sum + WEIGHTS[verdict], 0);
  const share = (right: (label: (typeof given)[number]) => boolean): number =>
    rate(given.filter(right).reduce((sum, { verdict }) => sum + WEIGHTS[verdict], 0), total);
  const times = given.flatMap(({ readMs }) => (readMs === undefined ? [] : [readMs]));
  return {
    samples: given.length,
    card: share((label) => label.reading.cardId === label.cardId),
    language: share((label) => label.reading.language !== null && label.reading.language === label.language),
    set: share((label) => label.reading.setCode !== null && label.reading.setCode === label.setCode),
    readMsMean: mean(times),
    readMsMax: Math.max(0, ...times),
  };
}

/** The rates that must not drop from one trial to the next. */
const GUARDED: (keyof BenchMetrics)[] = ["cardTop1", "cardTop3", "setTop1", "copyrightRead", "languageCorrect"];

/** Lists the rates that dropped compared with a reference measurement. Pure. */
export function regressions(current: BenchMetrics, baseline: BenchMetrics): string[] {
  return GUARDED.filter((key) => current[key] < baseline[key]).map(
    (key) => `${key}: ${baseline[key]} → ${current[key]}`,
  );
}
