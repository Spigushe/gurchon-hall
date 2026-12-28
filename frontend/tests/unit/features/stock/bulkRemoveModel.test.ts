import { describe, expect, it } from "vitest";
import {
  copiesToRemove,
  isRemovable,
  keptHint,
  planBulkRemoval,
  planLine,
  removalWrites,
  removedCopies,
  removedLabel,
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
const zone = (key: InventoryKey, free: number, owned = free, notes: string | null = null): LocalStockZone => ({
  kind: "inventory",
  inventoryKey: key,
  count: free,
  owned,
  notes,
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
  borrowed: 0,
  zones,
  pending: false,
});

describe("plan de la suppression groupée", () => {
  it("retire toutes les entrées d'une ligne libre, tous rangements confondus", () => {
    const plan = planLine(line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]), undefined);
    expect(plan.removed).toEqual([
      { inventoryKey: UNSORTED, owned: 3, free: 3, notes: null },
      { inventoryKey: BINDER, owned: 2, free: 2, notes: null },
    ]);
    expect(plan.kept).toEqual([]);
    expect(plan.played).toBe(0);
    expect(isRemovable(plan)).toBe(true);
    expect(removedCopies(plan)).toBe(5);
  });

  it("sous un rangement filtré, ne retire que l'entrée de ce rangement", () => {
    const plan = planLine(line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]), BINDER);
    expect(plan.removed).toEqual([{ inventoryKey: BINDER, owned: 2, free: 2, notes: null }]);
    expect(removedCopies(plan)).toBe(2);
  });

  it("une entrée d'où un deck puise ne donne que ses exemplaires libres", () => {
    const plan = planLine(line(2, [zone(UNSORTED, 1, 3), zone(BINDER, 2), deckZone(2)]), undefined);
    expect(plan.removed).toEqual([
      { inventoryKey: UNSORTED, owned: 3, free: 1, notes: null },
      { inventoryKey: BINDER, owned: 2, free: 2, notes: null },
    ]);
    expect(plan.kept).toEqual([]);
    expect(plan.played).toBe(2);
    expect(plan.decks).toEqual(["id:5"]);
    expect(removedCopies(plan)).toBe(3);
  });

  it("une ligne dont tous les exemplaires sont joués ne peut pas être cochée", () => {
    const plan = planLine(line(2, [zone(UNSORTED, 0, 2), deckZone(2)]), undefined);
    expect(plan.removed).toEqual([]);
    expect(plan.kept).toEqual([{ inventoryKey: UNSORTED, owned: 2, free: 0, notes: null }]);
    expect(isRemovable(plan)).toBe(false);
  });

  it("sous un rangement filtré, un deck qui puise ailleurs ne compte pas", () => {
    const plan = planLine(line(2, [zone(UNSORTED, 0, 2), zone(BINDER, 1), deckZone(2)]), BINDER);
    expect(plan.played).toBe(0);
    expect(plan.decks).toEqual([]);
  });

  it("une entrée à 0 exemplaire part aussi (ligne proxy)", () => {
    const plan = planLine(line(4, [zone(UNSORTED, 0)]), undefined);
    expect(plan.removed).toEqual([{ inventoryKey: UNSORTED, owned: 0, free: 0, notes: null }]);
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
      { kind: "delete", cardId: 1, languageCode: "EN", cardSetId: 9, inventory: undefined },
      { kind: "delete", cardId: 1, languageCode: "EN", cardSetId: 9, inventory: BINDER },
      { kind: "delete", cardId: 3, languageCode: "EN", cardSetId: 9, inventory: BOX },
    ]);
  });

  it("une ligne décochée n'écrit rien, une ligne retenue non plus", () => {
    expect(removalWrites(plans, new Set(["2|EN|9"]), INVENTORIES)).toEqual([]);
    expect(removalWrites(plans, new Set(), INVENTORIES)).toEqual([]);
  });

  it("un rangement introuvable se désigne par sa clé", () => {
    const orphan = planBulkRemoval([line(5, [zone("id:42" as InventoryKey, 1)])], undefined);
    expect(removalWrites(orphan, new Set(["5|EN|9"]), INVENTORIES)).toEqual([
      { kind: "delete", cardId: 5, languageCode: "EN", cardSetId: 9, inventory: "id:42" },
    ]);
  });

  it("compte les lignes cochées et les exemplaires retirés", () => {
    expect(selectionTotals(plans, new Set(["1|EN|9", "3|EN|9"]))).toEqual({ lines: 2, copies: 6 });
    expect(selectionTotals(plans, new Set())).toEqual({ lines: 0, copies: 0 });
    expect(selectionTotals(plans, new Set(["2|EN|9"]))).toEqual({ lines: 0, copies: 0 });
  });
});

