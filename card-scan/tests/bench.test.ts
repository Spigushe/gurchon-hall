import { describe, expect, it } from "vitest";
import { catalogFromKrcg } from "../bench/krcg.ts";
import { computeMetrics, deviceReadings, metricsBy, metricsByCapture, metricsByZoom, outcomeOf, regressions } from "../bench/metrics.ts";
import type { CorpusLabel, SampleOutcome } from "../bench/metrics.ts";
import { buildCardIndex } from "../src/match/cardMatcher.ts";
import { interpretLines } from "../src/scan.ts";
import { card, ocrConditionnement } from "./fixtures/sample.ts";

describe("catalogFromKrcg", () => {
  it("converts a crypt card with its dated printings", () => {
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

  it("copes with an unknown set and missing fields", () => {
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

  it("gives the rank of the expected card and set", () => {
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

  it("does not measure the set when the card is not first", () => {
    expect(outcomeOf({ file: "c.jpg", cardId: 999, setCode: "NB" }, result)).toMatchObject({
      cardRank: null,
      setRank: null,
    });
  });
});

describe("computeMetrics", () => {
  it("returns zeros on an empty set", () => {
    expect(computeMetrics([])).toMatchObject({ samples: 0, cardTop1: 0, ocrMsMean: 0, ocrMsMax: 0, matchMsMean: 0, matchMsMax: 0 });
  });

  it("counts the rates on their own denominators", () => {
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
  it("lists the rates that dropped, and only them", () => {
    const baseline = computeMetrics([outcome({ cardRank: 1 }), outcome({ cardRank: 2 })]);
    const current = computeMetrics([outcome({ cardRank: 2, ocrMs: 900 }), outcome({ cardRank: 2 })]);
    expect(regressions(current, baseline)).toEqual(["cardTop1: 0.5 → 0"]);
    expect(regressions(baseline, baseline)).toEqual([]);
  });
});

describe("metricsByCapture", () => {
  it("splits the rates by mode, the photos without a mark apart", () => {
    const groups = metricsByCapture([outcome({ capture: "auto" }), outcome({ cardRank: null })]);
    expect(Object.keys(groups)).toEqual(["auto", "unknown"]);
    expect(groups.auto?.cardTop1).toBe(1);
    expect(groups.unknown?.cardTop1).toBe(0);
  });
});

describe("metricsByZoom", () => {
  it("splits the rates by zoom, the photos without a value last", () => {
    const groups = metricsByZoom([outcome({}), outcome({ zoom: 2 }), outcome({ zoom: 1, cardRank: null })]);
    expect(Object.keys(groups)).toEqual(["1x", "2x", "unknown"]);
    expect(groups["1x"]?.cardTop1).toBe(0);
  });
});

describe("photos given by users", () => {
  it("splits the rates by source and by device", () => {
    const outcomes = [outcome({ source: "user-submitted", device: "Pixel 8", cardRank: null }), outcome({ source: "study" }), outcome({})];
    const bySource = metricsBy(outcomes, "source");
    expect(Object.keys(bySource)).toEqual(["study", "unknown", "user-submitted"]);
    expect(bySource["user-submitted"]).toMatchObject({ samples: 1, cardTop1: 0 });
    expect(Object.keys(metricsBy(outcomes, "device"))).toEqual(["Pixel 8", "unknown"]);
  });

  it("weighs the phone readings by the share that is sent", () => {
    const answer = { file: "a.jpg", cardId: 1, setCode: "NB", language: "fr" };
    const same = { cardId: 1, setCode: "NB", language: "fr" };
    const labels: CorpusLabel[] = [
      { ...answer, verdict: "validated", reading: same, readMs: 2000 },
      { ...answer, verdict: "corrected", reading: { cardId: null, setCode: null, language: null }, readMs: 4000 },
      // A study photo has no reading.
      { ...answer, source: "study" },
    ];
    expect(deviceReadings(labels)).toEqual({ samples: 2, card: 0.6, language: 0.6, set: 0.6, readMsMean: 3000, readMsMax: 4000 });
    expect(deviceReadings([])).toMatchObject({ samples: 0, card: 0, readMsMax: 0 });
  });
});
