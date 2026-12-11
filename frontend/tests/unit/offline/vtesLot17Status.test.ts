import { afterEach, describe, expect, it } from "vitest";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { deckCardUpsert, deckCreate, deckUpdate, systemClock } from "../../../src/offline/vtes/operations";
import { readDeck } from "../../../src/offline/vtes/reads";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

// Lot 17, P11 : le statut d'un deck est calculé par le serveur, jamais par l'appareil.
// Une file écrite par la v2.2 (qui posait `status`) se rejoue sans perte et sans
// changer le statut affiché avant le rafraîchissement.

const runtimes: VtesOfflineRuntime[] = [];

async function boot() {
  const server: FakeServer = createFakeServer();
  const state = { online: false };
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("lot17-status"),
    autoRefresh: false,
    engine: { isOnline: () => state.online, lockName: null, timers: clock.timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  return { server, runtime, state };
}

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
  restoreNavigatorOnLine();
});

const proxyLine = (cardId: number) => ({
  cardId,
  languageCode: "EN",
  cardSetId: CARD_SET_ID,
  quantity: 1,
  proxyQuantity: 1,
});

/** Une opération d'avant la v2.3 : `data` porte un `status`. */
const withStatus = <T extends { data: object }>(operation: T, status: "draft" | "active"): T => ({
  ...operation,
  data: { ...operation.data, status },
});

describe("une file de la v2.2 qui porte `status`", () => {
  it("un deck.create hors ligne s'affiche en préparation, quel que soit son `status`", async () => {
    const { runtime } = await boot();
    await runtime.outbox.enqueue(withStatus(deckCreate(systemClock, "r-old", { name: "Ancien" }), "active"), {
      createsRef: "r-old",
    });
    expect(await readDeck(runtime.db, "ref:r-old")).toMatchObject({ status: "draft", pending: true });
  });

  it("se rejoue sans perte ni refus, et l'affichage garde le dernier statut du serveur jusqu'au rafraîchissement", async () => {
    const { server, runtime, state } = await boot();
    const { key } = await runtime.actions.importDeck({
      deck: { name: "Banu", proxyAllowed: true },
      lines: [proxyLine(1)],
    });
    state.online = true;
    await runtime.engine.flush();
    server.state.decks[0].status = "active";
    await runtime.refresh();
    expect(await readDeck(runtime.db, key)).toMatchObject({ status: "active" });
    state.online = false;
    server.state.requests.length = 0;

    // Patch de tête et étape 7 de la v2.2, autour d'une ligne.
    await runtime.outbox.enqueue(withStatus(deckUpdate(systemClock, key, { proxyAllowed: true }), "draft"));
    await runtime.outbox.enqueue(deckCardUpsert(systemClock, key, { ...proxyLine(2), quantity: 2, proxyQuantity: 2 }));
    await runtime.outbox.enqueue(withStatus(deckUpdate(systemClock, key, {}), "active"));
    expect(await readDeck(runtime.db, key)).toMatchObject({ status: "active", proxyAllowed: true });

    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 3, applied: 3 });
    expect(await runtime.outbox.counts()).toMatchObject({ rejected: 0 });
    expect(server.state.deckCards).toHaveLength(2);
    // Le dernier statut connu reste affiché jusqu'au rafraîchissement.
    expect(await readDeck(runtime.db, key)).toMatchObject({ status: "active" });
    // Le serveur seul décide : le statut qu'il sert au rafraîchissement suivant fait foi.
    expect(server.state.decks[0].status).toBe("active");
    server.state.decks[0].status = "draft";
    await runtime.refresh();
    expect(await readDeck(runtime.db, key)).toMatchObject({ status: "draft" });
  });
});
