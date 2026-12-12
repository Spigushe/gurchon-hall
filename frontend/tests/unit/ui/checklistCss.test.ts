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

  it("centre la bulle sur la ligne (translateY) et la place sans largeur fixe", () => {
    const rule = css.match(/\.ck-free__where \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/transform: translateY\(-50%\);/);
  });

  const print = css.slice(css.indexOf("@media print"));

  it("peint la page imprimée en blanc : thème clair, fond du canevas et fond de @page", () => {
    expect(print).toMatch(/:root \{[^}]*color-scheme: light;[^}]*--color-bg: #ffffff;[^}]*background: #ffffff !important;/);
    expect(css).toMatch(/@page ck \{[^@]*background: #ffffff;/);
    expect(css).toMatch(/html,\s*body \{\s*background: #ffffff !important;/);
  });

  it("garde un retrait latéral à la feuille imprimée et les cases en couleur exacte", () => {
    expect(print).toMatch(/\.ck-sheet \{\s*page: ck;\s*padding: 0 2mm;/);
    expect(print).toMatch(/print-color-adjust: exact;/);
  });

  it("a des accolades équilibrées", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
  });
});
