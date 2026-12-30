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
  /** Horloge injectable, pour des tests déterministes. */
  now?: () => number;
  /**
   * La carte seule, remise à plat (`locate/cardImage.ts`) : lue d'abord. La
   * photo ne l'est ensuite que si la carte ou l'année manque.
   */
  card?: ImageInput;
  /**
   * De quoi reconnaître le symbole d'extension : la carte à plat en gris, telle
   * que la rend `cardImage`, et les modèles.
   */
  symbols?: { card: GrayImage; templates: SymbolTemplate[] };
}

/** Interprète des lignes déjà lues. Pure : c'est elle que les tests et le banc mesurent. */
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
    // Les textes de la carte trouvée d'abord ; sans eux, les mots courants.
    languageHint: (first ? languageOfCard(texts, first) : null) ?? guessLanguage(texts),
  };
}

type Interpreted = ReturnType<typeof interpretLines>;

/** La carte lue seule fait foi ; la photo entière comble ce qui lui manque. */
function complete(card: Interpreted, photo: Interpreted, options: ScanOptions): Interpreted {
  const found = card.candidates.length > 0 ? card : photo;
  const copyright = card.copyright ?? photo.copyright;
  const first = found.candidates[0];
  return { ...found, copyright, printings: first ? proposePrintings(first.card, copyright, options.printings) : [] };
}

/** Lit une photo avec le moteur fourni, puis l'interprète. */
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

/** Raccourci : construit l'index à partir du catalogue. */
export function createScanner(cards: ScanCard[], engine: OcrEngine, options: ScanOptions = {}) {
  const index = buildCardIndex(cards);
  return {
    index,
    scan: (image: ImageInput) => scanCard(image, engine, index, options),
  };
}
