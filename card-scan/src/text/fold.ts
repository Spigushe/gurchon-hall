/**
 * Folds a text for comparison: lower case, no accents, punctuation replaced by spaces, spaces
 * collapsed.
 *
 * Same intent as `fold_text` in the back end, without being its twin: this one compares OCR
 * readings, it does not sort.
 */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
