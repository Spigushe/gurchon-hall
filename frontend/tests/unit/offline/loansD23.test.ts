import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { readDeck, readDeckCards, readLoan } from "../../../src/offline/vtes/reads";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

/**
 * Lot 14b, D23 (C30 à C36) : une carte empruntée qui quitte une ligne de deck y laisse un
 * proxy. Le client range l'autorisation de proxy devant la ligne, dans la même transaction
 * de la file ; la projection hors ligne fait sortir la carte empruntée (C23) ; le retrait
 * explicite de la ligne ne rend rien (Q7). Le serveur n'a rien changé (C36) : ces tests
 * fixent ce que la couche hors ligne fait déjà.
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

/**
 * Un deck de 2 exemplaires d'une carte, tous empruntés (emprunt de 4 sur le serveur), sans
 * autorisation de proxy (D21) ; la ligne à `quantity` exemplaires.
 */
async function boot(line: { quantity: number; borrowed: number; proxy?: number; stock?: number }, proxyAllowed = false) {
  const server = createFakeServer();
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("d23"),
    autoRefresh: false,
    engine: { isOnline: () => true, lockName: null, timers: clock.timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  server.state.decks.push({ id: 1, name: "Grinder", discriminator: "0002", client_ref: null, proxy_allowed: proxyAllowed, archived_at: null });
  server.state.deckCards.push({
    deck_id: 1,
    card_id: 1,
    language_code: "FR",
    card_set_id: CARD_SET_ID,
    quantity: line.quantity,
    proxy_quantity: line.proxy ?? 0,
  });
  // Les exemplaires réels qui ne sont pas empruntés sont possédés.
  // `stock` : le serveur factice ne retranche pas les empruntées du stock qu'il demande à une ligne ;
  // les tests de rejeu lui donnent de quoi couvrir les réels écrits, le vrai serveur est jugé côté back (N28 à N36).
  const owned = line.stock ?? line.quantity - (line.proxy ?? 0) - line.borrowed;
  if (owned > 0) {
    server.state.stock.set(`1|FR|${CARD_SET_ID}`, { card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity_owned: owned, notes: null });
  }
  server.state.players.push({ id: 2, name: "Marc", is_me: false });
  server.state.loans.push({
    id: 4,
    direction: "in",
    player_id: 2,
    lent_on: "2026-12-10",
    due_on: null,
    notes: null,
    lines: [
      {
        card_id: 1,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity: line.borrowed,
        inventory_id: null,
        deck_id: 1,
        returned_quantity: 0,
        returns: [],
        card: { id: 1, vekn_id: 100001, name: "Élan vital", category: "library" },
      },
    ],
    created_at: "2026-12-10T10:00:00Z",
    updated_at: "2026-12-10T10:00:00Z",
  });
  await runtime.refresh();
  return { server, runtime };
}

const write = (quantity: number, proxyQuantity?: number) => ({
  cardId: 1,
  languageCode: "FR",
  cardSetId: CARD_SET_ID,
  quantity,
  ...(proxyQuantity === undefined ? {} : { proxyQuantity }),
});

const types = async (runtime: VtesOfflineRuntime) => (await runtime.outbox.list()).map((entry) => entry.operation.type);

/** Les lignes de l'emprunt 4 : [deck, rangement, courant]. */
async function loanLines(runtime: VtesOfflineRuntime) {
  const loan = (await readLoan(runtime.db, "id:4"))!;
  return loan.lines.map((item) => [item.deckKey, item.inventoryKey, item.outstanding]);
}

describe("N28 : « − » sur (2, 0) toute empruntée, sans autorisation", () => {
  it("range deck.update puis deck_card.upsert, et la projection garde la ligne (2, 1)", async () => {
    const { server, runtime } = await boot({ quantity: 2, borrowed: 2 });
    expect((await readDeck(runtime.db, "id:1"))?.proxyAllowed).toBe(false);
    expect((await readDeckCards(runtime.db, "id:1"))[0]).toMatchObject({ quantity: 2, proxyQuantity: 0, borrowedQuantity: 2 });
    const before = server.state.requests.length;

    const entry = await runtime.actions.saveDeckCard("id:1", write(2, 1));
    expect(server.state.requests.length).toBe(before); // aucun appel réseau dans la saisie

    const queue = await runtime.outbox.list();
    expect(queue.map((item) => item.operation.type)).toEqual(["deck.update", "deck_card.upsert"]);
    expect(queue[0].operation).toMatchObject({ data: { proxy_allowed: true } });
    expect(queue[1].operation).toMatchObject({ data: { quantity: 2, proxy_quantity: 1 } });
    expect(entry.operationId).toBe(queue[1].operationId);

    expect((await readDeck(runtime.db, "id:1"))?.proxyAllowed).toBe(true);
    expect((await readDeckCards(runtime.db, "id:1"))[0]).toMatchObject({ quantity: 2, proxyQuantity: 1, borrowedQuantity: 1 });
    // La carte sortie passe sur une ligne du même emprunt sans deck : l'emprunt court toujours.
    expect(await loanLines(runtime)).toEqual([
      ["id:1", null, 1],
      [null, null, 1],
    ]);
    expect((await readLoan(runtime.db, "id:4"))?.outstanding).toBe(2);
  });

  it("l'autorisation passe devant même quand le miroir la dit donnée", async () => {
    const { runtime } = await boot({ quantity: 2, borrowed: 2 }, true);
    await runtime.actions.saveDeckCard("id:1", write(2, 1));
    expect(await types(runtime)).toEqual(["deck.update", "deck_card.upsert"]);
  });

  it("N29 : le « − » suivant, (2, 2), range encore l'autorisation puis la ligne", async () => {
    const { runtime } = await boot({ quantity: 2, borrowed: 2 });
    await runtime.actions.saveDeckCard("id:1", write(2, 1));
    await runtime.actions.saveDeckCard("id:1", write(2, 2));
    expect(await types(runtime)).toEqual(["deck.update", "deck_card.upsert", "deck.update", "deck_card.upsert"]);
    const swapped = (await readDeckCards(runtime.db, "id:1"))[0];
    expect(swapped).toMatchObject({ quantity: 2, proxyQuantity: 2 });
    expect(swapped.borrowedQuantity ?? 0).toBe(0);
    expect(await loanLines(runtime)).toEqual([[null, null, 2]]);
  });
});

describe("N35 : « − » à 1 sur (1, 0) empruntée (Q6)", () => {
  it("échange d'abord, puis le « − » suivant retire la ligne sans toucher aucun prêt", async () => {
    const { runtime } = await boot({ quantity: 1, borrowed: 1 });
    await runtime.actions.saveDeckCard("id:1", write(1, 1));
    expect(await types(runtime)).toEqual(["deck.update", "deck_card.upsert"]);
    const swapped = (await readDeckCards(runtime.db, "id:1"))[0];
    expect(swapped).toMatchObject({ quantity: 1, proxyQuantity: 1 });
    expect(swapped.borrowedQuantity ?? 0).toBe(0);
    expect(await loanLines(runtime)).toEqual([[null, null, 1]]);
    const loanBefore = await readLoan(runtime.db, "id:4");

    await runtime.actions.removeDeckCard("id:1", 1, "FR", CARD_SET_ID);
    expect(await types(runtime)).toEqual(["deck.update", "deck_card.upsert", "deck_card.delete"]);
    expect(await readDeckCards(runtime.db, "id:1")).toEqual([]);
    expect(await readLoan(runtime.db, "id:4")).toEqual(loanBefore);
    expect(await loanLines(runtime)).toEqual([[null, null, 1]]);
  });
});

describe("N36 et Q7 : retrait explicite d'une ligne qui tient des empruntées", () => {
  it("l'emprunt passe sans deck, aucune autorisation n'est rendue, aucun proxy n'entre", async () => {
    const { runtime } = await boot({ quantity: 2, borrowed: 2 });
    await runtime.actions.removeDeckCard("id:1", 1, "FR", CARD_SET_ID);
    expect(await types(runtime)).toEqual(["deck_card.delete"]);
    expect(await readDeckCards(runtime.db, "id:1")).toEqual([]);
    expect((await readDeck(runtime.db, "id:1"))?.proxyAllowed).toBe(false);
    expect(await loanLines(runtime)).toEqual([[null, null, 2]]);
    expect((await readLoan(runtime.db, "id:4"))?.outstanding).toBe(2);
  });
});

describe("le rejeu vers /sync", () => {
  const syncBodies = (server: FakeServer) =>
    server.state.requests.filter((request) => request.path === "/sync").map((request) => request.body as { operations: Array<{ type: string; operation_id: string }> });

  it("N28 : l'autorisation et la ligne sont appliquées, la ligne du serveur est (2, 1) autorisée", async () => {
    const { server, runtime } = await boot({ quantity: 2, borrowed: 2, stock: 2 });
    await runtime.actions.saveDeckCard("id:1", write(2, 1));
    const sum = await runtime.engine.flush();
    expect(sum).toMatchObject({ result: "drained", sent: 2, applied: 2, rejected: 0 });
    expect(syncBodies(server)).toHaveLength(1); // une seule requête, les deux opérations ensemble
    expect(syncBodies(server)[0].operations.map((op) => op.type)).toEqual(["deck.update", "deck_card.upsert"]);
    expect(server.state.decks[0].proxy_allowed).toBe(true);
    expect(server.state.deckCards[0]).toMatchObject({ quantity: 2, proxy_quantity: 1 });
    expect(await runtime.outbox.counts()).toMatchObject({ pending: 0, rejected: 0 });
  });

  it("le second rejeu des mêmes opérations rend replayed, sans second effet", async () => {
    const { server, runtime } = await boot({ quantity: 2, borrowed: 2, stock: 2 });
    await runtime.actions.saveDeckCard("id:1", write(2, 1));
    await runtime.engine.flush();
    const [body] = syncBodies(server);
    const again = await server.client.POST("/sync", { body: body as never });
    expect(again.data).toMatchObject({ applied: 0, replayed: 2, rejected: 0 });
    expect(server.state.decks[0].proxy_allowed).toBe(true);
    expect(server.state.deckCards).toHaveLength(1);
    expect(server.state.deckCards[0]).toMatchObject({ quantity: 2, proxy_quantity: 1 });
  });

  it("N35 : l'échange à 1, puis le retrait de la ligne, passent sans refus", async () => {
    const { server, runtime } = await boot({ quantity: 1, borrowed: 1, stock: 1 });
    await runtime.actions.saveDeckCard("id:1", write(1, 1));
    await runtime.actions.removeDeckCard("id:1", 1, "FR", CARD_SET_ID);
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 3, applied: 3, rejected: 0 });
    expect(server.state.deckCards).toEqual([]);
    expect(server.state.loans[0]).toMatchObject({ id: 4 });
  });

  it("N36 : le retrait explicite sur un deck sans autorisation se rejoue sans refus et sans l'autorisation", async () => {
    const { server, runtime } = await boot({ quantity: 2, borrowed: 2 });
    await runtime.actions.removeDeckCard("id:1", 1, "FR", CARD_SET_ID);
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 1, applied: 1, rejected: 0 });
    expect(server.state.decks[0].proxy_allowed).toBe(false);
    expect(server.state.deckCards).toEqual([]);
  });

  it("une file rangée avant D23 (ligne baissée, sans proxy ni autorisation) se rejoue avec l'effet de C23", async () => {
    const { server, runtime } = await boot({ quantity: 2, borrowed: 2, stock: 2 });
    // La forme d'avant D23 : le « − » écrivait (1, 0) seul. Elle n'ajoute aucun proxy : pas d'autorisation.
    await runtime.actions.saveDeckCard("id:1", write(1));
    expect(await types(runtime)).toEqual(["deck_card.upsert"]);
    // Avant le rejeu, la projection fait déjà sortir la carte empruntée, sans proxy à sa place (C23).
    expect((await readDeckCards(runtime.db, "id:1"))[0]).toMatchObject({ quantity: 1, proxyQuantity: 0, borrowedQuantity: 1 });
    expect(await loanLines(runtime)).toEqual([
      ["id:1", null, 1],
      [null, null, 1],
    ]);
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 1, applied: 1, rejected: 0 });
    expect(server.state.deckCards[0]).toMatchObject({ quantity: 1, proxy_quantity: 0 });
    expect(server.state.decks[0].proxy_allowed).toBe(false);
  });
});

