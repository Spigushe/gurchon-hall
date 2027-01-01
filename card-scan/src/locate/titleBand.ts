/**
 * The title of the flattened card, to be read again when no card stands out: a white title on a
 * bright, busy background (Mister Schwartz) is lost in grey levels, and comes out again once each
 * point is compared with its surroundings. Pure functions.
 */
import type { GrayImage } from "./locateCard.ts";

/** The band of the title, as shares of the flattened card, whatever its period. */
const BAND = { left: 0.08, top: 0.035, width: 0.84, height: 0.085 };
/** Two sizes: neither reads every title the other does. */
const SCALES = [1, 1.5];
/** Half side of the surroundings, as a share of the height of the band: about one letter. */
const AROUND = 0.3;
const GAIN = 3;

/** The band enlarged by `scale`, each pixel interpolated between its four neighbours. */
function cutBand({ width, height, data }: GrayImage, scale: number): GrayImage {
  const left = Math.round(width * BAND.left);
  const top = Math.round(height * BAND.top);
  const columns = Math.round(width * BAND.width);
  const rows = Math.round(height * BAND.height);
  const band = { width: Math.round(columns * scale), height: Math.round(rows * scale) };
  const out = new Uint8Array(band.width * band.height);
  for (let y = 0; y < band.height; y += 1) {
    const v = Math.min(rows - 2, y / scale);
    const row = Math.floor(v);
    for (let x = 0; x < band.width; x += 1) {
      const u = Math.min(columns - 2, x / scale);
      const column = Math.floor(u);
      const at = (top + row) * width + left + column;
      const above = data[at]! + (data[at + 1]! - data[at]!) * (u - column);
      const below = data[at + width]! + (data[at + width + 1]! - data[at + width]!) * (u - column);
      out[y * band.width + x] = above + (below - above) * (v - row);
    }
  }
  return { ...band, data: out };
}

/** Dark where the image is lighter than its surroundings: the engine expects dark on light. */
function darkenLight({ width, height, data }: GrayImage): GrayImage {
  // Sums of the rectangles from the origin: the mean of any rectangle then costs four reads.
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y + 1) * stride + x + 1;
      sums[at] = data[y * width + x]! + sums[at - 1]! + sums[at - stride]! - sums[at - stride - 1]!;
    }
  }
  const reach = Math.max(1, Math.round(height * AROUND));
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - reach) * stride;
    const bottom = Math.min(height, y + reach) * stride;
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - reach);
      const right = Math.min(width, x + reach);
      const sum = sums[bottom + right]! - sums[top + right]! - sums[bottom + left]! + sums[top + left]!;
      const mean = (sum * stride) / ((bottom - top) * (right - left));
      out[y * width + x] = Math.max(0, Math.min(255, 128 - GAIN * (data[y * width + x]! - mean)));
    }
  }
  return { width, height, data: out };
}

/** The images of the title to read, each as a single line. */
export function titleBands(card: GrayImage): GrayImage[] {
  return SCALES.map((scale) => darkenLight(cutBand(card, scale)));
}
