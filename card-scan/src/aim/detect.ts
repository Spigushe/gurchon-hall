// Detects a card in the aiming frame, on a greyscale image. Pure functions: no DOM, no camera,
// tested by tests/aim-detect.test.ts.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Thumbnail of the frame: one averaged block per cell. */
export interface CardPrint {
  columns: number;
  rows: number;
  values: Float32Array;
}

/** What one aiming image gives to judge. */
export interface AimSample {
  found: boolean;
  motion: number;
  sharpness: number;
}

/** What is still missing before the shutter fires. */
export type AimWaiting = "frame" | "motion" | "focus" | "hold";

type Pixel = (t: number, u: number) => number;
type FoundCard = { rotation: number; tilt: number; score: number };

/** Width over height of a card (63 × 88 mm). */
const CARD_RATIO = 63 / 88;
const FILL = 0.8;
/** Tolerated gap between a card edge and the frame, as a share of its width. */
const BAND = 0.14;
const SLOPES = [-0.08, -0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06, 0.08];
const EDGE = 16;
/**
 * Share of a side that must follow one line. Three sides reach it, the fourth may be weak: on a
 * dark background, a card's black border is hard to see. Tuned on the first photos of the study
 * set.
 */
const COVERAGE = 0.55;
const WEAKEST = 0.35;
const MAX_MOTION = 8;
/** Shift, in analysis pixels, still taken for mere hand shake. */
const SHAKE = 3;
/** Sharpness has settled when the last images are within this ratio of the best one. */
const SETTLED = 0.85;
const SHARP_ENOUGH = 0.9;

export function guideRect(width: number, height: number): Rect {
  let h = height * FILL;
  let w = h * CARD_RATIO;
  if (w > width * FILL) {
    w = width * FILL;
    h = w / CARD_RATIO;
  }
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/** Below this, the lines found do not say surely enough that it is a card. */
const SURE_CARD = 0.6;

export function isSureCard(box: FoundCard | null): box is FoundCard {
  return box !== null && box.score >= SURE_CARD;
}

/**
 * The angle, in degrees clockwise, that sets upright the card found by `locateCard`; 0 to leave the
 * photo as it is.
 */
export function straightenAngle(box: FoundCard | null): number {
  if (!isSureCard(box)) return 0;
  const angle = box.rotation - box.tilt;
  return angle > 180 ? angle - 360 : angle;
}

/** The dimensions that hold the whole photo once turned: nothing is cropped. */
export function turnedSize(width: number, height: number, angle: number): { width: number; height: number } {
  const cos = Math.abs(Math.cos((angle * Math.PI) / 180));
  const sin = Math.abs(Math.sin((angle * Math.PI) / 180));
  return { width: Math.round(width * cos + height * sin), height: Math.round(width * sin + height * cos) };
}

export function toGray(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (rgba[i * 4]! * 77 + rgba[i * 4 + 1]! * 150 + rgba[i * 4 + 2]! * 29) >> 8;
  }
  return gray;
}

/**
 * The best straight line, slightly tilted at most, near one side of the frame: the share of the
 * side's points where the contrast crosses the line in the same direction. `pixel(t, u)` reads the
 * image along the side (t) and across it (u).
 */
function sideCoverage(pixel: Pixel, from: number, length: number, position: number, band: number): number {
  // The corners are rounded: leave them out.
  const start = Math.round(from + length * 0.08);
  const end = Math.round(from + length * 0.92);
  const middle = (start + end) / 2;
  // The contrasts of the band are computed once, then read again for each line.
  const reach = band + Math.ceil(Math.max(...SLOPES) * (end - start)) + 1;
  const first = Math.round(position) - reach;
  const size = 2 * reach + 1;
  const marks = new Uint8Array((end - start) * size);
  for (let t = start; t < end; t += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = first + i;
      let up = false;
      let down = false;
      for (let d = -1; d <= 1; d += 1) {
        const step = pixel(t, u + d + 1) - pixel(t, u + d - 1);
        if (step > EDGE) up = true;
        else if (step < -EDGE) down = true;
      }
      // Both directions in the same place: grain, not an edge.
      if (up !== down) marks[(t - start) * size + i] = up ? 1 : 2;
    }
  }
  let best = 0;
  const counts: [number, number, number] = [0, 0, 0];
  for (const slope of SLOPES) {
    for (let offset = -band; offset <= band; offset += 1) {
      counts[1] = 0;
      counts[2] = 0;
      for (let t = start; t < end; t += 1) {
        const u = Math.round(position + offset + slope * (t - middle));
        const mark = marks[(t - start) * size + u - first] as 0 | 1 | 2;
        counts[mark] += 1;
      }
      best = Math.max(best, counts[1], counts[2]);
    }
  }
  return best / (end - start);
}

