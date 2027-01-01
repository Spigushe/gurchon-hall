// Entry point of gurchon-card-scan. The Tesseract.js engine is imported separately
// (`gurchon-card-scan/tesseract`), so that the core can be tested without it.
export type * from "./types.ts";
export { foldText } from "./text/fold.ts";
export { boundedLevenshtein, levenshtein, similarity, similarityAtLeast } from "./text/similarity.ts";
export { buildCardIndex, findCardCandidates, lineScore } from "./match/cardMatcher.ts";
export type { CardIndex, MatchOptions } from "./match/cardMatcher.ts";
export { parseCopyright } from "./printing/copyright.ts";
export { proposePrintings } from "./printing/proposePrintings.ts";
export type { ProposeOptions } from "./printing/proposePrintings.ts";
export { guessLanguage } from "./language/guessLanguage.ts";
export { flatten, locateCard, rotateGray, straighten } from "./locate/locateCard.ts";
export type { CardBox, GrayImage } from "./locate/locateCard.ts";
export { cardImage, photoImage, shrink, toBmp } from "./locate/cardImage.ts";
export { titleBands } from "./locate/titleBand.ts";
export { fitCorners, homography } from "./locate/corners.ts";
export type { Corners, Point } from "./locate/corners.ts";
export { createScanner, interpretLines, scanCard } from "./scan.ts";
export type { ScanOptions } from "./scan.ts";
export { matchSetSymbol, symbolOf } from "./symbols/setSymbol.ts";
export type { SetSymbolMatch, SymbolTemplate } from "./symbols/setSymbol.ts";
export { symbolTemplates } from "./symbols/templates.ts";
export type { SymbolCutout } from "./symbols/templates.ts";
export { preferSymbol } from "./printing/preferSymbol.ts";
export {
  cardPrint,
  createBurstMemory,
  createShutterGate,
  guideRect,
  isSureCard,
  looksLikeCard,
  measure,
  sharpnessOf,
  sideCoverages,
  straightenAngle,
  toGray,
  turnedSize,
} from "./aim/detect.ts";
export type { AimSample, AimWaiting, CardPrint, Rect } from "./aim/detect.ts";
