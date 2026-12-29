import { describe, expect, it } from "vitest";
import { isoInstant, laterIso } from "../../../src/offline/vtes/isoInstant";

describe("isoInstant", () => {
  it("lit un horodatage sans fuseau comme de l'UTC, le même instant qu'avec son Z", () => {
    expect(isoInstant("2026-12-27T17:42:11.123")).toBe(isoInstant("2026-12-27T17:42:11.123Z"));
    expect(isoInstant("2026-12-27T17:42:11")).toBe(Date.UTC(2026, 11, 27, 17, 42, 11));
  });

  it("respecte un fuseau explicite et une date seule", () => {
    expect(isoInstant("2026-12-27T18:42:11+01:00")).toBe(Date.UTC(2026, 11, 27, 17, 42, 11));
    expect(isoInstant("2026-12-27")).toBe(Date.UTC(2026, 11, 27));
  });
});

describe("laterIso", () => {
  it("rend le plus récent, quel que soit le format, et ignore null", () => {
    expect(laterIso(null, null)).toBeNull();
    expect(laterIso("2026-12-27T10:00:00", null)).toBe("2026-12-27T10:00:00");
    expect(laterIso(null, "2026-12-27T10:00:00Z")).toBe("2026-12-27T10:00:00Z");
    expect(laterIso("2026-12-27T10:00:00", "2026-12-27T11:00:00Z")).toBe("2026-12-27T11:00:00Z");
    expect(laterIso("2026-12-27T12:00:00", "2026-12-27T11:00:00Z")).toBe("2026-12-27T12:00:00");
  });
});
