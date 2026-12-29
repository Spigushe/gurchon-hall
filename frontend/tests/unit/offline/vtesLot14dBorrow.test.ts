import { afterEach, describe, expect, it } from "vitest";
import { LoanRefusedError } from "../../../src/offline/vtes/loanChecks";
import { borrowedSources, splitIntoDeck, unservedLines, writeLineOf } from "../../../src/offline/vtes/loanDeck";
import type { BorrowIntent, DeckCardInput } from "../../../src/offline/vtes/operations";
import type { LocalLoan, LocalLoanLine } from "../../../src/offline/vtes/overlay";
import { readDeck, readDeckCards, readLoans } from "../../../src/offline/vtes/reads";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

/**
 * D24 (v2.5.1, #100) : une carte empruntée sans deck entre dans un deck en un
 * geste. Écritures (C39, C40, C42), contrôles avant la file (C41) et rejeu (C44).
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

interface Seed {
  proxyAllowed?: boolean;
  /** Lignes du deck 1 : carte, quantité, proxies. */
  cards?: Array<[number, number, number]>;
  /** Prêts : identifiant, sens, jour, lignes (carte, quantité). */
  loans?: Array<{ id: number; lentOn?: string; direction?: "in" | "out"; lines: Array<[number, number]> }>;
}

function seed(server: FakeServer, { proxyAllowed = true, cards = [], loans = [{ id: 4, lines: [[1, 1]] }] }: Seed) {
  server.state.decks.push({ id: 1, name: "Grinder", discriminator: "0002", client_ref: null, proxy_allowed: proxyAllowed, archived_at: null });
  for (const [cardId, quantity, proxies] of cards) {
    server.state.deckCards.push({ deck_id: 1, card_id: cardId, language_code: "FR", card_set_id: CARD_SET_ID, quantity, proxy_quantity: proxies });
  }
  server.state.players.push({ id: 2, name: "Marc", is_me: false });
  for (const loan of loans) {
    server.state.loans.push({
      id: loan.id,
      direction: loan.direction ?? "in",
      player_id: 2,
      lent_on: loan.lentOn ?? "2026-12-10",
      due_on: null,
      notes: null,
      lines: loan.lines.map(([cardId, quantity]) => ({
        card_id: cardId,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity,
        inventory_id: loan.direction === "out" ? 1 : null,
        deck_id: null,
        returned_quantity: 0,
        returns: [],
        card: { id: cardId, vekn_id: cardId, name: "Carte", category: "library" },
      })),
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-10T10:00:00Z",
    });
  }
}

async function boot(options: Seed = {}, maxBatchSize?: number) {
  const server = createFakeServer();
  seed(server, options);
  const state = { online: true };
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("borrow"),
    autoRefresh: false,
    engine: { isOnline: () => state.online, lockName: null, timers: clock.timers, backoff: { jitter: 0 }, maxBatchSize },
  });
  runtimes.push(runtime);
  await runtime.refresh();
  state.online = false;
  return { server, runtime, state };
}

type Booted = Awaited<ReturnType<typeof boot>>;

const flush = async ({ runtime, state }: Booted) => {
  state.online = true;
  return runtime.engine.flush();
};

const own = (server: FakeServer, cardId: number, quantity: number) =>
  server.state.stock.set(`${cardId}|FR|${CARD_SET_ID}`, {
    card_id: cardId,
    language_code: "FR",
    card_set_id: CARD_SET_ID,
    quantity_owned: quantity,
    notes: null,
  });

const card = (cardId: number, quantity: number, proxyQuantity: number): DeckCardInput => ({
  cardId,
  languageCode: "FR",
  cardSetId: CARD_SET_ID,
  quantity,
  proxyQuantity,
});

const borrow = (loan: number, quantity = 1, cardId = 1): BorrowIntent => ({
  loan: `id:${loan}`,
  cardId,
  languageCode: "FR",
  cardSetId: CARD_SET_ID,
  quantity,
});

