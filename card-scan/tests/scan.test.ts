import { describe, expect, it } from "vitest";
import { guessLanguage } from "../src/language/guessLanguage.ts";
import { languageOfCard } from "../src/language/languageOfCard.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import { createScanner, interpretLines, scanCard } from "../src/scan.ts";
import type { OcrEngine, OcrLine } from "../src/types.ts";
import { splitLines } from "../src/engines/tesseract.ts";
import { ocrConditionnement, ocrFiorenza, sampleCatalog } from "./fixtures/sample.ts";

const texts = (lines: OcrLine[]) => lines.map((line) => line.text);

describe("guessLanguage", () => {
  it("recognises the French of the two real readings", () => {
    expect(guessLanguage(texts(ocrConditionnement))).toBe("fr");
    expect(guessLanguage(texts(ocrFiorenza))).toBe("fr");
  });

  it("recognises English", () => {
    expect(guessLanguage(["Only usable during a bleed action.", "If you burn the Edge for a vote, you get +1 vote."])).toBe("en");
  });

  it("does not decide without enough evidence", () => {
    expect(guessLanguage(["Fiorenza Savona"])).toBeNull();
    expect(guessLanguage([])).toBeNull();
  });

  it("does not decide on a tie", () => {
    expect(guessLanguage(["vous voix the you"])).toBeNull();
  });
});

describe("splitLines", () => {
  it("keeps the non-empty lines, trimmed", () => {
    expect(splitLines("  Conditionnement \r\n\n Conditioning\n")).toEqual([
      { text: "Conditionnement", confidence: null },
      { text: "Conditioning", confidence: null },
    ]);
  });
});

