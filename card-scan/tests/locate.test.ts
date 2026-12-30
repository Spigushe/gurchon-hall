import { describe, expect, it } from "vitest";
import { locateCard, rotateGray, type GrayImage } from "../src/locate/locateCard.ts";

const WIDTH = 360;
const HEIGHT = 640;
const CARD = { x: 60, y: 120, width: 240, height: 335 };

/**
 * Une carte dessinée sur fond sombre : bordure noire, cadre clair, colonne des
 * symboles, penchée de `tilt` degrés (sens horaire) autour du centre de l'image.
 */
function drawn(tilt = 0): GrayImage {
  const data = new Uint8Array(WIDTH * HEIGHT).fill(40);
  const fill = (left: number, top: number, right: number, bottom: number, value: number) => {
    for (let y = Math.round(CARD.y + top * CARD.height); y < CARD.y + bottom * CARD.height; y += 1) {
      for (let x = Math.round(CARD.x + left * CARD.width); x < CARD.x + right * CARD.width; x += 1) {
        data[y * WIDTH + x] = value;
      }
    }
  };
  fill(0, 0, 1, 1, 10);
  fill(0.039, 0.029, 0.957, 0.93, 150);
  fill(0.039, 0.029, 0.175, 0.93, 90);
  if (tilt === 0) return { width: WIDTH, height: HEIGHT, data };
  const cos = Math.cos((tilt * Math.PI) / 180);
  const sin = Math.sin((tilt * Math.PI) / 180);
  const tilted = new Uint8Array(data.length).fill(40);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const [dx, dy] = [x - WIDTH / 2, y - HEIGHT / 2];
      const sx = Math.round(WIDTH / 2 + dx * cos + dy * sin);
      const sy = Math.round(HEIGHT / 2 - dx * sin + dy * cos);
      if (sx >= 0 && sx < WIDTH && sy >= 0 && sy < HEIGHT) tilted[y * WIDTH + x] = data[sy * WIDTH + sx]!;
    }
  }
  return { width: WIDTH, height: HEIGHT, data: tilted };
}

function expectCard(box: ReturnType<typeof locateCard>) {
  expect(box).not.toBeNull();
  for (const side of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(box![side] - CARD[side])).toBeLessThanOrEqual(6);
  }
}

describe("locateCard", () => {
  it("trouve le contour d'une carte debout d'après son cadre", () => {
    const box = locateCard(drawn());
    expect(box).toMatchObject({ rotation: 0, tilt: 0 });
    expectCard(box);
  });

  // Une photo tournée dans un sens se redresse d'un quart de tour dans l'autre.
  it.each([
    [90, 270],
    [270, 90],
  ] as const)("redresse une carte couchée (photo tournée de %i°)", (turned, expected) => {
    const box = locateCard(rotateGray(drawn(), turned));
    expect(box?.rotation).toBe(expected);
    expectCard(box);
  });

  it.each([-5, -2, 3, 6])("mesure une inclinaison de %i° et redresse la carte", (tilt) => {
    const box = locateCard(drawn(tilt));
    expect(Math.abs(box!.tilt - tilt)).toBeLessThanOrEqual(0.5);
    expectCard(box);
  });

  it("ne voit pas de carte sur une image unie", () => {
    expect(locateCard({ width: WIDTH, height: HEIGHT, data: new Uint8Array(WIDTH * HEIGHT).fill(40) })).toBeNull();
  });
});
