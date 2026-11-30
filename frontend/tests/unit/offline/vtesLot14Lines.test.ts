import { describe, expect, it } from "vitest";
import { foldText } from "../../../src/offline/core/foldText";
import type { CardRow, DeckCardRow, DeckRow, StockRow } from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { project, type Snapshot } from "../../../src/offline/vtes/overlay";
import {
  availableStock,
  projectStockLines,
  type ComputedZoneSource,
  type LocalStockLine,
} from "../../../src/offline/vtes/stockLines";
import { inventoryRow, UNSORTED_ROW } from "./helpers";

/**
 * Lot 14, C1 : la projection unique par ligne carte × langue × extension
 * (`stockLines.ts`). La somme des nombres des zones égale le total possédé.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `eeeeeeee-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-11-30T10:00:00.000+01:00",
};

const CLASSEUR = inventoryRow(2, "Classeur");
const BOITE = inventoryRow(3, "Boîte", "box");

const card = (id: number, name: string): CardRow => ({
  id,
  veknId: 100000 + id,
  name,
  foldedName: foldText(name),
  category: "library",
  clanName: null,
  capacity: null,
  groupCode: null,
  advanced: false,
  imageUrl: null,
  cardSetIds: [9],
  latestCardSetId: 9,
});

const stockRow = (inventoryId: number, cardId: number, quantityOwned: number, languageCode = "FR"): StockRow => ({
  inventoryId,
  cardId,
  languageCode,
  cardSetId: 9,
  quantityOwned,
  notes: null,
  cardName: `Carte ${cardId}`,
  foldedName: `carte ${cardId}`,
  category: "library",
});

const deckRow = (id: number, name: string, inventoryId = 1): DeckRow => ({
  id,
  name,
  foldedName: foldText(name),
  discriminator: "0001",
  createdOn: null,
  status: "draft",
  archetype: null,
  notes: null,
  proxyAllowed: true,
  archivedAt: null,
  inventoryId,
});

const deckCardRow = (deckId: number, cardId: number, quantity: number, proxyQuantity = 0): DeckCardRow => ({
  deckId,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantity,
  proxyQuantity,
  cardName: `Carte ${cardId}`,
});

const snapshot = (partial: Partial<Snapshot> = {}): Snapshot => ({
  stock: [],
  decks: [],
  deckCards: [],
  cards: [card(1, "Élan vital"), card(2, "Œuvre")],
  refs: [],
  inventories: [UNSORTED_ROW, CLASSEUR, BOITE],
  ...partial,
});

const linesOf = (snap: Snapshot, queue: Parameters<typeof project>[1] = [], sources?: readonly ComputedZoneSource[]) =>
  projectStockLines(project(snap, queue), sources);

const sum = (line: LocalStockLine) => line.zones.reduce((total, zone) => total + zone.count, 0);

describe("ligne carte × langue × extension", () => {
  it("réunit les rangements : total possédé, un disponible par rangement, « Non rangé » en tête", () => {
    const [line] = linesOf(snapshot({ stock: [stockRow(3, 1, 1), stockRow(2, 1, 3), stockRow(1, 1, 2)] }));
    expect(line).toMatchObject({ key: "1|FR|9", cardName: "Carte 1", owned: 6, pending: false });
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:1", count: 2, owned: 2 }),
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:2", count: 3, owned: 3 }),
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:3", count: 1, owned: 1 }),
    ]);
    expect(sum(line)).toBe(line.owned);
  });

  it("un deck prélève dans son rangement : le disponible baisse, le deck montre son alloué réel", () => {
    const [line] = linesOf(
      snapshot({
        stock: [stockRow(1, 1, 5), stockRow(2, 1, 2)],
        decks: [deckRow(1, "Banu"), deckRow(2, "Malkavien")],
        deckCards: [deckCardRow(1, 1, 2), deckCardRow(2, 1, 1)],
      }),
    );
    expect(line.owned).toBe(7);
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:1", count: 2, owned: 5 }),
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:2", count: 2, owned: 2 }),
      { kind: "deck", deckKey: "id:1", takesFrom: "id:1", count: 2 },
      { kind: "deck", deckKey: "id:2", takesFrom: "id:1", count: 1 },
    ]);
    expect(sum(line)).toBe(7);
  });

  it("les proxies ne sont pas des exemplaires possédés : ni zone, ni prélèvement", () => {
    const [line] = linesOf(
      snapshot({ stock: [stockRow(1, 1, 3)], decks: [deckRow(1, "Banu")], deckCards: [deckCardRow(1, 1, 4, 3)] }),
    );
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", count: 2 }),
      { kind: "deck", deckKey: "id:1", takesFrom: "id:1", count: 1 },
    ]);
    expect(linesOf(snapshot({ decks: [deckRow(1, "Banu")], deckCards: [deckCardRow(1, 1, 4, 4)] }))).toEqual([]);
  });

  it("un deck dont le rangement est autre ne prélève que là (Lot 15)", () => {
    const [line] = linesOf(
      snapshot({
        stock: [stockRow(1, 1, 2), stockRow(2, 1, 2)],
        decks: [deckRow(1, "Banu", 2)],
        deckCards: [deckCardRow(1, 1, 2)],
      }),
    );
    expect(line.zones).toEqual([
      expect.objectContaining({ inventoryKey: "id:1", count: 2 }),
      expect.objectContaining({ inventoryKey: "id:2", count: 0, owned: 2 }),
      { kind: "deck", deckKey: "id:1", takesFrom: "id:2", count: 2 },
    ]);
  });

  it("une saisie en file qui dépasse le rangement est ramenée à ce qui reste : la somme tient", () => {
    const line = linesOf(
      snapshot({ stock: [stockRow(1, 1, 2)], decks: [deckRow(1, "Banu"), deckRow(2, "Zèbre")], deckCards: [deckCardRow(1, 1, 2)] }),
      [ops.deckCardUpsert(clock, "id:2", { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 3 })],
    )[0];
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", count: 0, owned: 2 }),
      { kind: "deck", deckKey: "id:1", takesFrom: "id:1", count: 2 },
    ]);
    expect(sum(line)).toBe(2);
  });

  it("une ligne de deck sans entrée de collection n'a pas de ligne de collection", () => {
    expect(linesOf(snapshot({ decks: [deckRow(1, "Banu")], deckCards: [deckCardRow(1, 1, 2)] }))).toEqual([]);
  });

  it("trie par nom de carte (accents ignorés), langue, carte, extension ; marque la ligne en file", () => {
    const lines = linesOf(
      snapshot({
        stock: [stockRow(1, 2, 1), stockRow(1, 1, 1, "FR"), stockRow(2, 1, 1, "EN")],
      }),
      [ops.stockUpsert(clock, { cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 4 })],
    );
    expect(lines.map((line) => `${line.cardName}/${line.languageCode}`)).toEqual([
      "Carte 1/EN",
      "Carte 1/FR",
      "Œuvre/FR", // le nom du catalogue l'emporte sur celui de la ligne quand elle est réécrite en file
    ]);
    expect(lines.map((line) => line.pending)).toEqual([false, false, true]);
  });

  it("la somme des zones égale le total, quelle que soit la file", () => {
    const queue = [
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 4, inventory: "id:3" }),
      ops.stockTransfer(clock, { source: "id:1", destination: "id:2", cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2 }),
      ops.deckCardUpsert(clock, "id:1", { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 9 }),
      ops.inventoryDelete(clock, "id:3"),
    ];
    for (let size = 0; size <= queue.length; size++) {
      for (const line of linesOf(
        snapshot({
          stock: [stockRow(1, 1, 3), stockRow(2, 1, 1), stockRow(1, 2, 2)],
          decks: [deckRow(1, "Banu")],
          deckCards: [deckCardRow(1, 2, 1)],
        }),
        queue.slice(0, size),
      )) {
        expect(sum(line)).toBe(line.owned);
      }
    }
  });
});

describe("zones calculées autres que les decks (Lot 14b)", () => {
  /** Un prêt : prélève des exemplaires de « Non rangé », comme un deck. */
  const loans: ComputedZoneSource = () =>
    new Map([["1|FR|9", [{ zone: { kind: "deck" as const, deckKey: "id:99" as const }, from: "id:1" as const, count: 2 }]]]);

  it("accepte une source de plus : la répartition et l'invariant ne changent pas", () => {
    const line = linesOf(snapshot({ stock: [stockRow(1, 1, 5)] }), [], [loans])[0];
    expect(line.zones.map((zone) => zone.count)).toEqual([3, 2]);
    expect(sum(line)).toBe(5);
  });

  it("deux sources se cumulent, dans l'ordre où elles sont données", () => {
    const decks = deckRow(1, "Banu");
    const lines = linesOf(
      snapshot({ stock: [stockRow(1, 1, 5)], decks: [decks], deckCards: [deckCardRow(1, 1, 1)] }),
      [],
      [loans, (input) => new Map([["1|FR|9", [{ zone: { kind: "deck", deckKey: input.decks[0].key }, from: "id:1", count: 1 }]]])],
    );
    expect(lines[0].zones.map((zone) => zone.count)).toEqual([2, 2, 1]);
  });
});

