import { describe, expect, it } from "vitest";
import { cardPrint, createBurstMemory, createShutterGate, printDistance, sharpnessOf, guideRect, hasCard, looksLikeCard, measure, straightenAngle, turnedSize } from "../src/aim/detect.ts";
import type { Rect } from "../src/aim/detect.ts";

const WIDTH = 180;
const HEIGHT = 320;
const rect = guideRect(WIDTH, HEIGHT);

/** A plain background and a light rectangle, tilted by `slope`. */
function scene(card: Rect | null, slope = 0): Uint8Array {
  const gray = new Uint8Array(WIDTH * HEIGHT).fill(60);
  if (!card) return gray;
  const cx = card.x + card.width / 2;
  const cy = card.y + card.height / 2;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const u = x - cx - slope * (y - cy);
      const v = y - cy + slope * (x - cx);
      if (Math.abs(u) < card.width / 2 && Math.abs(v) < card.height / 2) gray[y * WIDTH + x] = 200;
    }
  }
  return gray;
}

/** Reproducible noise, like a coarse-grained mat. */
function noise(): Uint8Array {
  let seed = 1;
  return Uint8Array.from({ length: WIDTH * HEIGHT }, () => {
    seed = (seed * 48271) % 2147483647;
    return seed % 256;
  });
}

describe("guideRect", () => {
  it("centres a frame with the proportions of a card", () => {
    expect(rect.width / rect.height).toBeCloseTo(63 / 88);
    expect(rect.x * 2 + rect.width).toBeCloseTo(WIDTH);
    expect(rect.y * 2 + rect.height).toBeCloseTo(HEIGHT);
  });

  it("fits in a landscape image", () => {
    const wide = guideRect(320, 180);
    expect(wide.height).toBeLessThanOrEqual(180 * 0.8);
  });
});

describe("hasCard", () => {
  it("sees a card in the frame, straight or slightly tilted", () => {
    expect(hasCard(scene(rect), WIDTH, HEIGHT, rect)).toBe(true);
    expect(hasCard(scene(rect, 0.05), WIDTH, HEIGHT, rect)).toBe(true);
  });

  it("sees nothing on an empty table or a noisy background", () => {
    expect(hasCard(scene(null), WIDTH, HEIGHT, rect)).toBe(false);
    expect(hasCard(noise(), WIDTH, HEIGHT, rect)).toBe(false);
  });

  it("refuses a card too small for the frame", () => {
    const small = { x: rect.x + 30, y: rect.y + 40, width: rect.width - 60, height: rect.height - 80 };
    expect(hasCard(scene(small), WIDTH, HEIGHT, rect)).toBe(false);
  });
});

/** A card with detail, shifted by a few pixels as when hand-held. */
function detailed(dx: number, dy: number, cell = 8): Uint8Array {
  const gray = scene(null);
  for (let y = Math.ceil(rect.y); y < rect.y + rect.height; y += 1) {
    for (let x = Math.ceil(rect.x); x < rect.x + rect.width; x += 1) {
      const dark = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
      gray[(y + dy) * WIDTH + x + dx] = dark ? 40 : 210;
    }
  }
  return gray;
}

describe("looksLikeCard", () => {
  it("tolerates one weak side, not two, nor a missing one", () => {
    expect(looksLikeCard([0.4, 0.9, 1, 0.6])).toBe(true);
    expect(looksLikeCard([0.4, 0.5, 1, 1])).toBe(false);
    expect(looksLikeCard([0.2, 0.9, 1, 1])).toBe(false);
  });
});

describe("measure", () => {
  it("returns no motion between two identical images", () => {
    const gray = scene(rect);
    expect(measure(gray, gray, WIDTH, rect).motion).toBe(0);
    expect(measure(gray, null, WIDTH, rect).motion).toBe(Infinity);
  });

  it("ignores hand shake", () => {
    expect(measure(detailed(2, -1), detailed(0, 0), WIDTH, rect).motion).toBeLessThan(8);
  });

  it("sees a card replaced by another", () => {
    expect(measure(detailed(0, 0, 13), detailed(0, 0), WIDTH, rect).motion).toBeGreaterThan(8);
  });
});

