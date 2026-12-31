import { foldText } from "../text/fold.ts";
import { similarity, similarityAtLeast } from "../text/similarity.ts";
import { buildTextIndex } from "./textMatcher.ts";
import type { TextIndex } from "./textMatcher.ts";
import type { CardCandidate, ScanCard } from "../types.ts";

/** A searchable name: a card's English name or one of its translations. */
interface IndexEntry {
  card: ScanCard;
  name: string;
  folded: string;
  words: number;
  language: string;
}

export interface CardIndex {
  entries: IndexEntry[];
  /** The card texts, when the catalogue has them. */
  texts: TextIndex;
}

export interface MatchOptions {
  /** Number of cards returned. */
  limit?: number;
  /** Minimum similarity for a card to be proposed. */
  minScore?: number;
}

const DEFAULT_LIMIT = 3;
const DEFAULT_MIN_SCORE = 0.6;
/** A shorter line, once folded, is not a title. */
const MIN_LINE_LENGTH = 3;

function entry(card: ScanCard, name: string, language: string): IndexEntry {
  const folded = foldText(name);
  return { card, name, folded, words: folded.split(" ").length, language };
}

/** Prepares the search: one English name per card, plus each distinct translation. */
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
  return { entries, texts: buildTextIndex(cards) };
}

/**
 * Score of a line read against a name. OCR often sticks debris after the title (“Conditioning A
 * LEAT ES”): the start of the line, cut to the number of words of the name, is compared too, and
 * the better of the two is kept.
 */
export function lineScore(foldedLine: string, target: IndexEntry): number {
  const whole = similarity(foldedLine, target.folded);
  const head = foldedLine.split(" ").slice(0, target.words).join(" ");
  return Math.max(whole, similarity(head, target.folded));
}

/** A line read, folded, with its starts cut by number of words, computed once. */
interface PreparedLine {
  raw: string;
  folded: string;
  words: string[];
  heads: Map<number, string>;
}

function prepareLine(raw: string): PreparedLine {
  const folded = foldText(raw);
  return { raw, folded, words: folded.split(" "), heads: new Map() };
}

function headOf(line: PreparedLine, words: number): string {
  let head = line.heads.get(words);
  if (head === undefined) {
    head = line.words.slice(0, words).join(" ");
    line.heads.set(words, head);
  }
  return head;
}

/**
 * Same score as `lineScore` when it reaches `minScore`, -1 otherwise. This is the prefilter of the
 * matching: the edit distance is at least the difference in length, so a name too short or too long
 * is ruled out without computing, and the computation stops as soon as the bound is exceeded.
 * Lossless: any card `lineScore` would have kept is still kept, with the same score.
 */
function lineScoreAtLeast(line: PreparedLine, target: IndexEntry, minScore: number): number {
  const whole = similarityAtLeast(line.folded, target.folded, minScore);
  if (whole === 1) return 1;
  const head = headOf(line, target.words);
  const headScore = head === line.folded ? whole : similarityAtLeast(head, target.folded, minScore);
  return Math.max(whole, headScore);
}

/** Matches the lines read against the catalogue and returns the best cards, once each. */
export function findCardCandidates(
  lines: string[],
  index: CardIndex,
  options: MatchOptions = {},
): CardCandidate[] {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;
  const best = new Map<number, CardCandidate>();

  for (const raw of lines) {
    const line = prepareLine(raw);
    if (line.folded.length < MIN_LINE_LENGTH) continue;
    for (const target of index.entries) {
      const score = lineScoreAtLeast(line, target, minScore);
      if (score < minScore) continue;
      const known = best.get(target.card.id);
      if (known && known.score >= score) continue;
      best.set(target.card.id, {
        card: target.card,
        score,
        matchedLine: raw,
        matchedName: target.name,
        matchedLanguage: target.language,
      });
    }
  }

  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name))
    .slice(0, limit);
}
