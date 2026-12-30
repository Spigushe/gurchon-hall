export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function guideRect(width: number, height: number): Rect;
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
export function createRearm(frames?: number): (found: boolean) => boolean;
export function createShutterGate(frames?: number): {
  push(sample: { found: boolean; motion: number; sharpness: number }): {
    progress: number;
    fire: boolean;
    waiting: "frame" | "motion" | "focus" | "hold";
  };
};
