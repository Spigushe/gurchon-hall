import { describe, expect, it } from "vitest";
import { buildCardIndex, findCardCandidates, lineScore } from "../src/match/cardMatcher.ts";
import type { CardIndex } from "../src/match/cardMatcher.ts";
import { foldText } from "../src/text/fold.ts";
import { boundedLevenshtein, levenshtein, similarity, similarityAtLeast } from "../src/text/similarity.ts";
import type { CardCandidate } from "../src/types.ts";
import { ocrConditionnement, ocrFiorenza, sampleCatalog } from "./fixtures/sample.ts";

/** Générateur pseudo-aléatoire à graine fixe : les cas sont les mêmes à chaque lancement. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

/** Le rapprochement d'avant le préfiltre, recopié tel quel : la référence. */
function bruteForce(lines: string[], index: CardIndex, limit = 3, minScore = 0.6): CardCandidate[] {
  const best = new Map<number, CardCandidate>();
  for (const line of lines) {
    const folded = foldText(line);
    if (folded.length < 3) continue;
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

/** Déforme un texte comme le ferait une lecture ratée : lettres changées, perdues ou ajoutées, débris. */
function garble(text: string, next: () => number): string {
  const letters = "abcdefghijklmnopqrstuvwxyz éè©|";
  let out = "";
  for (const char of text) {
    const roll = next();
    if (roll < 0.06) continue;
    out += roll < 0.12 ? letters[Math.floor(next() * letters.length)] : char;
    if (next() < 0.04) out += letters[Math.floor(next() * letters.length)];
  }
  return next() < 0.3 ? `${out} ${garble("A LEAT ES", next)}` : out;
}

describe("boundedLevenshtein", () => {
  it("rend la distance exacte sous la borne, borne + 1 au-dessus", () => {
    const next = random(7);
    const word = () => Array.from({ length: Math.floor(next() * 12) }, () => "abcde"[Math.floor(next() * 5)]).join("");
    for (let i = 0; i < 2000; i++) {
      const a = word();
      const b = word();
      const max = Math.floor(next() * 8);
      const exact = levenshtein(a, b);
      expect(boundedLevenshtein(a, b, max)).toBe(exact <= max ? exact : max + 1);
    }
  });
});

describe("similarityAtLeast", () => {
  it("rend la similarité exacte quand elle passe le seuil, -1 sinon", () => {
    const next = random(11);
    const word = () => Array.from({ length: 1 + Math.floor(next() * 15) }, () => "abcd "[Math.floor(next() * 5)]).join("");
    for (let i = 0; i < 2000; i++) {
      const a = word();
      const b = word();
      const minScore = [0, 0.3, 0.6, 0.75, 0.9, 1][Math.floor(next() * 6)] ?? 0.6;
      const exact = similarity(a, b);
      expect(similarityAtLeast(a, b, minScore)).toBe(exact >= minScore ? exact : -1);
    }
  });
});

describe("préfiltre du rapprochement", () => {
  const index = buildCardIndex(sampleCatalog);
  const names = sampleCatalog.flatMap((card) => [card.name, ...Object.values(card.translatedNames)]);

  it("rend exactement les mêmes cartes que le calcul complet sur les lectures réelles", () => {
    for (const ocr of [ocrConditionnement, ocrFiorenza]) {
      const lines = ocr.map((line) => line.text);
      expect(findCardCandidates(lines, index)).toEqual(bruteForce(lines, index));
    }
  });

  it("rend exactement les mêmes cartes sur 500 lectures déformées, quels que soient le seuil et la limite", () => {
    const next = random(2026);
    for (let i = 0; i < 500; i++) {
      const lines = Array.from({ length: 1 + Math.floor(next() * 4) }, () =>
        garble(names[Math.floor(next() * names.length)] ?? "", next),
      );
      const minScore = [0, 0.4, 0.6, 0.8][Math.floor(next() * 4)] ?? 0.6;
      const limit = 1 + Math.floor(next() * 5);
      expect(findCardCandidates(lines, index, { limit, minScore })).toEqual(
        bruteForce(lines, index, limit, minScore),
      );
    }
  });
});
