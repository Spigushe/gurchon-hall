import { describe, expect, it } from "vitest";
import { parseInline, parseNotesBlocks } from "../../../../src/features/sync/releaseNotesMarkdown";

// Markdown d'une release GitHub, découpé pour la popup « nouvelle version ».

describe("parseNotesBlocks", () => {
  it("titres, paragraphes sur plusieurs lignes et listes", () => {
    const body = [
      "Cette version range la collection.",
      "Suite du paragraphe.",
      "",
      "## Rangements",
      "",
      "- un nom ;",
      "- un genre",
      "  sur deux lignes ;",
      "* un pictogramme.",
      "",
      "### Détail",
      "1. d'abord",
      "2. ensuite",
    ].join("\r\n");
    expect(parseNotesBlocks(body)).toEqual([
      { kind: "paragraph", text: "Cette version range la collection. Suite du paragraphe." },
      { kind: "heading", level: 2, text: "Rangements" },
      { kind: "list", ordered: false, items: ["un nom ;", "un genre sur deux lignes ;", "un pictogramme."] },
      { kind: "heading", level: 3, text: "Détail" },
      { kind: "list", ordered: true, items: ["d'abord", "ensuite"] },
    ]);
  });

  it("une liste qui suit un paragraphe sans ligne vide, puis un paragraphe après une ligne vide", () => {
    expect(parseNotesBlocks("Chacun a :\n- un nom\n\nFin.")).toEqual([
      { kind: "paragraph", text: "Chacun a :" },
      { kind: "list", ordered: false, items: ["un nom"] },
      { kind: "paragraph", text: "Fin." },
    ]);
  });

  it("une liste numérotée après une liste à puces en fait deux", () => {
    expect(parseNotesBlocks("- a\n1. b")).toEqual([
      { kind: "list", ordered: false, items: ["a"] },
      { kind: "list", ordered: true, items: ["b"] },
    ]);
  });

  it("ignore les séparations et les dièses fermants d'un titre", () => {
    expect(parseNotesBlocks("# Titre ##\n\n---\n\n***\nTexte")).toEqual([
      { kind: "heading", level: 1, text: "Titre" },
      { kind: "paragraph", text: "Texte" },
    ]);
  });

  it("rien pour un corps vide", () => {
    expect(parseNotesBlocks("\n\n")).toEqual([]);
  });
});

describe("parseInline", () => {
  it("gras, code et texte", () => {
    expect(parseInline("**À faire** : lancer `upgrade head` puis attendre")).toEqual([
      { kind: "strong", text: "À faire" },
      { kind: "text", text: " : lancer " },
      { kind: "code", text: "upgrade head" },
      { kind: "text", text: " puis attendre" },
    ]);
  });

  it("liens Markdown et adresses nues, sans la ponctuation qui les suit", () => {
    expect(parseInline("Voir [la PR](https://github.com/o/r/pull/1) et https://example.org/a.")).toEqual([
      { kind: "text", text: "Voir " },
      { kind: "link", text: "la PR", href: "https://github.com/o/r/pull/1" },
      { kind: "text", text: " et " },
      { kind: "link", text: "https://example.org/a", href: "https://example.org/a" },
      { kind: "text", text: "." },
    ]);
  });

  it("un lien qui n'est pas en http(s) reste du texte", () => {
    expect(parseInline("[clic](javascript:alert(1))")).toEqual([{ kind: "text", text: "[clic](javascript:alert(1))" }]);
  });

  it("une ligne sans marque reste un seul morceau de texte", () => {
    expect(parseInline("Rien de spécial")).toEqual([{ kind: "text", text: "Rien de spécial" }]);
  });
});
