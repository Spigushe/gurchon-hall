import { describe, expect, it } from "vitest";
import { catalogFromKrcg } from "../bench/krcg.ts";
import { computeMetrics, metricsByCapture, metricsByZoom, outcomeOf, regressions } from "../bench/metrics.ts";
import type { SampleOutcome } from "../bench/metrics.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import { interpretLines } from "../src/scan.ts";
import { card, ocrConditionnement } from "./fixtures/sample.ts";

describe("catalogFromKrcg", () => {
  it("convertit une carte de crypte avec ses impressions datées", () => {
    expect(card("Fiorenza Savona")).toMatchObject({
      id: 201616,
      kind: "crypt",
      group: "G6",
      advanced: false,
      translatedNames: { fr: "Fiorenza Savona", es: "Fiorenza Savona" },
      printings: [
        { setCode: "Promo", company: "", dates: ["2021-10-15"] },
        { setCode: "PP3", company: "Paradox Interactive AB", dates: ["2025-09-20"] },
      ],
    });
  });

  it("supporte une extension inconnue et des champs absents", () => {
    const [converted] = catalogFromKrcg(
      [{ id: 1, printed_name: "X", kind: "Library", prints: [{ set: { code: "ZZ" } }] }],
      [],
    );
    expect(converted).toEqual({
      id: 1,
      name: "X",
      kind: "library",
      group: null,
      advanced: false,
      translatedNames: {},
      printings: [{ setCode: "ZZ", setName: "ZZ", company: "", dates: [] }],
    });
  });
});

const outcome = (overrides: Partial<SampleOutcome>): SampleOutcome => ({
  file: "a.jpg",
  cardId: 1,
  cardRank: 1,
  expectedSet: null,
  setRank: null,
  copyrightYear: null,
  expectedLanguage: null,
  languageHint: null,
  ocrMs: 100,
  matchMs: 10,
  ...overrides,
});

describe("outcomeOf", () => {
  const result = { ...interpretLines(ocrConditionnement, buildCardIndex([card("Conditioning"), card("Contagion")])), ocrMs: 812.4, matchMs: 31.6 };

  it("donne le rang de la carte et de l'extension attendues", () => {
    expect(outcomeOf({ file: "c.jpg", cardId: 100401, setCode: "NB", language: "fr" }, result)).toEqual({
      file: "c.jpg",
      cardId: 100401,
      cardRank: 1,
      expectedSet: "NB",
      setRank: 1,
      copyrightYear: null,
      expectedLanguage: "fr",
      languageHint: "fr",
      ocrMs: 812,
      matchMs: 32,
    });
  });

  it("ne mesure pas l'extension quand la carte n'est pas en tête", () => {
    expect(outcomeOf({ file: "c.jpg", cardId: 999, setCode: "NB" }, result)).toMatchObject({
      cardRank: null,
      setRank: null,
    });
  });
});

describe("computeMetrics", () => {
  it("rend des zéros sur un jeu vide", () => {
    expect(computeMetrics([])).toMatchObject({ samples: 0, cardTop1: 0, ocrMsMean: 0, ocrMsMax: 0, matchMsMean: 0, matchMsMax: 0 });
  });

  it("compte les taux sur leurs propres dénominateurs", () => {
    const metrics = computeMetrics([
      outcome({ cardRank: 1, expectedSet: "NB", setRank: 1, copyrightYear: 2022, ocrMs: 100 }),
      outcome({ cardRank: 3, expectedSet: "NB", ocrMs: 300 }),
      outcome({ cardRank: null, expectedLanguage: "fr", languageHint: "fr", ocrMs: 200 }),
      outcome({ cardRank: 1, expectedSet: "V5", setRank: 2, expectedLanguage: "fr", languageHint: null, ocrMs: 400, matchMs: 50 }),
    ]);
    expect(metrics).toEqual({
      samples: 4,
      cardTop1: 0.5,
      cardTop3: 0.75,
      setSamples: 2,
      setTop1: 0.5,
      copyrightRead: 0.25,
      languageSamples: 2,
      languageCorrect: 0.5,
      ocrMsMean: 250,
      ocrMsMax: 400,
      matchMsMean: 20,
      matchMsMax: 50,
    });
  });
});

describe("regressions", () => {
  it("liste les taux en baisse, et seulement eux", () => {
    const baseline = computeMetrics([outcome({ cardRank: 1 }), outcome({ cardRank: 2 })]);
    const current = computeMetrics([outcome({ cardRank: 2, ocrMs: 900 }), outcome({ cardRank: 2 })]);
    expect(regressions(current, baseline)).toEqual(["cardTop1 : 0.5 → 0"]);
    expect(regressions(baseline, baseline)).toEqual([]);
  });
});

describe("metricsByCapture", () => {
  it("sépare les taux par mode, les photos sans marque à part", () => {
    const groups = metricsByCapture([outcome({ capture: "auto" }), outcome({ cardRank: null })]);
    expect(Object.keys(groups)).toEqual(["auto", "unknown"]);
    expect(groups.auto?.cardTop1).toBe(1);
    expect(groups.unknown?.cardTop1).toBe(0);
  });
});

describe("metricsByZoom", () => {
  it("sépare les taux par zoom, les photos sans valeur en dernier", () => {
    const groups = metricsByZoom([outcome({}), outcome({ zoom: 2 }), outcome({ zoom: 1, cardRank: null })]);
    expect(Object.keys(groups)).toEqual(["1x", "2x", "unknown"]);
    expect(groups["1x"]?.cardTop1).toBe(0);
  });
});
