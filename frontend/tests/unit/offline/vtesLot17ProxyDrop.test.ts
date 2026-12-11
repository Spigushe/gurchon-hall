import { afterEach, describe, expect, it } from "vitest";
import { describeOperation, type DescribeContext } from "../../../src/features/sync/describeOperation";
import { leavesNoProxy, needsProxyDrop } from "../../../src/offline/vtes/deckWrites";
import type { DeckCardInput } from "../../../src/offline/vtes/operations";
import { readDeck } from "../../../src/offline/vtes/reads";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

// Lot 17, P12 : une écriture qui laisse un deck sans aucun proxy range, en dernière
// opération de la même transaction, le retrait de l'autorisation de proxy (étape 6),
// si le deck l'autorise encore.

const runtimes: VtesOfflineRuntime[] = [];

async function boot() {
  const server: FakeServer = createFakeServer();
  const state = { online: false };
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("lot17-proxy-drop"),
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

const line = (cardId: number, quantity: number, proxyQuantity: number): DeckCardInput => ({
  cardId,
  languageCode: "EN",
  cardSetId: CARD_SET_ID,
  quantity,
  proxyQuantity,
});
const key = (cardId: number) => ({ cardId, languageCode: "EN", cardSetId: CARD_SET_ID });

const tail = async (runtime: VtesOfflineRuntime, count: number) =>
  (await runtime.outbox.list()).slice(-count).map((entry) => entry.type);
const lastIsDrop = async (runtime: VtesOfflineRuntime) => {
  const last = (await runtime.outbox.list()).at(-1)!;
  return last.type === "deck.update" && JSON.stringify((last.operation as { data: unknown }).data) === '{"proxy_allowed":false}';
};

/** Un deck qui autorise les proxies et porte deux lignes en proxy. */
async function proxyDeck(runtime: VtesOfflineRuntime) {
  const { key: deck } = await runtime.actions.createDeck({ name: "Proxy", proxyAllowed: true });
  await runtime.actions.saveDeckCard(deck, line(1, 2, 2));
  await runtime.actions.saveDeckCard(deck, line(2, 1, 1));
  return deck;
}

describe("leavesNoProxy et needsProxyDrop (fonctions pures)", () => {
  const current = [
    { ...key(1), proxyQuantity: 2 },
    { ...key(2), proxyQuantity: 0 },
  ];

  it("applique retraits, lignes écrites, lignes d'origine retirées puis prises, dans l'ordre", () => {
    expect(leavesNoProxy(current, {})).toBe(false);
    expect(leavesNoProxy(current, { removed: [key(1)] })).toBe(true);
    expect(leavesNoProxy(current, { saved: [line(1, 2, 0)] })).toBe(true);
    expect(leavesNoProxy(current, { saved: [line(1, 2, 2)], takes: [line(1, 2, 0)] })).toBe(true);
    expect(leavesNoProxy(current, { saved: [line(1, 2, 2)], takes: [line(1, 2, 1)] })).toBe(false);
    expect(leavesNoProxy(current, { saved: [line(3, 1, 1)], dropped: [key(3)] })).toBe(false);
  });

  it("ne demande le retrait que si le deck l'autorise, ou l'autorisera, en fin de transaction", () => {
    const parts = { removed: [key(1)] };
    expect(needsProxyDrop(current, true, parts)).toBe(true);
    expect(needsProxyDrop(current, false, parts)).toBe(false);
    expect(needsProxyDrop(current, false, { ...parts, patch: { proxyAllowed: true } })).toBe(true);
    expect(needsProxyDrop(current, true, { ...parts, patch: { proxyAllowed: false } })).toBe(false);
    expect(needsProxyDrop(current, false, { saved: [line(1, 2, 2)], takes: [line(1, 2, 0)] })).toBe(true);
    expect(needsProxyDrop([], false, { create: { clientRef: "r", deck: { name: "A" } }, saved: [line(1, 1, 0)] })).toBe(false);
    // Création sans proxy écrit : rien à retirer ; avec des proxies tous repris : le retrait part.
    expect(needsProxyDrop([], false, { create: { clientRef: "r", deck: { name: "A", proxyAllowed: true } } })).toBe(false);
    expect(
      needsProxyDrop([], false, {
        create: { clientRef: "r", deck: { name: "A", proxyAllowed: true } },
        saved: [line(1, 1, 1)],
        takes: [line(1, 1, 0)],
      }),
    ).toBe(true);
    expect(needsProxyDrop(current, true, { saved: [line(1, 2, 2)] })).toBe(false);
    // Un deck qui n'a jamais joué de proxy garde son autorisation.
    const real = [{ ...key(2), proxyQuantity: 0 }];
    expect(needsProxyDrop(real, true, { saved: [line(3, 1, 0)] })).toBe(false);
    expect(needsProxyDrop(real, true, { removed: [key(2)] })).toBe(false);
  });
});

describe("saveDeckCard, steppers et conversion des proxies", () => {
  it("une ligne qui laisse un proxy ailleurs ne range pas le retrait", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    await runtime.actions.saveDeckCard(deck, line(3, 1, 0)); // prise au stock, mais deux lignes en proxy restent
    expect(await lastIsDrop(runtime)).toBe(false);
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: true });
  });

  it("la prise qui rend le deck sans proxy range le retrait en dernier", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    await runtime.actions.saveDeckCard(deck, line(2, 1, 0));
    expect(await tail(runtime, 3)).toEqual(["deck_card.upsert", "deck_card.upsert", "deck.update"]);
    expect(await lastIsDrop(runtime)).toBe(true);
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: false });
  });

  it("la conversion du dernier proxy (acquisition) retire l'autorisation après la ligne", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Proxy", proxyAllowed: true });
    await runtime.actions.saveDeckCard(deck, line(1, 2, 2));
    await runtime.actions.convertProxies(deck, key(1), 2);
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck.update"]);
    expect(await lastIsDrop(runtime)).toBe(true);
  });

  it("un deck neuf qui autorise les proxies sans en avoir joué garde son autorisation", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Neuf", proxyAllowed: true });
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    await runtime.actions.saveDeckCard(deck, line(2, 1, 0));
    expect(await tail(runtime, 4)).toEqual(["deck_card.upsert", "deck_card.upsert", "deck_card.upsert", "deck_card.upsert"]);
    await runtime.actions.removeDeckCard(deck, 1, "EN", CARD_SET_ID);
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck_card.delete"]);
    const refreshed = await runtime.actions.refreshDeck(deck, { saved: [line(3, 1, 0)] });
    expect(refreshed.map((entry) => entry.type)).toEqual(["deck_card.upsert"]);
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: true });
  });

  it("un deck sans autorisation ne reçoit jamais de retrait", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Strict", proxyAllowed: false });
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    expect(await tail(runtime, 2)).toEqual(["deck.create", "deck_card.upsert"]);
  });
});

