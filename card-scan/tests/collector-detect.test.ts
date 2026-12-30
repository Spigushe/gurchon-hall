import { describe, expect, it } from "vitest";
import { cardPrint, createBurstMemory, createShutterGate, printDistance, sharpnessOf, guideRect, hasCard, looksLikeCard, measure, straightenAngle, turnedSize } from "../collector/public/detect.js";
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

/** Une carte avec du détail, décalée de quelques pixels comme à main levée. */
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
  it("tolère un côté faible, pas deux, ni un côté absent", () => {
    expect(looksLikeCard([0.4, 0.9, 1, 0.6])).toBe(true);
    expect(looksLikeCard([0.4, 0.5, 1, 1])).toBe(false);
    expect(looksLikeCard([0.2, 0.9, 1, 1])).toBe(false);
  });
});

describe("measure", () => {
  it("rend un mouvement nul entre deux images identiques", () => {
    const gray = scene(rect);
    expect(measure(gray, gray, WIDTH, rect).motion).toBe(0);
    expect(measure(gray, null, WIDTH, rect).motion).toBe(Infinity);
  });

  it("ignore le tremblement de la main", () => {
    expect(measure(detailed(2, -1), detailed(0, 0), WIDTH, rect).motion).toBeLessThan(8);
  });

  it("voit une carte remplacée par une autre", () => {
    expect(measure(detailed(0, 0, 13), detailed(0, 0), WIDTH, rect).motion).toBeGreaterThan(8);
  });
});

describe("sharpnessOf", () => {
  it("baisse quand l'image est floue", () => {
    const sharp = Uint8Array.from({ length: 400 }, (_, i) => (i % 20 < 10 ? 40 : 200));
    const blurred = sharp.map((_, i) => ((sharp[i - 1] ?? 40) + (sharp[i] ?? 40) + (sharp[i + 1] ?? 40)) / 3);
    expect(sharpnessOf(blurred, 20)).toBeLessThan(sharpnessOf(sharp, 20) * 0.8);
  });
});

describe("createShutterGate", () => {
  const still = { found: true, motion: 1, sharpness: 10 };

  it("déclenche après la série d'images immobiles", () => {
    const gate = createShutterGate(3);
    expect(gate.push(still)).toMatchObject({ fire: false, waiting: "hold" });
    expect(gate.push(still).fire).toBe(false);
    expect(gate.push(still).fire).toBe(true);
  });

  it("passe sur une image ratée, repart de zéro après deux", () => {
    const gate = createShutterGate(3);
    gate.push(still);
    expect(gate.push({ ...still, motion: 20 })).toMatchObject({ fire: false, waiting: "motion" });
    gate.push(still);
    expect(gate.push(still).fire).toBe(true);
    gate.push({ ...still, found: false });
    expect(gate.push({ ...still, found: false })).toMatchObject({ progress: 0, waiting: "frame" });
  });

  it("attend que la netteté se pose", () => {
    const gate = createShutterGate(3);
    // La mise au point monte : chaque image est la meilleure, aucune ne doit partir.
    for (const sharpness of [4, 6, 8]) expect(gate.push({ ...still, sharpness }).fire).toBe(false);
    expect(gate.push({ ...still, sharpness: 10 })).toMatchObject({ fire: false, waiting: "focus" });
    gate.push(still);
    expect(gate.push(still).fire).toBe(true);
  });

  it("finit par déclencher même si la netteté ne se pose jamais", () => {
    const gate = createShutterGate(3);
    const fires = Array.from({ length: 12 }, (_, i) => gate.push({ ...still, sharpness: i % 2 ? 10 : 5 }).fire);
    expect(fires.indexOf(true)).toBeGreaterThanOrEqual(8);
  });
});

describe("createBurstMemory", () => {
  const taken = cardPrint(detailed(0, 0, 40), WIDTH, rect);
  const shifted = cardPrint(detailed(2, -1, 40), WIDTH, rect);
  const other = cardPrint(detailed(0, 0, 23), WIDTH, rect);

  it("distingue une autre carte d'un léger décalage", () => {
    expect(printDistance(taken, shifted)).toBeLessThan(18);
    expect(printDistance(taken, other)).toBeGreaterThan(18);
  });

  it("ne reprend pas la carte prise, accepte celle posée dessus ou la suivante", () => {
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

describe("redressement avant envoi", () => {
  it("remet debout : quart de tour moins l'inclinaison, par le plus court", () => {
    expect(straightenAngle({ rotation: 0, tilt: 0, score: 0.9 })).toBe(0);
    expect(straightenAngle({ rotation: 0, tilt: 2.25, score: 0.9 })).toBe(-2.25);
    expect(straightenAngle({ rotation: 270, tilt: 0, score: 0.9 })).toBe(-90);
    expect(straightenAngle({ rotation: 90, tilt: -1.5, score: 0.9 })).toBe(91.5);
  });

  it("laisse la photo quand la carte est absente ou incertaine", () => {
    expect(straightenAngle(null)).toBe(0);
    expect(straightenAngle({ rotation: 90, tilt: 0, score: 0.4 })).toBe(0);
  });

  it("agrandit la photo tournée pour ne rien rogner", () => {
    expect(turnedSize(2160, 3840, -90)).toEqual({ width: 3840, height: 2160 });
    const tilted = turnedSize(1000, 2000, 3);
    expect(tilted.width).toBeGreaterThan(1000);
    expect(tilted.height).toBeGreaterThan(2000);
  });
});
