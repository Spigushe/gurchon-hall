/**
 * Les quatre coins d'une carte vue de biais. Depuis le rectangle droit trouvé par
 * `locateCard`, chaque côté du cadre coloré s'ajuste séparément, avec sa propre
 * pente ; la remise à plat s'en déduit. Fonctions pures.
 */
import type { GrayImage } from "./locateCard.ts";

export interface Point {
  x: number;
  y: number;
}

/** Haut gauche, haut droit, bas droit, bas gauche. */
export type Corners = [Point, Point, Point, Point];

/** Place du cadre sur la carte, en parts de sa largeur et de sa hauteur. */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Haut de l'illustration d'une carte de bibliothèque. */
  art: number;
}

/** Contraste minimal d'un bord, en niveaux de gris sur deux pixels. */
const EDGE = 14;
/** Un côté se cherche à cet écart du rectangle, en part de la dimension : au-delà, c'est une autre ligne. */
const REACH = 0.025;
/**
 * Le haut de l'illustration, contour net, se cherche plus loin : il rattrape un
 * rectangle posé trop bas. Il lui faut presque tout le côté, sinon ce n'est pas lui.
 */
const ART_REACH = 0.05;
const ART_COVER = 0.75;
/** Pente cherchée de part et d'autre du droit, en degrés, et son pas. */
const MAX_ANGLE = 4;
const ANGLE_STEP = 0.25;
/** En dessous, le côté est trop peu visible : celui du rectangle est gardé. */
const MIN_COVER = 0.55;

/** La droite `u = at + slope * (t - middle)`, t courant le long du côté. */
interface Line {
  at: number;
  slope: number;
  middle: number;
}

interface Side {
  vertical: boolean;
  at: number;
  from: number;
  to: number;
  size: number;
  reach: number;
  minCover: number;
}

function isEdge({ width, height, data }: GrayImage, x: number, y: number, vertical: boolean): boolean {
  if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return false;
  const i = y * width + x;
  const step = Math.abs(data[i + (vertical ? 1 : width)]! - data[i - (vertical ? 1 : width)]!);
  return step > EDGE;
}

/** Part du côté qui suit un contraste le long de la droite, à un pixel près. */
function cover(image: GrayImage, { vertical, from, to }: Side, line: Line): number {
  let hits = 0;
  for (let t = from; t < to; t += 1) {
    const u = Math.round(line.at + line.slope * (t - line.middle));
    for (let d = -1; d <= 1; d += 1) {
      if (isEdge(image, vertical ? u + d : t, vertical ? t : u + d, vertical)) {
        hits += 1;
        break;
      }
    }
  }
  return hits / Math.max(1, to - from);
}

/**
 * La droite qui suit le mieux ce côté ; à accord comparable, la plus proche du
 * rectangle. Nulle si aucune ne le suit assez.
 */
function fitSide(image: GrayImage, side: Side): Line | null {
  const middle = (side.from + side.to) / 2;
  const reach = Math.round(side.size * side.reach);
  let best: Line | null = null;
  let bestRank = -1;
  for (let angle = -MAX_ANGLE; angle <= MAX_ANGLE; angle += ANGLE_STEP) {
    const slope = Math.tan((angle * Math.PI) / 180);
    for (let offset = -reach; offset <= reach; offset += 1) {
      const line = { at: side.at + offset, slope, middle };
      const covered = cover(image, side, line);
      const rank = covered - (0.03 * Math.abs(offset)) / Math.max(1, reach) - (0.02 * Math.abs(angle)) / MAX_ANGLE;
      if (covered >= side.minCover && rank > bestRank) {
        bestRank = rank;
        best = line;
      }
    }
  }
  return best;
}

/** Croisement d'un côté vertical (x selon y) et d'un côté horizontal (y selon x). */
function cross(vertical: Line, horizontal: Line): Point {
  const a = vertical.at - vertical.slope * vertical.middle;
  const b = horizontal.at - horizontal.slope * horizontal.middle;
  const x = (a + vertical.slope * b) / (1 - vertical.slope * horizontal.slope);
  return { x, y: b + horizontal.slope * x };
}

/** Résout `matrix · h = values` par élimination de Gauss avec pivot. */
function solve(matrix: number[][], values: number[]): number[] {
  const rows = matrix.map((row, i) => [...row, values[i]!]);
  const size = values.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row]![column]!) > Math.abs(rows[pivot]![column]!)) pivot = row;
    }
    [rows[column], rows[pivot]] = [rows[pivot]!, rows[column]!];
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row]![column]! / rows[column]![column]!;
      for (let k = column; k <= size; k += 1) rows[row]![k]! -= factor * rows[column]![k]!;
    }
  }
  return rows.map((row, i) => row[size]! / row[i]!);
}

/** La projection qui envoie les quatre points `from` sur les quatre points `to`. */
export function homography(from: Corners, to: Corners): (point: Point) => Point {
  const matrix: number[][] = [];
  const values: number[] = [];
  from.forEach(({ x, y }, i) => {
    const target = to[i]!;
    matrix.push([x, y, 1, 0, 0, 0, -x * target.x, -y * target.x]);
    matrix.push([0, 0, 0, x, y, 1, -x * target.y, -y * target.y]);
    values.push(target.x, target.y);
  });
  const h = solve(matrix, values);
  return ({ x, y }) => {
    const w = h[6]! * x + h[7]! * y + 1;
    return { x: (h[0]! * x + h[1]! * y + h[2]!) / w, y: (h[3]! * x + h[4]! * y + h[5]!) / w };
  };
}

/** Les coins d'une carte dont le cadre est à peu près à la place que dit `box`. */
export function fitCorners(
  image: GrayImage,
  box: { x: number; y: number; width: number; height: number },
  frame: Frame,
): Corners {
  const { x, y, width: w, height: h } = box;
  const rows = { from: Math.round(y + h * 0.1), to: Math.round(y + h * 0.88) };
  const columns = { from: Math.round(x + w * 0.1), to: Math.round(x + w * 0.9) };
  const usual = { reach: REACH, minCover: MIN_COVER };
  // Un côté introuvable reste celui du rectangle.
  const vertical = (part: number): Line => {
    const side = { vertical: true, at: x + w * part, size: w, ...rows, ...usual };
    return fitSide(image, side) ?? { at: side.at, slope: 0, middle: (rows.from + rows.to) / 2 };
  };
  const horizontal = (part: number, search = usual, span = columns): Line | null =>
    fitSide(image, { vertical: false, at: y + h * part, size: h, ...span, ...search });
  const flat = (part: number): Line => ({ at: y + h * part, slope: 0, middle: (columns.from + columns.to) / 2 });

  const left = vertical(frame.left);
  const right = vertical(frame.right);
  const bottom = horizontal(frame.bottom) ?? flat(frame.bottom);
  const art = horizontal(
    frame.art,
    { reach: ART_REACH, minCover: ART_COVER },
    { from: Math.round(x + w * 0.24), to: Math.round(x + w * 0.9) },
  );
  const upper = art ? frame.art : frame.top;
  const top = art ?? horizontal(frame.top) ?? flat(frame.top);
  const onCard = homography(
    [
      { x: frame.left, y: upper },
      { x: frame.right, y: upper },
      { x: frame.right, y: frame.bottom },
      { x: frame.left, y: frame.bottom },
    ],
    [cross(left, top), cross(right, top), cross(right, bottom), cross(left, bottom)],
  );
  return [onCard({ x: 0, y: 0 }), onCard({ x: 1, y: 0 }), onCard({ x: 1, y: 1 }), onCard({ x: 0, y: 1 })];
}
