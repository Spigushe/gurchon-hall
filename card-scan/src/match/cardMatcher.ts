import { foldText } from "../text/fold.ts";
import { similarity } from "../text/similarity.ts";
import type { CardCandidate, ScanCard } from "../types.ts";

/** Un nom cherchable : le nom anglais d'une carte ou l'une de ses traductions. */
interface IndexEntry {
  card: ScanCard;
  name: string;
  folded: string;
  words: number;
  language: string;
}

export interface CardIndex {
  entries: IndexEntry[];
}

export interface MatchOptions {
  /** Nombre de cartes rendues. */
  limit?: number;
  /** Similarité minimale pour qu'une carte soit proposée. */
  minScore?: number;
}

const DEFAULT_LIMIT = 3;
const DEFAULT_MIN_SCORE = 0.6;
/** Une ligne plus courte, repliée, n'est pas un titre. */
const MIN_LINE_LENGTH = 3;

function entry(card: ScanCard, name: string, language: string): IndexEntry {
  const folded = foldText(name);
  return { card, name, folded, words: folded.split(" ").length, language };
}

/** Prépare la recherche : un nom anglais par carte, plus chaque traduction distincte. */
export function buildCardIndex(cards: ScanCard[]): CardIndex {
  const entries: IndexEntry[] = [];
  for (const card of cards) {
    const english = entry(card, card.name, "en");
    entries.push(english);
    for (const [language, name] of Object.entries(card.translatedNames)) {
      const translated = entry(card, name, language);
      if (translated.folded !== english.folded) entries.push(translated);
    }
  }
  return { entries };
}

/**
 * Score d'une ligne lue contre un nom. L'OCR colle souvent des débris après le
 * titre (« Conditioning A LEAT ES ») : on compare aussi le début de la ligne,
 * coupé au nombre de mots du nom, et on garde le meilleur des deux.
 */
export function lineScore(foldedLine: string, target: IndexEntry): number {
  const whole = similarity(foldedLine, target.folded);
  const head = foldedLine.split(" ").slice(0, target.words).join(" ");
  return Math.max(whole, similarity(head, target.folded));
}

/** Rapproche les lignes lues du catalogue et rend les meilleures cartes, une fois chacune. */
export function findCardCandidates(
  lines: string[],
  index: CardIndex,
  options: MatchOptions = {},
): CardCandidate[] {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;
  const best = new Map<number, CardCandidate>();

  for (const line of lines) {
    const folded = foldText(line);
    if (folded.length < MIN_LINE_LENGTH) continue;
    for (const target of index.entries) {
      const score = lineScore(folded, target);
      if (score < minScore) continue;
      const known = best.get(target.card.id);
      if (known && known.score >= score) continue;
      best.set(target.card.id, {
        card: target.card,
        score,
        matchedLine: line,
        matchedName: target.name,
        matchedLanguage: target.language,
      });
    }
  }

  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name))
    .slice(0, limit);
}
