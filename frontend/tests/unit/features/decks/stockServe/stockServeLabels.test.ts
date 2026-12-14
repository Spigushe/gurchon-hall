import { describe, expect, it } from "vitest";
import { confirmConvertLabel, convertGuard, convertHelp, replaceToggleLabel } from "../../../../../src/features/decks/deckConvertLabels";
import { importEffectText } from "../../../../../src/features/decks/vdb/importSheetModel";
import { idleCardsLabel, summaryLines, takeCardHint } from "../../../../../src/features/decks/stockServe/stockServeLabels";

describe("libellés du formulaire de service", () => {
  it("le résumé dit ce qui est pris, déplacé et laissé en proxy, puis le retrait de l'autorisation", () => {
    expect(summaryLines({ taken: 0, moved: [], remaining: 4 }, "Non rangé")).toEqual([
      "Rien n'est choisi : aucune carte n'est prise à la collection.",
    ]);
    expect(
      summaryLines(
        { taken: 5, moved: [{ inventoryName: "Classeur Toreador", count: 2 }, { inventoryName: "Boîte", count: 1 }], remaining: 1 },
        "Non rangé",
      ),
    ).toEqual([
      "5 exemplaires pris à la collection.",
      "2 exemplaires déplacés de Classeur Toreador vers Non rangé, 1 exemplaire déplacé de Boîte vers Non rangé.",
      "1 exemplaire reste en proxy.",
    ]);
    expect(summaryLines({ taken: 1, moved: [], remaining: 0 }, "Non rangé")).toEqual([
      "1 exemplaire pris à la collection.",
      "Plus aucun proxy à remplacer.",
    ]);
  });

  it("la ligne repliée s'accorde", () => {
    expect(idleCardsLabel(1)).toBe("1 carte reste en proxy, rien de libre");
    expect(idleCardsLabel(31)).toBe("31 cartes restent en proxy, rien de libre");
  });

  it("l'aide et la garde du bouton « Ajouter à ma collection » s'accordent", () => {
    expect(convertHelp(1)).toBe("1 proxy devient une carte possédée, ajoutée à votre collection");
    expect(convertHelp(3)).toBe("3 proxies deviennent des cartes possédées, ajoutées à votre collection");
    expect(convertHelp(0)).toContain("Réglez le nombre de proxies");
    expect(replaceToggleLabel(3)).toBe("Remplacer des proxies · 3");
    expect(confirmConvertLabel(2)).toBe("Confirmer · 2");
    expect(convertGuard(1)).toBe("Vous avez 1 exemplaire disponible en collection, prenez-en au stock directement");
    expect(convertGuard(2)).toBe("Vous avez 2 exemplaires disponibles en collection, prenez-en au stock directement");
  });

  it("le texte d'effet de l'import garde l'ancien libellé sans prise, et dit la prise sinon", () => {
    const plan = { summary: { cards: 2, crypt: 0, library: 2, proxies: 3 } };
    expect(importEffectText(plan)).toBe(
      "3 cartes en proxy : le deck autorisera les proxies. Il est créé en préparation, sans rien prendre à la collection.",
    );
    expect(importEffectText(plan, { taken: 0 })).toContain("sans rien prendre");
    expect(importEffectText(plan, { taken: 2 })).toBe(
      "3 cartes : 2 prises à la collection, 1 en proxy. Le deck autorisera les proxies. Le deck sera complet si sa liste est légale et sans proxy.",
    );
    expect(importEffectText(plan, { taken: 3 })).toContain("l'autorisation de proxy tombera si le deck est complet");
    expect(importEffectText({ summary: { ...plan.summary, proxies: 0 } })).toBe("Aucune carte reconnue : rien à importer.");
  });
});

describe("takeCardHint (P10)", () => {
  it("dit combien d'exemplaires libres remplacent des proxies, au singulier et au pluriel", () => {
    expect(takeCardHint(1)).toBe("1 exemplaire libre en collection : il remplace des proxies de cette carte, sans retirer la ligne");
    expect(takeCardHint(3)).toBe("3 exemplaires libres en collection : ils remplacent des proxies de cette carte, sans retirer la ligne");
  });
});
