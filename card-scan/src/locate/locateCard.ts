/**
 * Locates the card in a photo. The black border is hard to see on a dark background: the search is
 * for the coloured frame inside it and the line that bounds the column of symbols, from which the
 * card's outline is deduced. Pure functions on a greyscale image, without DOM or image decoding.
 *
 * Meant for an image about 360 px wide: enough for the edges, and the search stays short.
 */
import { fitCorners, homography } from "./corners.ts";
import type { Corners } from "./corners.ts";

export interface GrayImage {
  width: number;
  height: number;
  /** One byte per pixel, row after row. */
  data: Uint8Array;
}

export interface CardBox {
  /** Quarter turn, in degrees clockwise, to apply to the photo to set the card upright. */
  rotation: 0 | 90 | 270;
  /**
   * Tilt left after this quarter turn, in degrees, positive clockwise; 0 if negligible. `x`, `y`,
   * `width` and `height` are given in the straightened photo (`straighten`).
   */
  tilt: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Mean share of the five lines searched for that follows a contrast, from 0 to 1. */
  score: number;
  /**
   * The card's corners in the straightened photo: they follow the perspective, which the rectangle
   * ignores.
   */
  corners: Corners;
}

/** Width over height of a card (63 × 88 mm). */
const CARD_RATIO = 63 / 88;
/**
 * Place of the lines on a card, as shares of its width and height, measured on krcg scans of recent
 * sets, crypt and library.
 */
const FRAME = { left: 0.039, right: 0.957, top: 0.029, bottom: 0.93, column: 0.175 };
/**
 * Horizontal lines specific to a library card: top and bottom of the illustration, top of the text
 * box. Very crisp, they set the height.
 */
const LIBRARY_LINES = [0.105, 0.572, 0.624];
/**
 * Side edges of a library card's illustration, which start at its height. Their place varies
 * slightly from one set to another.
 */
const ART_SIDES = [
  [0.199, 0.211, 0.222],
  [0.94, 0.951],
];
/** Minimum contrast of an edge, in grey levels over two pixels. */
const EDGE = 14;
/** Tolerated gap between an edge and the straight line: slight tilt and perspective. */
const SLACK = 2;
/** When fitting, the tolerance tightens: a wide one enlarges the rectangle. */
const FINE_SLACK = 1;
/** The card searched for takes up at least this share of the photo's short side. */
const MIN_WIDTH = 0.45;
/** Vertical slip corrected on the second pass, as a share of the height. */
const SHIFT = 0.1;

/** Tilt searched for on either side of vertical, in degrees. */
const MAX_TILT = 8;
/** The angle is searched for by degrees, then by quarters of a degree around the best one. */
const TILT_STEP = 0.25;
/** Below this, the tolerance on the edges is enough: the photo is not resampled. */
const MIN_TILT = 1.5;
/** Below this, the card is not found with confidence. */
export const SURE_CARD = 0.6;
/**
 * Card clearly askew: the lines can no longer be followed, and the search finds nothing, or an
 * inner frame with a poor score. Below `CONFIDENT`, it starts again on the photo turned by these
 * angles.
 */
const CONFIDENT = 0.72;
/** What a new attempt must gain to replace a card that is already sure. */
const BETTER = 0.08;
const WIDE_TILTS = [-16, 16, -32, 32, -45, 45];
/** A card laid askew is often framed from further away: a smaller one is accepted. */
const WIDE_MIN_WIDTH = 0.38;

/** Running totals of the edge points, along each column or each row. */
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
  // One extra cell at the head of each column (or row) for the differences.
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

/** The corners are rounded: each line is judged without its ends. */
function inner(from: number, length: number): [number, number] {
  return [Math.round(from + length * 0.06), Math.round(from + length * 0.94)];
}

/** The photo turned by a quarter turn, clockwise (90) or counterclockwise (270). */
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

/** The grey at any point, interpolated between neighbouring pixels; outside the photo, the border. */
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
 * The photo straightened by `tilt` degrees around its centre, interpolating between neighbouring
 * pixels. What comes from outside the photo extends its border, so as not to create contrast there.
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

