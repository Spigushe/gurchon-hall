import { describe, expect, it } from "vitest";
import { BUBBLE_EDGE, BUBBLE_GAP, BUBBLE_MAX_WIDTH, BUBBLE_MIN_WIDTH, placeBubble } from "../../../src/features/decks/checklist/bubblePlacement";

// Lot 17, P6 : la bulle des rangements se place à gauche du groupe de cases, centrée sur la ligne.
describe("placeBubble", () => {
  it("colle le bord droit de la bulle au bord gauche du groupe, avec un écart, centrée sur la ligne", () => {
    const place = placeBubble({ top: 100, bottom: 124, left: 1200 }, 1440);
    expect(place.top).toBe(112);
    expect(place.maxWidth).toBe(BUBBLE_MAX_WIDTH);
    expect(place.right).toBe(1440 - (1200 - BUBBLE_GAP));
  });

  it("réduit la largeur à la place disponible à gauche, sans sortir de la fenêtre (mobile)", () => {
    const place = placeBubble({ top: 0, bottom: 20, left: 250 }, 390);
    expect(place.maxWidth).toBe(250 - BUBBLE_GAP - BUBBLE_EDGE);
    expect(390 - place.right - place.maxWidth).toBeGreaterThanOrEqual(BUBBLE_EDGE);
  });

  it("garde une largeur minimale et reste dans la fenêtre quand la place manque", () => {
    const place = placeBubble({ top: 0, bottom: 20, left: 60 }, 390);
    expect(place.maxWidth).toBe(BUBBLE_MIN_WIDTH);
    expect(390 - place.right - place.maxWidth).toBeGreaterThanOrEqual(BUBBLE_EDGE);
  });

  it("ne dépasse pas la fenêtre sur un écran étroit", () => {
    const place = placeBubble({ top: 0, bottom: 20, left: 500 }, 200);
    expect(place.maxWidth).toBe(200 - 2 * BUBBLE_EDGE);
    expect(place.right).toBeGreaterThanOrEqual(0);
  });
});