describe("removeDeckCard", () => {
  it("retirer le dernier proxy range le retrait de l'autorisation après la suppression", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    await runtime.actions.removeDeckCard(deck, 1, "EN", CARD_SET_ID);
    expect(await lastIsDrop(runtime)).toBe(false); // la ligne 2 garde un proxy
    const entry = await runtime.actions.removeDeckCard(deck, 2, "EN", CARD_SET_ID);
    expect(entry.type).toBe("deck_card.delete");
    expect(await tail(runtime, 2)).toEqual(["deck_card.delete", "deck.update"]);
    expect(await lastIsDrop(runtime)).toBe(true);
  });

  it("retirer une ligne d'un deck sans autorisation ne range que la suppression", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Strict", proxyAllowed: false });
    await runtime.actions.saveDeckCard(deck, line(1, 1, 0));
    await runtime.actions.removeDeckCard(deck, 1, "EN", CARD_SET_ID);
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck_card.delete"]);
  });
});

describe("importDeck, refreshDeck et serveDeckFromStock sans dropProxyAllowed explicite", () => {
  const proxies = { name: "Importé", proxyAllowed: true };

  it("import : tout pris au stock range le retrait en dernier ; un proxy gardé non", async () => {
    const { runtime } = await boot();
    const all = await runtime.actions.importDeck({
      deck: proxies,
      lines: [line(1, 2, 2)],
      takes: [line(1, 2, 0)],
    });
    expect(all.entries.map((entry) => entry.type)).toEqual([
      "deck.create",
      "deck_card.upsert",
      "deck_card.upsert",
      "deck.update",
    ]);
    const kept = await runtime.actions.importDeck({
      deck: proxies,
      lines: [line(1, 2, 2), line(2, 1, 1)],
      takes: [line(1, 2, 0)],
    });
    expect(kept.entries.at(-1)?.type).toBe("deck_card.upsert");
    const strict = await runtime.actions.importDeck({ deck: { name: "Réel" }, lines: [line(1, 1, 0)] });
    expect(strict.entries.map((entry) => entry.type)).toEqual(["deck.create", "deck_card.upsert"]);
  });

  it("mise à jour depuis VDB et prise au stock : le retrait suit le dernier proxy", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    const partial = await runtime.actions.serveDeckFromStock(deck, { takes: [line(1, 2, 0)] });
    expect(partial.map((entry) => entry.type)).toEqual(["deck_card.upsert"]);
    const refreshed = await runtime.actions.refreshDeck(deck, { removed: [key(2)], saved: [line(1, 2, 0)] });
    expect(refreshed.map((entry) => entry.type)).toEqual(["deck_card.delete", "deck_card.upsert", "deck.update"]);
    expect(await lastIsDrop(runtime)).toBe(true);
    // Le deck n'autorise plus rien : une seconde mise à jour sans proxy n'y revient pas.
    const again = await runtime.actions.refreshDeck(deck, { saved: [line(1, 3, 0)] });
    expect(again.map((entry) => entry.type)).toEqual(["deck_card.upsert"]);
  });

  it("un patch qui retire déjà l'autorisation n'en ajoute pas un second à la fin", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    const entries = await runtime.actions.refreshDeck(deck, {
      deck: { proxyAllowed: false },
      removed: [key(1), key(2)],
    });
    expect(entries.map((entry) => entry.type)).toEqual(["deck.update", "deck_card.delete", "deck_card.delete"]);
  });
});