describe("retirer une partie des exemplaires d'une ligne", () => {
  const plans = planBulkRemoval([line(1, [zone(UNSORTED, 3, 3, "abîmées"), zone(BINDER, 2)])], undefined);
  const selected = new Set(["1|EN|9"]);

  it("le nombre se ramène entre 1 et le total touchable ; tous par défaut", () => {
    const [plan] = plans;
    expect(copiesToRemove(plan, new Map())).toBe(5);
    expect(copiesToRemove(plan, new Map([["1|EN|9", 2]]))).toBe(2);
    expect(copiesToRemove(plan, new Map([["1|EN|9", 0]]))).toBe(1);
    expect(copiesToRemove(plan, new Map([["1|EN|9", 9]]))).toBe(5);
    expect(copiesToRemove(plan, new Map([["1|EN|9", Number.NaN]]))).toBe(5);
  });

  it("une partie : l'entrée baisse et garde ses notes", () => {
    expect(removalWrites(plans, selected, INVENTORIES, new Map([["1|EN|9", 2]]))).toEqual([
      { kind: "save", cardId: 1, languageCode: "EN", cardSetId: 9, inventory: undefined, quantityOwned: 1, notes: "abîmées" },
    ]);
    expect(selectionTotals(plans, selected, new Map([["1|EN|9", 2]]))).toEqual({ lines: 1, copies: 2 });
  });

  it("une entrée vidée en chemin est supprimée, la suivante baisse", () => {
    expect(removalWrites(plans, selected, INVENTORIES, new Map([["1|EN|9", 4]]))).toEqual([
      { kind: "delete", cardId: 1, languageCode: "EN", cardSetId: 9, inventory: undefined },
      { kind: "save", cardId: 1, languageCode: "EN", cardSetId: 9, inventory: BINDER, quantityOwned: 1, notes: null },
    ]);
  });

  it("tout retirer supprime toutes les entrées touchables", () => {
    expect(removalWrites(plans, selected, INVENTORIES, new Map([["1|EN|9", 5]])).map((write) => write.kind)).toEqual([
      "delete",
      "delete",
    ]);
  });
});

describe("une entrée en partie jouée par un deck (.44 Magnum : 2 possédés, 1 joué)", () => {
  const plans = planBulkRemoval([line(44, [zone(UNSORTED, 1, 2, "usées"), deckZone(1)])], undefined);
  const selected = new Set(["44|EN|9"]);

  it("l'exemplaire libre part : l'entrée descend au nombre joué, sans être supprimée", () => {
    expect(isRemovable(plans[0])).toBe(true);
    expect(removedCopies(plans[0])).toBe(1);
    expect(removalWrites(plans, selected, INVENTORIES)).toEqual([
      { kind: "save", cardId: 44, languageCode: "EN", cardSetId: 9, inventory: undefined, quantityOwned: 1, notes: "usées" },
    ]);
    expect(selectionTotals(plans, selected)).toEqual({ lines: 1, copies: 1 });
  });
});

describe("libellés de la feuille", () => {
  const names = new Map([["id:5", "Recette R20 en cours"]]);

  it("dit combien d'exemplaires joués restent, et dans quel deck", () => {
    const partial = planLine(line(44, [zone(UNSORTED, 1, 2), deckZone(1)]), undefined);
    expect(keptHint(partial, names)).toBe("1 exemplaire joué dans « Recette R20 en cours » reste en collection.");
    const twice = planLine(line(44, [zone(UNSORTED, 1, 3), deckZone(2)]), undefined);
    expect(keptHint(twice, names)).toBe("2 exemplaires joués dans « Recette R20 en cours » restent en collection.");
  });

  it("une ligne gardée le dit ; sans nom de deck lu, « un deck »", () => {
    const all = planLine(line(44, [zone(UNSORTED, 0, 1), deckZone(1)]), undefined);
    expect(keptHint(all, names)).toBe("Gardée : 1 exemplaire, joué dans « Recette R20 en cours ».");
    expect(keptHint(all, new Map())).toBe("Gardée : 1 exemplaire, joué dans un deck.");
    const allTwo = planLine(line(44, [zone(UNSORTED, 0, 2), deckZone(2)]), undefined);
    expect(keptHint(allTwo, names)).toBe("Gardée : 2 exemplaires, tous joués dans « Recette R20 en cours ».");
  });

  it("rien à dire quand aucun exemplaire n'est joué", () => {
    expect(keptHint(planLine(line(1, [zone(UNSORTED, 2)]), undefined), names)).toBeNull();
  });

  it("ce qui part : tous, ou une partie", () => {
    expect(removedLabel(2, 2)).toBe("2 exemplaires à supprimer");
    expect(removedLabel(1, 3)).toBe("1/3 à supprimer");
  });
});
