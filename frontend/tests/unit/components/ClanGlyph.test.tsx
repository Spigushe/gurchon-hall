import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClanGlyph } from "../../../src/components/glyphs/Glyph";

describe("ClanGlyph", () => {
  it("writes the font's letter for a clan that has one", () => {
    render(<ClanGlyph name="Ventrue" />);
    expect(screen.getByRole("img", { name: "Ventrue" })).toHaveTextContent("v");
  });

  it("cuts Hecata out of an SVG, with the clan classes", () => {
    render(<ClanGlyph name="Hecata" />);
    const icon = screen.getByRole("img", { name: "Hecata" });
    expect(icon).toHaveClass("glyph", "glyph--clans", "glyph--mask", "glyph--meta");
    expect(icon.style.getPropertyValue("--glyph-mask")).toMatch(/^url\(".+"\)$/);
    expect(icon).toBeEmptyDOMElement();
  });
});
