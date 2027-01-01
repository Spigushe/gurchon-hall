/**
 * The four corners of a card seen at an angle. From the straight rectangle found by `locateCard`,
 * each side of the coloured frame is fitted separately, with its own slope; the flattening follows
 * from it. Pure functions.
 */
import type { GrayImage } from "./locateCard.ts";

export interface Point {
  x: number;
  y: number;
}

/** Top left, top right, bottom right, bottom left. */
export type Corners = [Point, Point, Point, Point];

/** Place of the frame on the card, as shares of its width and height. */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Top of the illustration of a library card. */
  art: number;
}

/** Minimum contrast of an edge, in grey levels over two pixels. */
const EDGE = 14;
/**
 * A side is searched for within this distance of the rectangle, as a share of the dimension: beyond
 * it, it is another line.
 */
const REACH = 0.025;
/**
 * The top of the illustration, a crisp outline, is searched for further away: it corrects a
 * rectangle placed too low. It needs almost the whole side, otherwise it is something else.
 */
const ART_REACH = 0.05;
const ART_COVER = 0.75;
/** Slope searched for on either side of straight, in degrees, and its step. */
const MAX_ANGLE = 4;
const ANGLE_STEP = 0.25;
/** Below this, the side is too faint: the rectangle's side is kept. */
const MIN_COVER = 0.55;

/** The line `u = at + slope * (t - middle)`, t running along the side. */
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

/** Share of the side that follows a contrast along the line, to within one pixel. */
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
 * The line that best follows this side; when they agree equally, the one closest to the rectangle.
 * Null if none follows it enough.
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

/** Intersection of a vertical side (x as a function of y) and a horizontal one (y as a function of x). */
function cross(vertical: Line, horizontal: Line): Point {
  const a = vertical.at - vertical.slope * vertical.middle;
  const b = horizontal.at - horizontal.slope * horizontal.middle;
  const x = (a + vertical.slope * b) / (1 - vertical.slope * horizontal.slope);
  return { x, y: b + horizontal.slope * x };
}

/** Solves `matrix · h = values` by Gaussian elimination with pivoting. */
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

/** The projection that sends the four `from` points to the four `to` points. */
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

/** The corners of a card whose frame is roughly where `box` says. */
export function fitCorners(
  image: GrayImage,
  box: { x: number; y: number; width: number; height: number },
  frame: Frame,
): Corners {
  const { x, y, width: w, height: h } = box;
  const rows = { from: Math.round(y + h * 0.1), to: Math.round(y + h * 0.88) };
  const columns = { from: Math.round(x + w * 0.1), to: Math.round(x + w * 0.9) };
  const usual = { reach: REACH, minCover: MIN_COVER };
  // A side that cannot be found stays that of the rectangle.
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
