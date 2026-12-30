import type { ScanResult } from "../src/types.ts";

/**
 * Comment la photo a été prise : déclenchement automatique, bouton de la visée,
 * appareil photo du téléphone ou galerie.
 */
export const CAPTURES = ["auto", "shutter", "camera", "gallery"] as const;
export type Capture = (typeof CAPTURES)[number];

/** Une photo du jeu d'étude et ce qu'on devrait y trouver (`labels.json`). */
export interface CorpusLabel {
  file: string;
  /** Identifiant VEKN de la carte photographiée. */
  cardId: number;
  /** Code krcg de l'extension, nul si on ne le connaît pas. */
  setCode?: string | null;
  /** Code de langue (`en`, `fr`…), nul si on ne le connaît pas. */
  language?: string | null;
  note?: string;
  /** Absent sur les photos d'avant la marque. */
  capture?: Capture;
  /** Zoom de la prise ; absent quand on l'ignore. */
  zoom?: number;
  /** Angle appliqué avant l'envoi, en degrés ; absent sur une photo envoyée telle quelle. */
  straightened?: number;
}

export interface SampleOutcome {
  /** Les lignes lues, pour rejouer l'interprétation sans relire la photo. */
  lines?: string[];
  file: string;
  cardId: number;
  /** Rang de la bonne carte parmi les propositions (1 = en tête), nul si absente. */
  cardRank: number | null;
  expectedSet: string | null;
  /** Rang de la bonne extension parmi les impressions proposées, nul si absente ou non mesurable. */
  setRank: number | null;
  copyrightYear: number | null;
  expectedLanguage: string | null;
  languageHint: string | null;
  ocrMs: number;
  matchMs: number;
  capture?: Capture;
  zoom?: number;
}

export interface BenchMetrics {
  samples: number;
  cardTop1: number;
  cardTop3: number;
  /** Mesurés sur les photos dont l'extension est connue et la carte trouvée en tête. */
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

/** Compare un résultat de scan à son étiquette. Pure. */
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
  };
}

function rate(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 1000) / 1000;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

/** Agrège les résultats en taux de 0 à 1. Pure. */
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

/** Les mêmes taux, séparés par mode de prise de vue ; `unknown` sans marque. Pure. */
export function metricsByCapture(outcomes: SampleOutcome[]): Record<string, BenchMetrics> {
  const groups = [...CAPTURES, undefined].map(
    (capture) => [capture ?? "unknown", outcomes.filter((o) => o.capture === capture)] as const,
  );
  return Object.fromEntries(
    groups.filter(([, group]) => group.length > 0).map(([name, group]) => [name, computeMetrics(group)]),
  );
}

/** Les mêmes taux par valeur de zoom (`2x`), `unknown` sans valeur. Pure. */
export function metricsByZoom(outcomes: SampleOutcome[]): Record<string, BenchMetrics> {
  const zooms = [...new Set(outcomes.map((o) => o.zoom))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  return Object.fromEntries(
    zooms.map((zoom) => [zoom ? `${zoom}x` : "unknown", computeMetrics(outcomes.filter((o) => o.zoom === zoom))]),
  );
}

/** Les taux qui ne doivent pas baisser d'un essai à l'autre. */
const GUARDED: (keyof BenchMetrics)[] = ["cardTop1", "cardTop3", "setTop1", "copyrightRead", "languageCorrect"];

/** Liste les taux en baisse par rapport à une mesure de référence. Pure. */
export function regressions(current: BenchMetrics, baseline: BenchMetrics): string[] {
  return GUARDED.filter((key) => current[key] < baseline[key]).map(
    (key) => `${key} : ${baseline[key]} → ${current[key]}`,
  );
}
