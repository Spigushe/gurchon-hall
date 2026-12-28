import { describe, expect, it } from "vitest";
import {
  describeZones,
  filterLines,
  findInventory,
  focusFreeLabel,
  focusLabel,
  focusedInventory,
  inventoryArg,
  isLineRemovable,
  libraryTypes,
  lineNotes,
  resolveWhere,
  symbolZoneCount,
  tabCounts,
  targetFor,
  targetOf,
  toRows,
  unsortedOf,
  type StockFilters,
  type TypesByCard,
  type ZoneContext,
} from "../../../../src/features/stock/stockLinesModel";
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
  inventory({ key: BINDER, name: "Échanges", kind: "binder", icon: "handshake", color: "blue" }),
  inventory({ key: BOX, name: "Boîte rouge", kind: "box", icon: "package", color: "red", aliases: ["id:7" as InventoryKey] }),
];

const zone = (key: InventoryKey, count: number, owned = count, notes: string | null = null): LocalStockZone => ({
  kind: "inventory",
  inventoryKey: key,
  count,
  owned,
  notes,
  pending: false,
});

const deckZone = (deckKey: string, count: number): LocalStockZone => ({
  kind: "deck",
  deckKey: deckKey as never,
  takesFrom: UNSORTED,
  count,
});

const line = (cardId: number, zones: LocalStockZone[], over: Partial<LocalStockLine> = {}): LocalStockLine => ({
  key: `${cardId}|FR|9`,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  cardName: `Carte ${cardId}`,
  category: "library",
  owned: zones.reduce((sum, z) => sum + z.count, 0),
  borrowed: 0,
  zones,
  pending: false,
  ...over,
});

// 1 : 3 libres dans Non rangé et 2 dans le classeur ; 2 : seulement Non rangé, dont 2 joués par un deck ;
// 3 : crypte, une boîte ; 4 : entrée à 0 dans Non rangé (proxy pur).
const L1 = line(1, [zone(UNSORTED, 3), zone(BINDER, 2)]);
const L2 = line(2, [zone(UNSORTED, 0, 2), deckZone("id:5", 2)], { owned: 2 });
const L3 = line(3, [zone(BOX, 1)], { category: "crypt", owned: 1 });
const L4 = line(4, [zone(UNSORTED, 0)], { owned: 0 });
const LINES = [L1, L2, L3, L4];

const ALL: StockFilters = { tab: "all", owned: "all", where: "all", type: "" };
const TYPES: TypesByCard = new Map([
  [1, ["Action"]],
  [2, ["Master", "Combat"]],
  [3, ["Vampire"]],
  [4, ["Action"]],
]);
const ids = (lines: LocalStockLine[]) => lines.map((l) => l.cardId);

