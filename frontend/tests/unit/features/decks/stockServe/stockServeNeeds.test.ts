import { describe, expect, it } from "vitest";
import { planDeckRefresh } from "../../../../../src/features/decks/import/deckRefreshPlan";
import type { ImportCard } from "../../../../../src/features/decks/import/cardIndex";
import { planStockServe } from "../../../../../src/features/decks/stockServe/stockServePlan";
import {
  hasProxies,
  importWithStockServe,
  needsFromDeck,
  needsFromImport,
  scopeToCard,
  withStockServe,
} from "../../../../../src/features/decks/stockServe/stockServeNeeds";
import { choiceKey } from "../../../../../src/features/decks/stockServe/stockServeSources";
import type { StockSnapshot, StockSource } from "../../../../../src/features/decks/stockServe/stockServeTypes";
import type { LocalDeckCard } from "../../../../../src/offline/vtes";

/** Lot Import VDB, A3 : les besoins que chaque entrée construit, et leur fusion dans les plans d'écriture. */

const card = (id: number, name: string): ImportCard => ({
  id,
  veknId: 100000 + id,
  name,
  category: "library",
  groupCode: null,
  advanced: false,
  latestCardSetId: 31,
});

const deckLine = (cardId: number, languageCode: string, cardSetId: number, quantity: number, proxyQuantity: number): LocalDeckCard => ({
  cardId,
  languageCode,
  cardSetId,
  quantity,
  proxyQuantity,
  cardName: null,
  pending: false,
});

const UNSORTED = "id:1" as const;
const snapshot = (sources: StockSource[]): StockSnapshot => ({
  unsorted: { key: UNSORTED, name: "Non rangé" },
  sources,
  releasedOn: new Map([[9, "2018-01-01"], [31, "2024-01-01"]]),
});
const free = (cardId: number, languageCode: string, cardSetId: number, available: number): StockSource => ({
  cardId,
  languageCode,
  cardSetId,
  inventoryKey: UNSORTED,
  inventoryName: "Non rangé",
  inventoryRank: 0,
  available,
});

describe("planDeckRefresh : les besoins de la mise à jour", () => {
  const blur = card(20, "Blur");
  const vessel = card(21, "Vessel");
  const pursuit = card(22, "Pursuit");
  const cardOf = (id: number) => [blur, vessel, pursuit].find((item) => item.id === id);
  const choices = { status: "draft" as const, proxyAllowed: true, cardOf };

  it("ajoutée, augmentée et refaite deviennent des besoins ; diminuée et retirée n'en sont pas", () => {
    const lines = [
      deckLine(20, "EN", 31, 2, 0), // augmentée 2 -> 3
      deckLine(21, "EN", 31, 4, 4), // diminuée 4 -> 2
      deckLine(22, "EN", 31, 1, 1), // retirée
      deckLine(23, "EN", 9, 1, 0), // refaite : deux lignes
      deckLine(23, "FR", 9, 1, 1),
    ];
    const refreshed = planDeckRefresh(
      lines,
      [
        { card: blur, quantity: 3 },
        { card: vessel, quantity: 2 },
        { card: card(23, "Theo"), quantity: 3 },
        { card: card(24, "Nouvelle"), quantity: 2 },
      ],
      { ...choices, cardOf: (id) => [blur, vessel, card(23, "Theo"), card(24, "Nouvelle")].find((item) => item.id === id) },
    );
    expect(refreshed.needs.map((need) => [need.cardId, need.lines[0].convertible]).sort()).toEqual([
      [20, 1],
      [23, 3],
      [24, 2],
    ]);
    const increased = refreshed.needs.find((need) => need.cardId === 20)!;
    expect(increased.lines).toEqual([
      { languageCode: "EN", cardSetId: 31, quantity: 3, proxyQuantity: 1, convertible: 1, before: { quantity: 2, proxyQuantity: 0 } },
    ]);
    const remade = refreshed.needs.find((need) => need.cardId === 23)!;
    expect(remade.released).toEqual([{ languageCode: "EN", cardSetId: 9, count: 1 }]);
    // Les proxies que le deck garde hors des cartes servies : la baisse de Vessel (4 -> 2), proxies compris.
    expect(refreshed.otherProxies).toBe(2);
  });

  it("sans choix, le planificateur écrit exactement les lignes de l'ancien plan", () => {
    const lines = [deckLine(20, "EN", 31, 2, 0), deckLine(23, "EN", 9, 1, 0), deckLine(23, "FR", 9, 1, 1)];
    const matched = [
      { card: blur, quantity: 3 },
      { card: card(23, "Theo"), quantity: 3 },
      { card: card(24, "Nouvelle"), quantity: 2 },
    ];
    const refreshed = planDeckRefresh(lines, matched, {
      ...choices,
      cardOf: (id) => [blur, card(23, "Theo"), card(24, "Nouvelle")].find((item) => item.id === id),
    });
    const serve = planStockServe({ needs: refreshed.needs, snapshot: snapshot([]), choices: {}, otherProxies: refreshed.otherProxies });
    const merged = withStockServe(refreshed, serve);
    const byKey = (list: ReadonlyArray<{ cardId: number; languageCode: string; cardSetId: number }>) =>
      [...list].map((line) => JSON.stringify(line)).sort();
    expect(byKey(merged.saved ?? [])).toEqual(byKey(refreshed.saved));
    expect(merged.removed).toEqual(refreshed.removed);
    expect(merged.takes).toEqual([]);
    expect(merged.dropProxyAllowed).toBe(false);
  });

  it("la hausse d'une carte servie sous une autre impression remplace la ligne du plan et garde les autres", () => {
    const lines = [deckLine(20, "EN", 31, 2, 0), deckLine(21, "EN", 31, 4, 4)];
    const refreshed = planDeckRefresh(lines, [{ card: blur, quantity: 3 }, { card: vessel, quantity: 2 }], choices);
    const serve = planStockServe({
      needs: refreshed.needs,
      snapshot: snapshot([free(20, "FR", 9, 1)]),
      choices: { [choiceKey(free(20, "FR", 9, 1))]: 1 },
      otherProxies: refreshed.otherProxies,
    });
    const merged = withStockServe(refreshed, serve);
    // Vessel baisse (inchangé), Blur : la copie qui entre est prise en FR, la ligne EN reste à 2 réels.
    expect(merged.saved).toEqual([
      { cardId: 21, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 },
      { cardId: 20, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 },
    ]);
    expect(merged.takes).toEqual([{ cardId: 20, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 0 }]);
    // Vessel garde 2 proxies : l'autorisation reste.
    expect(merged.dropProxyAllowed).toBe(false);
  });
});