describe("disponible d'une entrée dans un rangement (`availableStock`)", () => {
  const projection = project(
    snapshot({
      stock: [stockRow(1, 1, 5), stockRow(2, 1, 4)],
      decks: [deckRow(1, "Banu"), deckRow(2, "Malkavien", 2)],
      deckCards: [deckCardRow(1, 1, 2), deckCardRow(2, 1, 3)],
    }),
    [],
  );
  const selector = { cardId: 1, languageCode: "FR", cardSetId: 9 };

  it("par défaut, celui de « Non rangé » : possédé moins ce que les decks qui y puisent allouent", () => {
    expect(availableStock(projection, selector)).toBe(3);
  });

  it("celui du deck dont on retire l'allocation : ce deck ne se compte pas deux fois", () => {
    expect(availableStock(projection, selector, "id:1")).toBe(5);
    expect(availableStock(projection, selector, "id:2")).toBe(4);
  });

  it("un rangement donné l'emporte", () => {
    expect(availableStock(projection, selector, "id:1", "id:2")).toBe(1);
    expect(availableStock(projection, selector, undefined, "id:3")).toBe(0);
  });

  it("ne descend jamais sous zéro", () => {
    const over = project(
      snapshot({ stock: [stockRow(1, 1, 1)], decks: [deckRow(1, "Banu")], deckCards: [deckCardRow(1, 1, 4)] }),
      [],
    );
    expect(availableStock(over, selector)).toBe(0);
  });
});
