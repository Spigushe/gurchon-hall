import { afterEach, describe, expect, it } from "vitest";
import { CORE_STORES_V1, CORE_STORES_V2, OfflineCoreDb } from "../../../src/offline/core/db";
import { Outbox } from "../../../src/offline/core/outbox";
import {
  VtesOfflineDb,
  VTES_STORES_V1,
  VTES_STORES_V2,
  VTES_STORES_V3,
  VTES_STORES_V4,
  VTES_STORES_V5,
  VTES_STORES_V6,
  VTES_STORES_V7,
} from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import {
  readCardSearchStatus,
  readCardUsage,
  readInventories,
  readInventory,
  readProjection,
  readStock,
  readStockLines,
} from "../../../src/offline/vtes/reads";
import { refreshStock } from "../../../src/offline/vtes/refresh";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { CARD_SET_ID, createFakeServer } from "./fakeServer";
import { freshDbName, inventoryRow, manualTimers, UNSORTED_ROW } from "./helpers";

/**
 * Lot 14, C1 : montée de la base de la version 8 à la version 10 (miroir
 * `inventories`, `stock` recréé avec le rangement en tête de sa clé, `decks`
 * vidé). Le critère de non-régression du §3 de CLAUDE.md : une file en attente
 * sur un téléphone se rejoue **sans perte** après la mise à jour.
 */