type Sent = { type: string; data?: Record<string, unknown> };
const queued = async (runtime: VtesOfflineRuntime) =>
  (await runtime.outbox.list()).map((entry) => entry.operation as unknown as Sent);
const queuedTypes = async (runtime: VtesOfflineRuntime) => (await queued(runtime)).map((operation) => operation.type);

const loanLinesSent = (operation: Sent) => operation.data!.lines as Array<Record<string, unknown>>;
const serverLine = (server: FakeServer, cardId = 1) => server.state.deckCards.find((line) => line.card_id === cardId);
const serverLoanLines = (server: FakeServer, id = 4) =>
  (server.state.loans.find((loan) => loan.id === id)!.lines as Array<Record<string, unknown>>).map((line) => [
    line.card_id,
    line.quantity,
    line.deck_id,
  ]);

describe("lectures des cartes empruntées sans deck", () => {
  const line = (cardId: number, quantity: number, extra: Partial<LocalLoanLine> = {}) =>
    ({ cardId, languageCode: "FR", cardSetId: CARD_SET_ID, quantity, outstanding: quantity, deckKey: null, inventoryKey: null, returns: [], ...extra }) as LocalLoanLine;
  const loan = (id: number | null, lentOn: string, lines: LocalLoanLine[], extra: Partial<LocalLoan> = {}) =>
    ({ key: id === null ? "ref:x" : `id:${id}`, id, direction: "in", running: true, playerKey: "id:2", lentOn, lines, ...extra }) as LocalLoan;

  it("par emprunt et impression, le plus ancien d'abord, sans les prêts ni les lignes servies", () => {
    const loans = [
      loan(null, "2026-12-01", [line(1, 1)]),
      loan(5, "2026-12-01", [line(1, 2), line(1, 3, { deckKey: "id:1" }), line(2, 1, { outstanding: 0 })]),
      loan(9, "2026-11-01", [line(1, 4, { outstanding: 3 })]),
      loan(3, "2026-10-01", [line(1, 1)], { direction: "out" }),
      loan(2, "2026-10-01", [line(1, 1)], { running: false }),
    ];
    expect(borrowedSources(loans).map((source) => [source.loan, source.cardId, source.quantity])).toEqual([
      ["id:9", 1, 3],
      ["id:5", 1, 2],
      ["ref:x", 1, 1],
    ]);
    expect(unservedLines(loans, 1).map(({ loan: found, index }) => [found.key, index])).toEqual([
      ["ref:x", 0],
      ["id:5", 0],
      ["id:9", 0],
    ]);
  });

  it("splitIntoDeck coupe la ligne, les retours restant, et s'ajoute à la ligne qui sert déjà le deck", () => {
    const origin = line(1, 3, { outstanding: 2, returns: [{ returnedOn: "2026-12-02", quantity: 1 }] });
    const served = line(1, 1, { deckKey: "id:1" });
    const base = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };
    const returns = [{ returnedOn: "2026-12-02", quantity: 1 }];
    expect(splitIntoDeck(loan(5, "2026-12-01", [origin, served]), 0, 2, "id:1")).toEqual([
      { ...base, quantity: 1, returns },
      { ...base, quantity: 3, deck: "id:1" },
    ]);
    expect(splitIntoDeck(loan(5, "2026-12-01", [line(1, 2)]), 0, 2, "id:1")).toEqual([
      { ...base, quantity: 2, deck: "id:1" },
    ]);
  });
});