describe("rejeu d'une prise refusée", () => {
  const ctx: DescribeContext = {
    card: (id) => `carte ${id}`,
    set: (id) => `ext ${id}`,
    deck: () => "deck « Proxy »",
    player: () => "joueur",
    venue: () => "lieu",
    tournament: () => "tournoi",
    game: () => "partie",
    inventory: () => "rangement",
  };

  const imported = { deck: { name: "Proxy", proxyAllowed: true }, lines: [line(1, 3, 3)], takes: [line(1, 3, 0)] };

  it("laisse un proxy, le retrait est refusé à son tour et se lit dans Synchronisation", async () => {
    const { server, runtime, state } = await boot();
    await runtime.actions.importDeck(imported); // aucun exemplaire possédé côté serveur
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 4, applied: 2, rejected: 2 });
    expect(server.state.deckCards).toMatchObject([{ card_id: 1, quantity: 3, proxy_quantity: 3 }]);
    expect(server.state.decks[0].proxy_allowed).toBe(true);

    const rejected = (await runtime.outbox.list()).filter((entry) => entry.state === "rejected");
    expect(rejected.map((entry) => entry.type)).toEqual(["deck_card.upsert", "deck.update"]);
    expect(describeOperation(rejected[1].operation, ctx)).toBe("Deck « Proxy » : interdiction des proxies");
    expect(rejected[1].rejection).toBeDefined();
  });

  it("un deck dont la prise passe perd son autorisation sur le serveur", async () => {
    const { server, runtime, state } = await boot();
    server.state.stock.set(`1|EN|${CARD_SET_ID}`, {
      card_id: 1,
      language_code: "EN",
      card_set_id: CARD_SET_ID,
      quantity_owned: 3,
      notes: null,
    });
    await runtime.actions.importDeck(imported);
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 4, applied: 4, rejected: 0 });
    expect(server.state.decks[0].proxy_allowed).toBe(false);
  });
});
