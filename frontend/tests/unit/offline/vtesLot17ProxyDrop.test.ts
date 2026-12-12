import { afterEach, describe, expect, it } from "vitest";
import { deckUpdate, systemClock } from "../../../src/offline/vtes/operations";
import type { DeckCardInput } from "../../../src/offline/vtes/operations";
import { readDeck } from "../../../src/offline/vtes/reads";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

// Lot 17, P12 (révision du 2026-12-12) : l'appareil n'envoie plus de retrait de
// l'autorisation de proxy. Le serveur la retire quand une écriture de cartes rend le
// deck complet, et le rafraîchissement ramène la valeur qu'il rend. Une file de la v2.2
// ou de la branche, qui contient encore un `deck.update { proxyAllowed: false }`, se
// projette et se rejoue comme avant.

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
/** Aucune opération de la file ne retire l'autorisation de proxy. */
const noDropQueued = async (runtime: VtesOfflineRuntime) =>
  (await runtime.outbox.list()).every(
    (entry) =>
      entry.type !== "deck.update" || (entry.operation as { data: { proxy_allowed?: boolean } }).data.proxy_allowed !== false,
  );

/** Le serveur possède les exemplaires pris : les lignes réelles ne sont pas refusées. */
function ownStock(server: FakeServer) {
  for (const [cardId, quantity] of [[1, 2], [2, 1]]) {
    server.state.stock.set(`${cardId}|EN|${CARD_SET_ID}`, {
      card_id: cardId,
      language_code: "EN",
      card_set_id: CARD_SET_ID,
      quantity_owned: quantity,
      notes: null,
    });
  }
}

/** Un deck qui autorise les proxies et porte deux lignes en proxy. */
async function proxyDeck(runtime: VtesOfflineRuntime) {
  const { key: deck } = await runtime.actions.createDeck({ name: "Proxy", proxyAllowed: true });
  await runtime.actions.saveDeckCard(deck, line(1, 2, 2));
  await runtime.actions.saveDeckCard(deck, line(2, 1, 1));
  return deck;
}

describe("saveDeckCard, steppers et conversion des proxies", () => {
  it("la prise qui rend le deck sans proxy ne range aucun retrait", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    await runtime.actions.saveDeckCard(deck, line(2, 1, 0));
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    expect(await noDropQueued(runtime)).toBe(true);
    // Hors ligne, la case reste cochée jusqu'à la synchronisation.
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: true });
  });

  it("la conversion du dernier proxy (acquisition) ne range que la ligne", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Proxy", proxyAllowed: true });
    await runtime.actions.saveDeckCard(deck, line(1, 2, 2));
    await runtime.actions.convertProxies(deck, key(1), 2);
    expect(await tail(runtime, 2)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    expect(await noDropQueued(runtime)).toBe(true);
  });

  it("l'écriture d'un proxy pose toujours l'autorisation en tête (étape 1)", async () => {
    const { runtime } = await boot();
    const { key: deck } = await runtime.actions.createDeck({ name: "Strict", proxyAllowed: false });
    const entries = await runtime.actions.refreshDeck(deck, { saved: [line(1, 1, 1)] });
    expect(entries.map((entry) => entry.type)).toEqual(["deck.update", "deck_card.upsert"]);
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: true });
  });
});

describe("removeDeckCard", () => {
  it("retirer le dernier proxy ne range que la suppression", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    await runtime.actions.removeDeckCard(deck, 1, "EN", CARD_SET_ID);
    const entry = await runtime.actions.removeDeckCard(deck, 2, "EN", CARD_SET_ID);
    expect(entry.type).toBe("deck_card.delete");
    expect(await tail(runtime, 2)).toEqual(["deck_card.delete", "deck_card.delete"]);
    expect(await noDropQueued(runtime)).toBe(true);
  });
});

