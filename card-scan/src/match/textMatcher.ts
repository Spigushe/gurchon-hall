import { wordsOf } from "../text/words.ts";
import type { ScanCard } from "../types.ts";

/** Une version d'un texte de carte : ses mots distincts et leur poids total. */
interface TextEntry {
  card: ScanCard;
  language: string;
  words: string[];
  weight: number;
}

export interface TextIndex {
  entries: TextEntry[];
  /** Les versions qui portent un mot. */
  byWord: Map<string, number[]>;
  /** Poids d'un mot : d'autant plus fort que peu de textes le portent. */
  weights: Map<string, number>;
}

export interface TextCandidate {
  card: ScanCard;
  language: string;
  /** De 0 à 1 : ce que la lecture et le texte ont en commun, mots rares d'abord. */
  score: number;
  /** Nombre de mots partagés. */
  shared: number;
}

/** Les mots de trois lettres se lisent trop souvent dans du bruit. */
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
 * Les cartes dont un texte ressemble à la lecture, la meilleure en tête, une
 * fois chacune. Le score balance la part du texte retrouvée et la part des mots
 * lus qu'il explique ; les mots inconnus du catalogue, bruit de lecture, ne
 * comptent pas.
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