/** Base au schéma de la v1.2.2 (versions 1 à 8) : l'« ancien code » d'avant le Lot 14. */
class Lot13Db extends OfflineCoreDb {
  constructor(name: string) {
    super(name);
    this.version(1).stores({ ...CORE_STORES_V1, ...VTES_STORES_V1 });
    this.version(2).stores({ ...CORE_STORES_V2 });
    this.version(3).stores({ ...VTES_STORES_V2 });
    this.version(4).stores({ ...VTES_STORES_V3 });
    this.version(5).stores({ ...VTES_STORES_V4 });
    this.version(6).stores({ ...VTES_STORES_V5 });
    this.version(7).stores({ ...VTES_STORES_V6 });
    this.version(8).stores({ ...VTES_STORES_V7 });
  }
}

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `ffffffff-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-11-29T20:00:00.000+01:00",
};

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

/**
 * Un téléphone de la v1.2.2 : miroirs remplis, et une file saisie hors ligne
 * (collection, deck créé hors ligne, ligne de deck, une opération refusée), plus
 * une opération tranchée que le miroir n'a pas encore reprise.
 */
async function seedLot13(name: string) {
  const before = new Lot13Db(name);
  const outbox = new Outbox<VtesOperation>(before, { retainSettled: true });
  await before.table("cards").put({
    id: 1,
    veknId: 100001,
    name: "Élan vital",
    foldedName: "elan vital",
    category: "library",
    clanName: null,
    capacity: null,
    groupCode: null,
    advanced: false,
    imageUrl: null,
    cardSetIds: [CARD_SET_ID],
    latestCardSetId: CARD_SET_ID,
  });
  await before.table("stock").put({
    cardId: 1,
    languageCode: "FR",
    cardSetId: CARD_SET_ID,
    quantityOwned: 2,
    notes: null,
    cardName: "Élan vital",
    foldedName: "elan vital",
    category: "library",
  });
  await before.table("decks").put({
    id: 4,
    name: "Banu",
    foldedName: "banu",
    discriminator: "0001",
    createdOn: null,
    status: "draft",
    archetype: null,
    notes: null,
    proxyAllowed: false,
    archivedAt: null,
  });
  await before.table("players").put({ id: 1, name: "Moi", foldedName: "moi", isMe: true, gameCount: 0 });

  const stock = await outbox.enqueue(
    ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 5 }),
  );
  const deckRef = "aaaaaaaa-0000-4000-8000-00000000d001";
  const created = await outbox.enqueue(ops.deckCreate(clock, deckRef, { name: "Malkavien" }), { createsRef: deckRef });
  const line = await outbox.enqueue(
    ops.deckCardUpsert(clock, `ref:${deckRef}`, { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1 }),
  );
  const removal = await outbox.enqueue(
    ops.stockUpsert(clock, { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantityOwned: 1, notes: "à vendre" }),
  );
  await before.settled.add({
    operationId: "ffffffff-0000-4000-8000-00000000aaaa",
    type: "stock.upsert",
    operation: ops.stockUpsert(clock, { cardId: 1, languageCode: "ES", cardSetId: CARD_SET_ID, quantityOwned: 1 }) as never,
    settledAt: "2026-11-29T19:59:00.000+01:00",
  });
  await before.refs.put({ ref: "r-deck", id: 4, boundAt: "2026-11-01T00:00:00Z" });
  const queued = await outbox.list();
  expect(queued.map((entry) => entry.operationId)).toEqual([stock, created, line, removal].map((entry) => entry.operationId));
  outbox.close();
  before.close();
  return { queued, deckRef };
}

describe("montée de la version 8 à la version 10 (Lot 14)", () => {
  it("vide `stock` et `decks`, ajoute `inventories`, et garde la file, les opérations tranchées et les correspondances", async () => {
    const name = freshDbName("lot14-upgrade");
    const { queued } = await seedLot13(name);

    const after = new VtesOfflineDb(name);
    try {
      await after.open();
      expect(after.verno).toBe(10);
      // Miroirs vidés : `stock` change de clé primaire, `decks` gagne le rangement.
      expect(await after.stock.count()).toBe(0);
      expect(await after.decks.count()).toBe(0);
      expect(await after.inventories.count()).toBe(0);
      // Le reste ne bouge pas.
      expect(await after.cards.count()).toBe(1);
      expect(await after.players.count()).toBe(1);
      expect(await after.refs.get("r-deck")).toEqual({ ref: "r-deck", id: 4, boundAt: "2026-11-01T00:00:00Z" });
      expect(await after.settled.count()).toBe(1);

      // La file : mêmes opérations, mêmes clés d'idempotence, même ordre, même corps.
      const survivors = await after.outbox.orderBy("rank").toArray();
      expect(survivors.map((entry) => entry.operationId)).toEqual(queued.map((entry) => entry.operationId));
      expect(survivors.map((entry) => entry.operation)).toEqual(queued.map((entry) => entry.operation));
      expect(survivors.every((entry) => entry.state === "pending")).toBe(true);
      // Une opération saisie avant le lot ne désigne aucun rangement, avant comme après.
      expect(JSON.stringify(survivors[0].operation)).not.toContain("inventory");
    } finally {
      after.close();
    }
  });

  it("la file se lit sur « Non rangé » dès l'ouverture, avant le premier rafraîchissement", async () => {
    const name = freshDbName("lot14-read");
    const { deckRef } = await seedLot13(name);
    const after = new VtesOfflineDb(name);
    try {
      const projection = await readProjection(after);
      expect(projection.unsortedKey).toBe("id:0");
      expect(await readInventories(after)).toEqual([
        expect.objectContaining({ kind: "unsorted", name: "Non rangé", copyCount: 7, entryCount: 3 }),
      ]);
      expect((await readStock(after)).map((entry) => [entry.languageCode, entry.quantityOwned, entry.pending])).toEqual([
        ["EN", 1, true],
        ["ES", 1, false], // tranchée, pas encore reprise par le miroir
        ["FR", 5, true],
      ]);
      expect(projection.decks.map((deck) => [deck.key, deck.inventoryKey])).toEqual([[`ref:${deckRef}`, "id:0"]]);
    } finally {
      after.close();
    }
  });

  it("la file se rejoue sans perte sur le serveur : mêmes opérations, puis miroirs rangés", async () => {
    const name = freshDbName("lot14-replay");
    const { queued } = await seedLot13(name);
    const server = createFakeServer();
    const runtime = createVtesOffline({
      client: server.client,
      dbName: name,
      autoRefresh: false,
      engine: { isOnline: () => true, lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
    });
    runtimes.push(runtime);

    const summary = await runtime.engine.flush();
    expect(summary).toMatchObject({ result: "drained", sent: 4 });
    const sent = (server.state.requests.find((request) => request.path === "/sync")?.body as {
      operations: VtesOperation[];
    }).operations;
    expect(sent.map((op) => op.operation_id)).toEqual(queued.map((entry) => entry.operationId));
    expect(sent).toEqual(queued.map((entry) => entry.operation));
    expect(await runtime.outbox.list()).toEqual([]);

    // Le rafraîchissement range tout dans « Non rangé » et reprend les opérations tranchées.
    const report = await runtime.refresh();
    expect(report.errors).toEqual([]);
    expect((await runtime.db.inventories.toArray()).map((row) => [row.id, row.kind])).toEqual([[1, "unsorted"]]);
    expect((await runtime.db.stock.toArray()).every((row) => row.inventoryId === 1)).toBe(true);
    expect(await runtime.db.settled.count()).toBe(0);
  });
});

describe("l'ancienne coquille contre la base montée", () => {
  it("garde la file lisible, et ne peut plus écrire dans `stock` sous l'ancienne clé", async () => {
    // Cas réel : un onglet resté sur le code d'avant le lot, ou un retour arrière du
    // front, face à une base que l'autre onglet a montée en version 10.
    const name = freshDbName("lot14-old-code");
    const { queued } = await seedLot13(name);
    const upgraded = new VtesOfflineDb(name);
    await upgraded.open();
    upgraded.close();

    const old = new Lot13Db(name);
    try {
      await old.open();
      // La file, les correspondances et les magasins inchangés se lisent comme avant.
      expect((await old.table("outbox").toArray()).map((row) => row.operationId).sort()).toEqual(
        queued.map((entry) => entry.operationId).sort(),
      );
      expect(await old.table("cards").count()).toBe(1);
      // Le miroir de stock de l'ancien code, lui, ne se réécrit plus sous l'ancienne clé :
      // il ne peut donc pas écraser les exemplaires d'un rangement par ceux d'un autre.
      await expect(
        old.table("stock").put({ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 9 }),
      ).rejects.toThrow();
    } finally {
      old.close();
    }
  });
});

describe("rafraîchissement de la collection et des rangements", () => {
  it("range les entrées de tous les rangements, avec leur `inventory_id`, et les rangements eux-mêmes", async () => {
    const server = createFakeServer();
    server.state.inventories.push({
      id: 2,
      name: "Classeur Échanges",
      kind: "binder",
      icon: "notebook",
      color: "violet",
      notes: "à trier",
      entry_count: 1,
      copy_count: 3,
      deck_count: 0,
      created_at: "t",
      updated_at: "t",
    });
    server.state.stock.set(`1|FR|${CARD_SET_ID}`, {
      card_id: 1,
      language_code: "FR",
      card_set_id: CARD_SET_ID,
      quantity_owned: 3,
      notes: null,
      inventory_id: 2,
    } as never);
    const db = new VtesOfflineDb(freshDbName("lot14-refresh"));
    try {
      expect(await refreshStock(server.client, db)).toBe(1);
      expect(await db.stock.toArray()).toEqual([expect.objectContaining({ inventoryId: 2, cardId: 1, quantityOwned: 3 })]);
      expect((await db.inventories.orderBy("id").toArray()).map((row) => [row.id, row.kind, row.foldedName])).toEqual([
        [1, "unsorted", "non range"],
        [2, "binder", "classeur echanges"],
      ]);
      const [, classeur] = await readInventories(db);
      expect(classeur).toMatchObject({ name: "Classeur Échanges", icon: "notebook", notes: "à trier", copyCount: 3 });
    } finally {
      db.close();
    }
  });

  it("une API sans rangements échoue proprement : le miroir reste ce qu'il était", async () => {
    // Une coquille neuve contre le serveur d'avant le lot (retour arrière) : pas de `/inventaires`.
    const server = createFakeServer();
    const client = {
      ...server.client,
      GET: (async (path: string, init: never) =>
        path === "/inventaires"
          ? { data: undefined, response: new Response("{}", { status: 404 }) }
          : (server.client.GET as (p: string, i: never) => Promise<unknown>)(path, init)) as never,
    };
    const db = new VtesOfflineDb(freshDbName("lot14-old-api"));
    try {
      await db.inventories.put(UNSORTED_ROW);
      await db.stock.put({
        inventoryId: 1,
        cardId: 1,
        languageCode: "EN",
        cardSetId: CARD_SET_ID,
        quantityOwned: 7,
        notes: null,
        cardName: null,
        foldedName: "",
        category: null,
      });
      await expect(refreshStock(client as never, db)).rejects.toThrow(/GET \/inventaires : HTTP 404/);
      expect(await db.stock.count()).toBe(1);
      expect(await db.inventories.count()).toBe(1);
    } finally {
      db.close();
    }
  });

  it("des entrées sans `inventory_id` (serveur d'avant le lot) ne sont jamais écrites", async () => {
    const server = createFakeServer();
    const originalGet = server.client.GET;
    const client = {
      ...server.client,
      GET: (async (path: string, init: never) => {
        const result = (await (originalGet as (p: string, i: never) => Promise<{ data?: unknown[] }>)(path, init)) as {
          data?: Array<Record<string, unknown>>;
        };
        if (path === "/stock" && result.data) {
          return {
            ...result,
            data: result.data.map((entry) => Object.fromEntries(Object.entries(entry).filter(([name]) => name !== "inventory_id"))),
          };
        }
        return result;
      }) as never,
    };
    server.state.stock.set(`1|FR|${CARD_SET_ID}`, {
      card_id: 1,
      language_code: "FR",
      card_set_id: CARD_SET_ID,
      quantity_owned: 3,
      notes: null,
    });
    const db = new VtesOfflineDb(freshDbName("lot14-no-ids"));
    try {
      await expect(refreshStock(client as never, db)).rejects.toThrow(/rangements absents/);
      expect(await db.stock.count()).toBe(0);
      expect(await db.inventories.count()).toBe(0);
    } finally {
      db.close();
    }
  });
});

describe("saisie hors ligne des rangements", () => {
  async function boot(online = false) {
    const server = createFakeServer();
    const state = { online };
    const runtime = createVtesOffline({
      client: server.client,
      dbName: freshDbName("lot14-runtime"),
      autoRefresh: false,
      engine: { isOnline: () => state.online, lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
    });
    runtimes.push(runtime);
    return { server, runtime, state };
  }

  it("crée un classeur hors ligne, y range des cartes, transfère : tout par la file, aucun appel réseau", async () => {
    const { server, runtime } = await boot();
    const created = await runtime.actions.createInventory({ name: "Classeur", kind: "binder", color: "blue" });
    await runtime.actions.saveStock({
      cardId: 1,
      languageCode: "fr",
      cardSetId: CARD_SET_ID,
      quantityOwned: 4,
      inventory: created.key,
    });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 1 });
    await runtime.actions.transferStock({
      source: created.key,
      destination: "id:0",
      cardId: 1,
      languageCode: "FR",
      cardSetId: CARD_SET_ID,
      quantity: 1,
    });

    expect(server.state.requests).toEqual([]);
    const queued = await runtime.outbox.list();
    expect(queued.map((entry) => entry.type)).toEqual(["inventory.create", "stock.upsert", "stock.upsert", "stock.transfer"]);
    expect(queued[1].operation).toMatchObject({ data: { inventory: { client_ref: created.clientRef } } });
    // Une opération sans rangement n'écrit pas le champ : son empreinte reste celle d'avant le lot.
    expect(JSON.stringify(queued[2].operation)).not.toContain("inventory");

    const entries = await readStock(runtime.db, { inventory: "all" });
    expect(entries.map((entry) => [entry.inventoryKey, entry.quantityOwned])).toEqual(
      expect.arrayContaining([
        [created.key, 3],
        ["id:0", 2],
      ]),
    );
    expect((await readInventories(runtime.db)).map((inventory) => inventory.name)).toEqual(["Non rangé", "Classeur"]);
  });

  it("le rangement créé hors ligne garde sa clé après le verdict, et un rangement connu se lie par son nom", async () => {
    const { server, runtime, state } = await boot();
    const first = await runtime.actions.createInventory({ name: "Classeur", kind: "binder" });
    const second = await runtime.actions.createInventory({ name: "classeur", kind: "box" });
    await runtime.actions.saveStock({
      cardId: 1,
      languageCode: "EN",
      cardSetId: CARD_SET_ID,
      quantityOwned: 2,
      inventory: second.key,
    });

    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 3, applied: 3 });
    expect(server.state.inventories).toHaveLength(2); // « Non rangé » et un seul classeur
    const bindings = (await runtime.db.refs.toArray()).filter((binding) => binding.kind === "inventory");
    expect(bindings.map((binding) => [binding.ref, binding.id]).sort()).toEqual(
      [
        [first.clientRef, 2],
        [second.clientRef, 2],
      ].sort(),
    );

    const report = await runtime.refresh();
    expect(report.errors).toEqual([]);
    const inventories = await readInventories(runtime.db);
    expect(inventories.map((inventory) => [inventory.id, inventory.name])).toEqual([
      [1, "Non rangé"],
      [2, "Classeur"],
    ]);
    // Les deux références désignent le même rangement : l'une est sa clé, l'autre son alias.
    const classeur = inventories[1];
    expect([classeur.key, ...classeur.aliases].sort()).toEqual(
      [`ref:${first.clientRef}`, `ref:${second.clientRef}`, "id:2"].sort(),
    );
    // L'opération tranchée a quitté `settled` avec le miroir des rangements.
    expect(await runtime.db.settled.count()).toBe(0);
  });

  it("modification et suppression passent par la file", async () => {
    const { runtime } = await boot();
    const created = await runtime.actions.createInventory({ name: "Tiroir", kind: "drawer" });
    await runtime.actions.updateInventory(created.key, { name: "Tiroir 2", notes: "n" });
    await runtime.actions.saveStock({
      cardId: 1,
      languageCode: "EN",
      cardSetId: CARD_SET_ID,
      quantityOwned: 2,
      inventory: created.key,
    });
    expect((await readInventories(runtime.db))[1]).toMatchObject({ name: "Tiroir 2", notes: "n", copyCount: 2 });

    await runtime.actions.deleteInventory(created.key);
    expect((await readInventories(runtime.db)).map((inventory) => inventory.name)).toEqual(["Non rangé"]);
    expect((await readStock(runtime.db)).map((entry) => [entry.inventoryKey, entry.quantityOwned])).toEqual([["id:0", 2]]);
    expect((await runtime.outbox.list()).map((entry) => entry.type)).toEqual([
      "inventory.create",
      "inventory.update",
      "stock.upsert",
      "inventory.delete",
    ]);
  });

  it("retirer une entrée et verser un produit désignent leur rangement, ou aucun", async () => {
    const { runtime } = await boot();
    await runtime.actions.removeStock(1, "EN", CARD_SET_ID);
    await runtime.actions.removeStock(1, "EN", CARD_SET_ID, "id:2");
    await runtime.actions.depositBundle(3, "EN", 2);
    await runtime.actions.depositBundle(3, "EN", 2, "id:2");
    const [bare, ranged, depositBare, depositRanged] = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(bare).not.toHaveProperty("inventory");
    expect(ranged).toMatchObject({ inventory: { inventory_id: 2 } });
    expect(JSON.stringify(depositBare)).not.toContain("inventory");
    expect(depositRanged).toMatchObject({ data: { inventory: { inventory_id: 2 } } });
  });

  it("une suppression groupée met ses écritures en file, dans l'ordre, en une fois", async () => {
    const { runtime } = await boot();
    const entries = await runtime.actions.writeStockEntries([
      { kind: "delete", cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID },
      { kind: "delete", cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, inventory: "id:2" },
      { kind: "save", cardId: 3, languageCode: "EN", cardSetId: CARD_SET_ID, quantityOwned: 2, notes: "rare" },
    ]);
    expect(entries).toHaveLength(3);
    const operations = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(operations.map((operation) => operation.type)).toEqual(["stock.delete", "stock.delete", "stock.upsert"]);
    expect(operations[0]).not.toHaveProperty("inventory");
    expect(operations[1]).toMatchObject({ card_id: 1, inventory: { inventory_id: 2 } });
    expect(operations[2]).toMatchObject({ data: { card_id: 3, language_code: "EN", quantity_owned: 2, notes: "rare" } });
    expect(operations[2]).not.toHaveProperty("kind");
    expect(JSON.stringify(operations[2])).not.toContain("kind");
    expect(new Set(operations.map((operation) => operation.operation_id)).size).toBe(3);
  });

  it("une suppression groupée vide ne met rien en file", async () => {
    const { runtime } = await boot();
    expect(await runtime.actions.writeStockEntries([])).toEqual([]);
    expect(await runtime.outbox.list()).toEqual([]);
  });
});

describe("lectures de la collection avec plusieurs rangements", () => {
  async function seeded() {
    const db = new VtesOfflineDb(freshDbName("lot14-reads"));
    await db.inventories.bulkPut([UNSORTED_ROW, inventoryRow(2, "Classeur")]);
    const row = (inventoryId: number, quantityOwned: number, languageCode = "FR") => ({
      inventoryId,
      cardId: 1,
      languageCode,
      cardSetId: CARD_SET_ID,
      quantityOwned,
      notes: null,
      cardName: "Élan vital",
      foldedName: "elan vital",
      category: "library" as const,
    });
    await db.stock.bulkPut([row(1, 2), row(2, 3), row(2, 1, "EN")]);
    await db.decks.put({
      id: 1,
      name: "Banu",
      foldedName: "banu",
      discriminator: "0001",
      createdOn: null,
      status: "draft",
      archetype: null,
      notes: null,
      proxyAllowed: false,
      archivedAt: null,
      inventoryId: 1,
    });
    await db.deckCards.put({
      deckId: 1,
      cardId: 1,
      languageCode: "FR",
      cardSetId: CARD_SET_ID,
      quantity: 1,
      proxyQuantity: 0,
      cardName: "Élan vital",
    });
    return db;
  }

  it("`readStock` lit « Non rangé » par défaut, un rangement ou tous", async () => {
    const db = await seeded();
    try {
      expect((await readStock(db)).map((entry) => [entry.inventoryKey, entry.languageCode, entry.quantityOwned])).toEqual([
        ["id:1", "FR", 2],
      ]);
      expect((await readStock(db, { inventory: "id:2" })).map((entry) => entry.languageCode)).toEqual(["EN", "FR"]);
      expect(await readStock(db, { inventory: "all" })).toHaveLength(3);
    } finally {
      db.close();
    }
  });

  it("`readStockLines` réunit les rangements par ligne et filtre comme `GET /stock`", async () => {
    const db = await seeded();
    try {
      const lines = await readStockLines(db);
      expect(lines.map((line) => [line.languageCode, line.owned])).toEqual([
        ["EN", 1],
        ["FR", 5],
      ]);
      expect(lines[1].zones.map((zone) => [zone.kind, zone.count])).toEqual([
        ["inventory", 1],
        ["inventory", 3],
        ["deck", 1],
      ]);
      expect((await readStockLines(db, { languageCode: "fr" })).map((line) => line.languageCode)).toEqual(["FR"]);
      expect(await readStockLines(db, { q: "inconnue" })).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("les rangements et un rangement par sa clé", async () => {
    const db = await seeded();
    try {
      expect((await readInventories(db)).map((inventory) => [inventory.name, inventory.copyCount, inventory.deckCount])).toEqual([
        ["Non rangé", 2, 1],
        ["Classeur", 4, 0],
      ]);
      expect((await readInventory(db, "id:2"))?.name).toBe("Classeur");
      expect(await readInventory(db, "id:9")).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it("la fiche d'une carte réunit les rangements ; « Non rangé » seul garde la base de l'état écrit", async () => {
    const db = await seeded();
    try {
      const usage = await readCardUsage(db, 1);
      expect(usage.copies).toEqual([
        { languageCode: "EN", cardSetId: CARD_SET_ID, quantityOwned: 1 },
        { languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 5 },
      ]);
      expect(usage.unsortedCopies).toEqual([{ languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 2 }]);
      expect(usage.decks).toHaveLength(1);
    } finally {
      db.close();
    }
  });

  it("Chercher compte les exemplaires de tous les rangements", async () => {
    const db = await seeded();
    try {
      const status = await readCardSearchStatus(db);
      expect(status.ownedCounts.get(1)).toBe(6);
      expect([...status.ownedCardIds]).toEqual([1]);
    } finally {
      db.close();
    }
  });
});
