import { foldText } from "./fold.ts";

/** En dessous, un mot ne dit rien (et l'OCR en sème partout). */
const MIN_WORD = 3;

/** Les mots distincts d'un texte, repliés. */
export function wordsOf(text: string): Set<string> {
  return new Set(foldText(text).split(" ").filter((word) => word.length >= MIN_WORD));
}