describe("sharpnessOf", () => {
  it("drops when the image is blurred", () => {
    const sharp = Uint8Array.from({ length: 400 }, (_, i) => (i % 20 < 10 ? 40 : 200));
    const blurred = sharp.map((_, i) => ((sharp[i - 1] ?? 40) + (sharp[i] ?? 40) + (sharp[i + 1] ?? 40)) / 3);
    expect(sharpnessOf(blurred, 20)).toBeLessThan(sharpnessOf(sharp, 20) * 0.8);
  });
});

describe("createShutterGate", () => {
  const still = { found: true, motion: 1, sharpness: 10 };

  it("fires after the run of still images", () => {
    const gate = createShutterGate(3);
    expect(gate.push(still)).toMatchObject({ fire: false, waiting: "hold" });
    expect(gate.push(still).fire).toBe(false);
    expect(gate.push(still).fire).toBe(true);
  });

  it("skips one missed image, starts again after two", () => {
    const gate = createShutterGate(3);
    gate.push(still);
    expect(gate.push({ ...still, motion: 20 })).toMatchObject({ fire: false, waiting: "motion" });
    gate.push(still);
    expect(gate.push(still).fire).toBe(true);
    gate.push({ ...still, found: false });
    expect(gate.push({ ...still, found: false })).toMatchObject({ progress: 0, waiting: "frame" });
  });

  it("waits for the sharpness to settle", () => {
    const gate = createShutterGate(3);
    // Focusing improves: each image is the best so far, none must be taken.
    for (const sharpness of [4, 6, 8]) expect(gate.push({ ...still, sharpness }).fire).toBe(false);
    expect(gate.push({ ...still, sharpness: 10 })).toMatchObject({ fire: false, waiting: "focus" });
    gate.push(still);
    expect(gate.push(still).fire).toBe(true);
  });

  it("fires in the end even if the sharpness never settles", () => {
    const gate = createShutterGate(3);
    const fires = Array.from({ length: 12 }, (_, i) => gate.push({ ...still, sharpness: i % 2 ? 10 : 5 }).fire);
    expect(fires.indexOf(true)).toBeGreaterThanOrEqual(8);
  });
});

describe("createBurstMemory", () => {
  const taken = cardPrint(detailed(0, 0, 40), WIDTH, rect);
  const shifted = cardPrint(detailed(2, -1, 40), WIDTH, rect);
  const other = cardPrint(detailed(0, 0, 23), WIDTH, rect);

  it("tells another card from a slight shift", () => {
    expect(printDistance(taken, shifted)).toBeLessThan(18);
    expect(printDistance(taken, other)).toBeGreaterThan(18);
  });

  it("does not retake the card taken, accepts the one laid on top or the next one", () => {
    const memory = createBurstMemory();
    expect(memory.isNew(true, taken)).toBe(true);
    memory.taken(taken);
    expect(memory.isNew(true, shifted)).toBe(false);
    expect(memory.isNew(true, other)).toBe(true);
    expect(memory.isNew(false, taken)).toBe(false);
    expect(memory.isNew(true, shifted)).toBe(false);
    memory.isNew(false, taken);
    memory.isNew(false, taken);
    expect(memory.isNew(true, shifted)).toBe(true);
  });
});

describe("straightening before sending", () => {
  it("sets upright: quarter turn minus the tilt, the shortest way", () => {
    expect(straightenAngle({ rotation: 0, tilt: 0, score: 0.9 })).toBe(0);
    expect(straightenAngle({ rotation: 0, tilt: 2.25, score: 0.9 })).toBe(-2.25);
    expect(straightenAngle({ rotation: 270, tilt: 0, score: 0.9 })).toBe(-90);
    expect(straightenAngle({ rotation: 90, tilt: -1.5, score: 0.9 })).toBe(91.5);
  });

  it("leaves the photo when the card is missing or uncertain", () => {
    expect(straightenAngle(null)).toBe(0);
    expect(straightenAngle({ rotation: 90, tilt: 0, score: 0.4 })).toBe(0);
  });

  it("enlarges the turned photo so as to crop nothing", () => {
    expect(turnedSize(2160, 3840, -90)).toEqual({ width: 3840, height: 2160 });
    const tilted = turnedSize(1000, 2000, 3);
    expect(tilted.width).toBeGreaterThan(1000);
    expect(tilted.height).toBeGreaterThan(2000);
  });
});
