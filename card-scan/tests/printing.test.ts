import { describe, expect, it } from "vitest";
import { parseCopyright } from "../src/printing/copyright.ts";
import { proposePrintings } from "../src/printing/proposePrintings.ts";
import type { CopyrightInfo } from "../src/types.ts";
import { card, ocrConditionnement, ocrFiorenza } from "./fixtures/sample.ts";

const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

describe("parseCopyright", () => {
  it("reads the year and the holder of a clean line", () => {
    expect(parseCopyright(["Illus. John Bridges © 2022 Paradox Interactive AB (publ)"], 2026)).toEqual({
      year: 2022,
      holder: "Paradox Interactive AB",
      line: "Illus. John Bridges © 2022 Paradox Interactive AB (publ)",
    });
  });

  it("accepts (c) and an unknown holder", () => {
    expect(parseCopyright(["(c) 1995 Someone"], 2026)).toMatchObject({ year: 1995, holder: null });
  });

  it.each([
    ["White Wolf Entertainment AB", "© 2019 White Wolf Entertainment AB"],
    ["White Wolf", "© 2008 White Wolf, Inc."],
    ["Wizards of the Coast", "© 1994 Wizards of the Coast"],
  ])("recognises %s", (holder, line) => {
    expect(parseCopyright([line], 2026)?.holder).toBe(holder);
  });

  it("reads nothing on the real, garbled lines", () => {
    expect(parseCopyright(texts(ocrConditionnement), 2026)).toBeNull();
    expect(parseCopyright(texts(ocrFiorenza), 2026)).toBeNull();
  });

  it("rules out an impossible year", () => {
    expect(parseCopyright(["© 1984 Paradox"], 2026)).toBeNull();
    expect(parseCopyright(["© 2031 Paradox"], 2026)).toBeNull();
  });
});

const paradox = (year: number): CopyrightInfo => ({ year, holder: "Paradox Interactive AB", line: "" });
const firstSet = (name: string, copyright: CopyrightInfo | null) =>
  proposePrintings(card(name), copyright)[0];

describe("proposePrintings", () => {
  it("gives the only printing straight away", () => {
    expect(proposePrintings(card("Confiscation"), null)).toEqual([
      { printing: card("Confiscation").printings[0], reason: "only-printing" },
    ]);
  });

  it("Conditioning, © 2022 Paradox: New Blood, then Fifth Edition", () => {
    const proposals = proposePrintings(card("Conditioning"), paradox(2022));
    expect(proposals.slice(0, 2).map((p) => [p.printing.setCode, p.reason])).toEqual([
      ["NB", "copyright-year"],
      ["V5", "copyright-holder"],
    ]);
    expect(proposals).toHaveLength(12);
  });

  it("Fiorenza Savona, © 2021 Paradox: the 2021 promo, dated by its occurrence", () => {
    expect(firstSet("Fiorenza Savona", paradox(2021))).toMatchObject({
      printing: { setCode: "Promo" },
      reason: "copyright-year",
    });
  });

  it("tolerates a release in the year after the copyright", () => {
    expect(firstSet("Conditioning", paradox(2021))?.printing.setCode).toBe("NB");
    const strict = proposePrintings(card("Conditioning"), paradox(2021), { toleranceYears: 0 });
    expect(strict[0]?.reason).toBe("copyright-holder");
  });

  const printed = (setCode: string, year: number, company: string) => ({
    ...card("Conditioning").printings[0]!,
    setCode,
    company,
    dates: [`${year}-01-01`],
  });
  const twoSets = (...printings: ReturnType<typeof printed>[]) => ({ ...card("Conditioning"), printings });

  it("prefers the copyright year to the following year", () => {
    const reprinted = twoSets(
      printed("V5A", 2021, "Paradox Interactive AB"),
      printed("V5", 2020, "Paradox Interactive AB"),
    );
    expect(proposePrintings(reprinted, paradox(2020)).map((p) => p.printing.setCode)).toEqual(["V5", "V5A"]);
  });

  it("does not take “White Wolf” as contradicting “White Wolf Entertainment AB”", () => {
    const whiteWolf = twoSets(
      printed("LoB", 2005, "White Wolf"),
      printed("FB", 2019, "White Wolf Entertainment AB"),
    );
    const read: CopyrightInfo = { year: 2019, holder: "White Wolf", line: "" };
    expect(proposePrintings(whiteWolf, read)[0]).toMatchObject({
      printing: { setCode: "FB" },
      reason: "copyright-year",
    });
  });

  it("rules out a contradicting holder even if the year fits", () => {
    const wotc: CopyrightInfo = { year: 2022, holder: "Wizards of the Coast", line: "" };
    const proposals = proposePrintings(card("Conditioning"), wotc);
    expect(proposals.find((p) => p.printing.setCode === "NB")?.reason).toBe("fallback");
  });

  it("without copyright, orders from most recent to oldest", () => {
    const proposals = proposePrintings(card("Conditioning"), null);
    expect(proposals.every((p) => p.reason === "fallback")).toBe(true);
    expect(proposals[0]?.printing.setCode).toBe("NB");
    expect(proposals.at(-1)?.printing.setCode).toBe("Jyhad");
  });
});