/** The share of each side of the frame (left, right, top, bottom) where an edge shows. */
export function sideCoverages(gray: Uint8Array, width: number, height: number, rect: Rect): number[] {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max - 1);
  const across: Pixel = (y, x) => gray[clamp(y, height) * width + clamp(x, width)]!;
  const down: Pixel = (x, y) => gray[clamp(y, height) * width + clamp(x, width)]!;
  const band = Math.round(rect.width * BAND);
  const sides: [Pixel, number, number, number][] = [
    [across, rect.y, rect.height, rect.x],
    [across, rect.y, rect.height, rect.x + rect.width],
    [down, rect.x, rect.width, rect.y],
    [down, rect.x, rect.width, rect.y + rect.height],
  ];
  return sides.map(([pixel, from, length, position]) => sideCoverage(pixel, from, length, position, band));
}

export function looksLikeCard(coverages: number[]): boolean {
  const [weakest = 0, second = 0] = [...coverages].sort((a, b) => a - b);
  return weakest >= WEAKEST && second >= COVERAGE;
}

export function hasCard(gray: Uint8Array, width: number, height: number, rect: Rect): boolean {
  return looksLikeCard(sideCoverages(gray, width, height, rect));
}

/** Mean difference with the previous image, shifted by (dx, dy), every other pixel. */
function difference(gray: Uint8Array, previous: Uint8Array, width: number, rect: Rect, dx: number, dy: number): number {
  let sum = 0;
  let count = 0;
  for (let y = Math.ceil(rect.y) + SHAKE; y < rect.y + rect.height - SHAKE; y += 2) {
    for (let x = Math.ceil(rect.x) + SHAKE; x < rect.x + rect.width - SHAKE; x += 2) {
      sum += Math.abs(gray[y * width + x]! - previous[(y + dy) * width + x + dx]!);
      count += 1;
    }
  }
  return sum / count;
}

/**
 * The motion left once the previous image is realigned as well as possible: hand shake does not
 * count, a card being laid down or changed does.
 */
function motionSince(gray: Uint8Array, previous: Uint8Array, width: number, rect: Rect): number {
  let least = Infinity;
  for (let dy = -SHAKE; dy <= SHAKE; dy += 1) {
    for (let dx = -SHAKE; dx <= SHAKE; dx += 1) {
      least = Math.min(least, difference(gray, previous, width, rect, dx, dy));
    }
  }
  return least;
}

/** Inside the frame: the motion since the previous image, and the sharpness. */
export function measure(
  gray: Uint8Array,
  previous: Uint8Array | null,
  width: number,
  rect: Rect,
): { motion: number; sharpness: number } {
  let sharpness = 0;
  let count = 0;
  for (let y = Math.ceil(rect.y) + 1; y < rect.y + rect.height - 1; y += 1) {
    for (let x = Math.ceil(rect.x) + 1; x < rect.x + rect.width - 1; x += 1) {
      const i = y * width + x;
      sharpness += Math.abs(4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - width]! - gray[i + width]!);
      count += 1;
    }
  }
  const motion = previous ? motionSince(gray, previous, width, rect) : Infinity;
  return { motion, sharpness: sharpness / count };
}

/** Side of a thumbnail block, in analysis pixels. */
const BLOCK = 6;
/** Beyond this distance, it is another card. Tuned on the photos of the study set. */
const OTHER_CARD = 18;

