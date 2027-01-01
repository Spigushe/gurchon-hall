import { buildCardIndex } from "./match/cardMatcher.ts";
import type { CardIndex, MatchOptions } from "./match/cardMatcher.ts";
import { findCards } from "./match/findCards.ts";
import { guessLanguage } from "./language/guessLanguage.ts";
import { languageOfCard } from "./language/languageOfCard.ts";
import { parseCopyright } from "./printing/copyright.ts";
import { preferSymbol } from "./printing/preferSymbol.ts";
import { proposePrintings } from "./printing/proposePrintings.ts";
import { MARGIN } from "./locate/cardImage.ts";
import type { GrayImage } from "./locate/locateCard.ts";
import { matchSetSymbol } from "./symbols/setSymbol.ts";
import type { SymbolTemplate } from "./symbols/setSymbol.ts";
import type { ProposeOptions } from "./printing/proposePrintings.ts";
import type { ImageInput, OcrEngine, OcrLine, ScanCard, ScanResult } from "./types.ts";

export interface ScanOptions {
  match?: MatchOptions;
  printings?: ProposeOptions;
  /** Injectable clock, for deterministic tests. */
  now?: () => number;
  /**
   * The card alone, flattened (`locate/cardImage.ts`): read first. The photo is then read only if
   * the card or the year is missing.
   */
  card?: ImageInput;
  /**
   * The images of the title alone (`locate/titleBand.ts`), asked for only when no card stands out
   * after the other readings.
   */
  titles?: () => ImageInput[];
  /**
   * What is needed to recognise the set symbol: the flattened card in grey, as `cardImage` returns
   * it, and the templates.
   */
  symbols?: { card: GrayImage; templates: SymbolTemplate[] };
}

/** Below this score for the first card, the title is read again. Tuned on the study set. */
const STANDS_OUT = 0.5;

/** Interprets lines already read. Pure: this is what the tests and the bench measure. */
export function interpretLines(
  lines: OcrLine[],
  index: CardIndex,
  options: ScanOptions = {},
): Omit<ScanResult, "ocrMs" | "matchMs"> {
  const texts = lines.map((line) => line.text);
  const candidates = findCards(texts, index, options.match);
  const copyright = parseCopyright(texts);
  const first = candidates[0];
  return {
    lines,
    candidates,
    printings: first ? proposePrintings(first.card, copyright, options.printings) : [],
    copyright,
    // The texts of the card found first; without them, common words.
    languageHint: (first ? languageOfCard(texts, first) : null) ?? guessLanguage(texts),
  };
}

type Interpreted = ReturnType<typeof interpretLines>;

/** The card read alone is authoritative; the whole photo fills in what it lacks. */
function complete(card: Interpreted, photo: Interpreted, options: ScanOptions): Interpreted {
  const found = card.candidates.length > 0 ? card : photo;
  const copyright = card.copyright ?? photo.copyright;
  const first = found.candidates[0];
  return { ...found, copyright, printings: first ? proposePrintings(first.card, copyright, options.printings) : [] };
}

/** The same reading with the lines of the title, which may bring another card first. */
function withTitles(read: Interpreted, titles: OcrLine[], index: CardIndex, options: ScanOptions): Interpreted {
  const again = interpretLines([...read.lines, ...titles], index, options);
  // The copyright may come from the other reading, whose lines are not here.
  const copyright = again.copyright ?? read.copyright;
  const first = again.candidates[0];
  return { ...again, copyright, printings: first ? proposePrintings(first.card, copyright, options.printings) : [] };
}

/** Reads a photo with the engine provided, then interprets it. */
export async function scanCard(
  image: ImageInput,
  engine: OcrEngine,
  index: CardIndex,
  options: ScanOptions = {},
): Promise<ScanResult> {
  const now = options.now ?? (() => performance.now());
  let ocrMs = 0;
  let matchMs = 0;
  const read = async (input: ImageInput): Promise<Interpreted> => {
    const start = now();
    const lines = await engine.recognize(input);
    const done = now();
    const interpreted = interpretLines(lines, index, options);
    ocrMs += done - start;
    matchMs += now() - done;
    return interpreted;
  };
  let interpreted = await read(options.card ?? image);
  if (options.card && (interpreted.candidates.length === 0 || !interpreted.copyright)) {
    interpreted = complete(interpreted, await read(image), options);
  }
  if (options.titles && (interpreted.candidates[0]?.score ?? 0) < STANDS_OUT) {
    const start = now();
    const titles: OcrLine[] = [];
    for (const image of options.titles()) titles.push(...(await engine.recognize(image, { line: true })));
    const done = now();
    if (titles.length > 0) interpreted = withTitles(interpreted, titles, index, options);
    ocrMs += done - start;
    matchMs += now() - done;
  }
  const first = interpreted.candidates[0];
  if (options.symbols && first) {
    const start = now();
    const { card, templates } = options.symbols;
    const codes = interpreted.printings.map((proposal) => proposal.printing.setCode);
    const matches = matchSetSymbol(card, first.card.kind, codes, templates, MARGIN);
    interpreted = { ...interpreted, printings: preferSymbol(interpreted.printings, matches) };
    matchMs += now() - start;
  }
  return { ...interpreted, ocrMs, matchMs };
}

/** Shortcut: builds the index from the catalogue. */
export function createScanner(cards: ScanCard[], engine: OcrEngine, options: ScanOptions = {}) {
  const index = buildCardIndex(cards);
  return {
    index,
    scan: (image: ImageInput) => scanCard(image, engine, index, options),
  };
}
