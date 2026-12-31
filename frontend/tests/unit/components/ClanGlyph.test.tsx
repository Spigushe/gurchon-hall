import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClanGlyph } from "../../../src/components/glyphs/Glyph";

describe("ClanGlyph", () => {
  it("écrit la lettre de la police pour un clan qui en a une", () => {
    render(<ClanGlyph name="Ventrue" />);
    expect(screen.getByRole("img", { name: "Ventrue" })).toHaveTextContent("v");
  });

  it("découpe Hecata dans un SVG, avec les classes des clans", () => {
    render(<ClanGlyph name="Hecata" />);
    const icon = screen.getByRole("img", { name: "Hecata" });
    expect(icon).toHaveClass("glyph", "glyph--clans", "glyph--mask", "glyph--meta");
    expect(icon.style.getPropertyValue("--glyph-mask")).toMatch(/^url\(".+"\)$/);
    expect(icon).toBeEmptyDOMElement();
  });
});
