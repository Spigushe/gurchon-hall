import { afterEach, describe, expect, it } from "vitest";
import { orderDeckWrites, stockTakeWrites } from "../../../src/offline/vtes/deckWrites";
import { availableStock } from "../../../src/offline/vtes/overlay";
import { systemClock, type DeckCardInput } from "../../../src/offline/vtes/operations";
import { readDeck, readDeckCards, readProjection } from "../../../src/offline/vtes/reads";
import {
  DeckNotRefreshableError,
  createVtesOffline,
  type VtesOfflineRuntime,
} from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

// Lot Import VDB, A2 : ordre fixe des écritures qui puisent dans la collection.

const runtimes: VtesOfflineRuntime[] = [];

async function boot() {
  const server: FakeServer = createFakeServer();
  const state = { online: false };
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("deck-serve"),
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

const types = (entries: readonly { type: string }[]) => entries.map((entry) => entry.type);

type Wire = { data: Record<string, unknown> };
type Sent = { type: string; data?: Record<string, unknown> };
const sentOperations = (server: FakeServer): Sent[] =>
  server.state.requests
    .filter((request) => request.path === "/sync")
    .flatMap((request) => (request.body as { operations: Sent[] }).operations);

describe("orderDeckWrites", () => {
  const unsorted = "id:1" as const;
  const deck = { deckId: 4 };

  it("range les six étapes dans l'ordre fixe, quel que soit l'ordre des champs", () => {
    const items = orderDeckWrites(
      systemClock,
      deck,
      {
        dropProxyAllowed: true,
        takes: [line(1, 2, 0)],
        transfers: [{ source: "id:7", cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 2 }],
        saved: [line(1, 2, 2)],
        removed: [{ cardId: 9, languageCode: "EN", cardSetId: CARD_SET_ID }],
        patch: { proxyAllowed: true },
      },
      unsorted,
    );
    expect(items.map((item) => item.operation.type)).toEqual([
      "deck.update",
      "deck_card.delete",
      "deck_card.upsert",
      "stock.transfer",
      "deck_card.upsert",
      "deck.update",
    ]);
    const [head, , proxy, transfer, take, tail] = items.map((item) => item.operation) as Array<
      Wire
    >;
    expect(head.data).toEqual({ proxy_allowed: true });
    expect(proxy.data).toMatchObject({ card_id: 1, quantity: 2, proxy_quantity: 2 });
    expect(transfer.data).toMatchObject({ source: { inventory_id: 7 }, destination: { inventory_id: 1 } });
    expect(take.data).toMatchObject({ card_id: 1, quantity: 2, proxy_quantity: 0 });
    expect(tail.data).toEqual({ proxy_allowed: false });
    expect(items.every((item) => item.createsRef === undefined)).toBe(true);
  });

  it("une création passe en tête avec sa référence ; un patch vide n'écrit rien", () => {
    const create = orderDeckWrites(
      systemClock,
      { clientRef: "r1" },
      { create: { clientRef: "r1", deck: { name: "A", proxyAllowed: true } }, saved: [line(1, 1, 1)] },
      unsorted,
    );
    expect(create.map((item) => item.operation.type)).toEqual(["deck.create", "deck_card.upsert"]);
    expect(create[0].createsRef).toBe("r1");
    expect(orderDeckWrites(systemClock, deck, { patch: { status: undefined } }, unsorted)).toEqual([]);
    expect(orderDeckWrites(systemClock, deck, {}, unsorted)).toEqual([]);
  });
});

describe("orderDeckWrites : suppressions et autorisation", () => {
  const unsorted = "id:1" as const;
  const key = { cardId: 3, languageCode: "EN", cardSetId: CARD_SET_ID };

  it("range la suppression d'une ligne d'origine à l'étape 3, après les lignes écrites", () => {
    const items = orderDeckWrites(
      systemClock,
      { deckId: 4 },
      { removed: [{ ...key, cardId: 9 }], saved: [line(1, 2, 2)], dropped: [key], takes: [line(1, 2, 0)] },
      unsorted,
    );
    expect(items.map((item) => item.operation.type)).toEqual([
      "deck.update",
      "deck_card.delete",
      "deck_card.upsert",
      "deck_card.delete",
      "deck_card.upsert",
    ]);
    const second = items[3].operation as unknown as { card_id: number };
    expect(second.card_id).toBe(3);
  });

  it("pose proxyAllowed en tête dès qu'un proxy est écrit en puisant dans la collection", () => {
    const update = orderDeckWrites(systemClock, { deckId: 4 }, { saved: [line(1, 2, 2)], takes: [line(1, 2, 1)] }, unsorted);
    expect(update[0].operation).toMatchObject({ type: "deck.update", data: { proxy_allowed: true } });
    const create = orderDeckWrites(
      systemClock,
      { clientRef: "r" },
      { create: { clientRef: "r", deck: { name: "A" } }, saved: [line(1, 2, 2)], takes: [line(1, 2, 1)] },
      unsorted,
    );
    expect(create[0].operation).toMatchObject({ type: "deck.create", data: { proxy_allowed: true } });
    // Sans proxy écrit, rien n'est ajouté ; avec un proxy, même sans service, l'autorisation part.
    expect(orderDeckWrites(systemClock, { deckId: 4 }, { saved: [line(1, 2, 0)], takes: [line(1, 2, 0)] }, unsorted).map((i) => i.operation.type)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    expect(orderDeckWrites(systemClock, { deckId: 4 }, { saved: [line(1, 2, 2)] }, unsorted).map((i) => i.operation.type)).toEqual(["deck.update", "deck_card.upsert"]);
  });
});

describe("orderDeckWrites : passage final en monté (Lot 17, P9, étape 7)", () => {
  const unsorted = "id:1" as const;
  const parts = {
    patch: { status: "draft" as const },
    saved: [line(1, 2, 2)],
    takes: [line(1, 2, 0)],
    dropProxyAllowed: true,
    activate: true,
  };

  it("range un deck.update `active` séparé en toute dernière opération, après le retrait de l'autorisation", () => {
    const items = orderDeckWrites(systemClock, { deckId: 4 }, parts, unsorted);
    expect(items.map((item) => item.operation.type)).toEqual([
      "deck.update",
      "deck_card.upsert",
      "deck_card.upsert",
      "deck.update",
      "deck.update",
    ]);
    const data = items.map((item) => (item.operation as unknown as Wire).data);
    expect(data[0]).toEqual({ status: "draft", proxy_allowed: true });
    expect(data[3]).toEqual({ proxy_allowed: false });
    expect(data[4]).toEqual({ status: "active" });
  });

  it("sans retrait de l'autorisation, le passage final reste une opération à part, en dernier", () => {
    const items = orderDeckWrites(
      systemClock,
      { deckId: 4 },
      { patch: { status: "draft" }, removed: [{ cardId: 9, languageCode: "EN", cardSetId: CARD_SET_ID }], activate: true },
      unsorted,
    );
    expect(items.map((item) => item.operation.type)).toEqual(["deck.update", "deck_card.delete", "deck.update"]);
    expect((items[2].operation as unknown as Wire).data).toEqual({ status: "active" });
  });

  it("sans `activate`, rien n'est ajouté", () => {
    const items = orderDeckWrites(systemClock, { deckId: 4 }, { ...parts, activate: undefined }, unsorted);
    expect(items).toHaveLength(4);
  });
});

describe("actions.importDeck avec prises", () => {
  const deck = { name: "Servi", proxyAllowed: true, status: "draft" as const };

  it("sans champ de service, les opérations rangées sont celles d'avant", async () => {
    const { runtime } = await boot();
    const { entries } = await runtime.actions.importDeck({ deck, lines: [line(1, 2, 2), line(2, 1, 1)] });
    expect(types(entries)).toEqual(["deck.create", "deck_card.upsert", "deck_card.upsert"]);
  });

  it("range le deck, les lignes en proxy, les prises puis le retrait de l'autorisation, en une transaction", async () => {
    const { runtime } = await boot();
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const { key, entries } = await runtime.actions.importDeck({
      deck,
      lines: [line(1, 3, 3), line(2, 2, 2)],
      takes: [line(1, 3, 0), line(2, 2, 0)],
      dropProxyAllowed: true,
    });

    expect(types(entries)).toEqual([
      "deck.create",
      "deck_card.upsert",
      "deck_card.upsert",
      "deck_card.upsert",
      "deck_card.upsert",
      "deck.update",
    ]);
    expect(seen).toEqual(["enqueued"]);
    const sent = entries.map((entry) => entry.operation) as Array<Wire>;
    expect(sent[1].data).toMatchObject({ card_id: 1, proxy_quantity: 3 });
    expect(sent[3].data).toMatchObject({ card_id: 1, quantity: 3 });
    expect(sent[3].data.proxy_quantity).toBe(0);
    expect(sent[5].data).toEqual({ proxy_allowed: false });
    // Lecture locale pendant l'attente : état final, deck sans autorisation.
    expect(await readDeck(runtime.db, key)).toMatchObject({ proxyAllowed: false, pending: true });
    expect(await readDeckCards(runtime.db, key)).toMatchObject([
      { cardId: 1, quantity: 3, proxyQuantity: 0 },
      { cardId: 2, quantity: 2, proxyQuantity: 0 },
    ]);
  });

  it("une prise refusée au rejeu laisse la ligne en proxy, et le reste passe", async () => {
    const { server, runtime, state } = await boot();
    // Aucun exemplaire possédé : la prise de la carte 1 est refusée par le serveur.
    server.state.stock.set(`2|EN|${CARD_SET_ID}`, {
      card_id: 2,
      language_code: "EN",
      card_set_id: CARD_SET_ID,
      quantity_owned: 2,
      notes: null,
    });
    await runtime.actions.importDeck({
      deck,
      lines: [line(1, 3, 3), line(2, 2, 2)],
      takes: [line(1, 3, 0), line(2, 2, 0)],
    });
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 5 });
    const byCard = (id: number) => server.state.deckCards.find((row) => row.card_id === id);
    expect(byCard(1)).toMatchObject({ quantity: 3, proxy_quantity: 3 });
    expect(byCard(2)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
    expect(await runtime.outbox.counts()).toMatchObject({ rejected: 1 });
  });
});

describe("actions.refreshDeck et serveDeckFromStock", () => {
  async function withBinder() {
    const booted = await boot();
    const { runtime, state } = booted;
    // Le miroir des rangements donne l'identifiant de « Non rangé ».
    state.online = true;
    await runtime.refresh();
    state.online = false;
    const binder = await runtime.actions.createInventory({ name: "Classeur", kind: "binder" });
    await runtime.actions.saveStock({
      cardId: 1,
      languageCode: "EN",
      cardSetId: CARD_SET_ID,
      quantityOwned: 2,
      inventory: binder.key,
    });
    const { key } = await runtime.actions.importDeck({
      deck: { name: "Existant", proxyAllowed: true },
      lines: [line(1, 2, 2), line(2, 1, 1)],
    });
    return { ...booted, binder, key };
  }

  it("refreshDeck : patch, retraits, proxies, transferts, prises, retrait de l'autorisation", async () => {
    const { runtime, binder, key } = await withBinder();
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const entries = await runtime.actions.refreshDeck(key, {
      deck: { status: "draft", proxyAllowed: true },
      removed: [{ cardId: 2, languageCode: "EN", cardSetId: CARD_SET_ID }],
      saved: [line(1, 2, 2)],
      transfers: [{ source: binder.key, cardId: 1, languageCode: "fr", cardSetId: CARD_SET_ID, quantity: 2 }],
      takes: [line(1, 2, 0)],
      dropProxyAllowed: true,
    });

    expect(types(entries)).toEqual([
      "deck.update",
      "deck_card.delete",
      "deck_card.upsert",
      "stock.transfer",
      "deck_card.upsert",
      "deck.update",
    ]);
    expect(seen).toEqual(["enqueued"]);
    const transfer = entries[3].operation as unknown as Wire;
    expect(transfer.data.destination).toEqual({ inventory_id: 1 });
    expect(transfer.data.source).toEqual({ client_ref: binder.clientRef });
    expect(transfer.data.language_code).toBe("FR");
  });

  it("refreshDeck d'un deck monté : draft en tête, prise, retrait de l'autorisation, puis active en dernier, en une transaction", async () => {
    const { runtime, binder, key } = await withBinder();
    await runtime.actions.updateDeck(key, { status: "active" });
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const entries = await runtime.actions.refreshDeck(key, {
      deck: { status: "draft" },
      saved: [line(1, 2, 2)],
      transfers: [{ source: binder.key, cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 2 }],
      takes: [line(1, 2, 0)],
      dropProxyAllowed: true,
      activate: true,
    });

    expect(types(entries)).toEqual([
      "deck.update",
      "deck_card.upsert",
      "stock.transfer",
      "deck_card.upsert",
      "deck.update",
      "deck.update",
    ]);
    expect(seen).toEqual(["enqueued"]);
    const data = entries.map((entry) => (entry.operation as unknown as Wire).data);
    expect(data[0]).toMatchObject({ status: "draft" });
    expect(data[4]).toEqual({ proxy_allowed: false });
    expect(data[5]).toEqual({ status: "active" });
    // La projection lit l'état final : monté de nouveau, en attente.
    expect(await readDeck(runtime.db, key)).toMatchObject({ status: "active", proxyAllowed: false, pending: true });
  });

  it("serveDeckFromStock : transfert puis prise, rangés d'un bloc", async () => {
    const { runtime, binder, key } = await withBinder();
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));
    const entries = await runtime.actions.serveDeckFromStock(key, {
      transfers: [{ source: binder.key, cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 2 }],
      takes: [line(1, 2, 1)],
    });
    expect(types(entries)).toEqual(["stock.transfer", "deck_card.upsert"]);
    expect(seen).toEqual(["enqueued"]);
  });

  it("la projection suit chaque opération : ligne servie, stock transféré, disponibilités", async () => {
    const { runtime, binder, key } = await withBinder();
    const before = await readProjection(runtime.db);
    expect(availableStock(before, line(1, 0, 0), undefined, binder.key)).toBe(2);
    expect(availableStock(before, line(1, 0, 0), key)).toBe(0);

    await runtime.actions.serveDeckFromStock(key, {
      transfers: [{ source: binder.key, cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantity: 2 }],
      takes: [line(1, 2, 1)],
    });
    const after = await readProjection(runtime.db);
    const owned = (inventory: string) =>
      after.stock.find((entry) => entry.cardId === 1 && entry.inventoryKey === inventory)?.quantityOwned ?? 0;
    expect(owned(binder.key)).toBe(0);
    expect(owned(after.unsortedKey)).toBe(2);
    expect(after.deckCards.get(key)?.find((row) => row.cardId === 1)).toMatchObject({
      quantity: 2,
      proxyQuantity: 1,
    });
    // Deux possédés dans « Non rangé », un déjà pris par le deck : un libre.
    expect(availableStock(after, line(1, 0, 0), undefined, after.unsortedKey)).toBe(1);
    expect(availableStock(after, line(1, 0, 0), undefined, binder.key)).toBe(0);
  });

  it("la ligne est d'abord en proxy puis convertie : l'état intermédiaire n'est jamais lu hors rejeu", async () => {
    const { server, runtime, state, key } = await withBinder();
    server.state.stock.set(`1|EN|${CARD_SET_ID}`, {
      card_id: 1,
      language_code: "EN",
      card_set_id: CARD_SET_ID,
      quantity_owned: 2,
      notes: null,
    });
    await runtime.actions.serveDeckFromStock(key, { takes: [line(1, 2, 0)], dropProxyAllowed: true });
    state.online = true;
    await runtime.engine.flush();
    const sent = sentOperations(server).slice(-2);
    expect(sent.map((op) => op.type)).toEqual(["deck_card.upsert", "deck.update"]);
  });

  it("refuse un deck archivé ou inconnu, sans rien mettre en file", async () => {
    const { runtime, key } = await withBinder();
    await runtime.actions.archiveDeck(key);
    const before = await runtime.outbox.counts();
    const input = { takes: [line(1, 2, 1)] };
    await expect(runtime.actions.serveDeckFromStock(key, input)).rejects.toBeInstanceOf(DeckNotRefreshableError);
    await expect(runtime.actions.serveDeckFromStock("id:999", input)).rejects.toBeInstanceOf(
      DeckNotRefreshableError,
    );
    expect(await runtime.outbox.counts()).toEqual(before);
  });

  it("ne range rien quand il n'y a rien à écrire", async () => {
    const { runtime, key } = await withBinder();
    const before = await runtime.outbox.counts();
    expect(await runtime.actions.serveDeckFromStock(key, {})).toEqual([]);
    expect(await runtime.outbox.counts()).toEqual(before);
  });
});

