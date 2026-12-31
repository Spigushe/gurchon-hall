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

describe("languageOfCard", () => {
  // Textes de krcg pour Conditioning (règle seule).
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

  it("retient la langue du texte le plus proche, malgré les fautes de lecture", () => {
    expect(languageOfCard(["Utilisable seu1ement durant une action de morsure"], candidate("en"))).toBe("fr");
    expect(languageOfCard(["Only usable during a b1eed action"], candidate("en"))).toBe("en");
  });

  it("sans texte lisible, se fie au titre traduit et à lui seul", () => {
    expect(languageOfCard(["| ~"], candidate("fr"))).toBe("fr");
    expect(languageOfCard(["| ~"], candidate("en"))).toBeNull();
  });
});

describe("identification par le texte", () => {
  const made = (id: number, name: string, text: string) => ({ ...sampleCatalog[0]!, id, name, translatedNames: {}, texts: { en: text } });
  const index = buildCardIndex([
    made(1, "Alpha", "Only usable during a bleed action against your prey."),
    made(2, "Bravo", "Strike with a weapon and inflict additional damage."),
  ]);
  const found = (...lines: string[]) =>
    interpretLines(lines.map((text) => ({ text, confidence: null })), index).candidates.map((c) => c.card.name);

  it("trouve la carte sans son titre, malgré du bruit", () => {
    expect(found("~| Strike with a weapon ;:", "inflict additiona1 damage")).toEqual(["Bravo"]);
  });

  it("préfère le texte à un titre lu dans une autre ligne", () => {
    expect(found("Alpha", "Strike with a weapon and inflict additional damage.")[0]).toBe("Bravo");
  });

  it("garde le titre quand le texte ne dit rien", () => {
    expect(found("Alpha", "a weapon")).toEqual(["Alpha"]);
  });

  it("départage par le titre des cartes au même texte, même au-delà des trois premières", () => {
    const text = "Unique location. Move one blood from the blood bank to a ready vampire.";
    const twins = buildCardIndex(["Base", "Campground", "Port", "Slum"].map((place, i) => made(i + 1, `${place} Hunting Ground`, text)));
    const lines = ["Slum Hunting Ground", text].map((line) => ({ text: line, confidence: null }));
    expect(interpretLines(lines, twins).candidates[0]!.card.name).toBe("Slum Hunting Ground");
  });
});

describe("scanCard avec la carte remise à plat", () => {
  const index = buildCardIndex(sampleCatalog);
  const lines = (...texts: string[]): OcrLine[] => texts.map((text) => ({ text, confidence: null }));

  /** Rend les lignes selon ce qu'on lui donne à lire, et note l'ordre des lectures. */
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

  it("ne lit que la carte quand elle donne le nom et l'année", async () => {
    const { engine, seen } = reader({ carte: lines("Conditioning", "© 2022 Paradox Interactive AB") });
    const result = await scanCard("photo", engine, index, { card: "carte" });
    expect(seen).toEqual(["carte"]);
    expect(result.copyright?.year).toBe(2022);
  });

  it("prend à la photo l'année qui manque, sans changer de carte", async () => {
    const { engine, seen } = reader({
      carte: lines("Conditioning"),
      photo: lines("Fiorenza Savona", "© 2022 Paradox Interactive AB"),
    });
    const result = await scanCard("photo", engine, index, { card: "carte" });
    expect(seen).toEqual(["carte", "photo"]);
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
    expect(result.printings[0]?.printing.setCode).toBe("NB");
  });

  it("se replie sur la photo quand la carte découpée ne donne rien", async () => {
    const { engine } = reader({ carte: lines("~~"), photo: lines("Conditioning") });
    const result = await scanCard("photo", engine, index, { card: "carte" });
    expect(result.candidates[0]?.card.name).toBe("Conditioning");
  });
});
