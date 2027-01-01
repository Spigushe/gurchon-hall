import { wordsOf } from "../text/words.ts";
import type { ScanCard } from "../types.ts";

/** One version of a card text: its distinct words and their total weight. */
interface TextEntry {
  card: ScanCard;
  language: string;
  words: string[];
  weight: number;
}

export interface TextIndex {
  entries: TextEntry[];
  /** The versions that contain a word. */
  byWord: Map<string, number[]>;
  /** Weight of a word: the fewer texts contain it, the higher. */
  weights: Map<string, number>;
}

export interface TextCandidate {
  card: ScanCard;
  language: string;
  /** From 0 to 1: what the reading and the text have in common, rare words first. */
  score: number;
  /** Number of shared words. */
  shared: number;
}

/** Three-letter words are too often read out of noise. */
const MIN_WORD = 4;

const useful = (text: string): string[] => [...wordsOf(text)].filter((word) => word.length >= MIN_WORD);

export function buildTextIndex(cards: ScanCard[]): TextIndex {
  const texts = cards.flatMap((card) =>
    Object.entries(card.texts ?? {}).map(([language, text]) => ({ card, language, words: useful(text) })),
  );
  const byWord = new Map<string, number[]>();
  texts.forEach(({ words }, position) => {
    for (const word of words) {
      const list = byWord.get(word);
      if (list) list.push(position);
      else byWord.set(word, [position]);
    }
  });
  const weights = new Map([...byWord].map(([word, list]) => [word, Math.log(1 + texts.length / list.length)]));
  const total = (words: string[]): number => words.reduce((sum, word) => sum + weights.get(word)!, 0);
  return { entries: texts.map((entry) => ({ ...entry, weight: total(entry.words) })), byWord, weights };
}

/**
 * The cards one of whose texts resembles the reading, best first, once each. The score balances the
 * share of the text found and the share of the words read that it explains; words unknown to the
 * catalogue, reading noise, do not count.
 */
export function findByText(lines: string[], index: TextIndex, limit = 3): TextCandidate[] {
  const read = useful(lines.join(" ")).filter((word) => index.weights.has(word));
  const readWeight = read.reduce((sum, word) => sum + index.weights.get(word)!, 0);
  const common = new Map<number, { weight: number; shared: number }>();
  for (const word of read) {
    for (const position of index.byWord.get(word)!) {
      const found = common.get(position) ?? { weight: 0, shared: 0 };
      found.weight += index.weights.get(word)!;
      found.shared += 1;
      common.set(position, found);
    }
  }
  const best = new Map<number, TextCandidate>();
  for (const [position, { weight, shared }] of common) {
    const { card, language, weight: textWeight } = index.entries[position]!;
    const score = (2 * weight) / (textWeight + readWeight);
    const known = best.get(card.id);
    if (!known || score > known.score) best.set(card.id, { card, language, score, shared });
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.card.id - b.card.id).slice(0, limit);
}
