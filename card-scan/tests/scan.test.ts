import { describe, expect, it } from "vitest";
import { guessLanguage } from "../src/language/guessLanguage.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import { createScanner, interpretLines, scanCard } from "../src/scan.ts";
import type { OcrEngine, OcrLine } from "../src/types.ts";
import { splitLines } from "../src/engines/tesseract.ts";
import { ocrConditionnement, ocrFiorenza, sampleCatalog } from "./fixtures/sample.ts";

const texts = (lines: OcrLine[]) => lines.map((line) => line.text);

describe("guessLanguage", () => {
  it("reconnaît le français des deux lectures réelles", () => {
    expect(guessLanguage(texts(ocrConditionnement))).toBe("fr");
    expect(guessLanguage(texts(ocrFiorenza))).toBe("fr");
  });

  it("reconnaît l'anglais", () => {
    expect(guessLanguage(["Only usable during a bleed action.", "If you burn the Edge for a vote, you get +1 vote."])).toBe("en");
  });

  it("ne tranche pas sans indice suffisant", () => {
    expect(guessLanguage(["Fiorenza Savona"])).toBeNull();
    expect(guessLanguage([])).toBeNull();
  });

  it("ne tranche pas sur une égalité", () => {
    expect(guessLanguage(["vous voix the you"])).toBeNull();
  });
});

describe("splitLines", () => {
  it("garde les lignes non vides, sans espaces autour", () => {
    expect(splitLines("  Conditionnement \r\n\n Conditioning\n")).toEqual([
      { text: "Conditionnement", confidence: null },
      { text: "Conditioning", confidence: null },
    ]);
  });
});

describe("interpretLines", () => {
  const index = buildCardIndex(sampleCatalog);

  it("assemble carte, impressions et langue", () => {
    const result = interpretLines(ocrConditionnement, index);
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
    expect(result.printings).toHaveLength(12);
    expect(result.copyright).toBeNull();
    expect(result.languageHint).toBe("fr");
  });

  it("propose New Blood en tête quand la ligne de copyright est lisible", () => {
    const lines = [...ocrConditionnement, { text: "© 2022 Paradox Interactive AB (publ)", confidence: null }];
    expect(interpretLines(lines, index).printings[0]?.printing.setCode).toBe("NB");
  });

  it("ne propose aucune impression sans carte", () => {
    expect(interpretLines([{ text: "© | |", confidence: null }], index)).toMatchObject({
      candidates: [],
      printings: [],
    });
  });
});

function fakeEngine(lines: OcrLine[]): OcrEngine & { terminated: boolean } {
  return {
    terminated: false,
    recognize: async () => lines,
    async terminate() {
      this.terminated = true;
    },
  };
}

describe("scanCard", () => {
  it("mesure la lecture et le rapprochement avec l'horloge fournie", async () => {
    const ticks = [100, 350, 390];
    const result = await scanCard("photo.jpg", fakeEngine(ocrFiorenza), buildCardIndex(sampleCatalog), {
      now: () => ticks.shift() ?? 0,
    });
    expect(result.ocrMs).toBe(250);
    expect(result.matchMs).toBe(40);
    expect(result.candidates[0]?.card.name).toBe("Fiorenza Savona");
  });

  it("createScanner réutilise un seul index", async () => {
    const scanner = createScanner(sampleCatalog, fakeEngine(ocrFiorenza));
    const result = await scanner.scan(new Uint8Array([1, 2, 3]));
    expect(result.printings.map((p) => p.printing.setCode)).toEqual(["PP3", "Promo"]);
  });
});