describe("saveDeckCard avec des cartes empruntées (C39, C42)", () => {
  it("N42 : sans autorisation, l'ouvre devant la ligne en proxy et la referme après l'emprunt", async () => {
    const booted = await boot({ proxyAllowed: false });
    const { server, runtime } = booted;

    await runtime.actions.saveDeckCard("id:1", { ...card(1, 1, 1), borrows: [borrow(4)] });

    expect(await queuedTypes(runtime)).toEqual(["deck.update", "deck_card.upsert", "loan.update", "deck.update"]);
    expect((await queued(runtime))[3].data).toEqual({ proxy_allowed: false });
    expect(await readDeckCards(runtime.db, "id:1")).toMatchObject([{ quantity: 1, proxyQuantity: 0, borrowedQuantity: 1 }]);
    expect(await readDeck(runtime.db, "id:1")).toMatchObject({ proxyAllowed: false, borrowedCount: 1 });

    expect(await flush(booted)).toMatchObject({ applied: 4, rejected: 0 });
    expect(serverLine(server)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
    expect(serverLoanLines(server)).toEqual([[1, 1, 1]]);
    expect(server.state.decks[0].proxy_allowed).toBe(false);
  });

  it("N39 : un libre et une carte empruntée, ligne en proxy, prise puis emprunt", async () => {
    const booted = await boot();
    const { server, runtime } = booted;
    own(server, 1, 1);

    await runtime.actions.saveDeckCard("id:1", { ...card(1, 2, 1), borrows: [borrow(4)] });

    const sent = await queued(runtime);
    expect(sent.map((operation) => operation.type)).toEqual(["deck.update", "deck_card.upsert", "deck_card.upsert", "loan.update"]);
    expect(sent[1].data).toMatchObject({ quantity: 2, proxy_quantity: 2 });
    expect(sent[2].data).toMatchObject({ quantity: 2, proxy_quantity: 1 });
    expect(await flush(booted)).toMatchObject({ applied: 4, rejected: 0 });
    expect(serverLine(server)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  });

  it("un proxy déjà là remplacé : le loan.update seul, et le deck se referme s'il n'autorisait rien", async () => {
    const booted = await boot({ cards: [[1, 2, 2]], loans: [{ id: 4, lines: [[1, 3]] }] });
    const { server, runtime } = booted;

    await runtime.actions.saveDeckCard("id:1", { ...card(1, 2, 2), borrows: [borrow(4)] });

    expect(await queuedTypes(runtime)).toEqual(["loan.update"]);
    // N38 : une part de l'emprunt entre, le reste sans deck.
    expect(loanLinesSent((await queued(runtime))[0])).toMatchObject([{ quantity: 2 }, { quantity: 1, deck: { deck_id: 1 } }]);
    expect(await flush(booted)).toMatchObject({ applied: 1 });
    expect(serverLine(server)).toMatchObject({ quantity: 2, proxy_quantity: 1 });
  });
});

describe("importDeck, refreshDeck et serveDeckFromStock avec des cartes empruntées", () => {
  it("N40 et N41 : un seul loan.update réunit les cartes de l'emprunt, le deck désigné par sa référence", async () => {
    const booted = await boot({ loans: [{ id: 4, lines: [[1, 1], [2, 1]] }] });
    const { server, runtime } = booted;

    const { key, entries } = await runtime.actions.importDeck({
      deck: { name: "Importé", proxyAllowed: true },
      lines: [card(1, 1, 1), card(2, 1, 1)],
      borrows: [borrow(4), borrow(4, 1, 2)],
    });

    expect(entries.map((entry) => entry.type)).toEqual(["deck.create", "deck_card.upsert", "deck_card.upsert", "loan.update"]);
    expect(loanLinesSent(entries[3].operation as unknown as Sent)).toHaveLength(2);
    expect(await readDeck(runtime.db, key)).toMatchObject({ borrowedCount: 2 });
    expect(await flush(booted)).toMatchObject({ applied: 4, rejected: 0 });
    expect(server.state.deckCards.map((line) => line.proxy_quantity)).toEqual([0, 0]);
  });

  it("deux emprunts sur la même ligne : un loan.update chacun, contrôlés l'un après l'autre", async () => {
    const booted = await boot({
      cards: [[1, 2, 2]],
      loans: [{ id: 4, lines: [[1, 2]] }, { id: 5, lines: [[1, 2]] }],
    });
    const { runtime } = booted;

    await expect(
      runtime.actions.serveDeckFromStock("id:1", { borrows: [borrow(4, 2), borrow(5, 1)] }),
    ).rejects.toThrow(LoanRefusedError);
    expect(await queuedTypes(runtime)).toEqual([]);

    await runtime.actions.serveDeckFromStock("id:1", { borrows: [borrow(4), borrow(5)] });
    expect(await queuedTypes(runtime)).toEqual(["loan.update", "loan.update"]);
    expect(await flush(booted)).toMatchObject({ applied: 2 });
    expect(serverLine(booted.server)).toMatchObject({ quantity: 2, proxy_quantity: 0 });
  });

  it("refreshDeck : une carte que la mise à jour fait sortir du deck n'est pas reprise par ce geste", async () => {
    const booted = await boot({ cards: [[1, 1, 1]] });
    const { runtime } = booted;
    await runtime.actions.serveDeckFromStock("id:1", { borrows: [borrow(4)] });

    await expect(
      runtime.actions.refreshDeck("id:1", {
        removed: [card(1, 1, 0)],
        saved: [card(1, 1, 1)],
        borrows: [borrow(4)],
      }),
    ).rejects.toThrow("sans deck");
    expect(await queuedTypes(runtime)).toEqual(["loan.update"]);
  });

  it("un emprunt saisi hors ligne, plus haut dans la file, se sert aussitôt", async () => {
    const booted = await boot({ loans: [], cards: [[1, 1, 1]] });
    const { server, runtime } = booted;
    const { key } = await runtime.actions.createLoan({
      direction: "in",
      player: "id:2",
      lentOn: "2026-12-20",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1 }],
    });
    const [source] = borrowedSources(await readLoans(runtime.db));

    await runtime.actions.serveDeckFromStock("id:1", { borrows: [source] });

    expect(source.loan).toBe(key);
    expect(await flush(booted)).toMatchObject({ applied: 2 });
    expect(serverLine(server)).toMatchObject({ proxy_quantity: 0 });
  });
});

