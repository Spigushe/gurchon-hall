import { describe, expect, it } from "vitest";
import { BENCHES, findBench } from "../collector/benches.ts";
import type { BenchPhoto } from "../collector/benches.ts";

let count = 0;
const photo = (overrides: Partial<BenchPhoto> = {}): BenchPhoto => ({
  id: `p${(count += 1)}`,
  uploadedAt: "2026-12-30T10:00:00.000Z",
  setCode: null,
  language: null,
  conditions: [],
  printings: [{ setCode: "NB", company: "Paradox Interactive AB" }],
  ...overrides,
});

const select = (name: string, photos: BenchPhoto[]): string[] => findBench(name)!.select(photos).map((p) => p.id);

describe("bancs", () => {
  it("sont définis une fois, avec une cible", () => {
    expect(BENCHES.map((bench) => [bench.name, bench.target])).toEqual([
      ["all", 100],
      ["all-en", 100],
      ["all-fr", 100],
      ["all-es", 100],
      ["mixed", 100],
      ["set-extract", 100],
      ["old-prints", 100],
      ["hard", 100],
    ]);
  });

  it("all, all-en, all-fr et all-es suivent la langue", () => {
    const photos = [photo({ language: "en" }), photo({ language: "fr" }), photo(), photo({ language: "es" })];
    const ids = photos.map((p) => p.id);
    expect(select("all", photos)).toEqual(ids);
    expect(select("all-en", photos)).toEqual([ids[0]]);
    expect(select("all-fr", photos)).toEqual([ids[1]]);
    expect(select("all-es", photos)).toEqual([ids[3]]);
  });

  it("mixed prend autant d'en que de fr, au plus autant d'autres, dans l'ordre d'envoi", () => {
    const photos = ["es", "en", "en", "fr", "en", "xx", null].map((language) => photo({ language }));
    const ids = photos.map((p) => p.id);
    expect(select("mixed", photos)).toEqual([ids[0], ids[1], ids[3]]);
    expect(select("mixed", [photo({ language: "en" }), photo({ language: "es" })])).toEqual([]);
  });

  it("set-extract demande une extension connue et au moins deux impressions distinctes", () => {
    const two = [
      { setCode: "NB", company: "Paradox Interactive AB" },
      { setCode: "Jyhad", company: "Wizards of the Coast" },
    ];
    const kept = photo({ setCode: "NB", printings: two });
    expect(select("set-extract", [kept, photo({ printings: two }), photo({ setCode: "NB" })])).toEqual([kept.id]);
  });

  it("old-prints suit le titulaire krcg, et ignore un titulaire inconnu", () => {
    const printed = (setCode: string, company: string) => photo({ setCode, printings: [{ setCode, company }] });
    const old = [printed("Jyhad", "Wizards of the Coast"), printed("DM", "White Wolf Entertainment AB")];
    const others = [printed("V5", "Paradox Interactive AB"), printed("Promo", ""), photo()];
    expect(select("old-prints", [...old, ...others])).toEqual(old.map((p) => p.id));
  });

  it("hard demande une condition", () => {
    const hard = photo({ conditions: ["blur"] });
    expect(select("hard", [hard, photo()])).toEqual([hard.id]);
  });
});