// --- P11 (2026-12-10) : le proxy d'abord pour tout ajout pris au stock ---------

describe("stockTakeWrites (P11)", () => {
  const before = (quantity: number, proxyQuantity: number) => ({ quantity, proxyQuantity });

  it("une ligne neuve prise au stock : la ligne en proxy, puis la prise", () => {
    expect(stockTakeWrites(undefined, line(1, 3, 0), true)).toEqual([line(1, 3, 3), { ...line(1, 3, 0), acquiredQuantity: undefined }]);
  });

  it("une hausse garde les réels d'avant et ne met en proxy que ce qui est pris", () => {
    const steps = stockTakeWrites(before(2, 1), line(1, 4, 1), true);
    expect(steps?.map(({ quantity, proxyQuantity }) => [quantity, proxyQuantity])).toEqual([
      [4, 3],
      [4, 1],
    ]);
  });

  it("des proxies deviennent réels sans changer le compte : la prise seule", () => {
    expect(stockTakeWrites(before(3, 3), line(1, 3, 2), true)).toEqual([{ ...line(1, 3, 2), acquiredQuantity: undefined }]);
  });

  it("les exemplaires acquis restent sur la première écriture, la prise n'en porte pas", () => {
    const steps = stockTakeWrites(undefined, { ...line(1, 3, 0), acquiredQuantity: 2 }, true);
    expect(steps).toEqual([
      { ...line(1, 3, 1), acquiredQuantity: 2 },
      { ...line(1, 3, 0), acquiredQuantity: undefined },
    ]);
  });

  it("rien n'est pris au stock : null, l'écriture part seule", () => {
    expect(stockTakeWrites(before(2, 0), line(1, 1, 0), true)).toBeNull(); // baisse
    expect(stockTakeWrites(before(2, 0), line(1, 3, 1), true)).toBeNull(); // un proxy de plus
    expect(stockTakeWrites(undefined, { ...line(1, 2, 0), acquiredQuantity: 2 }, true)).toBeNull(); // tout acquis
  });

  it("un deck sans proxy : null, l'écriture part seule comme avant", () => {
    expect(stockTakeWrites(undefined, line(1, 3, 0), false)).toBeNull();
  });
});

