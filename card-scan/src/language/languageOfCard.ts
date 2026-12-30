import { wordsOf } from "../text/words.ts";
import type { CardCandidate } from "../types.ts";

/** Mots lus qu'un texte doit partager pour désigner sa langue. */
const MIN_SHARED = 3;
/** Avance, en mots, de la langue retenue sur la suivante. */
const MIN_LEAD = 2;

/**
 * La langue d'une carte reconnue : celle de ses textes qui partage le plus de
 * mots avec la lecture. La comparaison est lâche, un errata n'y change rien.
 * Sans texte qui se détache, le titre traduit qui a fait trouver la carte le dit ;
 * un titre anglais ne dit rien, une carte traduite l'imprime aussi.
 */
export function languageOfCard(lines: string[], candidate: CardCandidate): string | null {
  const read = wordsOf(lines.join(" "));
  const [best, next] = Object.entries(candidate.card.texts ?? {})
    .map(([language, text]) => ({ language, shared: [...wordsOf(text)].filter((word) => read.has(word)).length }))
    .sort((a, b) => b.shared - a.shared);
  if (best && best.shared >= MIN_SHARED && best.shared - (next?.shared ?? 0) >= MIN_LEAD) return best.language;
  return candidate.matchedLanguage === "en" ? null : candidate.matchedLanguage;
}
