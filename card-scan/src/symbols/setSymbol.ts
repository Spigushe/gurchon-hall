/**
 * Reconnaissance du symbole d'extension sur la carte remise à plat. Ce n'est pas
 * de l'OCR : la zone du symbole, toujours à la même place, se compare par
 * corrélation des contours à des modèles découpés dans les scans de krcg
 * (`bench/symbols-from-krcg.ts`). Seules les extensions de la carte trouvée sont
 * comparées. Fonctions pures.
 */
import type { GrayImage } from "../locate/locateCard.ts";
import type { CardKind } from "../types.ts";

export interface SetSymbolMatch {
  /** Code krcg de l'extension. */
  setCode: string;
  /** Ressemblance de 0 à 1. */
  score: number;
}

export interface SymbolTemplate {
  /** Le symbole, commun aux extensions qui l'impriment à l'identique. */
  symbol: string;
  kind: CardKind;
  /** Contours centrés et réduits (`outline`). */
  width: number;
  height: number;
  values: number[];
}

/** La carte dans l'échelle des scans de krcg, où les modèles sont découpés. */
export const SCAN_WIDTH = 358;
export const SCAN_HEIGHT = 500;
/** Centre du symbole, en parts de la carte. */
export const SYMBOL_PLACE: Record<CardKind, { x: number; y: number }> = {
  library: { x: 0.909, y: 0.065 },
  crypt: { x: 0.909, y: 0.124 },
};
export const SYMBOL_SIZE = { width: 30, height: 34 };
/** Écart de place toléré, en pixels de scan : la remise à plat n'est pas au pixel. */
const REACH = 18;

/** Extensions qui partagent un symbole ; les autres ont le leur. */
const SHARED: Record<string, string> = {
  V5A: "V5",
  V5C: "V5",
  NB2: "NB",
  NB3: "NB",
  HttBR: "SP",
  KoTR: "SP",
};
/** Extensions sans symbole, ou qui reprennent celui d'une autre : rien à reconnaître. */
const WITHOUT = new Set(["Jyhad", "VTES", "Promo", "PP1", "PP2", "PP3", "POD"]);

/** Le symbole d'une extension, ou nul si elle n'en a pas à elle. */
export function symbolOf(setCode: string): string | null {
  return WITHOUT.has(setCode) || /^BC[0-9a-f]{8}$/.test(setCode) ? null : (SHARED[setCode] ?? setCode);
}

/** Module du gradient, centré et de norme 1 : l'éclairage ne compte plus. */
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
 * Le rectangle (x, y, w, h) de l'image, rendu sur `width` × `height` pixels,
 * chaque pixel moyennant quatre points de sa case.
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

/** La meilleure corrélation du modèle sur la zone, à toutes les positions. */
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
      // Le modèle est centré : la moyenne de la fenêtre ne change pas le produit.
      const spread = squares - (sum * sum) / window.length;
      if (spread > 1e-12) found = Math.max(found, product / Math.sqrt(spread));
    }
  }
  return found;
}

/**
 * La ressemblance du symbole de la carte avec celui de chaque extension donnée,
 * la meilleure en tête. `flat` est la carte remise à plat, entourée d'une marge
 * de `margin` (1,04 pour quatre pour cent).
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
  // Un pixel de scan, en pixels de la carte à plat.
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
  // Les contours bruts : chaque fenêtre est centrée et réduite à la comparaison.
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