describe("refus avant la file : tout le geste est refusé (C41)", () => {
  const cases: Array<[string, Seed, BorrowIntent, string]> = [
    ["un emprunt inconnu", {}, borrow(99), "n'est pas sur cet appareil"],
    ["un prêt sortant", { loans: [{ id: 4, direction: "out", lines: [[1, 1]] }] }, borrow(4), "n'est pas sur cet appareil"],
    ["plus que ce qui est sans deck", {}, borrow(4, 2), "sans deck"],
    ["un nombre nul", {}, borrow(4, 0), "1 ou plus"],
  ];

  it.each(cases)("%s", async (_, options, intent, message) => {
    const { runtime } = await boot(options);
    await expect(
      runtime.actions.saveDeckCard("id:1", { ...card(1, 1, 1), borrows: [intent] }),
    ).rejects.toThrow(message);
    expect(await queuedTypes(runtime)).toEqual([]);
  });

  it("sans proxy de l'impression, un deck archivé ou absent : rien n'est rangé", async () => {
    const { runtime } = await boot();
    const save = (deck: "id:1" | "id:7", proxies: number) =>
      runtime.actions.saveDeckCard(deck, { ...card(1, 1, proxies), borrows: [borrow(4)] });

    await expect(save("id:1", 0)).rejects.toThrow("0 proxy(s)");
    await expect(save("id:7", 1)).rejects.toThrow("pas sur cet appareil");
    await runtime.actions.archiveDeck("id:1");
    await expect(save("id:1", 1)).rejects.toThrow("archivé");
    expect(await queuedTypes(runtime)).toEqual(["deck.update"]);
  });
});

