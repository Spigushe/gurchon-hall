import { describe, expect, it } from "vitest";
import { collectionCorrection, type CollectionFields } from "../../../../src/features/sync/collectionCorrection";
import { isCorrectable } from "../../../../src/features/sync/correctable";
import { describeOperation, type DescribeContext } from "../../../../src/features/sync/describeOperation";
import * as ops from "../../../../src/offline/vtes/operations";
import type { VtesOperation } from "../../../../src/offline/vtes/types";

/**
 * Lot 14, C1 : libellés des quatre opérations de rangement dans l'écran
 * Synchronisation, et corrections d'une opération de collection refusée qui garde
 * ou change son rangement.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `bbbbbbbb-1400-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-11-30T10:00:00.000+01:00",
};

const ctx: DescribeContext = {
  card: (id) => `« carte ${id} »`,
  set: (id) => `ext ${id}`,
  deck: () => "deck « Banu »",
  player: () => "personne",
  venue: () => "lieu",
  tournament: () => "tournoi",
  game: () => "partie",
  inventory: (ref) =>
    ref.inventory_id === 1 ? "rangement « Non rangé »" : `rangement « Classeur ${ref.inventory_id ?? ref.client_ref} »`,
  loan: () => "prêt",
};

const line = { cardId: 1, languageCode: "FR", cardSetId: 9 };

describe("ancienne opération portant `status` (Lot 17, P11)", () => {
  const old = { ...ops.deckUpdate(clock, { deckId: 4 }, { name: "A" }), data: { status: "active" as const } };

  it("se lit comme un statut ignoré et ne propose aucune correction", () => {
    expect(describeOperation(old, ctx)).toBe("Deck « Banu » : statut demandé, ignoré depuis la v2.3");
    expect(isCorrectable(old)).toBe(false);
  });
});

describe("libellés des rangements", () => {
  it("création, modification, suppression", () => {
    expect(describeOperation(ops.inventoryCreate(clock, "r", { name: "Classeur Échanges", kind: "binder" }), ctx)).toBe(
      "Création du rangement « Classeur Échanges »",
    );
    expect(
      describeOperation(
        ops.inventoryUpdate(clock, "id:2", { name: "Autre", kind: "box", icon: "star", notes: "n" }),
        ctx,
      ),
    ).toBe("Rangement « Classeur 2 » : renommage en « Autre », genre, symbole, notes");
    expect(describeOperation(ops.inventoryUpdate(clock, "id:2", {}), ctx)).toBe(
      "Rangement « Classeur 2 » : modification",
    );
    expect(describeOperation(ops.inventoryDelete(clock, "id:2"), ctx)).toBe(
      "Suppression du rangement « Classeur 2 » (son contenu va dans « Non rangé »)",
    );
  });

  it("transfert : la quantité, la carte, d'où et vers où", () => {
    expect(
      describeOperation(ops.stockTransfer(clock, { source: "id:1", destination: "ref:abc", ...line, quantity: 2 }), ctx),
    ).toBe("Collection : transfert de 2 × « carte 1 » (FR, ext 9), du rangement « Non rangé » vers le rangement « Classeur abc »");
  });

  it("les opérations de collection disent leur rangement quand elles en désignent un, et rien sinon", () => {
    expect(describeOperation(ops.stockUpsert(clock, { ...line, quantityOwned: 2 }), ctx)).toBe(
      "Collection : « carte 1 » (FR, ext 9), 2 exemplaires",
    );
    expect(describeOperation(ops.stockUpsert(clock, { ...line, quantityOwned: 2, inventory: "id:2" }), ctx)).toBe(
      "Collection : « carte 1 » (FR, ext 9), 2 exemplaires, dans le rangement « Classeur 2 »",
    );
    expect(describeOperation(ops.stockDelete(clock, 1, "FR", 9), ctx)).toBe(
      "Collection : retrait de « carte 1 » (FR, ext 9)",
    );
    expect(describeOperation(ops.stockDelete(clock, 1, "FR", 9, "id:2"), ctx)).toBe(
      "Collection : retrait de « carte 1 » (FR, ext 9), dans le rangement « Classeur 2 »",
    );
    expect(describeOperation(ops.bundleDeposit(clock, 7, "EN", 1, "ref:x"), ctx)).toBe(
      "Versement du produit n° 7 (EN, 1 exemplaire), dans le rangement « Classeur x »",
    );
  });
});

const fields = (patch: Partial<CollectionFields> = {}): CollectionFields => ({
  quantity: 2,
  proxyQuantity: 0,
  proxyAllowed: false,
  name: "",
  ...patch,
});

/** Applique la correction à l'opération et rend l'opération corrigée. */
function corrected<T extends VtesOperation>(operation: T, patch: Partial<CollectionFields>): T {
  const result = collectionCorrection(operation, fields(patch));
  if (result === null || "error" in result) throw new Error(`correction refusée : ${JSON.stringify(result)}`);
  return result.transform(operation) as T;
}