describe("table commune borrowed_swap_cases.json (côté projection de l'écriture)", () => {
  interface Case {
    id: string;
    line: { quantity: number; proxy_quantity: number; borrowed: number };
    proxy_allowed: boolean;
    gesture: { kind: string };
    sent: { quantity: number; proxy_quantity: number } | null;
    permission_first: boolean;
    after: { borrowed_in_deck: number; proxy_allowed: boolean };
  }
  const table = JSON.parse(
    readFileSync(resolve(__dirname, "../../../../backend/tests/fixtures/borrowed_swap_cases.json"), "utf8"),
  ) as { cases: Case[] };
  // Le client range ce que `sent` dit : l'autorisation devant quand `permission_first`, la ligne,
  // et la projection garde `after` (les retraits explicites, `sent` nul, ont leurs tests plus haut).
  const written = table.cases.filter((item) => item.sent !== null);

  it.each(written.map((item) => [item.id, item] as const))("%s : le client range ce que `sent` dit", async (_id, item) => {
    const { runtime } = await boot(
      { quantity: item.line.quantity, borrowed: item.line.borrowed, proxy: item.line.proxy_quantity },
      item.proxy_allowed,
    );
    await runtime.actions.saveDeckCard("id:1", write(item.sent!.quantity, item.sent!.proxy_quantity));
    const queue = await types(runtime);
    expect(queue).toEqual(item.permission_first ? ["deck.update", "deck_card.upsert"] : ["deck_card.upsert"]);
    const projected = (await readDeckCards(runtime.db, "id:1"))[0];
    expect(projected).toMatchObject({ quantity: item.sent!.quantity, proxyQuantity: item.sent!.proxy_quantity });
    expect(projected.borrowedQuantity ?? 0).toBe(item.after.borrowed_in_deck);
    expect((await readDeck(runtime.db, "id:1"))?.proxyAllowed).toBe(item.after.proxy_allowed);
  });
});
