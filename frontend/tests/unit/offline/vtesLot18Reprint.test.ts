import { afterEach, describe, expect, it } from "vitest";
import { foldText } from "../../../src/offline/core/foldText";
import { describeOperation, type DescribeContext } from "../../../src/features/sync/describeOperation";
import { pendingOperationsOnDeck } from "../../../src/features/share/shareModel";
import { REFERENCE_FIELDS, referencesOf } from "../../../src/offline/vtes/references";
import type { CardRow, CardSetRow, DeckCardRow, DeckRow, LanguageRow, StockRow } from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { availableStock, project, type Snapshot } from "../../../src/offline/vtes/overlay";
import { readDeckCards, readProjection } from "../../../src/offline/vtes/reads";
import { checkReprint, DeckReprintError, readReprintChoices } from "../../../src/offline/vtes/reprint";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, inventoryRow, manualTimers, restoreNavigatorOnLine, UNSORTED_ROW } from "./helpers";

/**
 * Lot 18, C1 : `deck_card.reprint` côté client. Le constructeur, la projection
 * (l'opération se lit comme le serveur l'applique, d'un bloc, sans rien écrire
 * sur la collection), les libres qui suivent, les choix de l'écran, l'action du
 * runtime (une transaction, refus local sans rien ranger), le rejeu et le libellé.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `cccccccc-1800-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-12-13T10:00:00.000+01:00",
};

const SET_A = 9;
const SET_B = 11;
const CLASSEUR = inventoryRow(2, "Classeur Échanges");
const BOITE = inventoryRow(3, "Boîte");

const card = (id: number, cardSetIds = [SET_A, SET_B]): CardRow => ({
  id,
  veknId: 100000 + id,
  name: `Carte ${id}`,
  foldedName: foldText(`Carte ${id}`),
  category: "library",
  clanName: null,
  capacity: null,
  groupCode: null,
  advanced: false,
  imageUrl: null,
  cardSetIds,
  latestCardSetId: cardSetIds[0],
});

const stockRow = (inventoryId: number, language: string, cardSetId: number, quantityOwned: number): StockRow => ({
  inventoryId,
  cardId: 1,
  languageCode: language,
  cardSetId,
  quantityOwned,
  notes: null,
  cardName: "Carte 1",
  foldedName: "carte 1",
  category: "library",
});

const deckRow: DeckRow = {
  id: 4,
  name: "Banu",
  foldedName: "banu",
  discriminator: "0001",
  createdOn: null,
  status: "draft",
  archetype: null,
  notes: null,
  proxyAllowed: true,
  archivedAt: null,
};

const deckCardRow = (language: string, cardSetId: number, quantity: number, proxyQuantity: number): DeckCardRow => ({
  deckId: 4,
  cardId: 1,
  languageCode: language,
  cardSetId,
  quantity,
  proxyQuantity,
  cardName: "Carte 1",
});

const snapshot = (partial: Partial<Snapshot> = {}): Snapshot => ({
  stock: [],
  decks: [deckRow],
  deckCards: [],
  cards: [card(1)],
  refs: [],
  inventories: [UNSORTED_ROW, CLASSEUR, BOITE],
  ...partial,
});

const EN_A = { cardId: 1, languageCode: "EN", cardSetId: SET_A };
const reprint = (proxy: number, real: number, to = { languageCode: "FR", cardSetId: SET_A }) =>
  ops.deckCardReprint(clock, { deckId: 4 }, { from: EN_A, to, proxyQuantity: proxy, realQuantity: real });

/** Les lignes du deck 4 après la file, `EN|9: [quantité, proxies]`. */
const lines = (projection: ReturnType<typeof project>) =>
  Object.fromEntries(
    (projection.deckCards.get("id:4") ?? []).map((item) => [
      `${item.languageCode}|${item.cardSetId}`,
      [item.quantity, item.proxyQuantity],
    ]),
  );

