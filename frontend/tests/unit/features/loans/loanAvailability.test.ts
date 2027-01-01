import { afterEach, describe, expect, it } from "vitest";
import { readChecklistSource, freeCover } from "../../../../src/features/decks/checklist/checklistSource";
import { readStockSnapshot } from "../../../../src/features/decks/stockServe/useStockServe";
import { availableStock, readProjection } from "../../../../src/offline/vtes";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "../../offline/helpers";

/**
 * Lot 14b, D13 : une carte en prêt ne se prend pas au stock. Une carte prêtée n'est
 * plus libre ; une carte empruntée n'est jamais proposée à un deck. Les lectures que
 * le picker et le `+` des tableaux (`availableStock`), « Prendre dans la collection » et
 * l'import VDB (`readStockSnapshot`) et la checklist (`freeCover`) font de la collection
 * en héritent de la projection.
 */

const runtimes: VtesOfflineRuntime[] = [];

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
  restoreNavigatorOnLine();
});

function boot() {
  const server = createFakeServer();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("loan-availability"),
    autoRefresh: false,
    engine: { isOnline: () => true, lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  return runtime;
}

const impression = (cardId: number) => ({ cardId, languageCode: "FR", cardSetId: CARD_SET_ID });

describe("une carte prêtée n'est plus libre (D13, C5)", () => {
  it("le `+` d'un deck, « Prendre dans la collection » et l'import VDB ne la voient plus", async () => {
    const runtime = boot();
    await runtime.actions.saveStock({ ...impression(1), quantityOwned: 3 });
    const before = await readProjection(runtime.db);
    expect(availableStock(before, impression(1))).toBe(3);
    expect((await readStockSnapshot(runtime.db, [1])).sources.map((source) => source.available)).toEqual([3]);

    await runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(1), quantity: 3 }],
    });
    const lent = await readProjection(runtime.db);
    expect(availableStock(lent, impression(1))).toBe(0);
    expect((await readStockSnapshot(runtime.db, [1])).sources).toEqual([]);
  });

  it("rendue, elle redevient libre", async () => {
    const runtime = boot();
    await runtime.actions.saveStock({ ...impression(1), quantityOwned: 3 });
    const created = await runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(1), quantity: 2 }],
    });
    expect(availableStock(await readProjection(runtime.db), impression(1))).toBe(1);
    await runtime.actions.returnLoan(created.key, { returnedOn: "2026-12-05", lines: [{ ...impression(1), quantity: 2 }] });
    expect(availableStock(await readProjection(runtime.db), impression(1))).toBe(3);
  });

  it("prêtée depuis un deck, elle reste dans le deck et ne libère rien au stock", async () => {
    const runtime = boot();
    await runtime.actions.saveStock({ ...impression(1), quantityOwned: 3 });
    const deck = await runtime.actions.createDeck({ name: "Grinder", proxyAllowed: false });
    await runtime.actions.saveDeckCard(deck.key, { ...impression(1), quantity: 2, proxyQuantity: 0 });
    expect(availableStock(await readProjection(runtime.db), impression(1))).toBe(1);
    await runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(1), quantity: 1, deck: deck.key }],
    });
    expect(availableStock(await readProjection(runtime.db), impression(1))).toBe(1);
  });
});

describe("une carte empruntée n'est jamais proposée (D13, D5)", () => {
  it("elle n'est dans aucun rangement : ni libre, ni dans « Prendre dans la collection »", async () => {
    const runtime = boot();
    await runtime.actions.createLoan({
      direction: "in",
      player: { name: "Marc" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(2), quantity: 4 }],
    });
    const projection = await readProjection(runtime.db);
    expect(projection.stock.filter((entry) => entry.cardId === 2)).toEqual([]);
    expect(availableStock(projection, impression(2))).toBe(0);
    expect((await readStockSnapshot(runtime.db, [2])).sources).toEqual([]);
  });

  it("elle ne s'ajoute pas au libre d'une carte qu'on possède aussi", async () => {
    const runtime = boot();
    await runtime.actions.saveStock({ ...impression(2), quantityOwned: 1 });
    await runtime.actions.createLoan({
      direction: "in",
      player: { name: "Marc" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(2), quantity: 4 }],
    });
    const projection = await readProjection(runtime.db);
    expect(availableStock(projection, impression(2))).toBe(1);
    expect((await readStockSnapshot(runtime.db, [2])).sources.map((source) => source.available)).toEqual([1]);
  });
});

describe("la checklist d'un deck ne compte pas une carte prêtée comme libre (D13)", () => {
  it("un proxy n'est plus couvert par un exemplaire prêté", async () => {
    const runtime = boot();
    await runtime.actions.saveStock({ ...impression(2), quantityOwned: 1 });
    const deck = await runtime.actions.createDeck({ name: "Grinder", proxyAllowed: true });
    await runtime.actions.saveDeckCard(deck.key, { ...impression(2), quantity: 1, proxyQuantity: 1 });
    expect(freeCover(await readChecklistSource(runtime.db), deck.key).get(2)).toBe(1);
    await runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      lines: [{ ...impression(2), quantity: 1 }],
    });
    expect(freeCover(await readChecklistSource(runtime.db), deck.key).get(2)).toBeUndefined();
  });
});
