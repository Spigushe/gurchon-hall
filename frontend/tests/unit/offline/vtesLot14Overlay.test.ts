import { describe, expect, it } from "vitest";
import { foldText } from "../../../src/offline/core/foldText";
import type { CardRow, DeckCardRow, DeckRow, StockRow } from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { project, type Snapshot } from "../../../src/offline/vtes/overlay";
import type { ResourceKey, VtesOperation } from "../../../src/offline/vtes/types";
import { inventoryRow, UNSORTED_ROW } from "./helpers";

/**
 * Lot 14, C1 : la surcouche des rangements et du stock par rangement
 * (`overlayInventory.ts`, `overlayStock.ts`) : une opération sans rangement vise
 * « Non rangé », un rangement créé hors ligne porte sa référence, le transfert est
 * un delta, supprimer un rangement le verse dans « Non rangé ».
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `dddddddd-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-11-30T10:00:00.000+01:00",
};

const CLASSEUR = inventoryRow(2, "Classeur Échanges");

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

const stockRow = (inventoryId: number, cardId: number, quantityOwned: number, notes: string | null = null): StockRow => ({
  inventoryId,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantityOwned,
  notes,
  cardName: `Carte ${cardId}`,
  foldedName: `carte ${cardId}`,
  category: "library",
});

const deckRow = (id: number, inventoryId?: number | null): DeckRow => ({
  id,
  name: `Deck ${id}`,
  foldedName: `deck ${id}`,
  discriminator: "0001",
  createdOn: null,
  status: "draft",
  archetype: null,
  notes: null,
  proxyAllowed: false,
  archivedAt: null,
  ...(inventoryId === undefined ? {} : { inventoryId }),
});

const deckCardRow = (deckId: number, cardId: number, quantity: number): DeckCardRow => ({
  deckId,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantity,
  proxyQuantity: 0,
  cardName: `Carte ${cardId}`,
});

const snapshot = (partial: Partial<Snapshot> = {}): Snapshot => ({
  stock: [],
  decks: [],
  deckCards: [],
  cards: [card(1, "Élan vital"), card(2, "Œuvre")],
  refs: [],
  inventories: [UNSORTED_ROW, CLASSEUR],
  ...partial,
});

const line = (cardId = 1) => ({ cardId, languageCode: "FR", cardSetId: 9 });

/** Les entrées de la projection, par rangement : `{ "id:1": 3, "ref:x": 1 }`. */
const owned = (stock: ReturnType<typeof project>["stock"], cardId = 1) =>
  Object.fromEntries(
    stock.filter((entry) => entry.cardId === cardId).map((entry) => [entry.inventoryKey, entry.quantityOwned]),
  );

const REF = "11111111-1111-4111-8111-111111111111";

describe("rangement par défaut : « Non rangé »", () => {
  it("une opération sans rangement (file d'avant le lot) vise « Non rangé »", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 2)] }), [
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 5 }),
      ops.stockUpsert(clock, { cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 1 }),
      ops.stockDelete(clock, 2, "FR", 9),
    ]);
    expect(projection.unsortedKey).toBe("id:1");
    expect(owned(projection.stock)).toEqual({ "id:1": 5 });
    expect(owned(projection.stock, 2)).toEqual({});
  });

  it("avant le premier rafraîchissement, un « Non rangé » provisoire reçoit la file", () => {
    const projection = project(snapshot({ inventories: [] }), [
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 }),
    ]);
    expect(projection.unsortedKey).toBe("id:0");
    expect(projection.inventories).toEqual([
      expect.objectContaining({ key: "id:0", kind: "unsorted", name: "Non rangé", icon: null, color: null }),
    ]);
    expect(owned(projection.stock)).toEqual({ "id:0": 3 });
  });

  it("une entrée de rangement inconnu garde ses exemplaires dans un rangement provisoire", () => {
    const projection = project(snapshot({ stock: [stockRow(9, 1, 4)] }), []);
    expect(owned(projection.stock)).toEqual({ "id:9": 4 });
    expect(projection.inventories.find((inventory) => inventory.key === "id:9")).toMatchObject({
      name: "Rangement n° 9",
      copyCount: 4,
    });
  });
});

