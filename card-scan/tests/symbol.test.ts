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
import type { GrayImage } from "../src/locate/locateCard.ts";
import type { PrintingProposal } from "../src/types.ts";

/** Une croix ou un anneau de 20 × 20 pixels, clairs sur fond sombre, posés en (left, top). */
function draw(image: GrayImage, shape: "croix" | "anneau", left: number, top: number): void {
  for (let y = 0; y < 20; y += 1) {
    for (let x = 0; x < 20; x += 1) {
      const radius = Math.hypot(x - 9.5, y - 9.5);
      const lit = shape === "croix" ? Math.abs(x - 9.5) < 2 || Math.abs(y - 9.5) < 2 : radius > 6 && radius < 9;
      if (lit) image.data[(top + y) * image.width + left + x] = 220;
    }
  }
}

const blank = (width: number, height: number): GrayImage => ({ width, height, data: new Uint8Array(width * height).fill(30) });

function template(symbol: string, shape: "croix" | "anneau"): SymbolTemplate {
  const image = blank(30, 34);
  draw(image, shape, 5, 7);
  return { symbol, kind: "library", width: 30, height: 34, values: outline(image) };
}

/** Une carte à l'échelle des scans, sans marge, avec un symbole un peu décalé. */
function card(shape: "croix" | "anneau"): GrayImage {
  const image = blank(358, 500);
  const { x, y } = SYMBOL_PLACE.library;
  draw(image, shape, Math.round(x * 358) - 10 - 6, Math.round(y * 500) - 10 + 5);
  return image;
}

const templates = [template("DM", "croix"), template("TR", "anneau")];

describe("symbolOf", () => {
  it.each([
    ["NB3", "NB"],
    ["V5C", "V5"],
    ["KoTR", "SP"],
    ["DM", "DM"],
    ["Jyhad", null],
    ["BC61e1d788", null],
  ])("%s : %s", (setCode, symbol) => {
    expect(symbolOf(setCode)).toBe(symbol);
  });
});

describe("matchSetSymbol", () => {
  it.each([
    ["croix", "DM"],
    ["anneau", "TR"],
  ] as const)("reconnaît la %s et donne l'extension %s", (shape, expected) => {
    const [first, second] = matchSetSymbol(card(shape), "library", ["Jyhad", "DM", "TR"], templates, 1);
    expect(first!.setCode).toBe(expected);
    expect(first!.score).toBeGreaterThan(0.7);
    expect(first!.score - second!.score).toBeGreaterThan(0.2);
  });

  it("ne compare rien quand aucune extension de la carte n'a de modèle", () => {
    expect(matchSetSymbol(card("croix"), "library", ["Jyhad", "VTES"], templates, 1)).toEqual([]);
  });

  it("réduit un rectangle en moyennant ses pixels", () => {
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

  it("met en tête les extensions du symbole reconnu, dans leur ordre", () => {
    const sorted = preferSymbol(proposals, [
      { setCode: "V5A", score: 0.8 },
      { setCode: "V5", score: 0.8 },
      { setCode: "30th", score: 0.4 },
    ]);
    expect(codes(sorted)).toEqual(["V5", "V5A", "30th"]);
    expect(sorted[0]!.reason).toBe("set-symbol");
  });

  it.each([
    ["un symbole peu ressemblant", 0.5, 0.2],
    ["deux symboles trop proches", 0.8, 0.77],
  ])("laisse l'ordre pour %s", (_, first, second) => {
    const sorted = preferSymbol(proposals, [
      { setCode: "V5", score: first },
      { setCode: "30th", score: second },
    ]);
    expect(sorted).toBe(proposals);
  });
});