describe("interpretLines", () => {
  const index = buildCardIndex(sampleCatalog);

  it("puts together card, printings and language", () => {
    const result = interpretLines(ocrConditionnement, index);
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
    expect(result.printings).toHaveLength(12);
    expect(result.copyright).toBeNull();
    expect(result.languageHint).toBe("fr");
  });

  it("proposes New Blood first when the copyright line is legible", () => {
    const lines = [...ocrConditionnement, { text: "© 2022 Paradox Interactive AB (publ)", confidence: null }];
    expect(interpretLines(lines, index).printings[0]?.printing.setCode).toBe("NB");
  });

  it("proposes no printing without a card", () => {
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
  it("measures the reading and the matching with the clock provided", async () => {
    const ticks = [100, 350, 390];
    const result = await scanCard("photo.jpg", fakeEngine(ocrFiorenza), buildCardIndex(sampleCatalog), {
      now: () => ticks.shift() ?? 0,
    });
    expect(result.ocrMs).toBe(250);
    expect(result.matchMs).toBe(40);
    expect(result.candidates[0]?.card.name).toBe("Fiorenza Savona");
  });

  it("createScanner reuses a single index", async () => {
    const scanner = createScanner(sampleCatalog, fakeEngine(ocrFiorenza));
    const result = await scanner.scan(new Uint8Array([1, 2, 3]));
    expect(result.printings.map((p) => p.printing.setCode)).toEqual(["PP3", "Promo"]);
  });
});

describe("languageOfCard", () => {
  // krcg texts for Conditioning (rules only).
  const texts = {
    en: "Only usable during a bleed action.\n[dom] +2 bleed (limited).\n[DOM] +3 bleed (limited).",
    fr: "Utilisable seulement durant une action de morsure.\n[dom] +2 en morsure (limité).",
    es: "Sólo utilizable durante una acción de sangrado.\n[dom] +2 de sangrado (limitada).",
  };
  const candidate = (matchedLanguage: string) => ({
    card: { ...sampleCatalog[0]!, texts },
    score: 1,
    matchedLine: "",
    matchedName: "",
    matchedLanguage,
  });

  it("keeps the language of the closest text, despite misread letters", () => {
    expect(languageOfCard(["Utilisable seu1ement durant une action de morsure"], candidate("en"))).toBe("fr");
    expect(languageOfCard(["Only usable during a b1eed action"], candidate("en"))).toBe("en");
  });

  it("without a legible text, relies on the translated title and on it alone", () => {
    expect(languageOfCard(["| ~"], candidate("fr"))).toBe("fr");
    expect(languageOfCard(["| ~"], candidate("en"))).toBeNull();
  });
});

describe("identification by the text", () => {
  const made = (id: number, name: string, text: string) => ({ ...sampleCatalog[0]!, id, name, translatedNames: {}, texts: { en: text } });
  const index = buildCardIndex([
    made(1, "Alpha", "Only usable during a bleed action against your prey."),
    made(2, "Bravo", "Strike with a weapon and inflict additional damage."),
  ]);
  const found = (...lines: string[]) =>
    interpretLines(lines.map((text) => ({ text, confidence: null })), index).candidates.map((c) => c.card.name);

  it("finds the card without its title, despite noise", () => {
    expect(found("~| Strike with a weapon ;:", "inflict additiona1 damage")).toEqual(["Bravo"]);
  });

  it("prefers the text to a title read on another line", () => {
    expect(found("Alpha", "Strike with a weapon and inflict additional damage.")[0]).toBe("Bravo");
  });

  it("keeps the title when the text says nothing", () => {
    expect(found("Alpha", "a weapon")).toEqual(["Alpha"]);
  });

  it("decides by the title between cards with the same text, even beyond the first three", () => {
    const text = "Unique location. Move one blood from the blood bank to a ready vampire.";
    const twins = buildCardIndex(["Base", "Campground", "Port", "Slum"].map((place, i) => made(i + 1, `${place} Hunting Ground`, text)));
    const lines = ["Slum Hunting Ground", text].map((line) => ({ text: line, confidence: null }));
    expect(interpretLines(lines, twins).candidates[0]!.card.name).toBe("Slum Hunting Ground");
  });
});

describe("scanCard with the flattened card", () => {
  const index = buildCardIndex(sampleCatalog);
  const lines = (...texts: string[]): OcrLine[] => texts.map((text) => ({ text, confidence: null }));

  /** Returns the lines according to what it is given to read, and records the order of the readings. */
  function reader(pages: Record<string, OcrLine[]>) {
    const seen: string[] = [];
    const engine: OcrEngine = {
      recognize: async (image) => {
        seen.push(image as string);
        return pages[image as string]!;
      },
      terminate: async () => {},
    };
    return { engine, seen };
  }

  it("reads only the card when it gives the name and the year", async () => {
    const { engine, seen } = reader({ card: lines("Conditioning", "© 2022 Paradox Interactive AB") });
    const result = await scanCard("photo", engine, index, { card: "card" });
    expect(seen).toEqual(["card"]);
    expect(result.copyright?.year).toBe(2022);
  });

  it("takes the missing year from the photo, without changing the card", async () => {
    const { engine, seen } = reader({
      card: lines("Conditioning"),
      photo: lines("Fiorenza Savona", "© 2022 Paradox Interactive AB"),
    });
    const result = await scanCard("photo", engine, index, { card: "card" });
    expect(seen).toEqual(["card", "photo"]);
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
    expect(result.printings[0]?.printing.setCode).toBe("NB");
  });

  it("reads the title again when no card stands out, and keeps the year already read", async () => {
    const { engine, seen } = reader({
      card: lines("~~", "© 2022 Paradox Interactive AB"),
      photo: lines("~~"),
      small: lines("Conditionimg 4"),
      large: [],
    });
    const result = await scanCard("photo", engine, index, { card: "card", titles: () => ["small", "large"] });
    expect(seen).toEqual(["card", "photo", "small", "large"]);
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
    expect(result.printings[0]?.printing.setCode).toBe("NB");
  });

  it("nothing in the title either: the first reading stands", async () => {
    const { engine } = reader({ card: lines("~~"), photo: lines("~~"), title: [] });
    expect((await scanCard("photo", engine, index, { card: "card", titles: () => ["title"] })).candidates).toEqual([]);
  });

  it("leaves the title alone when the text tells the card", async () => {
    const text = "Only usable during a bleed action.";
    const { engine, seen } = reader({ card: lines("Conditioning", text, "© 2022 Paradox Interactive AB") });
    const known = buildCardIndex(sampleCatalog.map((card) => ({ ...card, texts: { en: card.name === "Conditioning" ? text : card.name } })));
    await scanCard("photo", engine, known, { card: "card", titles: () => ["title"] });
    expect(seen).toEqual(["card"]);
  });

  it("falls back on the photo when the cut-out card gives nothing", async () => {
    const { engine } = reader({ card: lines("~~"), photo: lines("Conditioning") });
    const result = await scanCard("photo", engine, index, { card: "card" });
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
  });
});