describe("création, modification, suppression d'un rangement", () => {
  it("un rangement créé hors ligne se lit sous `ref:<uuid>` avec les symboles du genre, et reçoit des cartes", () => {
    const projection = project(snapshot(), [
      ops.inventoryCreate(clock, REF, { name: "  Boîte rouge ", kind: "box" }),
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: `ref:${REF}` }),
    ]);
    expect(projection.inventories.find((inventory) => inventory.key === `ref:${REF}`)).toMatchObject({
      id: null,
      clientRef: REF,
      name: "Boîte rouge",
      kind: "box",
      icon: "package",
      color: "violet",
      pending: true,
      entryCount: 1,
      copyCount: 2,
    });
    expect(owned(projection.stock)).toEqual({ [`ref:${REF}`]: 2 });
  });

  it("garde le pictogramme et la couleur choisis, et les notes", () => {
    const [created] = project(snapshot({ inventories: [UNSORTED_ROW] }), [
      ops.inventoryCreate(clock, REF, { name: "Tiroir", kind: "drawer", icon: "skull", color: "red", notes: "n" }),
    ]).inventories.filter((inventory) => inventory.kind !== "unsorted");
    expect(created).toMatchObject({ icon: "skull", color: "red", notes: "n" });
  });

  it("la création est un upsert par nom : la référence se lie au rangement existant", () => {
    const projection = project(snapshot(), [
      ops.inventoryCreate(clock, REF, { name: "classeur echanges", kind: "box", icon: "star" }),
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: `ref:${REF}` }),
    ]);
    expect(projection.inventories.filter((inventory) => inventory.kind !== "unsorted")).toHaveLength(1);
    expect(projection.inventories.find((inventory) => inventory.id === 2)).toMatchObject({
      kind: "binder",
      icon: "notebook",
      aliases: expect.arrayContaining([`ref:${REF}`]),
    });
    expect(owned(projection.stock)).toEqual({ "id:2": 2 });
  });

  it("le nom de « Non rangé » est refusé : rien n'est créé, et ce qui vise la référence est ignoré", () => {
    const projection = project(snapshot(), [
      ops.inventoryCreate(clock, REF, { name: "non range", kind: "binder" }),
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: `ref:${REF}` }),
    ]);
    expect(projection.inventories.map((inventory) => inventory.key)).toEqual(["id:1", "id:2"]);
    expect(projection.stock).toEqual([]);
  });

  it("après le verdict, la clé du rangement ne change pas : `ref:<uuid>` avec son identifiant", () => {
    const projection = project(
      snapshot({
        inventories: [UNSORTED_ROW, inventoryRow(7, "Boîte rouge", "box")],
        stock: [stockRow(7, 1, 3)],
        refs: [{ ref: REF, id: 7, boundAt: "2026-11-30T10:00:00Z", kind: "inventory" }],
      }),
      [ops.stockUpsert(clock, { cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 1, inventory: `ref:${REF}` })],
    );
    expect(projection.inventories.find((inventory) => inventory.id === 7)).toMatchObject({
      key: `ref:${REF}`,
      aliases: ["id:7"],
    });
    expect(owned(projection.stock)).toEqual({ [`ref:${REF}`]: 3 });
    expect(owned(projection.stock, 2)).toEqual({ [`ref:${REF}`]: 1 });
  });

  it("une correspondance de genre deck ne désigne pas un rangement de même identifiant", () => {
    const projection = project(
      snapshot({
        inventories: [UNSORTED_ROW, inventoryRow(7, "Boîte rouge", "box")],
        refs: [{ ref: "un-deck", id: 7, boundAt: "2026-11-30T10:00:00Z" }],
      }),
      [],
    );
    expect(projection.inventories.find((inventory) => inventory.id === 7)?.key).toBe("id:7");
  });

  it("la modification change nom, symboles et notes ; sur « Non rangé », les seules notes", () => {
    const projection = project(snapshot(), [
      ops.inventoryUpdate(clock, "id:2", { name: "Classeur A", icon: "heart", color: "pink", kind: "other", notes: "x" }),
      ops.inventoryUpdate(clock, "id:1", { name: "Autre", kind: "box", icon: "star", notes: "tout est là" }),
    ]);
    expect(projection.inventories.find((inventory) => inventory.id === 2)).toMatchObject({
      name: "Classeur A",
      icon: "heart",
      color: "pink",
      kind: "other",
      notes: "x",
      pending: true,
    });
    expect(projection.inventories.find((inventory) => inventory.id === 1)).toMatchObject({
      name: "Non rangé",
      kind: "unsorted",
      icon: null,
      notes: "tout est là",
    });
  });

  it("supprimer un rangement le verse dans « Non rangé » : quantités additionnées, notes rapprochées", () => {
    const projection = project(
      snapshot({
        stock: [
          stockRow(1, 1, 2, "à jouer"),
          stockRow(2, 1, 3, "échange"),
          stockRow(2, 2, 4, "seule note"),
          stockRow(1, 3, 1),
        ],
      }),
      [ops.inventoryDelete(clock, "id:2")],
    );
    expect(projection.inventories.map((inventory) => inventory.key)).toEqual(["id:1"]);
    expect(owned(projection.stock)).toEqual({ "id:1": 5 });
    expect(owned(projection.stock, 2)).toEqual({ "id:1": 4 });
    const merged = projection.stock.find((entry) => entry.cardId === 1);
    expect(merged).toMatchObject({ notes: "à jouer\néchange", pending: true });
    expect(projection.stock.find((entry) => entry.cardId === 2)?.notes).toBe("seule note");
    // La note déjà présente ne se duplique pas.
    const same = project(snapshot({ stock: [stockRow(1, 1, 1, "n"), stockRow(2, 1, 1, "n")] }), [
      ops.inventoryDelete(clock, "id:2"),
    ]);
    expect(same.stock[0]).toMatchObject({ quantityOwned: 2, notes: "n" });
  });

  it("« Non rangé » ne se supprime pas ; ce qui vise un rangement supprimé plus haut est ignoré", () => {
    const projection = project(snapshot({ stock: [stockRow(2, 1, 3)] }), [
      ops.inventoryDelete(clock, "id:1"),
      ops.inventoryDelete(clock, "id:2"),
      ops.stockUpsert(clock, { cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 9, inventory: "id:2" }),
      ops.stockTransfer(clock, { source: "id:2", destination: "id:1", ...line(1), languageCode: "FR", quantity: 1 }),
    ]);
    expect(projection.inventories.map((inventory) => inventory.key)).toEqual(["id:1"]);
    expect(owned(projection.stock)).toEqual({ "id:1": 3 });
    expect(owned(projection.stock, 2)).toEqual({});
  });

  it("supprimer un rangement créé hors ligne (avec des cartes) verse aussi son contenu", () => {
    const projection = project(snapshot({ inventories: [UNSORTED_ROW] }), [
      ops.inventoryCreate(clock, REF, { name: "Tiroir", kind: "drawer" }),
      ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: `ref:${REF}` }),
      ops.inventoryDelete(clock, `ref:${REF}`),
    ]);
    expect(projection.inventories.map((inventory) => inventory.key)).toEqual(["id:1"]);
    expect(owned(projection.stock)).toEqual({ "id:1": 2 });
  });
});

