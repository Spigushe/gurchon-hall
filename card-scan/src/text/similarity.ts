/** Distance d'édition de Levenshtein, sur deux lignes de la matrice. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** Similarité de 0 à 1 : 1 moins la distance rapportée à la plus longue chaîne. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}

/**
 * Distance de Levenshtein bornée : rend la distance exacte si elle vaut au plus
 * `max`, sinon `max + 1` dès qu'une ligne de la matrice dépasse la borne. Même
 * résultat que `levenshtein` sous la borne, beaucoup moins de calcul au-dessus.
 */
export function boundedLevenshtein(a: string, b: string, max: number): number {
  if (max < 0) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (a === b) return 0;
  if (a.length === 0 || b.length === 0) return Math.max(a.length, b.length);
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      const value = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution);
      current.push(value);
      if (value < rowMin) rowMin = value;
    }
    // Le minimum d'une ligne ne redescend jamais : au-delà de la borne, c'est fini.
    if (rowMin > max) return max + 1;
    previous = current;
  }
  const distance = previous[b.length] ?? 0;
  return distance > max ? max + 1 : distance;
}

/**
 * Similarité si elle atteint `minScore`, sinon -1. Même valeur que `similarity`
 * quand elle passe le seuil : le préfiltre ne change aucun résultat, il évite
 * seulement les calculs perdus d'avance.
 */
export function similarityAtLeast(a: string, b: string, minScore: number): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return minScore <= 1 ? 1 : -1;
  // sim = 1 - d / longest >= minScore  <=>  d <= (1 - minScore) * longest
  const maxDistance = Math.floor((1 - minScore) * longest + 1e-9);
  if (maxDistance < 0) return -1;
  const distance = boundedLevenshtein(a, b, maxDistance);
  if (distance > maxDistance) return -1;
  const score = 1 - distance / longest;
  return score >= minScore ? score : -1;
}