describe("filtres de la Collection (D1, P3)", () => {
  it("sans filtre, toutes les lignes", () => {
    expect(ids(filterLines(LINES, ALL, TYPES))).toEqual([1, 2, 3, 4]);
  });

  it("rangement : seules les lignes qui y ont des exemplaires possédés, même tous joués", () => {
    expect(ids(filterLines(LINES, { ...ALL, where: UNSORTED }, TYPES))).toEqual([1, 2]);
    expect(ids(filterLines(LINES, { ...ALL, where: BINDER }, TYPES))).toEqual([1]);
    expect(ids(filterLines(LINES, { ...ALL, where: BOX }, TYPES))).toEqual([3]);
  });

  it("« Dans un deck » : les lignes qui ont une zone de deck", () => {
    expect(ids(filterLines(LINES, { ...ALL, where: "decks" }, TYPES))).toEqual([2]);
  });

  it("catégorie, possession et type se combinent", () => {
    expect(ids(filterLines(LINES, { ...ALL, tab: "crypt" }, TYPES))).toEqual([3]);
    expect(ids(filterLines(LINES, { ...ALL, tab: "proxy" }, TYPES))).toEqual([4]);
    expect(ids(filterLines(LINES, { ...ALL, owned: "zero" }, TYPES))).toEqual([4]);
    expect(ids(filterLines(LINES, { ...ALL, owned: "owned" }, TYPES))).toEqual([1, 2, 3]);
    expect(ids(filterLines(LINES, { ...ALL, type: "Action" }, TYPES))).toEqual([1, 4]);
    expect(ids(filterLines(LINES, { ...ALL, tab: "library", owned: "owned", type: "Action", where: BINDER }, TYPES))).toEqual([1]);
  });

  it("Lot 14b : une ligne seulement empruntée n'est pas un proxy, une entrée à 0 empruntée en plus le reste", () => {
    const loans = (borrowed: number): LocalStockZone => ({ kind: "loans", takesFrom: null, count: borrowed, lent: 0, borrowed });
    const borrowedOnly = line(5, [loans(2)], { owned: 0, borrowed: 2 });
    const proxyAndBorrowed = line(6, [zone(UNSORTED, 0), loans(1)], { owned: 0, borrowed: 1 });
    expect(ids(filterLines([...LINES, borrowedOnly, proxyAndBorrowed], { ...ALL, tab: "proxy" }, undefined))).toEqual([4, 6]);
    expect(tabCounts([borrowedOnly], { owned: "all", where: "all", type: "" }, TYPES).proxy).toBe(0);
  });

  it("un type sans catalogue complet ne retient rien", () => {
    expect(filterLines(LINES, { ...ALL, type: "Action" }, undefined)).toEqual([]);
  });

  it("compteurs d'onglets : ignorent l'onglet, gardent tous les autres filtres", () => {
    expect(tabCounts(LINES, { owned: "all", where: "all", type: "" }, TYPES)).toEqual({
      all: 4,
      crypt: 1,
      library: 3,
      proxy: 1,
    });
    expect(tabCounts(LINES, { owned: "all", where: UNSORTED, type: "" }, TYPES)).toEqual({
      all: 2,
      crypt: 0,
      library: 2,
      proxy: 0,
    });
    expect(tabCounts(LINES, { owned: "owned", where: "all", type: "Action" }, TYPES).all).toBe(1);
  });

  it("types de bibliothèque présents, triés casse et accents ignorés ; aucun sans catalogue", () => {
    expect(libraryTypes(LINES, TYPES)).toEqual(["Action", "Combat", "Master"]);
    expect(libraryTypes(LINES, undefined)).toEqual([]);
  });
});

describe("rangement filtré et cible des écritures", () => {
  it("retrouve un rangement par sa clé ou par un alias, et se remet sur « Tout » s'il a disparu", () => {
    expect(findInventory(INVENTORIES, "id:7" as InventoryKey)?.key).toBe(BOX);
    expect(resolveWhere(INVENTORIES, "id:7" as InventoryKey)).toBe(BOX);
    expect(resolveWhere(INVENTORIES, "id:99" as InventoryKey)).toBe("all");
    expect(resolveWhere(INVENTORIES, "decks")).toBe("decks");
    expect(focusedInventory(INVENTORIES, BINDER)?.name).toBe("Échanges");
    expect(focusedInventory(INVENTORIES, "decks")).toBeUndefined();
    expect(unsortedOf(INVENTORIES)?.key).toBe(UNSORTED);
  });

  it("« Non rangé » s'omet d'une écriture, un autre rangement se désigne", () => {
    expect(inventoryArg(INVENTORIES[0])).toBeUndefined();
    expect(inventoryArg(INVENTORIES[1])).toBe(BINDER);
    expect(inventoryArg(undefined)).toBeUndefined();
  });

  it("la cible d'une ligne : possédés, libres, notes et existence dans le rangement visé", () => {
    expect(targetOf(L2, UNSORTED)).toEqual({ inventoryKey: UNSORTED, owned: 2, free: 0, notes: null, exists: true });
    expect(targetOf(L1, BOX)).toEqual({ inventoryKey: BOX, owned: 0, free: 0, notes: null, exists: false });
    expect(targetFor(L1, { inventory: undefined, focused: false })).toBeUndefined();
    expect(targetFor(L1, { inventory: INVENTORIES[1], focused: true })?.owned).toBe(2);
  });

  it("la corbeille : ligne à 0, sans deck, dont la seule entrée est la cible", () => {
    const target = targetOf(L4, UNSORTED);
    expect(isLineRemovable(L4, target, 0)).toBe(true);
    expect(isLineRemovable(L4, target, 1)).toBe(false);
    expect(isLineRemovable(L1, targetOf(L1, UNSORTED), 0)).toBe(false);
    const split = line(5, [zone(UNSORTED, 0), zone(BINDER, 0)], { owned: 0 });
    expect(isLineRemovable(split, targetOf(split, UNSORTED), 0)).toBe(false);
    expect(isLineRemovable(L4, targetOf(L4, BINDER), 0)).toBe(false);
  });

  it("notes : celles du rangement filtré, ou de tous, sans doublon", () => {
    const noted = line(6, [zone(UNSORTED, 1, 1, "a"), zone(BINDER, 1, 1, "b"), zone(BOX, 1, 1, "a")]);
    expect(lineNotes(noted, undefined)).toBe("a · b");
    expect(lineNotes(noted, BINDER)).toBe("b");
    expect(lineNotes(L1, undefined)).toBeNull();
  });

  it("lignes affichées : le total, ou le nombre du rangement filtré ; symboles comptés hors « Non rangé »", () => {
    const all = toRows(LINES, undefined, UNSORTED);
    expect(all.map((row) => row.quantityOwned)).toEqual([5, 2, 1, 0]);
    expect(all.map((row) => row.zones)).toEqual([1, 1, 1, 0]);
    expect(toRows([L1, L2], BINDER, UNSORTED).map((row) => row.quantityOwned)).toEqual([2, 0]);
    expect(symbolZoneCount(L2, UNSORTED)).toBe(1); // le deck
  });
});