describe("needsFromImport et importWithStockServe", () => {
  const lines = [
    { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 },
    { cardId: 21, languageCode: "EN", cardSetId: 31, quantity: 1 },
  ];

  it("chaque ligne du plan est un besoin toute en proxy, libellée, ou « Carte n° » sans libellé", () => {
    const needs = needsFromImport(lines, (id) => (id === 20 ? "Blur" : undefined));
    expect(needs.map((need) => [need.label, need.lines[0].convertible, need.lines[0].before])).toEqual([
      ["Blur", 2, null],
      ["Carte n° 21", 1, null],
    ]);
  });

  it("sans choix, les lignes du plan d'import sont celles du service, sans prise", () => {
    const needs = needsFromImport(lines, () => undefined);
    const serve = planStockServe({ needs, snapshot: snapshot([]), choices: {}, otherProxies: 0 });
    const written = importWithStockServe(serve);
    expect(written.lines).toEqual([
      { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 },
      { cardId: 21, languageCode: "EN", cardSetId: 31, quantity: 1, proxyQuantity: 1 },
    ]);
    expect(written.takes).toEqual([]);
    expect(written.dropProxyAllowed).toBe(false);
  });
});

describe("needsFromDeck", () => {
  it("garde les cartes qui jouent des proxies, avec toutes leurs lignes, langue de la première ligne en proxy", () => {
    const lines = [
      deckLine(20, "EN", 31, 2, 0),
      deckLine(20, "FR", 9, 2, 1),
      deckLine(21, "EN", 31, 3, 0),
    ];
    expect(hasProxies(lines)).toBe(true);
    expect(hasProxies([deckLine(21, "EN", 31, 3, 0)])).toBe(false);
    expect(hasProxies(undefined)).toBe(false);
    const needs = needsFromDeck(lines, () => undefined);
    expect(needs).toHaveLength(1);
    expect(needs[0]).toMatchObject({ cardId: 20, languageCode: "FR", label: "Carte n° 20" });
    expect(needs[0].lines.map((line) => [line.languageCode, line.convertible])).toEqual([
      ["EN", 0],
      ["FR", 1],
    ]);
  });
});

describe("scopeToCard (P10)", () => {
  const lines = [deckLine(20, "EN", 31, 3, 2), deckLine(20, "FR", 9, 1, 1), deckLine(21, "EN", 9, 2, 2), deckLine(22, "EN", 9, 1, 0)];

  it("sans carte : le deck entier, aucun autre proxy", () => {
    expect(scopeToCard(lines)).toEqual({ lines, otherProxies: 0 });
  });

  it("une carte : ses lignes, et les proxies des autres cartes qui gardent l'autorisation", () => {
    const scoped = scopeToCard(lines, 20);
    expect(scoped.lines.map((line) => [line.cardId, line.languageCode])).toEqual([
      [20, "EN"],
      [20, "FR"],
    ]);
    expect(scoped.otherProxies).toBe(2);
  });
});
