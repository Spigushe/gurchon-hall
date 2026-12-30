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
/** La netteté s'est posée quand les dernières images se tiennent à cet écart de la meilleure. */
const SETTLED = 0.85;
const SHARP_ENOUGH = 0.9;

export function guideRect(width, height) {
  let h = height * FILL;
  let w = h * CARD_RATIO;
  if (w > width * FILL) {
    w = width * FILL;
    h = w / CARD_RATIO;
  }
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/** En dessous, les lignes trouvées ne disent pas assez sûrement que c'est une carte. */
const SURE_CARD = 0.6;

export function isSureCard(box) {
  return Boolean(box) && box.score >= SURE_CARD;
}

/**
 * L'angle, en degrés dans le sens horaire, qui remet debout la carte trouvée par
 * `locateCard` ; 0 pour laisser la photo telle quelle.
 */
export function straightenAngle(box) {
  if (!isSureCard(box)) return 0;
  const angle = box.rotation - box.tilt;
  return angle > 180 ? angle - 360 : angle;
}

/** Les dimensions qui contiennent toute la photo une fois tournée : rien n'est rogné. */
export function turnedSize(width, height, angle) {
  const cos = Math.abs(Math.cos((angle * Math.PI) / 180));
  const sin = Math.abs(Math.sin((angle * Math.PI) / 180));
  return { width: Math.round(width * cos + height * sin), height: Math.round(width * sin + height * cos) };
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
  // Les contrastes de la bande sont calculés une fois, puis relus par chaque droite.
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
      // Les deux sens au même endroit : un grain, pas un bord.
      if (up !== down) marks[(t - start) * size + i] = up ? 1 : 2;
    }
  }
  let best = 0;
  const counts = [0, 0, 0];
  for (const slope of SLOPES) {
    for (let offset = -band; offset <= band; offset += 1) {
      counts[1] = 0;
      counts[2] = 0;
      for (let t = start; t < end; t += 1) {
        const u = Math.round(position + offset + slope * (t - middle));
        counts[marks[(t - start) * size + u - first]] += 1;
      }
      best = Math.max(best, counts[1], counts[2]);
    }
  }
  return best / (end - start);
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

/** Côté d'un pavé de la miniature, en pixels d'analyse. */
const BLOCK = 6;
/** Au-delà de cet écart, c'est une autre carte. Réglé sur les photos du jeu d'étude. */
const OTHER_CARD = 18;

/**
 * La netteté d'un morceau de la trame en pleine résolution : réduite à la taille
 * d'analyse, un léger flou ne se voit plus.
 */
export function sharpnessOf(gray, width) {
  const height = gray.length / width;
  let sum = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      sum += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]);
    }
  }
  return sum / ((width - 2) * (height - 2));
}

/** La miniature du cadre, pour reconnaître la carte qu'on vient de photographier. */
export function cardPrint(gray, width, rect) {
  const columns = Math.floor(rect.width / BLOCK);
  const rows = Math.floor(rect.height / BLOCK);
  const values = new Float32Array(columns * rows);
  for (let y = 0; y < rows * BLOCK; y += 1) {
    for (let x = 0; x < columns * BLOCK; x += 1) {
      const block = Math.floor(y / BLOCK) * columns + Math.floor(x / BLOCK);
      values[block] += gray[(Math.ceil(rect.y) + y) * width + Math.ceil(rect.x) + x] / (BLOCK * BLOCK);
    }
  }
  return { columns, rows, values };
}

/** L'écart entre deux miniatures, au meilleur recalage et à luminosité égale. */
export function printDistance(a, b) {
  const margin = 3;
  let best = Infinity;
  for (let dy = -margin; dy <= margin; dy += 1) {
    for (let dx = -margin; dx <= margin; dx += 1) {
      const differences = [];
      for (let y = margin; y < a.rows - margin; y += 1) {
        for (let x = margin; x < a.columns - margin; x += 1) {
          differences.push(a.values[y * a.columns + x] - b.values[(y + dy) * b.columns + x + dx]);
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
 * En rafale : la carte déjà prise ne l'est pas deux fois. `taken` la retient ;
 * `isNew` dit vrai quand le cadre s'est vidé, ou montre une autre carte.
 */
export function createBurstMemory(empties = 2) {
  let last = null;
  let empty = 0;
  return {
    taken(print) {
      last = print;
      empty = 0;
    },
    isNew(found, print) {
      empty = found ? 0 : empty + 1;
      if (empty >= empties) last = null;
      return !last || (found && printDistance(last, print) > OTHER_CARD);
    },
  };
}

/**
 * Déclenche après `frames` images avec une carte immobile et une netteté posée
 * (la mise au point a fini). Une image ratée ne remet rien à zéro, deux de suite
 * si. Une netteté qui ne se pose pas ne bloque pas : après trois fois `frames`
 * images, la première proche de la meilleure part, et au pire après quatre fois.
 * `waiting` dit ce qui manque : `frame`, `motion`, `focus` ou `hold`.
 */
export function createShutterGate(frames = 4) {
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
      const best = Math.max(...recent);
      const settled = Math.min(...recent) >= best * SETTLED && sharpness >= best * SHARP_ENOUGH;
      const late = held >= frames * 4 || (held >= frames * 3 && sharpness >= best * SHARP_ENOUGH);
      const fire = held >= frames && (settled || late);
      return { progress: Math.min(held / frames, 1), fire, waiting: held >= frames ? "focus" : "hold" };
    },
  };
}