describe("deckCardReprint : l'opération", () => {
  it("désigne la ligne d'origine à plat et porte la nouvelle impression et les deux parts, zéro compris", () => {
    const operation = ops.deckCardReprint(clock, { deckId: 4 }, { from: EN_A, to: { languageCode: "FR", cardSetId: SET_B }, proxyQuantity: 2 });
    expect(operation).toMatchObject({
      type: "deck_card.reprint",
      deck: { deck_id: 4 },
      card_id: 1,
      language_code: "EN",
      card_set_id: SET_A,
      data: { language_code: "FR", card_set_id: SET_B, proxy_quantity: 2, real_quantity: 0 },
    });
    expect(operation.operation_id).toMatch(/^cccccccc/);
  });

  it("désigne un deck créé hors ligne par sa référence client, et ne crée aucune référence", () => {
    const operation = ops.deckCardReprint(clock, "ref:abc", { from: EN_A, to: { languageCode: "FR", cardSetId: SET_A }, realQuantity: 1 });
    expect(operation.deck).toEqual({ client_ref: "abc" });
    expect(REFERENCE_FIELDS["deck_card.reprint"]).toEqual([{ path: "deck", kind: "deck" }]);
    expect(referencesOf(operation)).toEqual({ creates: null, uses: [{ kind: "deck", clientRef: "abc" }] });
  });
});

describe("projection de deck_card.reprint", () => {
  const base = snapshot({ deckCards: [deckCardRow("EN", SET_A, 3, 3)] });

  it("une partie des proxies : la ligne baisse, la nouvelle impression est créée", () => {
    expect(lines(project(base, [reprint(1, 0)]))).toEqual({ "EN|9": [2, 2], "FR|9": [1, 1] });
  });

  it("la totalité : la ligne d'origine disparaît", () => {
    expect(lines(project(base, [reprint(3, 0)]))).toEqual({ "FR|9": [3, 3] });
  });

  it("une ligne mixte : les proxies partent, les possédés restent", () => {
    const mixed = snapshot({ deckCards: [deckCardRow("EN", SET_A, 3, 1)], stock: [stockRow(1, "EN", SET_A, 2)] });
    expect(lines(project(mixed, [reprint(1, 0)]))).toEqual({ "EN|9": [2, 0], "FR|9": [1, 1] });
  });

  it("fusion avec une ligne existante, possédés et proxies gardés séparés", () => {
    const merged = snapshot({
      deckCards: [deckCardRow("EN", SET_A, 2, 2), deckCardRow("FR", SET_A, 1, 0)],
      stock: [stockRow(1, "FR", SET_A, 1)],
    });
    expect(lines(project(merged, [reprint(2, 0)]))).toEqual({ "FR|9": [3, 2] });
  });

  it("proxies et possédés ensemble, vers une autre extension", () => {
    const both = snapshot({ deckCards: [deckCardRow("EN", SET_A, 3, 1)], stock: [stockRow(1, "EN", SET_B, 2)] });
    const operation = reprint(1, 2, { languageCode: "EN", cardSetId: SET_B });
    expect(lines(project(both, [operation]))).toEqual({ "EN|11": [3, 1] });
  });

  it("une opération en file marque la ligne et le deck, une tranchée non", () => {
    const pending = project(base, [reprint(1, 0)]);
    expect(pending.deckCards.get("id:4")?.every((item) => item.pending)).toBe(true);
    expect(pending.decks[0].pending).toBe(true);
    const settled = project(base, [], [reprint(1, 0)]);
    expect(lines(settled)).toEqual({ "EN|9": [2, 2], "FR|9": [1, 1] });
    expect(settled.deckCards.get("id:4")?.some((item) => item.pending)).toBe(false);
  });

  it("ne touche à rien d'autre : la collection est la même, le nom de la carte suit", () => {
    const withStock = snapshot({ deckCards: [deckCardRow("EN", SET_A, 3, 3)], stock: [stockRow(1, "EN", SET_A, 2)] });
    const before = project(withStock, []);
    const after = project(withStock, [reprint(1, 0)]);
    expect(after.stock).toEqual(before.stock);
    expect(after.inventories.map((inventory) => inventory.copyCount)).toEqual(before.inventories.map((inventory) => inventory.copyCount));
    expect(after.deckCards.get("id:4")?.find((item) => item.languageCode === "FR")?.cardName).toBe("Carte 1");
  });

  it("une part que la ligne ne tient pas, la même impression, rien à déplacer, une ligne ou un deck inconnus : ignorés", () => {
    const states = [
      reprint(4, 0),
      reprint(0, 1),
      reprint(0, 0),
      reprint(1, 0, { languageCode: "EN", cardSetId: SET_A }),
      ops.deckCardReprint(clock, { deckId: 4 }, { from: { ...EN_A, cardSetId: SET_B }, to: { languageCode: "FR", cardSetId: SET_A }, proxyQuantity: 1 }),
      ops.deckCardReprint(clock, { deckId: 99 }, { from: EN_A, to: { languageCode: "FR", cardSetId: SET_A }, proxyQuantity: 1 }),
    ].map((operation) => lines(project(base, [operation])));
    for (const state of states) expect(state).toEqual({ "EN|9": [3, 3] });
  });

  it("un deck créé hors ligne plus haut dans la file se lit par sa référence", () => {
    const created = project(snapshot({ decks: [], deckCards: [] }), [
      ops.deckCreate(clock, "r1", { name: "Neuf", proxyAllowed: true }),
      ops.deckCardUpsert(clock, "ref:r1", { ...EN_A, quantity: 2, proxyQuantity: 2 }),
      ops.deckCardReprint(clock, "ref:r1", { from: EN_A, to: { languageCode: "FR", cardSetId: SET_A }, proxyQuantity: 1 }),
    ]);
    expect(created.deckCards.get("ref:r1")?.map((item) => [item.languageCode, item.quantity, item.proxyQuantity])).toEqual([
      ["EN", 1, 1],
      ["FR", 1, 1],
    ]);
  });

  it("une file v2.3, sans l'opération, se projette comme avant", () => {
    const queue = [ops.deckCardUpsert(clock, { deckId: 4 }, { ...EN_A, quantity: 5, proxyQuantity: 5 })];
    expect(lines(project(base, queue))).toEqual({ "EN|9": [5, 5] });
  });
});

