import { describe, expect, it } from "vitest";
import cases from "../../../../fixtures/deck-refresh-status-cases.json";
import {
  decideRefreshStatus,
  isImportComplete,
  proxiesAfterRefresh,
  proxiesByCard,
} from "../../../../../src/features/decks/import/deckRefreshStatus";
import type { LocalDeckCard } from "../../../../../src/offline/vtes";

// Lot 17, P9 : le statut d'un deck après « Mettre à jour depuis VDB ». Table de cas commune écrite
// par l'architecte-contrat (`frontend/tests/fixtures/deck-refresh-status-cases.json`) ; le serveur
// tranche la légalité, le client ne décide que du patch de tête et du passage final.

type Case = {
  description: string;
  status: "active" | "draft";
  empty: boolean;
  proxiesBefore: Record<string, number>;
  proxiesAfter: Record<string, number>;
  expected: { headStatus: "draft" | null; finalActivation: boolean };
};

const byCard = (record: Record<string, number>) =>
  new Map(Object.entries(record).map(([cardId, count]) => [Number(cardId), count]));

describe("decideRefreshStatus, table de cas", () => {
  it.each((cases as unknown as { cases: Case[] }).cases.map((entry) => [entry.description, entry] as const))("%s", (_name, entry) => {
    expect(
      decideRefreshStatus({
        status: entry.status,
        empty: entry.empty,
        proxiesBefore: byCard(entry.proxiesBefore),
        proxiesAfter: byCard(entry.proxiesAfter),
      }),
    ).toEqual(entry.expected);
  });
});

describe("isImportComplete", () => {
  it("compare carte par carte, pas le total", () => {
    expect(isImportComplete(new Map([[1, 2]]), new Map([[6, 2]]))).toBe(false);
    expect(isImportComplete(new Map([[1, 2]]), new Map([[1, 1]]))).toBe(true);
    expect(isImportComplete(new Map(), new Map())).toBe(true);
  });
});

const line = (cardId: number, languageCode: string, cardSetId: number, quantity: number, proxyQuantity: number): LocalDeckCard => ({
  cardId,
  languageCode,
  cardSetId,
  quantity,
  proxyQuantity,
  cardName: null,
  pending: false,
});

describe("proxiesAfterRefresh", () => {
  it("applique retraits, lignes écrites, suppressions puis prises, langues et extensions confondues", () => {
    const lines = [line(1, "EN", 5, 2, 2), line(1, "FR", 6, 1, 1), line(2, "EN", 5, 3, 0), line(3, "EN", 5, 1, 1)];
    expect(proxiesByCard(lines)).toEqual(new Map([[1, 3], [2, 0], [3, 1]]));
    const after = proxiesAfterRefresh(lines, {
      removed: [{ cardId: 3, languageCode: "EN", cardSetId: 5 }],
      saved: [
        { cardId: 2, languageCode: "EN", cardSetId: 5, quantity: 5, proxyQuantity: 2 },
        { cardId: 7, languageCode: "EN", cardSetId: 5, quantity: 2, proxyQuantity: 2 },
      ],
      dropped: [{ cardId: 1, languageCode: "FR", cardSetId: 6 }],
      takes: [{ cardId: 7, languageCode: "EN", cardSetId: 5, quantity: 2, proxyQuantity: 0 }],
    });
    expect(after).toEqual(new Map([[1, 2], [2, 2], [7, 0]]));
  });
});
