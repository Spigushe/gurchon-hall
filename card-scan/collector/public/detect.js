// Détection d'une carte dans le cadre de visée, sur une image en niveaux de gris.
// Fonctions pures : ni DOM ni caméra, testées par tests/collector-detect.test.ts.

/** Largeur sur hauteur d'une carte (63 × 88 mm). */
const CARD_RATIO = 63 / 88;
const FILL = 0.8;
/** Écart toléré entre un bord de la carte et le cadre, en part de sa largeur. */
const BAND = 0.14;
const SLOPES = [-0.08, -0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06, 0.08];
const EDGE = 16;
/**
 * Part d'un côté qui doit suivre une même ligne. Trois côtés l'atteignent, le
 * quatrième peut être faible : sur fond sombre, la bordure noire d'une carte se
 * voit mal. Réglé sur les premières photos du jeu d'étude.
 */
const COVERAGE = 0.55;
const WEAKEST = 0.35;
const MAX_MOTION = 8;
/** Décalage, en pixels d'analyse, encore tenu pour un simple tremblement de la main. */
const SHAKE = 3;
const SHARP_ENOUGH = 0.75;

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

/** La part de chaque côté du cadre (gauche, droite, haut, bas) où un bord se voit. */
export function sideCoverages(gray, width, height, rect) {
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
  return sides.map(([pixel, from, length, position]) => sideCoverage(pixel, from, length, position, band));
}

export function looksLikeCard(coverages) {
  const [weakest, second] = [...coverages].sort((a, b) => a - b);
  return weakest >= WEAKEST && second >= COVERAGE;
}

export function hasCard(gray, width, height, rect) {
  return looksLikeCard(sideCoverages(gray, width, height, rect));
}

/** L'écart moyen avec l'image précédente, décalée de (dx, dy), un pixel sur deux. */
function difference(gray, previous, width, rect, dx, dy) {
  let sum = 0;
  let count = 0;
  for (let y = Math.ceil(rect.y) + SHAKE; y < rect.y + rect.height - SHAKE; y += 2) {
    for (let x = Math.ceil(rect.x) + SHAKE; x < rect.x + rect.width - SHAKE; x += 2) {
      sum += Math.abs(gray[y * width + x] - previous[(y + dy) * width + x + dx]);
      count += 1;
    }
  }
  return sum / count;
}

/**
 * Le mouvement qui reste une fois l'image précédente recalée au mieux : le
 * tremblement de la main ne compte pas, une carte qu'on pose ou qu'on change, si.
 */
function motionSince(gray, previous, width, rect) {
  let least = Infinity;
  for (let dy = -SHAKE; dy <= SHAKE; dy += 1) {
    for (let dx = -SHAKE; dx <= SHAKE; dx += 1) {
      least = Math.min(least, difference(gray, previous, width, rect, dx, dy));
    }
  }
  return least;
}

/** Dans le cadre : le mouvement depuis l'image précédente et la netteté. */
export function measure(gray, previous, width, rect) {
  let sharpness = 0;
  let count = 0;
  for (let y = Math.ceil(rect.y) + 1; y < rect.y + rect.height - 1; y += 1) {
    for (let x = Math.ceil(rect.x) + 1; x < rect.x + rect.width - 1; x += 1) {
      const i = y * width + x;
      sharpness += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]);
      count += 1;
    }
  }
  const motion = previous ? motionSince(gray, previous, width, rect) : Infinity;
  return { motion, sharpness: sharpness / count };
}

/** En rafale : vrai quand la carte photographiée a quitté le cadre, `frames` images de suite. */
export function createRearm(frames = 3) {
  let empty = 0;
  return (found) => {
    empty = found ? 0 : empty + 1;
    return empty >= frames;
  };
}

/**
 * Déclenche après `frames` images avec une carte immobile, sur une image presque
 * aussi nette que les dernières (la mise au point a fini). Une image ratée ne
 * remet rien à zéro, deux de suite si ; et après deux fois `frames` images, la
 * netteté ne retient plus. `waiting` dit ce qui manque : `frame`, `motion`,
 * `focus` ou `hold`.
 */
export function createShutterGate(frames = 5) {
  let held = 0;
  let missed = 0;
  let recent = [];
  return {
    push({ found, motion, sharpness }) {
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
      const sharp = sharpness >= Math.max(...recent) * SHARP_ENOUGH;
      const fire = held >= frames && (sharp || held >= frames * 2);
      return { progress: Math.min(held / frames, 1), fire, sharp, waiting: held >= frames ? "focus" : "hold" };
    },
  };
}
