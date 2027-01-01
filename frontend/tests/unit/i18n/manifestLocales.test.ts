import { describe, expect, it } from "vitest";
import { localizedManifest } from "../../../manifestLocales";
import { LOCALES } from "../../../src/i18n/locales";

describe("localizedManifest", () => {
  it("gives the name and the description in every language but the default one", () => {
    const { name_localized: names, description_localized: descriptions } = localizedManifest();
    const expected = LOCALES.filter((locale) => locale !== "en").sort();
    for (const texts of [names, descriptions]) {
      expect(Object.keys(texts).sort()).toEqual(expected);
      expect(new Set(Object.values(texts)).size).toBe(expected.length);
    }
    for (const name of Object.values(names)) expect(name).toMatch(/^Gurchon Hall ?: /);
  });
});
