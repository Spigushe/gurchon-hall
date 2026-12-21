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
  VTES_STORES_V8,
  VTES_STORES_V9,
} from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { readLoans } from "../../../src/offline/vtes/reads";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { CARD_SET_ID, createFakeServer } from "./fakeServer";
import { freshDbName, manualTimers } from "./helpers";

/**
 * Lot 14b, C1 : montée de la base de la version 10 à la version 11 (miroir `loans`).
 * Critère de non-régression du §3 de CLAUDE.md : une file saisie avant la mise à
 * jour, sans aucune opération de prêt, se rejoue sans perte une fois la base
 * montée, et une opération de prêt saisie ensuite s'y range à la suite.
 */

/** Base de la v2.4.0 (versions 1 à 10) : l'« ancien code » d'avant le Lot 14b. */
class Lot18Db extends OfflineCoreDb {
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
    this.version(9).stores({ ...VTES_STORES_V8 });
    this.version(10).stores({ ...VTES_STORES_V9 });
  }
}

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `eeeeeeee-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-12-19T20:00:00.000+01:00",
};

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

async function seedLot18(name: string) {
  const before = new Lot18Db(name);
  const outbox = new Outbox<VtesOperation>(before, { retainSettled: true });
  await before.table("players").put({ id: 1, name: "Moi", foldedName: "moi", isMe: true, gameCount: 0 });
  await before.table("stock").put({
    inventoryId: 1,
    cardId: 1,
    languageCode: "FR",
    cardSetId: CARD_SET_ID,
    quantityOwned: 2,
    notes: null,
    cardName: "Élan vital",
    foldedName: "elan vital",
    category: "library",
  });
  const deckRef = "aaaaaaaa-0000-4000-8000-00000000d002";
  await outbox.enqueue(ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 5 }));
  await outbox.enqueue(ops.deckCreate(clock, deckRef, { name: "Malkavien" }), { createsRef: deckRef });
  await outbox.enqueue(
    ops.deckCardUpsert(clock, `ref:${deckRef}`, { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1 }),
  );
  await before.refs.put({ ref: "r-venue", id: 3, boundAt: "2026-12-01T00:00:00Z" });
  const queued = await outbox.list();
  outbox.close();
  before.close();
  return { queued };
}

describe("montée de la version 10 à la version 11 (Lot 14b)", () => {
  it("ajoute `loans` vide et ne touche ni la file, ni les correspondances, ni les miroirs", async () => {
    const name = freshDbName("lot14b-upgrade");
    const { queued } = await seedLot18(name);
    const after = new VtesOfflineDb(name);
    try {
      await after.open();
      expect(after.verno).toBe(11);
      expect(await after.loans.count()).toBe(0);
      expect(await after.stock.count()).toBe(1);
      expect(await after.players.count()).toBe(1);
      expect(await after.refs.get("r-venue")).toEqual({ ref: "r-venue", id: 3, boundAt: "2026-12-01T00:00:00Z" });
      const survivors = await after.outbox.orderBy("rank").toArray();
      expect(survivors.map((entry) => entry.operationId)).toEqual(queued.map((entry) => entry.operationId));
      expect(survivors.map((entry) => entry.operation)).toEqual(queued.map((entry) => entry.operation));
      expect(survivors.every((entry) => entry.state === "pending")).toBe(true);
    } finally {
      after.close();
    }
  });

  it("la file d'avant se rejoue sans perte, puis un prêt saisi après la montée s'y range à la suite", async () => {
    const name = freshDbName("lot14b-replay");
    const { queued } = await seedLot18(name);
    const server = createFakeServer();
    server.state.players.push({ id: 2, name: "Marc", is_me: false });
    const runtime = createVtesOffline({
      client: server.client,
      dbName: name,
      autoRefresh: false,
      engine: { isOnline: () => true, lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
    });
    runtimes.push(runtime);

    // Avant tout rafraîchissement, les prêts se lisent (vides) sur la base montée.
    expect(await readLoans(runtime.db)).toEqual([]);

    const summary = await runtime.engine.flush();
    expect(summary).toMatchObject({ result: "drained", sent: 3, applied: 3 });
    const sent = (server.state.requests.find((request) => request.path === "/sync")?.body as {
      operations: VtesOperation[];
    }).operations;
    expect(sent).toEqual(queued.map((entry) => entry.operation));
    expect(await runtime.outbox.list()).toEqual([]);

    const report = await runtime.refresh();
    expect(report.errors).toEqual([]);
    expect(await runtime.db.loans.count()).toBe(0);

    await runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-19",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1 }],
    });
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 1, applied: 1 });
  });
});
