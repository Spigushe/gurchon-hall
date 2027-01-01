import type { CardKind } from "../types.ts";
import { crop, outline, SYMBOL_SIZE } from "./setSymbol.ts";
import type { SymbolTemplate } from "./setSymbol.ts";

/** A set symbol as cut out of a krcg scan (`data/symbols.json`). */
export interface SymbolCutout {
  symbol: string;
  kind: CardKind;
  /** Grey levels, `SYMBOL_SIZE.width` × `SYMBOL_SIZE.height` bytes, in base64. */
  gray: string;
}

/** The size of the symbol varies slightly from one printing to another. */
const SCALES = [0.9, 1, 1.1];

/** The templates to compare with a card, from the symbols cut out. */
export function symbolTemplates(cutouts: readonly SymbolCutout[]): SymbolTemplate[] {
  const { width, height } = SYMBOL_SIZE;
  return cutouts.flatMap(({ symbol, kind, gray }) => {
    const image = { width, height, data: Uint8Array.from(atob(gray), (char) => char.charCodeAt(0)) };
    return SCALES.map((scale) => {
      const sized = crop(image, { x: 0, y: 0, width, height }, Math.round(width * scale), Math.round(height * scale));
      return { symbol, kind, width: sized.width, height: sized.height, values: outline(sized) };
    });
  });
}
