import { wordsOf } from "../text/words.ts";
import type { CardCandidate } from "../types.ts";

/** Words read that a text must share to designate its language. */
const MIN_SHARED = 3;
/** Lead, in words, of the chosen language over the next one. */
const MIN_LEAD = 2;

/**
 * The language of a recognised card: that of its texts which shares the most words with the
 * reading. The comparison is loose, so errata change nothing. If no text stands out, the translated
 * title that led to the card tells it; an English title says nothing, since a translated card
 * prints it too.
 */
export function languageOfCard(lines: string[], candidate: CardCandidate): string | null {
  const read = wordsOf(lines.join(" "));
  const [best, next] = Object.entries(candidate.card.texts ?? {})
    .map(([language, text]) => ({ language, shared: [...wordsOf(text)].filter((word) => read.has(word)).length }))
    .sort((a, b) => b.shared - a.shared);
  if (best && best.shared >= MIN_SHARED && best.shared - (next?.shared ?? 0) >= MIN_LEAD) return best.language;
  return candidate.matchedLanguage === "en" ? null : candidate.matchedLanguage;
}
