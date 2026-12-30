/**
 * Localise la carte dans une photo. La bordure noire se voit mal sur un fond
 * sombre : on cherche le cadre coloré qu'elle entoure, et la ligne qui sépare la
 * colonne des symboles, puis on en déduit le contour de la carte. Fonctions pures
 * sur une image en niveaux de gris, sans DOM ni décodage d'image.
 *
 * Prévu pour une image d'environ 360 px de large : assez pour les bords, et la
 * recherche reste courte.
 */
import { fitCorners, homography } from "./corners.ts";
import type { Corners } from "./corners.ts";

export interface GrayImage {
  width: number;
  height: number;
  /** Un octet par pixel, ligne après ligne. */
  data: Uint8Array;
}

export interface CardBox {
  /**
   * Quart de tour, en degrés dans le sens horaire, à appliquer à la photo pour
   * mettre la carte debout.
   */
  rotation: 0 | 90 | 270;
  /**
   * Inclinaison restante de la carte après ce quart de tour, en degrés, positive
   * dans le sens horaire ; 0 si elle est négligeable. `x`, `y`, `width` et
   * `height` sont donnés dans la photo redressée (`straighten`).
   */
  tilt: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Part moyenne des cinq lignes cherchées qui suit un contraste, de 0 à 1. */
  score: number;
  /**
   * Les coins de la carte dans la photo redressée : ils suivent la perspective,
   * que le rectangle ignore.
   */
  corners: Corners;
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
/**
 * Bords latéraux de l'illustration d'une carte de bibliothèque, qui commencent à
 * sa hauteur. Leur place varie un peu d'une extension à l'autre.
 */
const ART_SIDES = [
  [0.199, 0.211, 0.222],
  [0.94, 0.951],
];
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

/** Inclinaison cherchée de part et d'autre de la verticale, en degrés. */
const MAX_TILT = 8;
/** L'angle se cherche au degré, puis au quart de degré autour du meilleur. */
const TILT_STEP = 0.25;
/** En dessous, la tolérance sur les bords suffit : la photo n'est pas rééchantillonnée. */
const MIN_TILT = 1.5;
/** En dessous, la carte n'est pas trouvée avec assurance. */
export const SURE_CARD = 0.6;
/**
 * Carte nettement de travers : les lignes ne se suivent plus, et il n'en sort
 * rien, ou un cadre intérieur à peine noté. Sous `CONFIDENT`, la recherche
 * reprend sur la photo tournée de ces angles.
 */
const CONFIDENT = 0.72;
/** Ce qu'une reprise doit gagner pour remplacer une carte déjà sûre. */
const BETTER = 0.08;
const WIDE_TILTS = [-16, 16, -32, 32, -45, 45];
/** Posée de travers, la carte est souvent cadrée de plus loin : on l'accepte plus petite. */
const WIDE_MIN_WIDTH = 0.38;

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

/** Le gris en un point quelconque, interpolé entre les pixels voisins ; hors de la photo, le bord. */
function sample({ width, height, data }: GrayImage, x: number, y: number): number {
  const sx = Math.min(width - 1, Math.max(0, x));
  const sy = Math.min(height - 1, Math.max(0, y));
  const left = Math.floor(sx);
  const top = Math.floor(sy);
  const right = Math.min(width - 1, left + 1);
  const bottom = Math.min(height - 1, top + 1);
  const fx = sx - left;
  const fy = sy - top;
  const above = data[top * width + left]! * (1 - fx) + data[top * width + right]! * fx;
  const below = data[bottom * width + left]! * (1 - fx) + data[bottom * width + right]! * fx;
  return Math.round(above * (1 - fy) + below * fy);
}

/**
 * La photo redressée de `tilt` degrés autour de son centre, en interpolant entre
 * les pixels voisins. Ce qui vient de hors de la photo en prolonge le bord, pour
 * ne pas y créer de contraste.
 */
function deskew(image: GrayImage, tilt: number): GrayImage {
  if (tilt === 0) return image;
  const { width, height, data } = image;
  const straight = new Uint8Array(data.length);
  const cos = Math.cos((tilt * Math.PI) / 180);
  const sin = Math.sin((tilt * Math.PI) / 180);
  for (let y = 0; y < height; y += 1) {
    const dy = y - height / 2;
    for (let x = 0; x < width; x += 1) {
      const dx = x - width / 2;
      straight[y * width + x] = sample(image, width / 2 + dx * cos - dy * sin, height / 2 + dx * sin + dy * cos);
    }
  }
  return { width, height, data: straight };
}

/** La photo comme `locateCard` l'a vue : carte debout et redressée. */
export function straighten(image: GrayImage, { rotation, tilt }: Pick<CardBox, "rotation" | "tilt">): GrayImage {
  return deskew(rotateGray(image, rotation), tilt);
}

/**
 * Angle des lignes de la carte : celui sous lequel les points de bord situés dans
 * le rectangle se rassemblent le mieux en colonnes et en rangées.
 */
function estimateTilt(image: GrayImage, box: Rectangle): number {
  const { width, height, data } = image;
  // Positions des points de bord par rapport au centre, x puis y.
  const vertical: number[] = [];
  const horizontal: number[] = [];
  const margin = Math.round(box.width * 0.04);
  const [left, right] = [Math.max(1, box.x - margin), Math.min(width - 1, box.x + box.width + margin)];
  const [top, bottom] = [Math.max(1, box.y - margin), Math.min(height - 1, box.y + box.height + margin)];
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const i = y * width + x;
      const gx = Math.abs(data[i + 1]! - data[i - 1]!);
      const gy = Math.abs(data[i + width]! - data[i - width]!);
      if (gx > EDGE && gx >= gy) vertical.push(x - cx, y - cy);
      else if (gy > EDGE) horizontal.push(x - cx, y - cy);
    }
  }
  const size = 2 * (width + height);
  const columns = new Int32Array(size);
  const rows = new Int32Array(size);
  const agreement = (tilt: number) => {
    const slope = Math.tan((tilt * Math.PI) / 180);
    columns.fill(0);
    rows.fill(0);
    for (let i = 0; i < vertical.length; i += 2) {
      const bin = Math.round(vertical[i]! + vertical[i + 1]! * slope) + size / 2;
      columns[bin] = columns[bin]! + 1;
    }
    for (let i = 0; i < horizontal.length; i += 2) {
      const bin = Math.round(horizontal[i + 1]! - horizontal[i]! * slope) + size / 2;
      rows[bin] = rows[bin]! + 1;
    }
    let score = 0;
    for (let bin = 0; bin < size; bin += 1) score += columns[bin]! ** 2 + rows[bin]! ** 2;
    return score;
  };
  // Le droit d'abord : à accord égal, il reste.
  let best = 0;
  let bestScore = agreement(0);
  const search = (from: number, to: number, step: number) => {
    for (let tilt = from; tilt <= to; tilt += step) {
      const score = agreement(tilt);
      if (score > bestScore) {
        bestScore = score;
        best = tilt;
      }
    }
  };
  search(-MAX_TILT, MAX_TILT, 1);
  search(best - 1 + TILT_STEP, best + 1 - TILT_STEP, TILT_STEP);
  return best;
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

