import { afterEach, describe, expect, it } from "vitest";
import { computeMissing } from "../../../src/features/missing/missingCards";
import { readMissingInput } from "../../../src/features/missing/readMissing";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

// Lot 17, P1 : les manques se lisent sur la projection, file comprise. Une saisie encore
// en attente d'envoi (hors ligne) est comptée comme une saisie appliquée.

const runtimes: VtesOfflineRuntime[] = [];

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
  restoreNavigatorOnLine();
});

async function boot() {
  const server = createFakeServer();
  const state = { online: true };
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("missing-queue"),
    autoRefresh: false,
    engine: { isOnline: () => state.online, lockName: null, timers: clock.timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  // Catalogue et rangements dans le miroir, puis hors ligne : tout ce qui suit reste en file.
  await runtime.refresh({ catalog: true });
  state.online = false;
  return { server, runtime };
}

describe("manques et file hors ligne", () => {
  it("compte un exemplaire saisi hors ligne, et un transfert pas encore envoyé", async () => {
    const { runtime } = await boot();
    const { key } = await runtime.actions.importDeck({
      deck: { name: "Hors ligne", proxyAllowed: true },
      lines: [{ cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 3, proxyQuantity: 3 }],
    });

    // Rien de libre : trois exemplaires à commander. Le statut POD est inconnu sans extension POD dans le miroir.
    const before = computeMissing(await readMissingInput(runtime.db));
    expect(before.decks.map((deck) => deck.key)).toEqual([key]);
    expect(before.toTake).toEqual([]);
    expect(before.toOrder.unknown).toMatchObject([{ cardId: 1, quantity: 3 }]);

    // Deux exemplaires saisis, jamais envoyés : la file les compte, il n'en manque plus qu'un.
    await runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantityOwned: 2 });
    expect(await runtime.outbox.counts()).toMatchObject({ pending: 3 });
    const after = computeMissing(await readMissingInput(runtime.db));
    expect(after.toTake).toMatchObject([{ cardId: 1, quantity: 2 }]);
    expect(after.toOrder.unknown).toMatchObject([{ cardId: 1, quantity: 1 }]);
    expect(after.exports.search).toBe("1x Élan vital");
  });
});
