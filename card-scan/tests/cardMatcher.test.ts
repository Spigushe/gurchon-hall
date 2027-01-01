import { describe, expect, it } from "vitest";
import { buildCardIndex, findCardCandidates } from "../src/match/cardMatcher.ts";
import { ocrConditionnement, ocrFiorenza, sampleCatalog } from "./fixtures/sample.ts";

const index = buildCardIndex(sampleCatalog);
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

describe("buildCardIndex", () => {
  it("indexes the English name and each distinct translation", () => {
    const names = index.entries.filter((e) => e.card.name === "Conditioning").map((e) => e.name);
    expect(names).toEqual(["Conditioning", "Condicionamiento", "Conditionnement"]);
  });

  it("does not index twice a translation identical to the English name", () => {
    const entries = index.entries.filter((e) => e.card.name === "Fiorenza Savona");
    expect(entries).toHaveLength(1);
  });
});

describe("findCardCandidates", () => {
  it("finds Conditioning first on the real reading", () => {
    const [first] = findCardCandidates(texts(ocrConditionnement), index);
    expect(first?.card.name).toBe("Conditioning");
    expect(first?.score).toBe(1);
  });

  it("finds Fiorenza Savona ahead of Miranda Sanova", () => {
    const candidates = findCardCandidates(texts(ocrFiorenza), index);
    expect(candidates[0]?.card.name).toBe("Fiorenza Savona");
    expect(candidates.map((c) => c.card.name)).not.toContain("Lorenzo Detuono");
  });

  it("matches a translated title alone with its translation", () => {
    const [first] = findCardCandidates(["Conditionnement"], index);
    expect(first).toMatchObject({ matchedName: "Conditionnement", matchedLanguage: "fr" });
  });

  it("tolerates a misread letter", () => {
    const [first] = findCardCandidates(["Condltioning"], index);
    expect(first?.card.name).toBe("Conditioning");
  });

  it("returns a card only once, with its best line", () => {
    const candidates = findCardCandidates(["Conditionnemnt", "Conditioning"], index);
    const conditioning = candidates.filter((c) => c.card.name === "Conditioning");
    expect(conditioning).toHaveLength(1);
    expect(conditioning[0]?.matchedLine).toBe("Conditioning");
  });

  it("proposes nothing for debris", () => {
    expect(findCardCandidates(["© | |", "X 2", "k PONE, ee"], index)).toEqual([]);
  });

  it("respects the limit and the minimum score", () => {
    const loose = findCardCandidates(["Contagion Confiscation Conditioning"], index, { limit: 2, minScore: 0 });
    expect(loose).toHaveLength(2);
    const strict = findCardCandidates(["Contagon"], index, { minScore: 0.99 });
    expect(strict).toEqual([]);
  });
});
