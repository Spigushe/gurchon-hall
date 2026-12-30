/**
 * Localise la carte dans une photo. La bordure noire se voit mal sur un fond
 * sombre : on cherche le cadre coloré qu'elle entoure, et la ligne qui sépare la
 * colonne des symboles, puis on en déduit le contour de la carte. Fonctions pures
 * sur une image en niveaux de gris, sans DOM ni décodage d'image.
 *
 * Prévu pour une image d'environ 360 px de large : assez pour les bords, et la
 * recherche reste courte.
 */

export interface GrayImage {
  width: number;
  height: number;
  /** Un octet par pixel, ligne après ligne. */
  data: Uint8Array;
}

export interface CardBox {
  /**
   * Quart de tour, en degrés dans le sens horaire, à appliquer à la photo pour
   * mettre la carte debout. `x`, `y`, `width` et `height` sont donnés dans la
   * photo ainsi tournée.
   */
  rotation: 0 | 90 | 270;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Part moyenne des cinq lignes cherchées qui suit un contraste, de 0 à 1. */
  score: number;
}

/** Largeur sur hauteur d'une carte (63 × 88 mm). */
const CARD_RATIO = 63 / 88;
/**
 * Place des lignes sur une carte, en parts de sa largeur et de sa hauteur,
 * relevée sur des scans de krcg d'extensions récentes, vampires et bibliothèque.
 */
const FRAME = { left: 0.039, right: 0.957, top: 0.029, bottom: 0.93, column: 0.175 };
/**
 * Lignes horizontales propres à une carte de bibliothèque : haut et bas de
 * l'illustration, haut de la boîte de texte. Très franches, elles fixent la hauteur.
 */
const LIBRARY_LINES = [0.105, 0.572, 0.624];
/** Contraste minimal d'un bord, en niveaux de gris sur deux pixels. */
const EDGE = 14;
/** Écart toléré d'un bord à la droite : inclinaison et perspective légères. */
const SLACK = 2;
/** À l'ajustement, la tolérance se resserre : large, elle grossit le rectangle. */
const FINE_SLACK = 1;
/** La carte cherchée occupe au moins cette part du petit côté de la photo. */
const MIN_WIDTH = 0.45;
/** Glissement vertical corrigé au second passage, en part de la hauteur. */
const SHIFT = 0.1;

/** Cumuls, le long de chaque colonne ou de chaque ligne, des points de bord. */
function edgeSums(image: GrayImage, vertical: boolean, slack: number): Int32Array {
  const { width, height, data } = image;
  const marks = new Uint8Array(width * height);
  const across = vertical ? 1 : width;
  const along = vertical ? width : 1;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const step = Math.abs(data[i + across]! - data[i - across]!);
      if (step <= EDGE || step < Math.abs(data[i + along]! - data[i - along]!)) continue;
      for (let d = -slack; d <= slack; d += 1) {
        const j = i + d * across;
        if (j >= 0 && j < marks.length) marks[j] = 1;
      }
    }
  }
  // Une case de plus en tête de chaque colonne (ou ligne) pour les différences.
  const sums = new Int32Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const previous = vertical ? sums[y * stride + x]! : sums[(y + 1) * stride + x]!;
      sums[(y + 1) * stride + (vertical ? x : x + 1)] = previous + marks[y * width + x]!;
    }
  }
  return sums;
}

/** Les coins sont arrondis : chaque ligne se juge sans ses extrémités. */
function inner(from: number, length: number): [number, number] {
  return [Math.round(from + length * 0.06), Math.round(from + length * 0.94)];
}

/** La photo tournée d'un quart de tour, dans le sens horaire (90) ou inverse (270). */
export function rotateGray(image: GrayImage, rotation: CardBox["rotation"]): GrayImage {
  if (rotation === 0) return image;
  const { width, height, data } = image;
  const turned = new Uint8Array(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const to = rotation === 90 ? x * height + (height - 1 - y) : (width - 1 - x) * height + y;
      turned[to] = data[y * width + x]!;
    }
  }
  return { width: height, height: width, data: turned };
}

/** Part d'une colonne ou d'une rangée qui suit un contraste. */
function reader(image: GrayImage, slack: number) {
  const columns = edgeSums(image, true, slack);
  const rows = edgeSums(image, false, slack);
  const stride = image.width + 1;
  return {
    side: (x: number, from: number, to: number) =>
      (columns[to * stride + x]! - columns[from * stride + x]!) / (to - from),
    edge: (y: number, from: number, to: number) =>
      (rows[(y + 1) * stride + to]! - rows[(y + 1) * stride + from]!) / (to - from),
  };
}

/** Notation des cinq lignes pour une carte de largeur donnée, posée en (x, y). */
function frameLines({ side, edge }: ReturnType<typeof reader>, w: number) {
  const h = Math.round(w / CARD_RATIO);
  const left = Math.round(w * FRAME.left);
  const right = Math.round(w * FRAME.right);
  const top = Math.round(h * FRAME.top);
  const bottom = Math.round(h * FRAME.bottom);
  const column = Math.round(w * FRAME.column);
  return (x: number, y: number) => {
    const [from, to] = inner(y + top, bottom - top);
    const [start, end] = inner(x + left, right - left);
    const a = side(x + left, from, to);
    const b = side(x + right, from, to);
    const c = side(x + column, from, to);
    const d = edge(y + top, start, end);
    const e = edge(y + bottom, start, end);
    const total = a + b + c + d + e;
    // La ligne la plus faible pèse double : quatre lignes sur cinq ne font pas une carte.
    return { score: total / 5, strength: (total + Math.min(a, b, c, d, e)) / 6 };
  };
}