/** Le rectangle seul : les coins s'ajustent une fois l'orientation arrêtée. */
type Rectangle = Omit<CardBox, "corners">;

interface Found {
  box: Rectangle;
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
  const box = locateRectangle(image);
  return box && { ...box, corners: fitCorners(straighten(image, box), box, { ...FRAME, art: LIBRARY_LINES[0]! }) };
}

/**
 * La carte remise à plat d'après ses coins, sur `width` pixels de large : le
 * titre, le symbole et le copyright y sont toujours à la même place.
 */
export function flatten(image: GrayImage, box: CardBox, width = image.width): GrayImage {
  const source = straighten(image, box);
  const height = Math.round(width / CARD_RATIO);
  const onPhoto = homography(
    [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ],
    box.corners,
  );
  const flat = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const point = onPhoto({ x: x + 0.5, y: y + 0.5 });
      flat[y * width + x] = sample(source, point.x - 0.5, point.y - 0.5);
    }
  }
  return { width, height, data: flat };
}

function locateRectangle(image: GrayImage): Rectangle | null {
  let best = locateNearlyStraight(image);
  if (best && best.score >= CONFIDENT) return best;
  // La barre à dépasser : le seuil de sûreté, ou mieux que la carte déjà sûre.
  const bar = best && best.score >= SURE_CARD ? best.score + BETTER : SURE_CARD;
  for (const turn of WIDE_TILTS) {
    const found = locateNearlyStraight(deskew(image, turn), WIDE_MIN_WIDTH);
    // Une carte sûre seulement : à défaut, le premier rectangle reste.
    if (found && found.score >= bar && (!best || (found.score > best.score && found.width >= best.width * 0.9))) {
      best = { ...found, tilt: found.tilt + turn };
    }
  }
  return best;
}

