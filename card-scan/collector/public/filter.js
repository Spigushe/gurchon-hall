// Recherche dans la liste des photos. Pure.

const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Chaque mot cherché doit figurer dans le texte, sans égard aux accents ni à la casse. */
export function matches(text, query) {
  const folded = fold(text);
  return fold(query).split(/\s+/).every((word) => folded.includes(word));
}
