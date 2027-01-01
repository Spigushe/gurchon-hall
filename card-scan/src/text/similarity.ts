/** Levenshtein edit distance, over two rows of the matrix. */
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

/** Similarity from 0 to 1: 1 minus the distance divided by the longest string. */
export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}

/**
 * Bounded Levenshtein distance: returns the exact distance if it is at most `max`, otherwise `max +
 * 1` as soon as a row of the matrix exceeds the bound. Same result as `levenshtein` within the
 * bound, far less computing above it.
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
    // The minimum of a row never goes down again: past the bound, it is over.
    if (rowMin > max) return max + 1;
    previous = current;
  }
  const distance = previous[b.length] ?? 0;
  return distance > max ? max + 1 : distance;
}

/**
 * Similarity if it reaches `minScore`, otherwise -1. Same value as `similarity` when it passes the
 * threshold: the prefilter changes no result, it only avoids computations that cannot succeed.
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
