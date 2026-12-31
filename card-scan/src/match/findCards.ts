import type { CardCandidate } from "../types.ts";
import { findCardCandidates } from "./cardMatcher.ts";
import type { CardIndex, MatchOptions } from "./cardMatcher.ts";
import { findByText } from "./textMatcher.ts";

/** Shared words below which a text proposes nothing. */
const MIN_SHARED = 3;
/** Weight of the title against the text. The text leads: long and simple, it reads better. */
const TITLE_WEIGHT = 0.5;
/** Similarity from which a title counts. */
const TITLE_FLOOR = 0.6;
/**
 * Cards kept on the text before looking at the title. Some cards share the same text (the “Hunting
 * Grounds”): with three, the right one could be missing, and its title alone was no longer enough
 * to bring it first.
 */
const TEXT_POOL = 30;

/**
 * The cards proposed from the text, confirmed by the title when it can be read. Without a
 * recognised text, or without texts in the catalogue, the title alone ranks them.
 */
export function findCards(lines: string[], index: CardIndex, options: MatchOptions = {}): CardCandidate[] {
  const limit = options.limit ?? 3;
  const found = new Map<number, CardCandidate>();
  for (const { card, score, shared } of findByText(lines, index.texts, Math.max(limit, TEXT_POOL))) {
    if (shared < MIN_SHARED) continue;
    found.set(card.id, { card, score, matchedLine: "", matchedName: card.name, matchedLanguage: "en" });
  }
  for (const title of findCardCandidates(lines, index, options)) {
    const bonus = (TITLE_WEIGHT * Math.max(0, title.score - TITLE_FLOOR)) / (1 - TITLE_FLOOR);
    found.set(title.card.id, { ...title, score: (found.get(title.card.id)?.score ?? 0) + bonus });
  }
  return [...found.values()]
    .map((candidate) => ({ ...candidate, score: candidate.score / (1 + TITLE_WEIGHT) }))
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name))
    .slice(0, limit);
}
