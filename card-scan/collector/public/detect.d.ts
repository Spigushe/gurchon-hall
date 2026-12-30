export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function guideRect(width: number, height: number): Rect;
export function straightenAngle(box: { rotation: number; tilt: number; score: number } | null): number;
export function turnedSize(width: number, height: number, angle: number): { width: number; height: number };
export function toGray(rgba: Uint8ClampedArray | Uint8Array): Uint8Array;
export function sideCoverages(gray: Uint8Array, width: number, height: number, rect: Rect): number[];
export function looksLikeCard(coverages: number[]): boolean;
export function hasCard(gray: Uint8Array, width: number, height: number, rect: Rect): boolean;
export function measure(
  gray: Uint8Array,
  previous: Uint8Array | null,
  width: number,
  rect: Rect,
): { motion: number; sharpness: number };
export interface CardPrint {
  columns: number;
  rows: number;
  values: Float32Array;
}
export function cardPrint(gray: Uint8Array, width: number, rect: Rect): CardPrint;
export function printDistance(a: CardPrint, b: CardPrint): number;
export function createBurstMemory(empties?: number): {
  taken(print: CardPrint): void;
  isNew(found: boolean, print: CardPrint): boolean;
};
export function sharpnessOf(gray: Uint8Array, width: number): number;
export function createShutterGate(frames?: number): {
  push(sample: { found: boolean; motion: number; sharpness: number }): {
    progress: number;
    fire: boolean;
    waiting: "frame" | "motion" | "focus" | "hold";
  };
};
