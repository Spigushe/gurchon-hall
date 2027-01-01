import { describe, expect, it } from "vitest";
import { preferSymbol } from "../src/printing/preferSymbol.ts";
import {
  crop,
  matchSetSymbol,
  outline,
  SYMBOL_PLACE,
  symbolOf,
  type SymbolTemplate,
} from "../src/symbols/setSymbol.ts";
import { symbolTemplates, type SymbolCutout } from "../src/symbols/templates.ts";
import symbols from "../data/symbols.json" with { type: "json" };
import type { GrayImage } from "../src/locate/locateCard.ts";
import type { PrintingProposal } from "../src/types.ts";

/** A cross or a ring of 20 × 20 pixels, light on a dark background, placed at (left, top). */
function draw(image: GrayImage, shape: "cross" | "ring", left: number, top: number): void {
  for (let y = 0; y < 20; y += 1) {
    for (let x = 0; x < 20; x += 1) {
      const radius = Math.hypot(x - 9.5, y - 9.5);
      const lit = shape === "cross" ? Math.abs(x - 9.5) < 2 || Math.abs(y - 9.5) < 2 : radius > 6 && radius < 9;
      if (lit) image.data[(top + y) * image.width + left + x] = 220;
    }
  }
}

const blank = (width: number, height: number): GrayImage => ({ width, height, data: new Uint8Array(width * height).fill(30) });

function template(symbol: string, shape: "cross" | "ring"): SymbolTemplate {
  const image = blank(30, 34);
  draw(image, shape, 5, 7);
  return { symbol, kind: "library", width: 30, height: 34, values: outline(image) };
}

/** A card at the scale of the scans, without margin, with a slightly shifted symbol. */
function card(shape: "cross" | "ring"): GrayImage {
  const image = blank(358, 500);
  const { x, y } = SYMBOL_PLACE.library;
  draw(image, shape, Math.round(x * 358) - 10 - 6, Math.round(y * 500) - 10 + 5);
  return image;
}

const templates = [template("DM", "cross"), template("TR", "ring")];

describe("symbolOf", () => {
  it.each([
    ["NB3", "NB"],
    ["V5C", "V5"],
    ["KoTR", "SP"],
    ["DM", "DM"],
    ["Jyhad", null],
    ["BC61e1d788", null],
  ])("%s: %s", (setCode, symbol) => {
    expect(symbolOf(setCode)).toBe(symbol);
  });
});

describe("matchSetSymbol", () => {
  it.each([
    ["cross", "DM"],
    ["ring", "TR"],
  ] as const)("recognises the %s and gives the set %s", (shape, expected) => {
    const [first, second] = matchSetSymbol(card(shape), "library", ["Jyhad", "DM", "TR"], templates, 1);
    expect(first!.setCode).toBe(expected);
    expect(first!.score).toBeGreaterThan(0.7);
    expect(first!.score - second!.score).toBeGreaterThan(0.2);
  });

  it("compares nothing when no set of the card has a template", () => {
    expect(matchSetSymbol(card("cross"), "library", ["Jyhad", "VTES"], templates, 1)).toEqual([]);
  });

  it("reduces a rectangle by averaging its pixels", () => {
    const image = { width: 4, height: 2, data: new Uint8Array([0, 0, 200, 200, 0, 0, 200, 200]) };
    expect([...crop(image, { x: 0, y: 0, width: 4, height: 2 }, 2, 1).data]).toEqual([0, 200]);
  });
});

describe("preferSymbol", () => {
  const proposals = ["30th", "V5", "V5A"].map(
    (setCode): PrintingProposal => ({
      printing: { setCode, setName: setCode, company: "", dates: [] },
      reason: "copyright-year",
    }),
  );
  const codes = (list: PrintingProposal[]) => list.map((proposal) => proposal.printing.setCode);

  it("puts first the sets of the recognised symbol, in their order", () => {
    const sorted = preferSymbol(proposals, [
      { setCode: "V5A", score: 0.8 },
      { setCode: "V5", score: 0.8 },
      { setCode: "30th", score: 0.4 },
    ]);
    expect(codes(sorted)).toEqual(["V5", "V5A", "30th"]);
    expect(sorted[0]!.reason).toBe("set-symbol");
  });

  it.each([
    ["a symbol that is not similar enough", 0.5, 0.2],
    ["two symbols too close to each other", 0.8, 0.77],
  ])("keeps the order for %s", (_, first, second) => {
    const sorted = preferSymbol(proposals, [
      { setCode: "V5", score: first },
      { setCode: "30th", score: second },
    ]);
    expect(sorted).toBe(proposals);
  });
});

describe("symbolTemplates", () => {
  it("makes three sizes of each symbol cut out", () => {
    const image = blank(30, 34);
    draw(image, "ring", 5, 7);
    const made = symbolTemplates([{ symbol: "TR", kind: "library", gray: Buffer.from(image.data).toString("base64") }]);
    expect(made.map(({ width, height }) => [width, height])).toEqual([[27, 31], [30, 34], [33, 37]]);
    expect(made[1]).toEqual(template("TR", "ring"));
  });

  it("reads the file served by the application: every symbol is 30 × 34, of a set that has one", () => {
    const cutouts = symbols as SymbolCutout[];
    expect(cutouts.length).toBeGreaterThan(200);
    for (const { symbol, gray } of cutouts) {
      expect(symbolOf(symbol)).toBe(symbol);
      expect(atob(gray)).toHaveLength(30 * 34);
    }
  });
});