describe("les libres suivent la projection (D2, D6)", () => {
  // 2 EN possédés en « Non rangé », tous joués par le deck ; 2 FR possédés, libres.
  const owned = snapshot({
    deckCards: [deckCardRow("EN", SET_A, 2, 0)],
    stock: [stockRow(1, "EN", SET_A, 2), stockRow(1, "FR", SET_A, 2)],
  });
  const free = (projection: ReturnType<typeof project>, language: string, inventory = "id:1" as const) =>
    availableStock(projection, { cardId: 1, languageCode: language, cardSetId: SET_A }, undefined, inventory);

  it("avant : l'ancienne impression n'a aucun libre, la nouvelle en a deux", () => {
    const before = project(owned, []);
    expect([free(before, "EN"), free(before, "FR")]).toEqual([0, 2]);
  });

  it("en file, une part libère les possédés de l'ancienne et prend ceux de la nouvelle", () => {
    const after = project(owned, [reprint(0, 1)]);
    expect([free(after, "EN"), free(after, "FR")]).toEqual([1, 1]);
    expect(lines(after)).toEqual({ "EN|9": [1, 0], "FR|9": [1, 0] });
  });

  it("en totalité, tranchée ou en file, c'est pareil", () => {
    for (const projection of [project(owned, [reprint(0, 2)]), project(owned, [], [reprint(0, 2)])]) {
      expect([free(projection, "EN"), free(projection, "FR")]).toEqual([2, 0]);
      expect(lines(projection)).toEqual({ "FR|9": [2, 0] });
    }
  });

  it("des proxies qui changent d'impression ne prennent aucun libre", () => {
    const proxies = snapshot({ deckCards: [deckCardRow("EN", SET_A, 2, 2)], stock: [stockRow(1, "FR", SET_A, 2)] });
    const after = project(proxies, [reprint(2, 0)]);
    expect(free(after, "FR")).toBe(2);
  });

  it("le stock d'un classeur, une fois transféré dans la file, est pris par la ligne", () => {
    const binder = snapshot({ deckCards: [deckCardRow("EN", SET_A, 2, 0)], stock: [stockRow(1, "EN", SET_A, 2), stockRow(2, "FR", SET_A, 2)] });
    const transfer = ops.stockTransfer(clock, { source: "id:2", destination: "id:1", cardId: 1, languageCode: "FR", cardSetId: SET_A, quantity: 2 });
    const after = project(binder, [transfer, reprint(0, 2)]);
    expect([free(after, "EN"), free(after, "FR"), free(after, "FR", "id:2" as never)]).toEqual([2, 0, 0]);
    expect(after.stock.filter((entry) => entry.languageCode === "FR").map((entry) => [entry.inventoryKey, entry.quantityOwned])).toEqual([["id:1", 2]]);
  });
});

