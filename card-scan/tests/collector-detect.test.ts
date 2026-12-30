import { describe, expect, it } from "vitest";
import { createShutterGate, guideRect, hasCard, measure } from "../collector/public/detect.js";
import type { Rect } from "../collector/public/detect.js";

const WIDTH = 180;
const HEIGHT = 320;
const rect = guideRect(WIDTH, HEIGHT);

/** Un fond uni et un rectangle clair, incliné de `slope`. */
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

/** Un bruit reproductible, comme un tapis à gros grain. */
function noise(): Uint8Array {
  let seed = 1;
  return Uint8Array.from({ length: WIDTH * HEIGHT }, () => {
    seed = (seed * 48271) % 2147483647;
    return seed % 256;
  });
}

describe("guideRect", () => {
  it("centre un cadre aux proportions d'une carte", () => {
    expect(rect.width / rect.height).toBeCloseTo(63 / 88);
    expect(rect.x * 2 + rect.width).toBeCloseTo(WIDTH);
    expect(rect.y * 2 + rect.height).toBeCloseTo(HEIGHT);
  });

  it("tient dans une image en paysage", () => {
    const wide = guideRect(320, 180);
    expect(wide.height).toBeLessThanOrEqual(180 * 0.8);
  });
});

describe("hasCard", () => {
  it("voit une carte dans le cadre, droite ou un peu inclinée", () => {
    expect(hasCard(scene(rect), WIDTH, HEIGHT, rect)).toBe(true);
    expect(hasCard(scene(rect, 0.05), WIDTH, HEIGHT, rect)).toBe(true);
  });

  it("ne voit rien sur une table vide ou un fond bruité", () => {
    expect(hasCard(scene(null), WIDTH, HEIGHT, rect)).toBe(false);
    expect(hasCard(noise(), WIDTH, HEIGHT, rect)).toBe(false);
  });

  it("refuse une carte trop petite pour le cadre", () => {
    const small = { x: rect.x + 30, y: rect.y + 40, width: rect.width - 60, height: rect.height - 80 };
    expect(hasCard(scene(small), WIDTH, HEIGHT, rect)).toBe(false);
  });
});

describe("measure", () => {
  it("rend un mouvement nul entre deux images identiques", () => {
    const gray = scene(rect);
    expect(measure(gray, gray, WIDTH, rect).motion).toBe(0);
    expect(measure(gray, null, WIDTH, rect).motion).toBe(Infinity);
  });
});

describe("createShutterGate", () => {
  const still = { found: true, motion: 1, sharpness: 10 };

  it("déclenche après la série d'images immobiles", () => {
    const gate = createShutterGate(3);
    expect(gate.push(still).fire).toBe(false);
    expect(gate.push(still).fire).toBe(false);
    expect(gate.push(still).fire).toBe(true);
  });

  it("repart de zéro si la carte bouge ou sort", () => {
    const gate = createShutterGate(2);
    gate.push(still);
    expect(gate.push({ ...still, motion: 20 })).toEqual({ progress: 0, fire: false });
    gate.push(still);
    expect(gate.push({ ...still, found: false }).progress).toBe(0);
  });

  it("attend une image nette", () => {
    const gate = createShutterGate(2);
    gate.push(still);
    expect(gate.push({ ...still, sharpness: 5 }).fire).toBe(false);
    expect(gate.push(still).fire).toBe(true);
  });
});
