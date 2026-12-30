// Détection d'une carte dans le cadre de visée, sur une image en niveaux de gris.
// Fonctions pures : ni DOM ni caméra, testées par tests/collector-detect.test.ts.

/** Largeur sur hauteur d'une carte (63 × 88 mm). */
const CARD_RATIO = 63 / 88;
const FILL = 0.8;
/** Écart toléré entre un bord de la carte et le cadre, en part de sa largeur. */
const BAND = 0.1;
const SLOPES = [-0.08, -0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06, 0.08];
const EDGE = 28;
/** Part d'un côté qui doit suivre une même ligne. */
const COVERAGE = 0.7;
const MAX_MOTION = 6;
const SHARP_ENOUGH = 0.85;

export function guideRect(width, height) {
  let h = height * FILL;
  let w = h * CARD_RATIO;
  if (w > width * FILL) {
    w = width * FILL;
    h = w / CARD_RATIO;
  }
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

export function toGray(rgba) {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  }
  return gray;
}

/**
 * La meilleure ligne droite, peu inclinée, près d'un côté du cadre : la part des
 * points du côté où le contraste franchit la ligne dans le même sens. `pixel(t, u)`
 * lit l'image le long du côté (t) et en travers (u).
 */
function sideCoverage(pixel, from, length, position, band) {
  // Les coins sont arrondis : on les laisse de côté.
  const start = Math.round(from + length * 0.08);
  const end = Math.round(from + length * 0.92);
  const middle = (start + end) / 2;
  let best = 0;
  for (const slope of SLOPES) {
    for (let offset = -band; offset <= band; offset += 1) {
      let rising = 0;
      let falling = 0;
      for (let t = start; t < end; t += 1) {
        const u = Math.round(position + offset + slope * (t - middle));
        let up = false;
        let down = false;
        for (let d = -1; d <= 1; d += 1) {
          const step = pixel(t, u + d + 1) - pixel(t, u + d - 1);
          if (step > EDGE) up = true;
          else if (step < -EDGE) down = true;
        }
        // Les deux sens au même endroit : un grain, pas un bord.
        if (up && !down) rising += 1;
        if (down && !up) falling += 1;
      }
      best = Math.max(best, Math.max(rising, falling) / (end - start));
    }
  }
  return best;
}

/** Vrai si un bord se voit sur les quatre côtés du cadre. */
export function hasCard(gray, width, height, rect) {
  const clamp = (value, max) => Math.min(Math.max(value, 0), max - 1);
  const across = (y, x) => gray[clamp(y, height) * width + clamp(x, width)];
  const down = (x, y) => gray[clamp(y, height) * width + clamp(x, width)];
  const band = Math.round(rect.width * BAND);
  const sides = [
    [across, rect.y, rect.height, rect.x],
    [across, rect.y, rect.height, rect.x + rect.width],
    [down, rect.x, rect.width, rect.y],
    [down, rect.x, rect.width, rect.y + rect.height],
  ];
  return sides.every(([pixel, from, length, position]) => sideCoverage(pixel, from, length, position, band) >= COVERAGE);
}

/** Dans le cadre : le mouvement depuis l'image précédente et la netteté. */
export function measure(gray, previous, width, rect) {
  let motion = 0;
  let sharpness = 0;
  let count = 0;
  for (let y = Math.ceil(rect.y) + 1; y < rect.y + rect.height - 1; y += 1) {
    for (let x = Math.ceil(rect.x) + 1; x < rect.x + rect.width - 1; x += 1) {
      const i = y * width + x;
      if (previous) motion += Math.abs(gray[i] - previous[i]);
      sharpness += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]);
      count += 1;
    }
  }
  return { motion: previous ? motion / count : Infinity, sharpness: sharpness / count };
}

/**
 * Déclenche après `frames` images de suite avec une carte immobile, sur une image
 * presque aussi nette que la meilleure de la série (la mise au point a fini).
 */
export function createShutterGate(frames = 6) {
  let held = 0;
  let sharpest = 0;
  return {
    push({ found, motion, sharpness }) {
      if (!found || motion > MAX_MOTION) {
        held = 0;
        sharpest = 0;
        return { progress: 0, fire: false };
      }
      held += 1;
      sharpest = Math.max(sharpest, sharpness);
      return { progress: Math.min(held / frames, 1), fire: held >= frames && sharpness >= sharpest * SHARP_ENOUGH };
    },
  };
}
