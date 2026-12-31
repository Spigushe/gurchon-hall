import type { CardCandidate } from "../types.ts";
import { findCardCandidates } from "./cardMatcher.ts";
import type { CardIndex, MatchOptions } from "./cardMatcher.ts";
import { findByText } from "./textMatcher.ts";

/** Mots partagés en dessous desquels un texte ne propose rien. */
const MIN_SHARED = 3;
/** Part du titre face au texte. Le texte mène : long et simple, il se lit mieux. */
const TITLE_WEIGHT = 0.5;
/** Ressemblance d'un titre à partir de laquelle il compte. */
const TITLE_FLOOR = 0.6;
/**
 * Cartes retenues sur le texte avant de regarder le titre. Des cartes partagent
 * le même texte (les « Hunting Ground ») : à trois, la bonne pouvait manquer, et
 * son titre seul ne suffisait plus à la faire passer devant.
 */
const TEXT_POOL = 30;

/**
 * Les cartes proposées d'après le texte, confirmé par le titre quand il se lit.
 * Sans texte reconnu, ou sans texte au catalogue, le titre seul classe.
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
