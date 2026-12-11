import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// jsdom ne fait pas de mise en page : on garde au moins la règle qui range la checklist sur deux
// colonnes à l'écran dès le gabarit bureau (1024 px), perdue une fois par une retouche du fichier.
const css = readFileSync("src/features/decks/checklist/checklistPrint.css", "utf8");

describe("checklistPrint.css", () => {
  it("passe en deux colonnes à l'écran dès 1024 px, et garde les sections entières", () => {
    expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*\.ck-columns \{\s*column-count: 2;/);
    expect(css).toMatch(/\.ck-section \{\s*break-inside: avoid;/);
  });

  it("sort la bulle des rangements du flux des colonnes (fixed, jamais absolute)", () => {
    const rule = css.match(/\.ck-free__where \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/position: fixed;/);
    expect(rule).not.toMatch(/position: absolute/);
  });

  it("a des accolades équilibrées", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
  });
});
