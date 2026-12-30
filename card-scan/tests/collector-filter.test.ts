import { describe, expect, it } from "vitest";
import { matches } from "../collector/public/filter.js";

describe("matches", () => {
  const text = "Parijat, the Dark Oracle BC61e1d788 Promo: Full art · English · Set not in the list";

  it.each(["", "   ", "parijat", "ORACLE english", "promo  dark"])("retient « %s »", (query) => {
    expect(matches(text, query)).toBe(true);
  });

  it("demande tous les mots", () => {
    expect(matches(text, "parijat french")).toBe(false);
  });

  it("ignore les accents", () => {
    expect(matches("Conflit sur le bétail", "betail")).toBe(true);
  });
});
