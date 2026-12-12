import { describe, expect, it } from "vitest";
import { buildCardIndex, findCardCandidates } from "../src/match/cardMatcher.ts";
import { ocrConditionnement, ocrFiorenza, sampleCatalog } from "./fixtures/sample.ts";

const index = buildCardIndex(sampleCatalog);
const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

describe("buildCardIndex", () => {
  it("indexe le nom anglais et chaque traduction distincte", () => {
    const names = index.entries.filter((e) => e.card.name === "Conditioning").map((e) => e.name);
    expect(names).toEqual(["Conditioning", "Condicionamiento", "Conditionnement"]);
  });

  it("n'indexe pas deux fois une traduction identique au nom anglais", () => {
    const entries = index.entries.filter((e) => e.card.name === "Fiorenza Savona");
    expect(entries).toHaveLength(1);
  });
});

describe("findCardCandidates", () => {
  it("trouve Conditioning en tête sur la lecture réelle", () => {
    const [first] = findCardCandidates(texts(ocrConditionnement), index);
    expect(first?.card.name).toBe("Conditioning");
    expect(first?.score).toBe(1);
  });

  it("trouve Fiorenza Savona devant Miranda Sanova", () => {
    const candidates = findCardCandidates(texts(ocrFiorenza), index);
    expect(candidates[0]?.card.name).toBe("Fiorenza Savona");
    expect(candidates.map((c) => c.card.name)).not.toContain("Lorenzo Detuono");
  });

  it("rapproche un titre traduit seul de sa traduction", () => {
    const [first] = findCardCandidates(["Conditionnement"], index);
    expect(first).toMatchObject({ matchedName: "Conditionnement", matchedLanguage: "fr" });
  });

  it("tolère une faute de lecture", () => {
    const [first] = findCardCandidates(["Condltioning"], index);
    expect(first?.card.name).toBe("Conditioning");
  });

  it("rend une carte une seule fois, avec sa meilleure ligne", () => {
    const candidates = findCardCandidates(["Conditionnemnt", "Conditioning"], index);
    const conditioning = candidates.filter((c) => c.card.name === "Conditioning");
    expect(conditioning).toHaveLength(1);
    expect(conditioning[0]?.matchedLine).toBe("Conditioning");
  });

  it("ne propose rien pour des débris", () => {
    expect(findCardCandidates(["© | |", "X 2", "k PONE, ee"], index)).toEqual([]);
  });

  it("respecte la limite et le score minimal", () => {
    const loose = findCardCandidates(["Contagion Confiscation Conditioning"], index, { limit: 2, minScore: 0 });
    expect(loose).toHaveLength(2);
    const strict = findCardCandidates(["Contagon"], index, { minScore: 0.99 });
    expect(strict).toEqual([]);
  });
});