describe("transfert (un delta)", () => {
  const transfer = (quantity: number, source: ResourceKey = "id:1", destination: ResourceKey = "id:2") =>
    ops.stockTransfer(clock, { source, destination, ...line(), quantity });

  it("déplace une partie : la source garde le reste, la destination est créée", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 5, "n")] }), [transfer(2)]);
    expect(owned(projection.stock)).toEqual({ "id:1": 3, "id:2": 2 });
    expect(projection.stock.find((entry) => entry.inventoryKey === "id:2")).toMatchObject({
      notes: null,
      pending: true,
      cardName: "Élan vital",
    });
    expect(projection.stock.find((entry) => entry.inventoryKey === "id:1")?.notes).toBe("n");
  });

  it("deux transferts s'additionnent (un delta, pas un état)", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 5)] }), [transfer(1), transfer(2)]);
    expect(owned(projection.stock)).toEqual({ "id:1": 2, "id:2": 3 });
  });

  it("vide la source : elle disparaît, sa note passe à la destination", () => {
    const toEmpty = project(snapshot({ stock: [stockRow(1, 1, 2, "à garder")] }), [transfer(2)]);
    expect(owned(toEmpty.stock)).toEqual({ "id:2": 2 });
    expect(toEmpty.stock[0].notes).toBe("à garder");

    const toNoted = project(snapshot({ stock: [stockRow(1, 1, 2, "source"), stockRow(2, 1, 1, "dest")] }), [transfer(2)]);
    expect(toNoted.stock).toEqual([expect.objectContaining({ inventoryKey: "id:2", quantityOwned: 3, notes: "dest\nsource" })]);
  });

  it("ne touche pas la note de la source qui n'est pas vidée", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 2, "source"), stockRow(2, 1, 1, "dest")] }), [transfer(1)]);
    expect(projection.stock.map((entry) => [entry.inventoryKey, entry.quantityOwned, entry.notes])).toEqual(
      expect.arrayContaining([
        ["id:1", 1, "source"],
        ["id:2", 2, "dest"],
      ]),
    );
  });

  it("ne déplace jamais plus que la source, ni rien d'une entrée absente, ni vers le même rangement", () => {
    const base = snapshot({ stock: [stockRow(1, 1, 2)] });
    expect(owned(project(base, [transfer(9)]).stock)).toEqual({ "id:2": 2 });
    expect(owned(project(base, [transfer(0)]).stock)).toEqual({ "id:1": 2 });
    expect(owned(project(base, [transfer(1, "id:2", "id:1")]).stock)).toEqual({ "id:1": 2 });
    expect(owned(project(base, [transfer(1, "id:1", "id:1")]).stock)).toEqual({ "id:1": 2 });
    expect(owned(project(base, [transfer(1, "id:1", "ref:inconnue")]).stock)).toEqual({ "id:1": 2 });
  });

  it("vers un rangement créé hors ligne, dans la même file", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 3)], inventories: [UNSORTED_ROW] }), [
      ops.inventoryCreate(clock, REF, { name: "Tiroir", kind: "drawer" }),
      transfer(1, "id:1", `ref:${REF}`),
    ]);
    expect(owned(projection.stock)).toEqual({ "id:1": 2, [`ref:${REF}`]: 1 });
  });

  it("une opération tranchée s'applique sans marque `pending`", () => {
    const settled = [transfer(1)];
    const projection = project(snapshot({ stock: [stockRow(1, 1, 3)] }), [], settled);
    expect(projection.stock.every((entry) => !entry.pending)).toBe(true);
    expect(owned(projection.stock)).toEqual({ "id:1": 2, "id:2": 1 });
  });
});