describe("détail des zones (P3, P4)", () => {
  const context: ZoneContext = { inventories: INVENTORIES, deckNames: new Map([["id:5", "Banu Princes"]]) };

  it("un rangement dit ses libres, un deck ses exemplaires joués ; « Non rangé » n'a pas de symbole", () => {
    const details = describeZones(L2, context);
    expect(details.map((d) => d.text)).toEqual(["Non rangé : aucun libre sur 2", "Deck Banu Princes : 2 joués"]);
    expect(details[0].symbol).toBeNull();
    expect(details[1].symbol).toEqual({ type: "deck" });
    const mixed = describeZones(L1, context);
    expect(mixed.map((d) => d.text)).toEqual(["Non rangé : 3 libres", "Échanges : 2 libres"]);
    expect(mixed[1].symbol).toEqual({ type: "inventory", icon: "handshake", color: "blue" });
  });

  it("un deck inconnu et un rangement disparu gardent une phrase", () => {
    const orphan = line(8, [zone("id:42" as InventoryKey, 1), deckZone("id:9", 1)]);
    expect(describeZones(orphan, context).map((d) => d.text)).toEqual(["Rangement : 1 libre", "Deck : 1 joué"]);
  });

  it("nombre mis en avant sous un rangement filtré, avec les libres quand des decks en jouent", () => {
    expect(focusLabel(L1, INVENTORIES[1])).toBe("2 dans Échanges");
    expect(focusFreeLabel(L1, INVENTORIES[1])).toBeNull();
    expect(focusLabel(L2, INVENTORIES[0])).toBe("2 dans Non rangé (aucun libre sur 2)");
    expect(focusFreeLabel(L2, INVENTORIES[0])).toBe("aucun libre sur 2");
  });
});

describe("« Mes prêts » dans la Collection (Lot 14b, D8, C18)", () => {
  const loansZone = { kind: "loans", takesFrom: null, count: 3, lent: 1, borrowed: 2 } as LocalStockZone;
  const lined = (zones: LocalStockZone[]) =>
    ({ key: "1|FR|9", cardId: 1, languageCode: "FR", cardSetId: 9, cardName: "Élan vital", category: "library", owned: 1, borrowed: 2, zones, pending: false }) as LocalStockLine;

  it("la zone des prêts porte le symbole des prêts et dit prêtés et empruntés", () => {
    const [detail] = describeZones(lined([loansZone]), { inventories: [], deckNames: new Map() });
    expect(detail).toMatchObject({ key: "loans", symbol: { type: "loans" }, text: "Mes prêts : 1 prêté, 2 empruntés", loans: true });
  });

  it("la zone des prêts compte parmi les zones à symbole d'une ligne", () => {
    expect(symbolZoneCount(lined([loansZone]), UNSORTED)).toBe(1);
  });

  it("le filtre « loans » garde les lignes qui ont une zone des prêts et se résout tel quel", () => {
    const filters = (where: StockFilters["where"]): StockFilters => ({ tab: "all", owned: "all", where, type: "" });
    expect(filterLines([lined([loansZone]), lined([])], filters("loans"), undefined)).toHaveLength(1);
    expect(resolveWhere([], "loans")).toBe("loans");
    expect(focusedInventory([], "loans")).toBeUndefined();
  });
});
