import { buildCardIndex, findCardCandidates } from "./match/cardMatcher.ts";
import type { CardIndex, MatchOptions } from "./match/cardMatcher.ts";
import { guessLanguage } from "./language/guessLanguage.ts";
import { parseCopyright } from "./printing/copyright.ts";
import { proposePrintings } from "./printing/proposePrintings.ts";
import type { ProposeOptions } from "./printing/proposePrintings.ts";
import type { ImageInput, OcrEngine, OcrLine, ScanCard, ScanResult } from "./types.ts";

export interface ScanOptions {
  match?: MatchOptions;
  printings?: ProposeOptions;
  /** Horloge injectable, pour des tests déterministes. */
  now?: () => number;
}

/** Interprète des lignes déjà lues. Pure : c'est elle que les tests et le banc mesurent. */
export function interpretLines(
  lines: OcrLine[],
  index: CardIndex,
  options: ScanOptions = {},
): Omit<ScanResult, "ocrMs" | "matchMs"> {
  const texts = lines.map((line) => line.text);
  const candidates = findCardCandidates(texts, index, options.match);
  const copyright = parseCopyright(texts);
  const first = candidates[0];
  return {
    lines,
    candidates,
    printings: first ? proposePrintings(first.card, copyright, options.printings) : [],
    copyright,
    languageHint: guessLanguage(texts),
  };
}

/** Lit une photo avec le moteur fourni, puis l'interprète. */
export async function scanCard(
  image: ImageInput,
  engine: OcrEngine,
  index: CardIndex,
  options: ScanOptions = {},
): Promise<ScanResult> {
  const now = options.now ?? (() => performance.now());
  const start = now();
  const lines = await engine.recognize(image);
  const read = now();
  const interpreted = interpretLines(lines, index, options);
  return { ...interpreted, ocrMs: read - start, matchMs: now() - read };
}

/** Raccourci : construit l'index à partir du catalogue. */
export function createScanner(cards: ScanCard[], engine: OcrEngine, options: ScanOptions = {}) {
  const index = buildCardIndex(cards);
  return {
    index,
    scan: (image: ImageInput) => scanCard(image, engine, index, options),
  };
}
