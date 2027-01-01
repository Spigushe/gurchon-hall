import { foldText } from "./fold.ts";

/** Below this, a word says nothing (and OCR scatters them everywhere). */
const MIN_WORD = 3;

/** The distinct words of a text, folded. */
export function wordsOf(text: string): Set<string> {
  return new Set(foldText(text).split(" ").filter((word) => word.length >= MIN_WORD));
}
