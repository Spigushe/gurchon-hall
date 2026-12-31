/**
 * Recognises the set symbol on the flattened card. This is not OCR: the symbol's area, always in
 * the same place, is compared by outline correlation with templates cut out of krcg scans
 * (`bench/symbols-from-krcg.ts`). Only the sets of the card found are compared. Pure functions.
 */
import type { GrayImage } from "../locate/locateCard.ts";
import type { CardKind } from "../types.ts";

export interface SetSymbolMatch {
  /** krcg code of the set. */
  setCode: string;
  /** Similarity from 0 to 1. */
  score: number;
}

export interface SymbolTemplate {
  /** The symbol, common to the sets that print it identically. */
  symbol: string;
  kind: CardKind;
  /** Centred and normalised outlines (`outline`). */
  width: number;
  height: number;
  values: number[];
}

/** The card at the scale of the krcg scans, from which the templates are cut. */
export const SCAN_WIDTH = 358;
export const SCAN_HEIGHT = 500;
/** Centre of the symbol, as shares of the card. */
export const SYMBOL_PLACE: Record<CardKind, { x: number; y: number }> = {
  library: { x: 0.909, y: 0.065 },
  crypt: { x: 0.909, y: 0.124 },
};
export const SYMBOL_SIZE = { width: 30, height: 34 };
/** Tolerated offset, in scan pixels: the flattening is not accurate to the pixel. */
const REACH = 18;

/** Sets that share a symbol; the others have their own. */
const SHARED: Record<string, string> = {
  V5A: "V5",
  V5C: "V5",
  NB2: "NB",
  NB3: "NB",
  HttBR: "SP",
  KoTR: "SP",
};
/** Sets without a symbol, or that reuse another set's: nothing to recognise. */
const WITHOUT = new Set(["Jyhad", "VTES", "Promo", "PP1", "PP2", "PP3", "POD"]);

/** The symbol of a set, or null if it has none of its own. */
export function symbolOf(setCode: string): string | null {
  return WITHOUT.has(setCode) || /^BC[0-9a-f]{8}$/.test(setCode) ? null : (SHARED[setCode] ?? setCode);
}

/** Gradient magnitude, centred and of norm 1: lighting no longer counts. */
export function outline({ width, height, data }: GrayImage): number[] {
  const values = new Array<number>(width * height);
  const at = (x: number, y: number) =>
    data[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!;
  let sum = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1));
      values[y * width + x] = value;
      sum += value;
    }
  }
  return normalize(values, sum / values.length);
}

function normalize(values: number[], mean: number): number[] {
  let squares = 0;
  for (let i = 0; i < values.length; i += 1) {
    values[i] = values[i]! - mean;
    squares += values[i]! ** 2;
  }
  const norm = Math.sqrt(squares) || 1;
  for (let i = 0; i < values.length; i += 1) values[i] = values[i]! / norm;
  return values;
}

/**
 * The rectangle (x, y, w, h) of the image, rendered on `width` × `height` pixels, each pixel
 * averaging four points of its cell.
 */
export function crop(
  image: GrayImage,
  box: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
): GrayImage {
  const data = new Uint8Array(width * height);
  const stepX = box.width / width;
  const stepY = box.height / height;
  const at = (x: number, y: number) =>
    image.data[
      Math.min(image.height - 1, Math.max(0, Math.floor(y))) * image.width +
        Math.min(image.width - 1, Math.max(0, Math.floor(x)))
    ]!;
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      let sum = 0;
      for (const dy of [0.25, 0.75]) {
        for (const dx of [0.25, 0.75]) sum += at(box.x + (column + dx) * stepX, box.y + (row + dy) * stepY);
      }
      data[row * width + column] = Math.round(sum / 4);
    }
  }
  return { width, height, data };
}

/** The best correlation of the template over the area, at every position. */
function best(region: number[], regionWidth: number, template: SymbolTemplate): number {
  const { width, height, values } = template;
  const regionHeight = region.length / regionWidth;
  const window = new Array<number>(width * height);
  let found = 0;
  for (let top = 0; top + height <= regionHeight; top += 1) {
    for (let left = 0; left + width <= regionWidth; left += 1) {
      let sum = 0;
      let squares = 0;
      let product = 0;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const value = region[(top + y) * regionWidth + left + x]!;
          window[y * width + x] = value;
          sum += value;
          squares += value * value;
          product += value * values[y * width + x]!;
        }
      }
      // The template is centred: the mean of the window does not change the product.
      const spread = squares - (sum * sum) / window.length;
      if (spread > 1e-12) found = Math.max(found, product / Math.sqrt(spread));
    }
  }
  return found;
}

/**
 * The similarity of the card's symbol with that of each given set, best first. `flat` is the
 * flattened card, surrounded by a margin of `margin` (1.04 for four per cent).
 */
export function matchSetSymbol(
  flat: GrayImage,
  kind: CardKind,
  setCodes: string[],
  templates: SymbolTemplate[],
  margin: number,
): SetSymbolMatch[] {
  const symbols = new Set(setCodes.map(symbolOf));
  const useful = templates.filter((template) => template.kind === kind && symbols.has(template.symbol));
  if (useful.length === 0) return [];
  // One scan pixel, in pixels of the flattened card.
  const scale = flat.width / margin / SCAN_WIDTH;
  const width = SYMBOL_SIZE.width + 2 * REACH;
  const height = SYMBOL_SIZE.height + 2 * REACH;
  const place = SYMBOL_PLACE[kind];
  const centre = {
    x: flat.width / 2 + (place.x - 0.5) * SCAN_WIDTH * scale,
    y: flat.height / 2 + (place.y - 0.5) * SCAN_HEIGHT * scale,
  };
  const region = crop(
    flat,
    { x: centre.x - (width / 2) * scale, y: centre.y - (height / 2) * scale, width: width * scale, height: height * scale },
    width,
    height,
  );
  // The raw outlines: each window is centred and normalised when compared.
  const edges = outline(region);
  const scores = new Map<string, number>();
  for (const template of useful) {
    const score = best(edges, width, template);
    scores.set(template.symbol, Math.max(scores.get(template.symbol) ?? 0, score));
  }
  return setCodes
    .map((setCode) => ({ setCode, score: scores.get(symbolOf(setCode) ?? "") ?? 0 }))
    .sort((a, b) => b.score - a.score);
}