describe("actions.saveDeckCard : le proxy d'abord (P11)", () => {
  it("range la ligne en proxy puis la prise en une transaction, et rend la prise", async () => {
    const { runtime } = await boot();
    const { key } = await runtime.actions.createDeck({ name: "Servi", proxyAllowed: true });
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const entry = await runtime.actions.saveDeckCard(key, line(1, 3, 0));

    expect(seen).toEqual(["enqueued"]);
    const queued = (await runtime.outbox.list()).slice(1).map((item) => item.operation) as Array<Sent>;
    expect(types(queued)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    expect(queued[0].data).toMatchObject({ quantity: 3, proxy_quantity: 3 });
    expect(queued[1].data).toMatchObject({ quantity: 3, proxy_quantity: 0 });
    expect((entry.operation as Wire).data).toMatchObject({ quantity: 3, proxy_quantity: 0 });
    expect(await readDeckCards(runtime.db, key)).toMatchObject([{ cardId: 1, quantity: 3, proxyQuantity: 0 }]);
  });

  it("une prise refusée au rejeu laisse la ligne en proxy", async () => {
    const { server, runtime, state } = await boot();
    const { key } = await runtime.actions.createDeck({ name: "Servi", proxyAllowed: true });
    // Aucun exemplaire possédé sur le serveur : un autre appareil les a pris.
    await runtime.actions.saveDeckCard(key, line(1, 3, 0));
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 3, applied: 2, rejected: 1 });
    expect(server.state.deckCards).toMatchObject([{ card_id: 1, quantity: 3, proxy_quantity: 3 }]);
  });

  it("un deck sans proxy écrit la ligne en une fois, refusée en entier au rejeu (limite connue)", async () => {
    const { server, runtime, state } = await boot();
    const { key } = await runtime.actions.createDeck({ name: "Strict", proxyAllowed: false });
    await runtime.actions.saveDeckCard(key, line(1, 3, 0));
    expect(types(await runtime.outbox.list())).toEqual(["deck.create", "deck_card.upsert"]);
    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ sent: 2, applied: 1, rejected: 1 });
    expect(server.state.deckCards).toEqual([]);
  });
});