describe("checkReprint et readReprintChoices", () => {
  const languages: LanguageRow[] = [
    { code: "EN", label: "English", sortOrder: 1 },
    { code: "FR", label: "Français", sortOrder: 2 },
  ];
  const sets: CardSetRow[] = [
    { id: SET_A, abbrev: "A", fullName: "A", releaseDate: "2020-01-01", company: null, isPlaceholder: false },
    { id: SET_B, abbrev: "B", fullName: "B", releaseDate: "2022-01-01", company: null, isPlaceholder: false },
    { id: 13, abbrev: "T", fullName: "Tampon", releaseDate: null, company: null, isPlaceholder: true },
  ];
  const world = snapshot({
    cards: [card(1, [SET_A, SET_B, 13])],
    deckCards: [deckCardRow("EN", SET_A, 3, 1)],
    stock: [
      stockRow(1, "EN", SET_A, 2),
      stockRow(1, "FR", SET_A, 1),
      stockRow(2, "FR", SET_A, 2),
      stockRow(3, "FR", SET_A, 1),
      stockRow(2, "EN", SET_B, 1),
    ],
  });
  const projection = project(world, []);
  const input = (part: "proxy" | "real", count: number, transfers: Array<{ source: "id:2" | "id:3" | "id:1"; quantity: number }> = [], target = { languageCode: "FR", cardSetId: SET_A }) => ({
    line: EN_A,
    target,
    part,
    count,
    transfers,
  });

  it("une part en proxy se borne aux proxies de la ligne, sans transfert", () => {
    expect(checkReprint(projection, "id:4", input("proxy", 1))).toBe(0);
    expect(() => checkReprint(projection, "id:4", input("proxy", 2))).toThrow(DeckReprintError);
    expect(() => checkReprint(projection, "id:4", input("proxy", 1, [{ source: "id:2", quantity: 1 }]))).toThrow(/aucun transfert/);
    expect(() => checkReprint(projection, "id:4", input("proxy", 0))).toThrow(DeckReprintError);
    expect(() => checkReprint(projection, "id:4", input("proxy", 1.5))).toThrow(DeckReprintError);
  });

  it("une part possédée : les libres de « Non rangé » d'abord, puis les transferts choisis", () => {
    expect(checkReprint(projection, "id:4", input("real", 1))).toBe(0);
    expect(() => checkReprint(projection, "id:4", input("real", 2))).toThrow(/Pas assez/);
    expect(checkReprint(projection, "id:4", input("real", 2, [{ source: "id:2", quantity: 1 }]))).toBe(1);
    expect(checkReprint(projection, "id:4", input("real", 2, [{ source: "id:2", quantity: 1 }, { source: "id:3", quantity: 1 }]))).toBe(2);
    expect(() => checkReprint(projection, "id:4", input("real", 2, [{ source: "id:3", quantity: 2 }]))).toThrow(/pas assez d'exemplaires libres/);
  });

  it("refuse un transfert mal formé : rangement du deck, inconnu, quantité nulle", () => {
    expect(() => checkReprint(projection, "id:4", input("real", 2, [{ source: "id:1", quantity: 1 }]))).toThrow(/ne se transfèrent pas/);
    expect(() => checkReprint(projection, "id:4", input("real", 2, [{ source: "id:9" as never, quantity: 1 }]))).toThrow(/n'existe pas/);
    expect(() => checkReprint(projection, "id:4", input("real", 2, [{ source: "id:2", quantity: 0 }]))).toThrow(/au moins un/);
  });

  it("refuse un deck inconnu ou archivé, une ligne absente, la même impression, une part que la ligne ne tient pas", () => {
    expect(() => checkReprint(projection, "id:77", input("proxy", 1))).toThrow(/pas sur cet appareil/);
    const archived = project(snapshot({ ...world, decks: [{ ...deckRow, archivedAt: "2026-12-01T00:00:00Z" }] }), []);
    expect(() => checkReprint(archived, "id:4", input("proxy", 1))).toThrow(/Désarchivez/);
    expect(() => checkReprint(projection, "id:4", { ...input("proxy", 1), line: { ...EN_A, cardSetId: SET_B } })).toThrow(/pas dans le deck/);
    expect(() => checkReprint(projection, "id:4", input("proxy", 1, [], { languageCode: "EN", cardSetId: SET_A }))).toThrow(/celle de la ligne/);
    expect(() => checkReprint(projection, "id:4", input("real", 3))).toThrow(/la ligne en compte 2/);
  });

  it("les choix : impressions de la collection avec leurs libres rangement par rangement, puis les autres extensions × langues", async () => {
    const db = {
      cards: { get: async () => card(1, [SET_A, SET_B, 13]) },
      cardSets: { toArray: async () => sets },
      languages: { toArray: async () => languages },
    };
    const choices = await readReprintChoices(db as never, projection, "id:4", EN_A);
    // FR|9 : 1 en « Non rangé » (le deck n'y joue que de l'EN), 2 dans le classeur, 1 dans la boîte (la boîte avant le classeur, l'ordre de la Collection) ; EN|11 : 1 dans le classeur.
    expect(choices.owned).toEqual([
      {
        languageCode: "EN",
        cardSetId: SET_B,
        free: 1,
        freeInDeck: 0,
        elsewhere: [{ inventoryKey: "id:2", inventoryName: "Classeur Échanges", available: 1 }],
      },
      {
        languageCode: "FR",
        cardSetId: SET_A,
        free: 4,
        freeInDeck: 1,
        elsewhere: [
          { inventoryKey: "id:3", inventoryName: "Boîte", available: 1 },
          { inventoryKey: "id:2", inventoryName: "Classeur Échanges", available: 2 },
        ],
      },
    ]);
    // Toutes les langues sur les extensions non tampon, récentes d'abord, sans doublon avec `owned` ni la ligne.
    expect(choices.others).toEqual([
      { languageCode: "FR", cardSetId: SET_B },
    ]);
    expect(await readReprintChoices(db as never, projection, "id:99", EN_A)).toEqual({ owned: [], others: [] });
  });

  it("les libres d'une impression pas assez fournie restent proposés (D11), ceux épuisés par un autre deck non (D13)", async () => {
    const used = project(
      snapshot({
        ...world,
        stock: [stockRow(1, "EN", SET_A, 2), stockRow(1, "FR", SET_A, 1), stockRow(1, "EN", SET_B, 1)],
        decks: [deckRow, { ...deckRow, id: 5, name: "Autre" }],
        deckCards: [deckCardRow("EN", SET_A, 3, 1), { ...deckCardRow("EN", SET_B, 1, 0), deckId: 5 }],
      }),
      [],
    );
    const db = {
      cards: { get: async () => card(1) },
      cardSets: { toArray: async () => sets },
      languages: { toArray: async () => [] },
    };
    const choices = await readReprintChoices(db as never, used, "id:4", EN_A);
    expect(choices.owned.map((item) => `${item.languageCode}|${item.cardSetId}`)).toEqual(["FR|9"]);
    // EN|11 est possédé en « Non rangé » mais joué par l'autre deck : ni libre ni dans `owned`, il redevient un choix de la liste complète.
    expect(choices.others).toEqual([
      { languageCode: "EN", cardSetId: SET_B },
      { languageCode: "FR", cardSetId: SET_B },
      { languageCode: "ES", cardSetId: SET_B },
      { languageCode: "XX", cardSetId: SET_B },
      { languageCode: "ES", cardSetId: SET_A },
      { languageCode: "XX", cardSetId: SET_A },
    ]);
  });
});

describe("libellé de l'écran Synchronisation", () => {
  const ctx: DescribeContext = {
    card: (id) => `« carte ${id} »`,
    set: (id) => `ext ${id}`,
    deck: () => "deck « Banu »",
    player: () => "personne",
    venue: () => "lieu",
    tournament: () => "tournoi",
    game: () => "partie",
    inventory: () => "rangement",
    loan: () => "prêt",
  };

  it("dit la carte, les parts, l'impression d'origine et la nouvelle", () => {
    expect(describeOperation(reprint(2, 0, { languageCode: "FR", cardSetId: SET_B }), ctx)).toBe(
      "Deck « Banu » : « carte 1 », changement d'impression de 2 proxies (EN, ext 9) vers (FR, ext 11)",
    );
    expect(describeOperation(reprint(0, 1), ctx)).toBe(
      "Deck « Banu » : « carte 1 », changement d'impression de 1 exemplaire (EN, ext 9) vers (FR, ext 9)",
    );
    expect(describeOperation(reprint(1, 2), ctx)).toContain("de 2 exemplaires et 1 proxy (EN");
  });

  it("compte parmi les opérations en attente du deck", () => {
    const entry = (operation: object) => ({ operation }) as never;
    expect(pendingOperationsOnDeck([entry(reprint(1, 0)), entry({ ...reprint(1, 0), deck: { deck_id: 8 } })], { id: 4, clientRef: null })).toBe(1);
  });
});

// --- Runtime ---------------------------------------------------------------

const runtimes: VtesOfflineRuntime[] = [];

async function boot() {
  const server: FakeServer = createFakeServer();
  const state = { online: false };
  const timers = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("reprint"),
    autoRefresh: false,
    engine: { isOnline: () => state.online, lockName: null, timers: timers.timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  // Le miroir des rangements donne l'identifiant de « Non rangé ».
  state.online = true;
  await runtime.refresh();
  state.online = false;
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

const types = (entries: readonly { operation: { type: string } }[]) => entries.map((entry) => entry.operation.type);
const key = { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID };
const FR = { languageCode: "fr", cardSetId: CARD_SET_ID };

/** Un deck (proxies permis) avec la ligne EN : `quantity` dont `proxies` en proxy, et `owned` EN possédés. */
async function deckWithLine(runtime: VtesOfflineRuntime, quantity: number, proxies: number, owned = 0) {
  if (owned > 0) await runtime.actions.saveStock({ ...key, quantityOwned: owned });
  const { key: deckKey } = await runtime.actions.createDeck({ name: "Banu", proxyAllowed: true });
  await runtime.actions.saveDeckCard(deckKey, { ...key, quantity, proxyQuantity: proxies });
  return deckKey;
}

describe("actions.reprintDeckCard", () => {
  it("une part en proxy : un seul deck_card.reprint, sans deck.update, la langue résolue", async () => {
    const { runtime } = await boot();
    const deck = await deckWithLine(runtime, 3, 3);
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const entries = await runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "proxy", count: 2 });

    expect(types(entries)).toEqual(["deck_card.reprint"]);
    expect(seen).toEqual(["enqueued"]);
    expect(entries[0].operation).toMatchObject({
      card_id: 1,
      language_code: "EN",
      card_set_id: CARD_SET_ID,
      data: { language_code: "FR", card_set_id: CARD_SET_ID, proxy_quantity: 2, real_quantity: 0 },
    });
    expect((await readDeckCards(runtime.db, deck)).map((item) => [item.languageCode, item.quantity, item.proxyQuantity])).toEqual([
      ["EN", 1, 1],
      ["FR", 2, 2],
    ]);
  });

  it("une part possédée prise dans un classeur : transferts puis changement, en une transaction, vers « Non rangé »", async () => {
    const { runtime } = await boot();
    const deck = await deckWithLine(runtime, 2, 0, 2);
    const binder = await runtime.actions.createInventory({ name: "Classeur", kind: "binder" });
    await runtime.actions.saveStock({ ...key, languageCode: "FR", quantityOwned: 3, inventory: binder.key });
    const seen: string[] = [];
    runtime.outbox.onChange((change) => seen.push(change));

    const entries = await runtime.actions.reprintDeckCard(deck, {
      line: key,
      target: FR,
      part: "real",
      count: 2,
      transfers: [{ source: binder.key, quantity: 2 }],
    });

    expect(types(entries)).toEqual(["stock.transfer", "deck_card.reprint"]);
    expect(seen).toEqual(["enqueued"]);
    expect(entries[0].operation).toMatchObject({
      data: { source: { client_ref: binder.clientRef }, destination: { inventory_id: 1 }, language_code: "FR", quantity: 2 },
    });
    expect(entries[1].operation).toMatchObject({ data: { real_quantity: 2, proxy_quantity: 0 } });

    const projection = await readProjection(runtime.db);
    const free = (language: string, inventory: string) =>
      availableStock(projection, { cardId: 1, languageCode: language, cardSetId: CARD_SET_ID }, undefined, inventory as never);
    // Les EN libérés sont libres en « Non rangé », les FR sont pris, le classeur garde son troisième.
    expect([free("EN", "id:1"), free("FR", "id:1"), free("FR", binder.key)]).toEqual([2, 0, 1]);
  });

  it("des transferts choisis de plusieurs rangements, un transfert par rangement dans l'ordre donné", async () => {
    const { runtime } = await boot();
    const deck = await deckWithLine(runtime, 3, 0, 3);
    const first = await runtime.actions.createInventory({ name: "Un", kind: "binder" });
    const second = await runtime.actions.createInventory({ name: "Deux", kind: "box" });
    await runtime.actions.saveStock({ ...key, languageCode: "FR", quantityOwned: 2, inventory: first.key });
    await runtime.actions.saveStock({ ...key, languageCode: "FR", quantityOwned: 2, inventory: second.key });

    const entries = await runtime.actions.reprintDeckCard(deck, {
      line: key,
      target: FR,
      part: "real",
      count: 3,
      transfers: [
        { source: second.key, quantity: 2 },
        { source: first.key, quantity: 1 },
      ],
    });
    expect(types(entries)).toEqual(["stock.transfer", "stock.transfer", "deck_card.reprint"]);
    expect(entries.slice(0, 2).map((entry) => (entry.operation as unknown as { data: { quantity: number } }).data.quantity)).toEqual([2, 1]);
  });

  it("refuse sans rien ranger : libres insuffisants, part non tenue, deck archivé", async () => {
    const { runtime } = await boot();
    const deck = await deckWithLine(runtime, 2, 1, 1);
    const before = await runtime.outbox.counts();

    await expect(runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "real", count: 1 })).rejects.toThrow(DeckReprintError);
    await expect(runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "proxy", count: 2 })).rejects.toThrow(/la ligne en compte 1/);
    await expect(
      runtime.actions.reprintDeckCard(deck, { line: key, target: { languageCode: "en", cardSetId: CARD_SET_ID }, part: "proxy", count: 1 }),
    ).rejects.toThrow(/celle de la ligne/);
    await runtime.actions.archiveDeck(deck);
    const archived = await runtime.outbox.counts();
    await expect(runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "proxy", count: 1 })).rejects.toThrow(/Désarchivez/);

    expect(await runtime.outbox.counts()).toEqual(archived);
    expect(archived.pending).toBe(before.pending + 1);
  });
});

