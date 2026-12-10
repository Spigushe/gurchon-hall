import { describe, expect, it } from "vitest";
import { planReplaceOne, replacesProxy } from "../../../../../src/features/decks/stockServe/replaceOne";
import type { StockSnapshot } from "../../../../../src/features/decks/stockServe/stockServeTypes";
import type { LocalDeckCard } from "../../../../../src/offline/vtes";

/** Un exemplaire du stock à la place d'un proxy (2026-12-10). */

const UNSORTED = "id:1" as const;

const deckLine = (cardId: number, languageCode: string, cardSetId: number, quantity: number, proxyQuantity: number): LocalDeckCard => ({
  cardId,
  languageCode,
  cardSetId,
  quantity,
  proxyQuantity,
  cardName: null,
  pending: false,
});

const snapshot = (sources: Array<{ cardId: number; languageCode: string; cardSetId: number; available: number }>): StockSnapshot => ({
  unsorted: { key: UNSORTED, name: "Non rangé" },
  sources: sources.map((source) => ({ ...source, inventoryKey: UNSORTED, inventoryName: "Non rangé", inventoryRank: 0 })),
  releasedOn: new Map([
    [9, "2020-01-01"],
    [31, "2024-01-01"],
  ]),
});

describe("planReplaceOne", () => {
  it("même impression : une seule prise, la ligne garde son compte", () => {
    const plan = planReplaceOne(
      [deckLine(20, "EN", 31, 2, 2)],
      20,
      { languageCode: "EN", cardSetId: 31 },
      UNSORTED,
      snapshot([{ cardId: 20, languageCode: "EN", cardSetId: 31, available: 4 }]),
    );
    expect(plan?.saved).toEqual([]);
    expect(plan?.takes).toEqual([{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 1 }]);
    expect(plan?.dropProxyAllowed).toBe(false);
  });

  it("le dernier proxy du deck remplacé retire l'autorisation ; un proxy d'une autre carte la garde", () => {
    const source = snapshot([{ cardId: 20, languageCode: "EN", cardSetId: 31, available: 1 }]);
    const impression = { languageCode: "EN", cardSetId: 31 };
    expect(planReplaceOne([deckLine(20, "EN", 31, 1, 1)], 20, impression, UNSORTED, source)?.dropProxyAllowed).toBe(true);
    expect(
      planReplaceOne([deckLine(20, "EN", 31, 1, 1), deckLine(21, "EN", 9, 1, 1)], 20, impression, UNSORTED, source)?.dropProxyAllowed,
    ).toBe(false);
  });

  it("rien à prendre : plus de proxy, ou l'exemplaire n'est plus libre", () => {
    const impression = { languageCode: "EN", cardSetId: 31 };
    expect(planReplaceOne([deckLine(20, "EN", 31, 2, 0)], 20, impression, UNSORTED, snapshot([{ cardId: 20, ...impression, available: 1 }]))).toBeNull();
    expect(planReplaceOne([deckLine(20, "EN", 31, 2, 2)], 20, impression, UNSORTED, snapshot([]))).toBeNull();
  });

  it("replacesProxy : vrai dès qu'une ligne de la carte joue un proxy", () => {
    expect(replacesProxy([deckLine(20, "EN", 31, 2, 0), deckLine(20, "FR", 9, 1, 1)])).toBe(true);
    expect(replacesProxy([deckLine(20, "EN", 31, 2, 0)])).toBe(false);
  });
});