/**
 * The sharpness of a piece of the full-resolution frame: once reduced to the analysis size, a
 * slight blur no longer shows.
 */
export function sharpnessOf(gray: Uint8Array, width: number): number {
  const height = gray.length / width;
  let sum = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      sum += Math.abs(4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - width]! - gray[i + width]!);
    }
  }
  return sum / ((width - 2) * (height - 2));
}

/** Thumbnail of the frame, to recognise the card just photographed. */
export function cardPrint(gray: Uint8Array, width: number, rect: Rect): CardPrint {
  const columns = Math.floor(rect.width / BLOCK);
  const rows = Math.floor(rect.height / BLOCK);
  const values = new Float32Array(columns * rows);
  for (let y = 0; y < rows * BLOCK; y += 1) {
    for (let x = 0; x < columns * BLOCK; x += 1) {
      const block = Math.floor(y / BLOCK) * columns + Math.floor(x / BLOCK);
      values[block]! += gray[(Math.ceil(rect.y) + y) * width + Math.ceil(rect.x) + x]! / (BLOCK * BLOCK);
    }
  }
  return { columns, rows, values };
}

/** The distance between two thumbnails, at the best alignment and equal brightness. */
export function printDistance(a: CardPrint, b: CardPrint): number {
  const margin = 3;
  let best = Infinity;
  for (let dy = -margin; dy <= margin; dy += 1) {
    for (let dx = -margin; dx <= margin; dx += 1) {
      const differences: number[] = [];
      for (let y = margin; y < a.rows - margin; y += 1) {
        for (let x = margin; x < a.columns - margin; x += 1) {
          differences.push(a.values[y * a.columns + x]! - b.values[(y + dy) * b.columns + x + dx]!);
        }
      }
      const light = differences.reduce((sum, value) => sum + value, 0) / differences.length;
      const distance = differences.reduce((sum, value) => sum + Math.abs(value - light), 0) / differences.length;
      best = Math.min(best, distance);
    }
  }
  return best;
}

/**
 * In a burst, the card already taken is not taken twice. `taken` remembers it; `isNew` is true when
 * the frame has emptied, or shows another card.
 */
export function createBurstMemory(empties = 2) {
  let last: CardPrint | null = null;
  let empty = 0;
  return {
    taken(print: CardPrint): void {
      last = print;
      empty = 0;
    },
    isNew(found: boolean, print: CardPrint): boolean {
      empty = found ? 0 : empty + 1;
      if (empty >= empties) last = null;
      return !last || (found && printDistance(last, print) > OTHER_CARD);
    },
  };
}

/**
 * Fires after `frames` images with a still card and settled sharpness (focusing is over). One
 * missed image resets nothing, two in a row do. Sharpness that never settles does not block: after
 * three times `frames` images, the first one close to the best is taken, and after four times, any.
 * `waiting` says what is missing: `frame`, `motion`, `focus` or `hold`.
 */
export function createShutterGate(frames = 4) {
  let held = 0;
  let missed = 0;
  let recent: number[] = [];
  return {
    push({ found, motion, sharpness }: AimSample): { progress: number; fire: boolean; waiting: AimWaiting } {
      if (!found || motion > MAX_MOTION) {
        missed += 1;
        if (missed > 1) {
          held = 0;
          recent = [];
        }
        return { progress: Math.min(held / frames, 1), fire: false, waiting: found ? "motion" : "frame" };
      }
      missed = 0;
      held += 1;
      recent = [...recent, sharpness].slice(-frames);
      const best = Math.max(...recent);
      const settled = Math.min(...recent) >= best * SETTLED && sharpness >= best * SHARP_ENOUGH;
      const late = held >= frames * 4 || (held >= frames * 3 && sharpness >= best * SHARP_ENOUGH);
      const fire = held >= frames && (settled || late);
      return { progress: Math.min(held / frames, 1), fire, waiting: held >= frames ? "focus" : "hold" };
    },
  };
}