describe("rejeu de deck_card.reprint", () => {
  it("passe d'un bloc au retour du réseau : le serveur a les deux lignes, la file est vide", async () => {
    const { server, runtime, state } = await boot();
    const deck = await deckWithLine(runtime, 3, 3);
    await runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "proxy", count: 1 });
    state.online = true;

    const summary = await runtime.engine.flush();
    await runtime.refresh();

    expect(summary).toMatchObject({ rejected: 0 });
    const rows = server.state.deckCards.map((row) => [row.language_code, row.quantity, row.proxy_quantity]);
    expect(rows).toEqual([
      ["EN", 2, 2],
      ["FR", 1, 1],
    ]);
    expect(await runtime.outbox.counts()).toMatchObject({ pending: 0, rejected: 0 });
    expect((await readDeckCards(runtime.db, deck)).map((item) => [item.languageCode, item.quantity])).toEqual([
      ["EN", 2],
      ["FR", 1],
    ]);
  });

  it("un refus du serveur rend la ligne d'origine telle qu'elle est au serveur", async () => {
    const { server, runtime, state } = await boot();
    const deck = await deckWithLine(runtime, 3, 3);
    await runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "proxy", count: 3 });
    expect((await readDeckCards(runtime.db, deck)).map((item) => item.languageCode)).toEqual(["FR"]);
    server.state.refusedTypes.add("deck_card.reprint");
    state.online = true;

    await runtime.engine.flush();
    await runtime.refresh();

    expect(await runtime.outbox.counts()).toMatchObject({ rejected: 1 });
    expect(server.state.deckCards.map((row) => [row.language_code, row.quantity, row.proxy_quantity])).toEqual([["EN", 3, 3]]);
    expect((await readDeckCards(runtime.db, deck)).map((item) => [item.languageCode, item.quantity, item.proxyQuantity])).toEqual([["EN", 3, 3]]);
  });

  it("une part possédée passe, les libres du serveur la tiennent", async () => {
    const { server, runtime, state } = await boot();
    const deck = await deckWithLine(runtime, 2, 0, 2);
    await runtime.actions.saveStock({ ...key, languageCode: "FR", quantityOwned: 2 });
    await runtime.actions.reprintDeckCard(deck, { line: key, target: FR, part: "real", count: 2 });
    state.online = true;

    await runtime.engine.flush();

    expect(await runtime.outbox.counts()).toMatchObject({ rejected: 0 });
    expect(server.state.deckCards.map((row) => [row.language_code, row.quantity, row.proxy_quantity])).toEqual([["FR", 2, 0]]);
  });
});
