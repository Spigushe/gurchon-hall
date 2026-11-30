import { describe, expect, it } from "vitest";
import { groupCascades } from "../../../src/offline/core/references";
import {
  CHOOSABLE_INVENTORY_KINDS,
  DEFAULT_ICON_BY_KIND,
  INVENTORY_COLORS,
  INVENTORY_ICONS,
  mergeNotes,
  sameInventoryName,
} from "../../../src/offline/vtes/inventories";
import * as ops from "../../../src/offline/vtes/operations";
import { CREATION_BINDINGS, REFERENCE_FIELDS, referencesOf } from "../../../src/offline/vtes/references";
import { toVerdict } from "../../../src/offline/vtes/transport";
import { inventoryKeyOf, parseResourceKey, toInventoryRef } from "../../../src/offline/vtes/types";
import { operationFamily } from "../../../src/offline/vtes/families";

/**
 * Lot 14, C1 : constructeurs des quatre opérations nouvelles et du rangement
 * facultatif des trois anciennes, références client du genre `inventory`,
 * verdict d'une création.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `cafecafe-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-11-30T10:00:00.000+01:00",
};

const line = { cardId: 1, languageCode: "FR", cardSetId: 9 };

describe("rangement facultatif des opérations de collection", () => {
  it("omis, le champ n'est pas écrit : l'empreinte d'une opération d'avant le lot ne change pas", () => {
    expect(ops.stockUpsert(clock, { ...line, quantityOwned: 2 }).data).toEqual({
      card_id: 1,
      language_code: "FR",
      card_set_id: 9,
      quantity_owned: 2,
    });
    expect(ops.stockUpsert(clock, { ...line, quantityOwned: 2, inventory: null }).data).not.toHaveProperty("inventory");
    expect(ops.stockDelete(clock, 1, "FR", 9)).not.toHaveProperty("inventory");
    expect(ops.stockDelete(clock, 1, "FR", 9, null)).not.toHaveProperty("inventory");
    expect(ops.bundleDeposit(clock, 3, "FR", 1).data).toEqual({ language_code: "FR", count: 1 });
  });

  it("désigne un rangement du serveur ou un rangement créé hors ligne", () => {
    expect(ops.stockUpsert(clock, { ...line, quantityOwned: 2, inventory: "id:5" }).data.inventory).toEqual({
      inventory_id: 5,
    });
    expect(ops.stockUpsert(clock, { ...line, inventory: "ref:abc" }).data.inventory).toEqual({ client_ref: "abc" });
    expect(ops.stockDelete(clock, 1, "FR", 9, { id: 5 }).inventory).toEqual({ inventory_id: 5 });
    expect(ops.bundleDeposit(clock, 3, "FR", undefined, "ref:abc").data).toEqual({
      language_code: "FR",
      inventory: { client_ref: "abc" },
    });
  });
});

describe("opérations de rangement", () => {
  it("création : référence client, champs fournis seulement", () => {
    expect(ops.inventoryCreate(clock, "r1", { name: "Classeur", kind: "binder" })).toMatchObject({
      type: "inventory.create",
      client_ref: "r1",
      data: { name: "Classeur", kind: "binder" },
    });
    const full = ops.inventoryCreate(clock, "r2", {
      name: "Boîte",
      kind: "box",
      icon: "package",
      color: "orange",
      notes: null,
    });
    expect(full.data).toEqual({ name: "Boîte", kind: "box", icon: "package", color: "orange", notes: null });
    expect(ops.inventoryCreate(clock, "r1", { name: "x", kind: "other" }).data).not.toHaveProperty("icon");
  });

  it("modification : champs fournis seulement, `null` pour effacer les notes", () => {
    expect(ops.inventoryUpdate(clock, "id:2", { name: "Nouveau" })).toMatchObject({
      type: "inventory.update",
      inventory: { inventory_id: 2 },
      data: { name: "Nouveau" },
    });
    expect(ops.inventoryUpdate(clock, "ref:r1", { notes: null }).data).toEqual({ notes: null });
  });

  it("suppression", () => {
    expect(ops.inventoryDelete(clock, { id: 4 })).toMatchObject({
      type: "inventory.delete",
      inventory: { inventory_id: 4 },
    });
  });

  it("transfert : source, destination, entrée et quantité", () => {
    expect(ops.stockTransfer(clock, { source: "id:1", destination: "ref:r1", ...line, quantity: 2 })).toMatchObject({
      type: "stock.transfer",
      data: {
        source: { inventory_id: 1 },
        destination: { client_ref: "r1" },
        card_id: 1,
        language_code: "FR",
        card_set_id: 9,
        quantity: 2,
      },
    });
  });

  it("une désignation de rangement lit une clé de surcouche ou un sélecteur", () => {
    expect(toInventoryRef("id:3")).toEqual({ inventory_id: 3 });
    expect(toInventoryRef({ clientRef: "x" })).toEqual({ client_ref: "x" });
    expect(inventoryKeyOf({ id: 3 })).toBe("id:3");
    expect(parseResourceKey(inventoryKeyOf({ clientRef: "x" }))).toEqual({ clientRef: "x" });
  });
});

describe("références client du genre `inventory`", () => {
  it("une création de rangement lie son genre et le champ d'identifiant du verdict", () => {
    const verdict = toVerdict({
      operation_id: "op-1",
      type: "inventory.create",
      outcome: "applied",
      client_ref: "r1",
      resource: { kind: "inventory", inventory_id: 6 },
      error: null,
      processed_at: "t",
    } as never);
    expect(verdict.refs).toEqual([{ ref: "r1", id: 6, kind: "inventory" }]);
    expect(CREATION_BINDINGS["inventory.create"]).toEqual({ kind: "inventory", idField: "inventory_id" });
  });

  it("chaque opération désigne ses rangements par les chemins que les constructeurs écrivent", () => {
    const cases = [
      ops.stockUpsert(clock, { ...line, inventory: "ref:a" }),
      ops.stockDelete(clock, 1, "FR", 9, "ref:a"),
      ops.bundleDeposit(clock, 1, "FR", 1, "ref:a"),
      ops.stockTransfer(clock, { source: "ref:a", destination: "ref:b", ...line, quantity: 1 }),
      ops.inventoryUpdate(clock, "ref:a", { notes: "x" }),
      ops.inventoryDelete(clock, "ref:a"),
    ];
    expect(cases.map((operation) => referencesOf(operation).uses.map((use) => use.clientRef))).toEqual([
      ["a"],
      ["a"],
      ["a"],
      ["a", "b"],
      ["a"],
      ["a"],
    ]);
    expect(referencesOf(ops.stockUpsert(clock, { ...line })).uses).toEqual([]);
    expect(referencesOf(ops.stockUpsert(clock, { ...line, inventory: "id:4" })).uses).toEqual([]);
    expect(Object.keys(REFERENCE_FIELDS)).toEqual(expect.arrayContaining(["stock.transfer", "inventory.delete"]));
  });

  it("un classeur refusé entraîne les saisies qui le visent, regroupées sous lui", () => {
    const creation = ops.inventoryCreate(clock, "a", { name: "Classeur", kind: "binder" });
    const dependents = [
      ops.stockUpsert(clock, { ...line, inventory: "ref:a" }),
      ops.stockTransfer(clock, { source: "id:1", destination: "ref:a", ...line, quantity: 1 }),
    ];
    const groups = groupCascades([creation, ...dependents], referencesOf);
    expect(groups).toHaveLength(1);
    expect(groups[0].root).toBe(creation);
    expect(groups[0].dependents).toEqual(dependents);
  });

  it("une désignation de rangement ne se confond pas avec celle d'un deck de même référence", () => {
    const creation = ops.deckCreate(clock, "a", { name: "Deck" });
    const use = ops.stockUpsert(clock, { ...line, inventory: "ref:a" });
    expect(groupCascades([creation, use], referencesOf)).toHaveLength(2);
  });

  it("les opérations de rangement forment leur propre famille, pour que seul leur miroir les reprenne", () => {
    expect(operationFamily("inventory.create")).toBe("inventory");
    expect(operationFamily("inventory.delete")).toBe("inventory");
    expect(operationFamily("stock.transfer")).toBe("stock");
  });
});

describe("données des rangements", () => {
  it("trente-deux pictogrammes distincts, dix couleurs distinctes, un pictogramme par genre", () => {
    expect(new Set(INVENTORY_ICONS).size).toBe(32);
    expect(INVENTORY_ICONS).not.toContain("cards");
    expect(INVENTORY_ICONS).not.toContain("stack");
    expect(new Set(INVENTORY_COLORS).size).toBe(10);
    expect(CHOOSABLE_INVENTORY_KINDS).toEqual(["binder", "box", "drawer", "other"]);
    for (const kind of CHOOSABLE_INVENTORY_KINDS) expect(INVENTORY_ICONS).toContain(DEFAULT_ICON_BY_KIND[kind]);
  });

  it("deux noms sont les mêmes rognés, sans casse ni accents", () => {
    expect(sameInventoryName(" Boîte ", "BOITE")).toBe(true);
    expect(sameInventoryName("Boîte 1", "Boîte 2")).toBe(false);
  });

  it("rapproche les notes comme le serveur", () => {
    expect(mergeNotes(null, null)).toBeNull();
    expect(mergeNotes("d", null)).toBe("d");
    expect(mergeNotes("d", "  ")).toBe("d");
    expect(mergeNotes(null, "s")).toBe("s");
    expect(mergeNotes("  ", "s")).toBe("s");
    expect(mergeNotes("d", "s")).toBe("d\ns");
    expect(mergeNotes("n", " n ")).toBe("n");
  });
});