describe("importDeck, refreshDeck et serveDeckFromStock", () => {
  const proxies = { name: "Importé", proxyAllowed: true };

  it("import : tout pris au stock ne range aucun retrait", async () => {
    const { runtime } = await boot();
    const all = await runtime.actions.importDeck({
      deck: proxies,
      lines: [line(1, 2, 2)],
      takes: [line(1, 2, 0)],
    });
    expect(all.entries.map((entry) => entry.type)).toEqual(["deck.create", "deck_card.upsert", "deck_card.upsert"]);
    const strict = await runtime.actions.importDeck({ deck: { name: "Réel" }, lines: [line(1, 1, 0)] });
    expect(strict.entries.map((entry) => entry.type)).toEqual(["deck.create", "deck_card.upsert"]);
    expect(await noDropQueued(runtime)).toBe(true);
  });

  it("mise à jour depuis VDB et prise au stock : aucun retrait, même au dernier proxy", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    const partial = await runtime.actions.serveDeckFromStock(deck, { takes: [line(1, 2, 0)] });
    expect(partial.map((entry) => entry.type)).toEqual(["deck_card.upsert"]);
    const refreshed = await runtime.actions.refreshDeck(deck, { removed: [key(2)], saved: [line(1, 2, 0)] });
    expect(refreshed.map((entry) => entry.type)).toEqual(["deck_card.delete", "deck_card.upsert"]);
    expect(await noDropQueued(runtime)).toBe(true);
  });

  it("un patch du lot garde sa place en tête, sans retrait ajouté", async () => {
    const { runtime } = await boot();
    const deck = await proxyDeck(runtime);
    const entries = await runtime.actions.refreshDeck(deck, {
      deck: { proxyAllowed: false },
      removed: [key(1), key(2)],
    });
    expect(entries.map((entry) => entry.type)).toEqual(["deck.update", "deck_card.delete", "deck_card.delete"]);
  });
});

describe("file de la v2.2 ou de la branche : retrait déjà écrit", () => {
  it("se projette hors ligne et se rejoue sans refus", async () => {
    const { server, runtime, state } = await boot();
    ownStock(server);
    const deck = await proxyDeck(runtime);
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    await runtime.actions.saveDeckCard(deck, line(2, 1, 0));
    await runtime.outbox.enqueue(deckUpdate(systemClock, deck, { proxyAllowed: false }));
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: false });

    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", rejected: 0 });
    expect(server.state.decks[0].proxy_allowed).toBe(false);
    await runtime.refresh();
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: false });
  });
});

describe("rafraîchissement du miroir après des opérations de cartes", () => {
  it("le proxy_allowed rendu par le serveur remplace la valeur locale", async () => {
    const { server, runtime, state } = await boot();
    ownStock(server);
    const deck = await proxyDeck(runtime);
    await runtime.actions.saveDeckCard(deck, line(1, 2, 0));
    await runtime.actions.saveDeckCard(deck, line(2, 1, 0));
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", rejected: 0 });
    // Le serveur applique la règle (deck rendu complet) : il retire l'autorisation lui-même.
    server.state.decks[0].proxy_allowed = false;
    await runtime.refresh();
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: false });
    // Et à l'inverse : un deck qui la garde (illégal) la garde à la lecture.
    server.state.decks[0].proxy_allowed = true;
    await runtime.refresh();
    expect(await readDeck(runtime.db, deck)).toMatchObject({ proxyAllowed: true });
  });
});

describe("rejeu d'une prise refusée", () => {
  const imported = { deck: { name: "Proxy", proxyAllowed: true }, lines: [line(1, 3, 3)], takes: [line(1, 3, 0)] };

  it("laisse un proxy et l'autorisation, sans second refus", async () => {
    const { server, runtime, state } = await boot();
    await runtime.actions.importDeck(imported); // aucun exemplaire possédé côté serveur
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 3, applied: 2, rejected: 1 });
    expect(server.state.deckCards).toMatchObject([{ card_id: 1, quantity: 3, proxy_quantity: 3 }]);
    expect(server.state.decks[0].proxy_allowed).toBe(true);
    const rejected = (await runtime.outbox.list()).filter((entry) => entry.state === "rejected");
    expect(rejected.map((entry) => entry.type)).toEqual(["deck_card.upsert"]);
  });

  it("une prise qui passe est appliquée sans opération de retrait", async () => {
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
    expect(await runtime.engine.flush()).toMatchObject({ sent: 3, applied: 3, rejected: 0 });
  });
});