interface Found {
  box: CardBox;
  /** Accord des lignes, pondéré par la taille : sert à choisir entre orientations. */
  rank: number;
}

/**
 * Cherche la carte dans les trois orientations où elle se photographie, debout
 * ou couchée d'un côté ou de l'autre. La carte à l'envers n'est pas cherchée.
 *
 * Couchée, la carte ne l'emporte que si elle n'est pas plus petite que la carte
 * vue debout : sinon c'est un cadre intérieur de cette dernière.
 */
export function locateCard(image: GrayImage): CardBox | null {
  const upright = locateUpright(image, 0);
  let best = upright;
  for (const rotation of [90, 270] as const) {
    const found = locateUpright(rotateGray(image, rotation), rotation);
    if (!found || (upright && found.box.width < upright.box.width)) continue;
    if (!best || found.rank > best.rank) best = found;
  }
  return best?.box ?? null;
}

/**
 * Cherche la carte dont le cadre et la ligne de colonne suivent le mieux les
 * contrastes de la photo. À accord comparable, la plus grande l'emporte : un
 * cadre intérieur (illustration, texte) ne doit pas passer devant.
 */
function locateUpright(image: GrayImage, rotation: CardBox["rotation"]): Found | null {
  const { width, height } = image;
  const short = Math.min(width, height);
  const coarse = reader(image, SLACK);

  let best: CardBox | null = null;
  let bestRank = 0;
  for (let w = Math.ceil(short * MIN_WIDTH); w < width; w += 2) {
    const h = Math.round(w / CARD_RATIO);
    if (h >= height) break;
    const score = frameLines(coarse, w);
    for (let y = 0; y + h < height; y += 2) {
      for (let x = 0; x + w < width; x += 2) {
        const found = score(x, y);
        const rank = found.strength * Math.sqrt(w / short);
        if (rank > bestRank) {
          bestRank = rank;
          best = { rotation, x, y, width: w, height: h, score: found.score };
        }
      }
    }
  }
  if (!best) return null;
  const fine = reader(image, FINE_SLACK);
  return { box: alignVertically(image, fine, adjust(image, fine, best)), rank: bestRank };
}

/** Reprend au pixel près la largeur et la position autour du rectangle trouvé. */
function adjust(image: GrayImage, fine: ReturnType<typeof reader>, rough: CardBox): CardBox {
  let best = rough;
  let strength = 0;
  for (let w = Math.max(1, rough.width - 18); w <= rough.width + 4; w += 1) {
    const h = Math.round(w / CARD_RATIO);
    const score = frameLines(fine, w);
    for (let y = Math.max(0, rough.y - 4); y <= Math.min(image.height - h - 1, rough.y + 14); y += 1) {
      for (let x = Math.max(0, rough.x - 4); x <= Math.min(image.width - w - 1, rough.x + 14); x += 1) {
        const found = score(x, y);
        if (found.strength > strength) {
          strength = found.strength;
          best = { ...rough, x, y, width: w, height: h, score: found.score };
        }
      }
    }
  }
  return best;
}

/**
 * Un fond sombre efface souvent le haut du cadre : la hauteur se cale alors sur
 * l'endroit où les lignes verticales du cadre commencent et s'arrêtent.
 */
function alignVertically(image: GrayImage, { side, edge }: ReturnType<typeof reader>, box: CardBox): CardBox {
  const { height } = image;
  const { x, width: w, height: h } = box;
  const verticals = [FRAME.left, FRAME.right, FRAME.column].map((part) => x + Math.round(w * part));
  const along = (y: number, from: number, to: number) => {
    const first = Math.max(0, Math.round(y + h * from));
    const last = Math.min(height, Math.round(y + h * to));
    // Hors de la photo, rien n'est vu.
    return last > first ? verticals.reduce((sum, v) => sum + side(v, first, last), 0) / verticals.length : 0;
  };
  const [start, end] = inner(x + Math.round(w * FRAME.left), Math.round(w * (FRAME.right - FRAME.left)));
  const ends = (y: number) =>
    along(y, FRAME.top + 0.005, FRAME.top + 0.09) -
    along(y, FRAME.top - 0.07, FRAME.top - 0.005) +
    along(y, FRAME.bottom - 0.07, FRAME.bottom - 0.005) -
    along(y, FRAME.bottom + 0.005, FRAME.bottom + 0.065) +
    edge(y + Math.round(h * FRAME.top), start, end) +
    edge(y + Math.round(h * FRAME.bottom), start, end) +
    // Absentes d'un vampire, ces lignes n'y pèsent alors pour aucune hauteur.
    LIBRARY_LINES.reduce((sum, part) => sum + edge(y + Math.round(h * part), start, end), 0);
  const reach = Math.round(h * SHIFT);
  let shifted = box.y;
  let shiftedRank = ends(box.y);
  for (let y = Math.max(0, box.y - reach); y <= Math.min(height - h - 1, box.y + reach); y += 1) {
    const rank = ends(y);
    if (rank > shiftedRank) {
      shiftedRank = rank;
      shifted = y;
    }
  }
  return { ...box, y: shifted };
}
