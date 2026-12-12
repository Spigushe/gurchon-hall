import { describe, expect, it } from "vitest";
import { convertGuard, convertHelp } from "../../../../../src/features/decks/deckConvertLabels";
import { importEffectText } from "../../../../../src/features/decks/vdb/importSheetModel";
import { idleCardsLabel, summaryLines, takeCardHint } from "../../../../../src/features/decks/stockServe/stockServeLabels";

describe("libellés du formulaire de service", () => {
  it("le résumé dit ce qui est pris, déplacé et laissé en proxy, puis le retrait de l'autorisation", () => {
    expect(summaryLines({ taken: 0, moved: [], remaining: 4, dropsProxyAllowed: false }, "Non rangé")).toEqual([
      "Rien n'est choisi : aucune carte n'est prise à la collection.",
    ]);
    expect(
      summaryLines(
        { taken: 5, moved: [{ inventoryName: "Classeur Toreador", count: 2 }, { inventoryName: "Boîte", count: 1 }], remaining: 1, dropsProxyAllowed: false },
        "Non rangé",
      ),
    ).toEqual([
      "5 exemplaires pris à la collection.",
      "2 exemplaires déplacés de Classeur Toreador vers Non rangé, 1 exemplaire déplacé de Boîte vers Non rangé.",
      "1 exemplaire reste en proxy.",
    ]);
    expect(summaryLines({ taken: 1, moved: [], remaining: 0, dropsProxyAllowed: true }, "Non rangé")).toEqual([
      "1 exemplaire pris à la collection.",
      "Plus aucun proxy à remplacer.",
      "Ce deck ne jouera plus de proxy : l'autorisation sera retirée.",
    ]);
  });

  it("la ligne repliée s'accorde", () => {
    expect(idleCardsLabel(1)).toBe("1 carte reste en proxy, rien de libre");
    expect(idleCardsLabel(31)).toBe("31 cartes restent en proxy, rien de libre");
  });

  it("l'aide et la garde du bouton « Ajouter à ma collection » s'accordent", () => {
    expect(convertHelp(1)).toBe("1 proxy devient une carte possédée, ajoutée à votre collection");
    expect(convertHelp(3)).toBe("3 proxies deviennent des cartes possédées, ajoutées à votre collection");
    expect(convertGuard(1)).toContain("1 libre en collection");
    expect(convertGuard(1)).toContain("l'utilise sans rien ajouter");
    expect(convertGuard(2)).toContain("2 libres en collection");
  });

  it("le texte d'effet de l'import garde l'ancien libellé sans prise, et dit la prise sinon", () => {
    const plan = { summary: { cards: 2, crypt: 0, library: 2, proxies: 3 } };
    expect(importEffectText(plan)).toBe(
      "3 cartes en proxy : le deck autorisera les proxies. Il est créé en préparation, sans rien prendre à la collection.",
    );
    expect(importEffectText(plan, { taken: 0, dropsProxyAllowed: false })).toContain("sans rien prendre");
    expect(importEffectText(plan, { taken: 2, dropsProxyAllowed: false })).toBe(
      "3 cartes : 2 prises à la collection, 1 en proxy. Le deck autorisera les proxies. Le deck sera complet si sa liste est légale et sans proxy.",
    );
    expect(importEffectText(plan, { taken: 3, dropsProxyAllowed: true })).toContain("n'autorisera pas les proxies");
    expect(importEffectText({ summary: { ...plan.summary, proxies: 0 } })).toBe("Aucune carte reconnue : rien à importer.");
  });
});

describe("takeCardHint (P10)", () => {
  it("dit combien d'exemplaires libres remplacent des proxies, au singulier et au pluriel", () => {
    expect(takeCardHint(1)).toBe("1 exemplaire libre en collection : il remplace des proxies de cette carte, sans retirer la ligne");
    expect(takeCardHint(3)).toBe("3 exemplaires libres en collection : ils remplacent des proxies de cette carte, sans retirer la ligne");
  });
});