const errorOf = (operation: VtesOperation, patch: Partial<CollectionFields>) => {
  const result = collectionCorrection(operation, fields(patch));
  return result !== null && "error" in result ? result.error : null;
};

describe("corrections qui gardent ou changent le rangement", () => {
  const deleted = ops.stockUpsert(clock, { ...line, quantityOwned: 3, inventory: "id:7" });

  it("sans consigne, le rangement de l'opération est gardé", () => {
    expect(corrected(deleted, {}).data).toMatchObject({ quantity_owned: 2, inventory: { inventory_id: 7 } });
  });

  it("un rangement supprimé (`not_found`) : l'opération se renvoie vers un autre rangement", () => {
    expect(corrected(deleted, { inventory: "id:2" }).data.inventory).toEqual({ inventory_id: 2 });
    expect(corrected(deleted, { inventory: { clientRef: "x" } }).data.inventory).toEqual({ client_ref: "x" });
  });

  it("`null` la remet sur « Non rangé » : la désignation est retirée, comme avant le lot", () => {
    const back = corrected(deleted, { inventory: null });
    expect(back.data).not.toHaveProperty("inventory");
    expect(back.data).toMatchObject({ quantity_owned: 2 });
  });

  it("la correction ne modifie pas l'opération d'origine", () => {
    corrected(deleted, { inventory: null, quantity: 9 });
    expect(deleted.data).toMatchObject({ quantity_owned: 3, inventory: { inventory_id: 7 } });
  });

  it("un retrait et un versement de produit se corrigent de même", () => {
    const removal = ops.stockDelete(clock, 1, "FR", 9, "id:7");
    expect(corrected(removal, { inventory: "id:2" }).inventory).toEqual({ inventory_id: 2 });
    expect(corrected(removal, { inventory: null })).not.toHaveProperty("inventory");
    expect(corrected(removal, {})).toEqual(removal);
    const deposit = ops.bundleDeposit(clock, 4, "EN", 1, "id:7");
    expect(corrected(deposit, { quantity: 3, inventory: "id:2" }).data).toMatchObject({
      count: 3,
      inventory: { inventory_id: 2 },
    });
    expect(corrected(deposit, { quantity: 3, inventory: null }).data).not.toHaveProperty("inventory");
  });

  it("un transfert se corrige : quantité, rangement d'origine, destination", () => {
    const transfer = ops.stockTransfer(clock, { source: "id:1", destination: "id:7", ...line, quantity: 5 });
    expect(corrected(transfer, { destination: "id:2", quantity: 1 }).data).toMatchObject({
      quantity: 1,
      source: { inventory_id: 1 },
      destination: { inventory_id: 2 },
    });
    expect(corrected(transfer, { inventory: "id:3", quantity: 5 }).data).toMatchObject({
      source: { inventory_id: 3 },
      destination: { inventory_id: 7 },
    });
    expect(corrected(transfer, { quantity: 5 }).data).toMatchObject({
      source: { inventory_id: 1 },
      destination: { inventory_id: 7 },
    });
    expect(errorOf(transfer, { quantity: 0 })).toMatch(/1 ou plus/);
    expect(errorOf(transfer, { quantity: 1, inventory: null })).toMatch(/rangement d'origine/);
  });

  it("ces opérations sont proposées à la correction", () => {
    expect(isCorrectable(deleted)).toBe(true);
    expect(isCorrectable(ops.stockDelete(clock, 1, "FR", 9, "id:7"))).toBe(true);
    expect(isCorrectable(ops.stockTransfer(clock, { source: "id:1", destination: "id:7", ...line, quantity: 1 }))).toBe(true);
    expect(isCorrectable(ops.inventoryDelete(clock, "id:7"))).toBe(false);
    expect(collectionCorrection(ops.inventoryDelete(clock, "id:7"), fields())).toBeNull();
  });
});
