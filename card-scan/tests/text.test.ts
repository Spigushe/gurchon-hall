import { describe, expect, it } from "vitest";
import { foldText } from "../src/text/fold.ts";
import { levenshtein, similarity } from "../src/text/similarity.ts";

describe("foldText", () => {
  it("removes accents, case and punctuation", () => {
    expect(foldText("  Utilisable : « limité » !  ")).toBe("utilisable limite");
  });

  it("keeps digits", () => {
    expect(foldText("© 2022 Paradox")).toBe("2022 paradox");
  });

  it("returns an empty string for debris", () => {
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
  ])("%s / %s: %i", (a, b, expected) => {
    expect(levenshtein(a, b)).toBe(expected);
  });
});

describe("similarity", () => {
  it("is 1 for two empty or equal strings", () => {
    expect(similarity("", "")).toBe(1);
    expect(similarity("bonding", "bonding")).toBe(1);
  });

  it("divides the distance by the longest string", () => {
    expect(similarity("savona", "sanova")).toBeCloseTo(4 / 6);
  });
});