/** La carte à peu près droite, dans la limite de l'inclinaison que `estimateTilt` cherche. */
function locateNearlyStraight(image: GrayImage, minWidth = MIN_WIDTH): Rectangle | null {
  const upright = locateUpright(image, 0, minWidth);
  let best = upright;
  const sideways: Rectangle[] = [];
  for (const rotation of [90, 270] as const) {
    const found = locateUpright(rotateGray(image, rotation), rotation, minWidth);
    if (!found) continue;
    sideways.push(found.box);
    if (upright && found.box.width < upright.box.width) continue;
    if (!best || found.rank > best.rank) best = found;
  }
  if (!best) return null;

  const box = best.box.rotation === 0 ? best.box : rightWayUp(image, sideways);
  const turned = rotateGray(image, box.rotation);
  const tilt = estimateTilt(turned, box);
  if (Math.abs(tilt) < MIN_TILT) return box;
  const straight = locateUpright(deskew(turned, tilt), box.rotation, minWidth);
  return straight ? { ...straight.box, tilt } : box;
}

/**
 * Le sens d'une carte couchée. Le cadre est presque le même à l'envers, et les
 * deux notes se valent : on départage sur ce qui ne l'est pas, la colonne à
 * gauche et les lignes de la bibliothèque, là où chaque sens place la carte.
 */
function rightWayUp(image: GrayImage, candidates: Rectangle[]): Rectangle {
  const marks = ({ rotation, x, y, width: w, height: h }: Rectangle) => {
    const { side, edge } = reader(rotateGray(image, rotation), FINE_SLACK);
    const [from, to] = inner(y + Math.round(h * FRAME.top), Math.round(h * (FRAME.bottom - FRAME.top)));
    const [start, end] = inner(x + Math.round(w * FRAME.column), Math.round(w * (FRAME.right - FRAME.column)));
    const column = side(x + Math.round(w * FRAME.column), from, to);
    return LIBRARY_LINES.reduce((sum, part) => sum + edge(y + Math.round(h * part), start, end), column);
  };
  return candidates.reduce((best, candidate) => (marks(candidate) > marks(best) ? candidate : best));
}

/**
 * Cherche la carte dont le cadre et la ligne de colonne suivent le mieux les
 * contrastes de la photo. À accord comparable, la plus grande l'emporte : un
 * cadre intérieur (illustration, texte) ne doit pas passer devant.
 */
function locateUpright(image: GrayImage, rotation: CardBox["rotation"], minWidth: number): Found | null {
  const { width, height } = image;
  const short = Math.min(width, height);
  const coarse = reader(image, SLACK);

  let best: Rectangle | null = null;
  let bestRank = 0;
  for (let w = Math.ceil(short * minWidth); w < width; w += 2) {
    const h = Math.round(w / CARD_RATIO);
    if (h >= height) break;
    const score = frameLines(coarse, w);
    for (let y = 0; y + h < height; y += 2) {
      for (let x = 0; x + w < width; x += 2) {
        const found = score(x, y);
        const rank = found.strength * Math.sqrt(w / short);
        if (rank > bestRank) {
          bestRank = rank;
          best = { rotation, tilt: 0, x, y, width: w, height: h, score: found.score };
        }
      }
    }
  }
  if (!best) return null;
  const fine = reader(image, FINE_SLACK);
  return { box: alignVertically(image, fine, adjust(image, fine, best)), rank: bestRank };
}

/** Reprend au pixel près la largeur et la position autour du rectangle trouvé. */
function adjust(image: GrayImage, fine: ReturnType<typeof reader>, rough: Rectangle): Rectangle {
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
function alignVertically(image: GrayImage, { side, edge }: ReturnType<typeof reader>, box: Rectangle): Rectangle {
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
  const artSides = (y: number, from: number, to: number) => {
    const first = Math.max(0, Math.round(y + h * from));
    const last = Math.min(height, Math.round(y + h * to));
    if (last <= first) return 0;
    const best = (places: number[]) => Math.max(...places.map((part) => side(x + Math.round(w * part), first, last)));
    return (best(ART_SIDES[0]!) + best(ART_SIDES[1]!)) / 2;
  };
  const artTop = LIBRARY_LINES[0]!;
  const ends = (y: number) =>
    along(y, FRAME.top + 0.005, FRAME.top + 0.09) -
    along(y, FRAME.top - 0.07, FRAME.top - 0.005) +
    along(y, FRAME.bottom - 0.07, FRAME.bottom - 0.005) -
    along(y, FRAME.bottom + 0.005, FRAME.bottom + 0.065) +
    // Les bords de l'illustration sont là sous son haut, et pas au-dessus : pris
    // pour le haut du cadre, il mettrait le titre hors de la carte.
    artSides(y, artTop + 0.01, artTop + 0.085) -
    artSides(y, artTop - 0.075, artTop - 0.01) +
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
