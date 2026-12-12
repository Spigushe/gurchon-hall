import { describe, expect, it } from "vitest";
import { foldText } from "../src/text/fold.ts";
import { levenshtein, similarity } from "../src/text/similarity.ts";

describe("foldText", () => {
  it("retire accents, casse et ponctuation", () => {
    expect(foldText("  Utilisable : « limité » !  ")).toBe("utilisable limite");
  });

  it("garde les chiffres", () => {
    expect(foldText("© 2022 Paradox")).toBe("2022 paradox");
  });

  it("rend une chaîne vide pour des débris", () => {
    expect(foldText("© | |")).toBe("");
  });
});

describe("levenshtein", () => {
  it.each([
    ["", "", 0],
    ["abc", "", 3],
    ["", "abc", 3],
    ["savona", "savona", 0],
    ["savona", "sanova", 2],
    ["kitten", "sitting", 3],
  ])("%s / %s : %i", (a, b, expected) => {
    expect(levenshtein(a, b)).toBe(expected);
  });
});

describe("similarity", () => {
  it("vaut 1 pour deux chaînes vides ou égales", () => {
    expect(similarity("", "")).toBe(1);
    expect(similarity("bonding", "bonding")).toBe(1);
  });

  it("rapporte la distance à la plus longue chaîne", () => {
    expect(similarity("savona", "sanova")).toBeCloseTo(4 / 6);
  });
});
