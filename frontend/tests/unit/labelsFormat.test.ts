import { describe, expect, it } from "vitest";
import type { CardSetRow } from "../../src/offline/vtes";
import { cardSetLabelById, formatDateTime, formatDayMonth, formatTime } from "../../src/labels";

describe("libellés de dates : une date illisible reste telle quelle", () => {
  it.each([formatDateTime, formatTime, formatDayMonth])("%o rend le texte reçu s'il n'est pas une date", (format) => {
    expect(format("pas une date")).toBe("pas une date");
  });

  it("une date valide se lit en français", () => {
    const iso = "2026-10-24T18:05:09.000Z";
    expect(formatDayMonth(iso)).toMatch(/^\d{2}\/\d{2}$/);
    expect(formatTime(iso)).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(formatDateTime(iso)).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });
});

describe("cardSetLabelById", () => {
  it("nomme l'extension connue, et à défaut donne son numéro", () => {
    const sets = new Map<number, CardSetRow>([
      [9, { id: 9, abbrev: "POD", fullName: "Print on Demand", releaseDate: null, company: null, isPlaceholder: false }],
    ]);
    expect(cardSetLabelById(9, sets)).toBe("POD — Print on Demand");
    expect(cardSetLabelById(404, sets)).toBe("Extension n° 404");
  });
});
