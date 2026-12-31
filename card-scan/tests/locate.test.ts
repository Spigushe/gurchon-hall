import { describe, expect, it } from "vitest";
import { homography, type Corners } from "../src/locate/corners.ts";
import { cardImage, photoImage, toBmp } from "../src/locate/cardImage.ts";
import { flatten, locateCard, rotateGray, type GrayImage } from "../src/locate/locateCard.ts";

const WIDTH = 360;
const HEIGHT = 640;
const CARD = { x: 60, y: 120, width: 240, height: 335 };

/**
 * A card drawn on a dark background: black border, light frame, column of symbols, tilted by `tilt`
 * degrees (clockwise) around the centre of the image.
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

/** The drawn card, seen at an angle: its four corners go where `corners` says. */
function skewed(corners: Corners): GrayImage {
  const flat = drawn();
  const { x, y, width, height } = CARD;
  const back = homography(corners, [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ]);
  const data = new Uint8Array(WIDTH * HEIGHT);
  for (let row = 0; row < HEIGHT; row += 1) {
    for (let column = 0; column < WIDTH; column += 1) {
      const from = back({ x: column, y: row });
      const [sx, sy] = [Math.round(from.x), Math.round(from.y)];
      const inside = sx >= 0 && sx < WIDTH && sy >= 0 && sy < HEIGHT;
      data[row * WIDTH + column] = inside ? flat.data[sy * WIDTH + sx]! : 40;
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

describe("locateCard", () => {
  it("finds the outline of an upright card from its frame", () => {
    const box = locateCard(drawn());
    expect(box).toMatchObject({ rotation: 0, tilt: 0 });
    expectCard(box);
  });

  // A photo turned one way is straightened by a quarter turn the other way.
  it.each([
    [90, 270],
    [270, 90],
  ] as const)("straightens a lying card (photo turned by %i°)", (turned, expected) => {
    const box = locateCard(rotateGray(drawn(), turned));
    expect(box?.rotation).toBe(expected);
    expectCard(box);
  });

  it.each([-5, -2, 3, 6])("measures a tilt of %i° and straightens the card", (tilt) => {
    const box = locateCard(drawn(tilt));
    expect(Math.abs(box!.tilt - tilt)).toBeLessThanOrEqual(0.5);
    expectCard(box);
  });

  it.each([-40, -22, -15, 18, 40])("finds a card clearly askew (%i°)", (tilt) => {
    const box = locateCard(drawn(tilt));
    // Within 1.5°, the photo is not turned any further: the four corners follow.
    expect(Math.abs(box!.tilt - tilt)).toBeLessThan(1.5);
    expectCard(box);
  });

  // The bottom narrower than the top: the phone was leaning towards the card.
  const trapezoid: Corners = [
    { x: 56, y: 122 },
    { x: 304, y: 122 },
    { x: 296, y: 455 },
    { x: 64, y: 455 },
  ];

  it("follows the four corners of a card seen at an angle", () => {
    const box = locateCard(skewed(trapezoid))!;
    box.corners.forEach((corner, i) => {
      expect(Math.hypot(corner.x - trapezoid[i]!.x, corner.y - trapezoid[i]!.y)).toBeLessThanOrEqual(5);
    });
  });

  it("flattens the card: the column falls in the same place at the top and at the bottom", () => {
    const image = skewed(trapezoid);
    const flat = flatten(image, locateCard(image)!, 240);
    expect(flat).toMatchObject({ width: 240, height: 335 });
    for (const row of [40, 290]) {
      const column = flat.data.subarray(row * 240, row * 240 + 240);
      const edge = column.findIndex((value, x) => x > 25 && value > 120);
      expect(Math.abs(edge - 0.175 * 240)).toBeLessThanOrEqual(3);
    }
  });

  it("sees no card on a plain image", () => {
    expect(locateCard({ width: WIDTH, height: HEIGHT, data: new Uint8Array(WIDTH * HEIGHT).fill(40) })).toBeNull();
  });
});

describe("cardImage", () => {
  it("cuts out the card and flattens it", () => {
    const card = cardImage(drawn())!;
    expect(card).toMatchObject({ width: 1000, height: 1397 });
    // The light frame in the centre, the dark background outside the margin.
    expect(card.data[card.width * 700 + 500]).toBe(150);
  });

  it("reduces the photo to read to a short side of 1200 px", () => {
    const photo = { width: 3000, height: 4000, data: new Uint8Array(3000 * 4000) };
    expect(photoImage(photo)).toMatchObject({ width: 1200, height: 1600 });
  });

  it("returns nothing without a card", () => {
    expect(cardImage({ width: WIDTH, height: HEIGHT, data: new Uint8Array(WIDTH * HEIGHT).fill(40) })).toBeNull();
  });

  it("writes a grey BMP with rows aligned on four bytes", () => {
    const bytes = toBmp({ width: 3, height: 2, data: new Uint8Array([1, 2, 3, 4, 5, 6]) });
    expect(bytes.length).toBe(14 + 40 + 1024 + 8);
    expect([...bytes.subarray(1078)]).toEqual([4, 5, 6, 0, 1, 2, 3, 0]);
  });
});
