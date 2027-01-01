import { describe, expect, it } from "vitest";
import { titleBands } from "../src/locate/titleBand.ts";

/** A flattened card whose background goes from 150 to 230, with a bar 20 levels lighter in the title. */
function card() {
  const width = 1000;
  const height = 1400;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const bar = x >= 300 && x < 310 && y >= 70 && y < 140;
      data[y * width + x] = 150 + (x * 80) / width + (bar ? 20 : 0);
    }
  }
  return { width, height, data };
}

describe("titleBands", () => {
  it("cuts the title out at two sizes", () => {
    expect(titleBands(card()).map(({ width, height }) => [width, height])).toEqual([
      [840, 119],
      [1260, 179],
    ]);
  });

  it("turns a light title dark on an even background, however bright", () => {
    const [band] = titleBands(card());
    const row = 50 * band!.width;
    expect(band!.data[row + 225]).toBeLessThan(90);
    for (const x of [100, 400, 700]) expect(Math.abs(band!.data[row + x]! - 128)).toBeLessThan(15);
  });
});
