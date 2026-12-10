import { describe, expect, it } from "vitest";
import table from "../../../fixtures/missing-cards-cases.json";
import {
  computeMissing,
  hasMissing,
  retainedDecks,
  type MissingCardSet,
  type MissingCatalogCard,
  type MissingInput,
} from "../../../../src/features/missing/missingCards";
import type { DeckKey, InventoryKey } from "../../../../src/offline/vtes";

// Lot 17, P1 à P5 : la table de cas écrite par l'architecte-contrat
// (`frontend/tests/fixtures/missing-cards-cases.json`). Les attendus ne se changent pas ici.

type Table = {
  inventories: Array<{ key: string; name: string; kind: MissingInput["inventories"][number]["kind"] }>;
  unsortedKey: string;
  catalog: { cardSets: MissingCardSet[]; cards: MissingCatalogCard[] };
  cases: Case[];
};
type Case = {
  description: string;
  cardSets?: MissingCardSet[];
  cards?: MissingCatalogCard[];
  decks: Array<{
    key: string;
    name: string;
    status: "active" | "draft";
    archivedAt: string | null;
    lines: Array<{ cardId: number; languageCode: string; cardSetId: number; quantity: number; proxyQuantity: number; cardName: string }>;
  }>;
  stock: Array<{ inventory: string; cardId: number; languageCode: string; cardSetId: number; quantityOwned: number }>;
  excluded?: string[];
  only?: string;
  expected: {
    decks: string[];
    toTake: unknown[];
    toOrder: unknown;
    perDeck: unknown[];
    exports: { search: string; pod: string };
  };
};

const data = table as unknown as Table;

function inputOf(entry: Case): MissingInput {
  return {
    decks: entry.decks.map(({ key, name, status, archivedAt }) => ({ key: key as DeckKey, name, status, archivedAt })),
    deckCards: new Map(entry.decks.map((deck) => [deck.key as DeckKey, deck.lines])),
    stock: entry.stock.map(({ inventory, ...rest }) => ({ inventoryKey: inventory as InventoryKey, ...rest })),
    inventories: data.inventories.map((inventory) => ({ ...inventory, key: inventory.key as InventoryKey })),
    unsortedKey: data.unsortedKey as InventoryKey,
    cards: new Map((entry.cards ?? data.catalog.cards).map((card) => [card.id, card])),
    cardSets: entry.cardSets ?? data.catalog.cardSets,
  };
}

describe("computeMissing, table de cas", () => {
  it.each(data.cases.map((entry) => [entry.description, entry] as const))("%s", (_name, entry) => {
    const result = computeMissing(inputOf(entry), {
      excluded: new Set((entry.excluded ?? []) as DeckKey[]),
      only: entry.only as DeckKey | undefined,
    });
    expect(result.decks.map((deck) => deck.key)).toEqual(entry.expected.decks);
    expect(result.toTake).toEqual(entry.expected.toTake);
    expect(result.toOrder).toEqual(entry.expected.toOrder);
    expect(result.perDeck).toEqual(entry.expected.perDeck);
    expect(result.exports).toEqual(entry.expected.exports);
  });

  it("les sommes par deck égalent les totaux, quelle que soit la répartition", () => {
    for (const entry of data.cases) {
      const result = computeMissing(inputOf(entry), {
        excluded: new Set((entry.excluded ?? []) as DeckKey[]),
        only: entry.only as DeckKey | undefined,
      });
      const sum = (pick: (card: { take: number; order: number }) => number) =>
        result.perDeck.flatMap((deck) => deck.cards).reduce((total, card) => total + pick(card), 0);
      const taken = result.toTake.reduce((total, line) => total + line.quantity, 0);
      const ordered = [...result.toOrder.pod, ...result.toOrder.notPod, ...result.toOrder.unknown].reduce(
        (total, line) => total + line.quantity,
        0,
      );
      expect([entry.description, sum((card) => card.take)]).toEqual([entry.description, taken]);
      expect([entry.description, sum((card) => card.order)]).toEqual([entry.description, ordered]);
    }
  });
});

describe("hasMissing et retainedDecks", () => {
  it("rien à prendre ni à commander : vide", () => {
    const empty = data.cases.find((entry) => entry.description.startsWith("aucun deck retenu"));
    expect(empty).toBeDefined();
    expect(hasMissing(computeMissing(inputOf(empty as Case)))).toBe(false);
    expect(retainedDecks(inputOf(empty as Case))).toEqual([]);
  });

  it("un deck qui puise ailleurs que dans « Non rangé » réserve ses réels dans son rangement", () => {
    const input = inputOf(data.cases[2]);
    const withInventory: MissingInput = {
      ...input,
      decks: input.decks.map((deck) => ({ ...deck, inventoryKey: "id:3" as InventoryKey })),
    };
    // Les trois possédés de « Non rangé » ne sont plus réservés : un seul proxy à servir, tout est libre.
    expect(computeMissing(withInventory).toTake[0]).toMatchObject({ quantity: 1 });
  });
});
