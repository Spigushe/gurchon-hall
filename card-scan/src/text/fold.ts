/**
 * Repli d'un texte pour la comparaison : minuscules, sans accents, la
 * ponctuation remplacée par des espaces, les espaces resserrés.
 *
 * Même intention que `fold_text` côté back, sans en être la jumelle : ici on
 * compare des lectures d'OCR, pas des tris.
 */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