/** The photo as `locateCard` saw it: card upright and straightened. */
export function straighten(image: GrayImage, { rotation, tilt }: Pick<CardBox, "rotation" | "tilt">): GrayImage {
  return deskew(rotateGray(image, rotation), tilt);
}

/**
 * Angle of the card's lines: the one at which the edge points inside the rectangle best gather into
 * columns and rows.
 */
function estimateTilt(image: GrayImage, box: Rectangle): number {
  const { width, height, data } = image;
  // Positions of the edge points relative to the centre, x then y.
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
  // Straight first: when they agree equally, it stays.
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

/** Share of a column or a row that follows a contrast. */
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

/** Scores the five lines for a card of a given width placed at (x, y). */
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
    // The weakest line counts double: four lines out of five do not make a card.
    return { score: total / 5, strength: (total + Math.min(a, b, c, d, e)) / 6 };
  };
}

/** The rectangle alone: the corners are fitted once the orientation is settled. */
type Rectangle = Omit<CardBox, "corners">;

interface Found {
  box: Rectangle;
  /** Agreement of the lines, weighted by size: used to choose between orientations. */
  rank: number;
}

/**
 * Searches for the card in the three orientations in which it gets photographed, upright or lying
 * on either side. An upside-down card is not searched for.
 *
 * A lying card only wins if it is no smaller than the card seen upright: otherwise it is an inner
 * frame of the latter.
 */
export function locateCard(image: GrayImage): CardBox | null {
  const box = locateRectangle(image);
  return box && { ...box, corners: fitCorners(straighten(image, box), box, { ...FRAME, art: LIBRARY_LINES[0]! }) };
}

/**
 * The card flattened from its corners, `width` pixels wide: the title, the symbol and the copyright
 * are always in the same place on it.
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
  // The bar to clear: the sureness threshold, or better than the card that is already sure.
  const bar = best && best.score >= SURE_CARD ? best.score + BETTER : SURE_CARD;
  for (const turn of WIDE_TILTS) {
    const found = locateNearlyStraight(deskew(image, turn), WIDE_MIN_WIDTH);
    // Only a sure card: failing that, the first rectangle stays.
    if (found && found.score >= bar && (!best || (found.score > best.score && found.width >= best.width * 0.9))) {
      best = { ...found, tilt: found.tilt + turn };
    }
  }
  return best;
}

/** The roughly straight card, within the tilt that `estimateTilt` searches for. */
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
 * Which way a lying card faces. The frame is almost the same upside down, and the two scores are
 * close: what differs decides, the column on the left and the library lines, where each direction
 * places the card.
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
 * Searches for the card whose frame and column line best follow the contrasts of the photo. When
 * they agree equally, the largest wins: an inner frame (illustration, text) must not come first.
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

/** Adjusts, to the pixel, the width and position around the rectangle found. */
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
 * A dark background often hides the top of the frame: the height is then set by where the vertical
 * lines of the frame start and stop.
 */
function alignVertically(image: GrayImage, { side, edge }: ReturnType<typeof reader>, box: Rectangle): Rectangle {
  const { height } = image;
  const { x, width: w, height: h } = box;
  const verticals = [FRAME.left, FRAME.right, FRAME.column].map((part) => x + Math.round(w * part));
  const along = (y: number, from: number, to: number) => {
    const first = Math.max(0, Math.round(y + h * from));
    const last = Math.min(height, Math.round(y + h * to));
    // Outside the photo, nothing is seen.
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
    // The edges of the illustration are below its top, and not above: taken for the top of the
    // frame, it would leave the title outside the card.
    artSides(y, artTop + 0.01, artTop + 0.085) -
    artSides(y, artTop - 0.075, artTop - 0.01) +
    edge(y + Math.round(h * FRAME.top), start, end) +
    edge(y + Math.round(h * FRAME.bottom), start, end) +
    // Absent from a crypt card, these lines then weigh the same at any height.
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