describe("decks et rangements", () => {
  it("un deck sans rangement (ligne d'avant le lot) puise dans « Non rangé »", () => {
    const projection = project(snapshot({ decks: [deckRow(1), deckRow(2, null), deckRow(3, 2)] }), []);
    expect(projection.decks.map((deck) => [deck.id, deck.inventoryKey])).toEqual([
      [1, "id:1"],
      [2, "id:1"],
      [3, "id:2"],
    ]);
    expect(projection.inventories.find((inventory) => inventory.id === 1)?.deckCount).toBe(2);
    expect(projection.inventories.find((inventory) => inventory.id === 2)?.deckCount).toBe(1);
  });

  it("un deck créé hors ligne puise dans « Non rangé »", () => {
    const projection = project(snapshot(), [ops.deckCreate(clock, "d1", { name: "Banu" })]);
    expect(projection.decks[0]).toMatchObject({ key: "ref:d1", inventoryKey: "id:1" });
  });

  it("l'acquisition d'une ligne entre dans le rangement du deck", () => {
    const projection = project(snapshot({ decks: [deckRow(3, 2)], stock: [stockRow(2, 1, 1)] }), [
      ops.deckCardUpsert(clock, "id:3", { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, acquiredQuantity: 1 }),
    ]);
    expect(owned(projection.stock)).toEqual({ "id:2": 2 });
  });

  it("l'acquisition crée l'entrée de « Non rangé » pour un deck qui y puise", () => {
    const projection = project(snapshot({ decks: [deckRow(1)] }), [
      ops.deckCardUpsert(clock, "id:1", { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, acquiredQuantity: 2 }),
    ]);
    expect(owned(projection.stock)).toEqual({ "id:1": 2 });
  });
});

describe("compteurs d'un rangement, file comprise", () => {
  it("entrées, exemplaires possédés et decks", () => {
    const projection = project(
      snapshot({
        stock: [stockRow(1, 1, 2), stockRow(2, 1, 3), stockRow(2, 2, 4)],
        decks: [deckRow(1)],
        deckCards: [deckCardRow(1, 1, 2)],
      }),
      [ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 6, inventory: "id:2" })],
    );
    const counts = Object.fromEntries(
      projection.inventories.map((inventory) => [
        inventory.id,
        [inventory.entryCount, inventory.copyCount, inventory.deckCount],
      ]),
    );
    expect(counts).toEqual({ 1: [1, 2, 1], 2: [2, 10, 0] });
  });
});

describe("opérations typées du contrat", () => {
  it("toutes les opérations de rangement passent par la projection sans lever", () => {
    const queue: VtesOperation[] = [
      ops.inventoryCreate(clock, REF, { name: "Tiroir", kind: "drawer" }),
      ops.inventoryUpdate(clock, `ref:${REF}`, { notes: "x" }),
      ops.stockTransfer(clock, { source: "id:1", destination: `ref:${REF}`, ...line(), quantity: 1 }),
      ops.bundleDeposit(clock, 3, "FR", 1, `ref:${REF}`),
      ops.inventoryDelete(clock, `ref:${REF}`),
    ];
    expect(() => project(snapshot({ stock: [stockRow(1, 1, 1)] }), queue)).not.toThrow();
  });
});
