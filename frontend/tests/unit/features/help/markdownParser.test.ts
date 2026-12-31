import { describe, expect, it } from "vitest";
import { isSafeHref, parseHelpBlocks, parseHelpInline, plainText, splitFrontmatter } from "../../../../src/features/help/markdownParser";

describe("en-tête d'un article", () => {
  it("sépare les métadonnées du corps", () => {
    const { meta, body } = splitFrontmatter("---\ntitle: Un titre\nsummary: Une phrase : avec deux-points\norder: 3\n---\n\nCorps.");
    expect(meta).toEqual({ title: "Un titre", summary: "Une phrase : avec deux-points", order: "3" });
    expect(body.trim()).toBe("Corps.");
  });

  it("prend un texte sans en-tête tel quel", () => {
    expect(splitFrontmatter("Juste un texte")).toEqual({ meta: {}, body: "Juste un texte" });
  });

  it("lit les fins de ligne de Windows", () => {
    expect(splitFrontmatter("---\r\ntitle: T\r\n---\r\nCorps").meta.title).toBe("T");
  });
});

describe("blocs", () => {
  it("reconnaît titres, paragraphes, listes et citations", () => {
    const blocks = parseHelpBlocks(
      ["# Gros titre", "", "Un paragraphe", "sur deux lignes.", "", "### Petit titre", "", "- un", "- deux", "  suite", "", "1. a", "2. b", "", "> cité", "> encore", "", "---", "", "Fin"].join("\n"),
    );
    expect(blocks).toEqual([
      { kind: "heading", level: 2, text: "Gros titre" },
      { kind: "paragraph", text: "Un paragraphe sur deux lignes." },
      { kind: "heading", level: 3, text: "Petit titre" },
      { kind: "list", ordered: false, items: ["un", "deux suite"] },
      { kind: "list", ordered: true, items: ["a", "b"] },
      { kind: "quote", text: "cité encore" },
      { kind: "paragraph", text: "Fin" },
    ]);
  });

  it("lit une image du dépôt seule sur sa ligne, et laisse une adresse en texte", () => {
    expect(parseHelpBlocks("Avant\n![Le menu](../../images/menu-jeu.png)\nAprès")).toEqual([
      { kind: "paragraph", text: "Avant" },
      { kind: "image", text: "Le menu", file: "menu-jeu.png" },
      { kind: "paragraph", text: "Après" },
    ]);
    expect(parseHelpBlocks("![x](https://exemple.org/a.png)").map((block) => block.kind)).toEqual(["paragraph"]);
    expect(parseHelpBlocks("![x](../../secret.png)").map((block) => block.kind)).toEqual(["paragraph"]);
  });

  it("coupe un paragraphe quand une liste ou une citation commence", () => {
    const blocks = parseHelpBlocks("Avant\n- item\n\nAprès\n> citation");
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "paragraph", "quote"]);
  });
});

describe("en ligne", () => {
  it("lit gras, italique, code et liens internes", () => {
    expect(parseHelpInline("a **gras** b *italique* c `code` d [Ma collection](#/aide/ma-collection)")).toEqual([
      { kind: "text", text: "a " },
      { kind: "strong", text: "gras" },
      { kind: "text", text: " b " },
      { kind: "em", text: "italique" },
      { kind: "text", text: " c " },
      { kind: "code", text: "code" },
      { kind: "text", text: " d " },
      { kind: "link", text: "Ma collection", href: "#/aide/ma-collection", external: false },
    ]);
  });

  it("marque un lien https comme externe", () => {
    expect(parseHelpInline("[VDB](https://vdb.im)")).toEqual([{ kind: "link", text: "VDB", href: "https://vdb.im", external: true }]);
  });

  it("ne suit jamais une adresse dangereuse : il ne reste que le texte du lien", () => {
    for (const href of ["javascript:void0", "data:text/html,x", "http://exemple.org", "//exemple.org", "vbscript:x"]) {
      expect(isSafeHref(href)).toBe(false);
      expect(parseHelpInline(`[clic](${href})`)).toEqual([{ kind: "text", text: "clic" }]);
    }
  });

  it("laisse le HTML brut en texte, que React échappe", () => {
    expect(parseHelpInline("<img src=x onerror=alert(1)> et <b>gras</b>")).toEqual([
      { kind: "text", text: "<img src=x onerror=alert(1)> et <b>gras</b>" },
    ]);
  });

  it("n'avale pas une étoile isolée", () => {
    expect(parseHelpInline("2 * 3 = 6")).toEqual([{ kind: "text", text: "2 * 3 = 6" }]);
  });
});

describe("texte brut", () => {
  it("retire la mise en forme, pour la recherche", () => {
    expect(plainText("## Titre\n\nUn **mot** et [un lien](#/aide/x).\n\n- item `code`")).toBe("Titre\nUn mot et un lien.\nitem code");
  });
});
