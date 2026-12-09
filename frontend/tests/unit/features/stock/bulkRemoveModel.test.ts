import { describe, expect, it } from "vitest";
import {
  isRemovable,
  planBulkRemoval,
  planLine,
  removalWrites,
  removedCopies,
  selectionTotals,
} from "../../../../src/features/stock/bulkRemoveModel";
import type { InventoryKey, LocalInventory, LocalStockLine, LocalStockZone } from "../../../../src/offline/vtes";

const UNSORTED = "id:1" as InventoryKey;
const BINDER = "id:2" as InventoryKey;
const BOX = "ref:abc-1" as InventoryKey;

const inventory = (over: Partial<LocalInventory> & Pick<LocalInventory, "key" | "name" | "kind">): LocalInventory => ({
  id: null,
  clientRef: null,
  aliases: [],
  pending: false,
  icon: null,
  color: null,
  notes: null,
  entryCount: 0,
  copyCount: 0,
  deckCount: 0,
  ...over,
});

const INVENTORIES: LocalInventory[] = [
  inventory({ key: UNSORTED, name: "Non rangé", kind: "unsorted" }),
  inventory({ key: BINDER, name: "Échanges", kind: "binder" }),
  inventory({ key: BOX, name: "Boîte rouge", kind: "box" }),
];

/** Zone d'un rangement : `free` libres sur `owned` possédés. */
const zone = (key: InventoryKey, free: number, owned = free): LocalStockZone => ({
  kind: "inventory",
  inventoryKey: key,
  count: free,
  owned,
  notes: null,
  pending: false,
});

const deckZone = (count: number, takesFrom: InventoryKey = UNSORTED): LocalStockZone => ({
  kind: "deck",
  deckKey: "id:5" as never,
  takesFrom,
  count,
});

const line = (cardId: number, zones: LocalStockZone[], languageCode = "EN"): LocalStockLine => ({
  key: `${cardId}|${languageCode}|9`,
  cardId,
  languageCode,
  cardSetId: 9,
  cardName: `Carte ${cardId}`,
  category: "library",
  owned: zones.reduce((sum, z) => sum + z.count, 0),
  zones,
  pending: false,
});

describe("plan de la suppression groupée", () => {
  it("retire toutes les entrées d'une ligne libre, tous rangements confondus", () => {
    const plan = planLine(line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]), undefined);
    expect(plan.removed).toEqual([
      { inventoryKey: UNSORTED, owned: 3 },
      { inventoryKey: BINDER, owned: 2 },
    ]);
    expect(plan.kept).toEqual([]);
    expect(isRemovable(plan)).toBe(true);
    expect(removedCopies(plan)).toBe(5);
  });

  it("sous un rangement filtré, ne retire que l'entrée de ce rangement", () => {
    const plan = planLine(line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]), BINDER);
    expect(plan.removed).toEqual([{ inventoryKey: BINDER, owned: 2 }]);
    expect(removedCopies(plan)).toBe(2);
  });

  it("garde l'entrée d'où un deck puise, retire les autres", () => {
    const plan = planLine(line(2, [zone(UNSORTED, 1, 3), zone(BINDER, 2), deckZone(2)]), undefined);
    expect(plan.kept).toEqual([{ inventoryKey: UNSORTED, owned: 3 }]);
    expect(plan.removed).toEqual([{ inventoryKey: BINDER, owned: 2 }]);
    expect(isRemovable(plan)).toBe(true);
  });

  it("une ligne entièrement retenue par un deck ne peut pas être cochée", () => {
    const plan = planLine(line(2, [zone(UNSORTED, 0, 2), deckZone(2)]), undefined);
    expect(plan.removed).toEqual([]);
    expect(isRemovable(plan)).toBe(false);
  });

  it("une entrée à 0 exemplaire part aussi (ligne proxy)", () => {
    const plan = planLine(line(4, [zone(UNSORTED, 0)]), undefined);
    expect(plan.removed).toEqual([{ inventoryKey: UNSORTED, owned: 0 }]);
    expect(isRemovable(plan)).toBe(true);
  });

  it("garde l'ordre des lignes affichées", () => {
    const plans = planBulkRemoval([line(3, [zone(BOX, 1)]), line(1, [zone(UNSORTED, 1)])], undefined);
    expect(plans.map((plan) => plan.line.cardId)).toEqual([3, 1]);
  });
});

describe("écritures et totaux de la suppression groupée", () => {
  const plans = planBulkRemoval(
    [
      line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]),
      line(3, [zone(BOX, 1)]),
      line(2, [zone(UNSORTED, 0, 2), deckZone(2)]),
    ],
    undefined,
  );

  it("une écriture par entrée des lignes cochées ; « Non rangé » s'omet, un autre rangement se désigne", () => {
    const writes = removalWrites(plans, new Set(["1|EN|9", "3|EN|9"]), INVENTORIES);
    expect(writes).toEqual([
      { cardId: 1, languageCode: "EN", cardSetId: 9, inventory: undefined },
      { cardId: 1, languageCode: "EN", cardSetId: 9, inventory: BINDER },
      { cardId: 3, languageCode: "EN", cardSetId: 9, inventory: BOX },
    ]);
  });

  it("une ligne décochée n'écrit rien, une ligne retenue non plus", () => {
    expect(removalWrites(plans, new Set(["2|EN|9"]), INVENTORIES)).toEqual([]);
    expect(removalWrites(plans, new Set(), INVENTORIES)).toEqual([]);
  });

  it("un rangement introuvable se désigne par sa clé", () => {
    const orphan = planBulkRemoval([line(5, [zone("id:42" as InventoryKey, 1)])], undefined);
    expect(removalWrites(orphan, new Set(["5|EN|9"]), INVENTORIES)).toEqual([
      { cardId: 5, languageCode: "EN", cardSetId: 9, inventory: "id:42" },
    ]);
  });

  it("compte les lignes cochées et les exemplaires retirés", () => {
    expect(selectionTotals(plans, new Set(["1|EN|9", "3|EN|9"]))).toEqual({ lines: 2, copies: 6 });
    expect(selectionTotals(plans, new Set())).toEqual({ lines: 0, copies: 0 });
    expect(selectionTotals(plans, new Set(["2|EN|9"]))).toEqual({ lines: 0, copies: 0 });
  });
});