describe("rejeu (C44)", () => {
  const gesture = (booted: Booted) =>
    booted.runtime.actions.saveDeckCard("id:1", { ...card(1, 1, 1), borrows: [borrow(4)] });

  it("N43 : un lot coupé avant l'emprunt donne le même résultat, et une réponse perdue se rejoue", async () => {
    const booted = await boot({ proxyAllowed: false }, 2);
    await gesture(booted);
    booted.server.next.loseResponse = true;

    await flush(booted);
    await booted.runtime.engine.flush();

    expect(await booted.runtime.outbox.counts()).toMatchObject({ pending: 0, rejected: 0 });
    expect(serverLine(booted.server)).toMatchObject({ quantity: 1, proxy_quantity: 0 });
    expect(serverLoanLines(booted.server)).toEqual([[1, 1, 1]]);
    expect(booted.server.state.decks[0].proxy_allowed).toBe(false);
  });

  it("R23 : emprunt supprimé ailleurs, la ligne reste en proxy, et la fermeture est refusée", async () => {
    const booted = await boot({ proxyAllowed: false });
    await gesture(booted);
    booted.server.state.loans.length = 0;

    expect(await flush(booted)).toMatchObject({ applied: 2, rejected: 2 });
    expect(serverLine(booted.server)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
    expect(booted.server.state.decks[0].proxy_allowed).toBe(true);
    expect((await booted.runtime.outbox.list("rejected")).map((entry) => entry.rejection?.code)).toEqual(["not_found", "conflict"]);
  });

  it("R22 : sans les proxies, l'emprunt est refusé et reste sans deck", async () => {
    const booted = await boot({ cards: [[1, 1, 1]] });
    await booted.runtime.actions.serveDeckFromStock("id:1", { borrows: [borrow(4)] });
    booted.server.state.deckCards[0].proxy_quantity = 0;

    expect(await flush(booted)).toMatchObject({ rejected: 1 });
    expect(serverLoanLines(booted.server)).toEqual([[1, 1, null]]);
  });

  /** Le bureau, en ligne, rend l'emprunt entier avant le rejeu du téléphone. */
  const returnElsewhere = async (server: FakeServer, id = 4, cardId = 1, quantity = 1) => {
    await server.client.POST("/sync", {
      body: {
        operations: [
          {
            type: "loan.return",
            operation_id: crypto.randomUUID(),
            recorded_at: "2026-12-28T10:00:00Z",
            loan: { loan_id: id },
            data: {
              returned_on: "2026-12-28",
              lines: [{ card_id: cardId, language_code: "FR", card_set_id: CARD_SET_ID, quantity }],
            },
          },
        ],
      },
    });
  };

  it("R29 (T10, D37) : un retour saisi ailleurs avant le rejeu refuse l'emprunt, sans rien perdre", async () => {
    const booted = await boot({ proxyAllowed: false });
    const { server, runtime } = booted;
    await gesture(booted);
    expect((await queued(runtime))[2].data!.base_lines).toEqual([
      { card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 1 },
    ]);
    await returnElsewhere(server);

    expect(await flush(booted)).toMatchObject({ applied: 2, rejected: 2 });
    const rejected = await runtime.outbox.list("rejected");
    expect(rejected.map((entry) => [entry.type, entry.rejection?.code])).toEqual([
      ["loan.update", "conflict"],
      ["deck.update", "conflict"],
    ]);
    expect(serverLine(server)).toMatchObject({ quantity: 1, proxy_quantity: 1 });
    const [loan] = server.state.loans;
    expect(loan.lines).toMatchObject([{ quantity: 1, deck_id: null, returned_quantity: 1 }]);
    await runtime.refresh();
    expect(await readLoans(runtime.db)).toMatchObject([{ running: false, lines: [{ deckKey: null, returnedQuantity: 1 }] }]);
  });

  it("une file de la v2.5.0, sans base_lines, se rejoue telle quelle : dernière écriture gagnante", async () => {
    const booted = await boot();
    const { server, runtime } = booted;
    await runtime.outbox.enqueue({
      type: "loan.update",
      operation_id: crypto.randomUUID(),
      recorded_at: "2026-12-28T09:00:00Z",
      loan: { loan_id: 4 },
      data: { lines: [{ card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 1 }] },
    });
    await returnElsewhere(server);

    expect(await flush(booted)).toMatchObject({ applied: 1, rejected: 0 });
    expect(server.state.loans[0].lines).toMatchObject([{ returned_quantity: 0 }]);
  });

  it("R24 : la création du deck importé refusée, les lignes et l'emprunt le sont aussi", async () => {
    const booted = await boot();
    await booted.runtime.actions.importDeck({
      deck: { name: "Importé", proxyAllowed: true },
      lines: [card(1, 1, 1)],
      borrows: [borrow(4)],
    });
    booted.server.state.refusedTypes.add("deck.create");

    expect(await flush(booted)).toMatchObject({ applied: 0, rejected: 3 });
    expect((await booted.runtime.outbox.list("rejected")).map((entry) => entry.rejection?.code)).toEqual([
      "invalid",
      "unresolved_client_ref",
      "unresolved_client_ref",
    ]);
    expect(serverLoanLines(booted.server)).toEqual([[1, 1, null]]);
  });
});

describe("une ligne entièrement rendue garde son deck supprimé (N49)", () => {
  const RETURN = { returned_on: "2026-12-20", quantity: 1 };
  /** L'emprunt 4 : une ligne rendue sur le deck `deckId`, une autre sans deck. */
  async function withReturned(deckId: number, returned = 1) {
    const booted = await boot({ cards: [[1, 1, 1]], loans: [{ id: 4, lines: [[1, 1], [1, 1]] }] });
    const [first] = booted.server.state.loans[0].lines as Array<Record<string, unknown>>;
    Object.assign(first, { deck_id: deckId, returned_quantity: returned, returns: returned ? [RETURN] : [] });
    booted.state.online = true;
    await booted.runtime.refresh();
    booted.state.online = false;
    return booted;
  }

  const shape = async (runtime: VtesOfflineRuntime) => {
    const [loan] = await readLoans(runtime.db);
    return loan.lines.map((line) => [line.deckKey, line.quantity, line.returnedQuantity]);
  };
  const expected = [
    ["id:7", 1, 1],
    ["id:1", 1, 0],
  ];

  /** L'appli rouverte : une autre instance sur la même base IndexedDB. */
  const reopened = (booted: Booted) => {
    const runtime = createVtesOffline({
      client: booted.server.client,
      dbName: booted.runtime.db.name,
      autoRefresh: false,
      engine: { isOnline: () => false, lockName: null },
    });
    runtimes.push(runtime);
    return runtime;
  };

  it("le geste D24 passe, se relit après rechargement et se rejoue", async () => {
    const booted = await withReturned(7);
    const { server, runtime } = booted;

    await runtime.actions.saveDeckCard("id:1", { ...card(1, 1, 1), borrows: [borrow(4)] });

    expect(await shape(runtime)).toEqual(expected);
    expect(await shape(reopened(booted))).toEqual(expected);
    expect(await flush(booted)).toMatchObject({ applied: 1, rejected: 0 });
    expect(serverLoanLines(server)).toEqual([
      [1, 1, 7],
      [1, 1, 1],
    ]);
  });

  it("le deck supprimé plus haut dans la file : la modification des lignes se projette", async () => {
    const booted = await withReturned(1);
    const { runtime } = booted;
    await runtime.actions.deleteDeck("id:1");
    const [origin] = await readLoans(runtime.db);
    const base = origin.lines.map(writeLineOf);

    await runtime.actions.updateLoan(origin.key, { lines: [base[0], { ...base[1], quantity: 3 }], baseLines: base });

    const after = [
      ["id:1", 1, 1],
      [null, 3, 0],
    ];
    expect(await shape(runtime)).toEqual(after);
    expect(await shape(reopened(booted))).toEqual(after);
  });

  it("une ligne en cours dont le deck manque reste refusée", async () => {
    const { runtime } = await withReturned(7, 0);
    const [origin] = await readLoans(runtime.db);
    const [held, loose] = origin.lines.map(writeLineOf);

    await expect(
      runtime.actions.updateLoan(origin.key, { lines: [held, { ...loose, quantity: 2 }] }),
    ).rejects.toThrow("Ce deck n'est pas sur cet appareil");
    expect(await queuedTypes(runtime)).toEqual([]);
  });
});

describe("prêt sortant : une ligne entièrement rendue garde son deck supprimé", () => {
  const impression = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };
  const DAY = "2026-12-20";

  /** Le prêt 4, tiré du deck 7 qui n'est plus : `returned` exemplaire(s) rendu(s) sur 2. */
  async function lent(returned: number) {
    const booted = await boot({ loans: [{ id: 4, direction: "out", lines: [[1, 2]] }] });
    Object.assign((booted.server.state.loans[0].lines as Array<Record<string, unknown>>)[0], {
      inventory_id: null,
      deck_id: 7,
      returned_quantity: returned,
      returns: returned ? [{ returned_on: DAY, quantity: returned }] : [],
    });
    booted.state.online = true;
    await booted.runtime.refresh();
    booted.state.online = false;
    const [origin] = await readLoans(booted.runtime.db);
    return { ...booted, origin, base: origin.lines.map(writeLineOf) };
  }

  const shape = async (runtime: VtesOfflineRuntime) =>
    (await readLoans(runtime.db)).map((loan) =>
      loan.lines.map((line) => [line.deckKey, line.quantity, line.returns.map((item) => item.returnedOn)]),
    );

  it("la date d'un retour se corrige, se relit après rechargement et se rejoue", async () => {
    const booted = await lent(2);
    const { server, runtime, origin, base } = booted;

    await runtime.actions.updateLoan(origin.key, {
      lines: [{ ...base[0], returns: [{ returnedOn: "2026-12-21", quantity: 2 }] }],
      baseLines: base,
    });

    const expected = [[["id:7", 2, ["2026-12-21"]]]];
    expect(await shape(runtime)).toEqual(expected);
    const reopened = createVtesOffline({
      client: server.client,
      dbName: runtime.db.name,
      autoRefresh: false,
      engine: { isOnline: () => false, lockName: null },
    });
    runtimes.push(reopened);
    expect(await shape(reopened)).toEqual(expected);
    expect(await flush(booted)).toMatchObject({ applied: 1, rejected: 0 });
    expect(server.state.loans[0].lines).toMatchObject([{ deck_id: 7, returns: [{ returned_on: "2026-12-21" }] }]);
  });

  it("un prêt créé avec sa ligne rendue garde le deck supprimé plus haut dans la file", async () => {
    const booted = await boot({ loans: [] });
    const { runtime } = booted;
    await runtime.actions.deleteDeck("id:1");

    await runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-10",
      lines: [{ ...impression, quantity: 1, deck: "id:1", returns: [{ returnedOn: DAY, quantity: 1 }] }],
    });

    expect(await shape(runtime)).toEqual([[["id:1", 1, [DAY]]]]);
  });

  it.each([
    ["restée dehors", 0, 2, []],
    ["rouverte par un retour réduit", 2, 2, [{ returnedOn: DAY, quantity: 1 }]],
  ])("une ligne %s sur un deck supprimé reste refusée avant la file", async (_, returned, quantity, returns) => {
    const { runtime, origin, base } = await lent(returned);

    await expect(
      runtime.actions.updateLoan(origin.key, { lines: [{ ...base[0], quantity, returns }], baseLines: base }),
    ).rejects.toThrow("Ce deck n'est pas sur cet appareil : il ne peut pas prêter de cartes.");
    expect(await queuedTypes(runtime)).toEqual([]);
  });
});
