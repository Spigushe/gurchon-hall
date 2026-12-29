import { describe, expect, it } from "vitest";
import { foldText } from "../../../src/offline/core/foldText";
import type { CardRow, DeckCardRow, DeckRow, LoanLineRow, LoanRow, PlayerRow, StockRow } from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { availableStock, findByKey, project, type LocalLoan, type Snapshot } from "../../../src/offline/vtes/overlay";
import { overdueLoans } from "../../../src/offline/vtes/reads";
import { borrowedInDeck, lentFromDeck, projectStockLines, type LoansZone } from "../../../src/offline/vtes/stockLines";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { inventoryRow, UNSORTED_ROW } from "./helpers";

/**
 * Lot 14b, C1 : la projection des prêts (`overlayLoan.ts`) et leur effet sur la
 * collection par ligne (`stockLines.ts`, C5, C6, C8) : le libre d'un rangement
 * baisse des exemplaires prêtés, un deck garde ses exemplaires prêtés (D12) et
 * les marque, un emprunt n'entre jamais dans le stock ni dans un deck (D13), et
 * une ligne de deck qui baisse sous ses prêtés en passe le surplus sur le
 * rangement du deck (D14).
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `bbbbbbbb-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-12-17T10:00:00.000+01:00",
};

const CLASSEUR = inventoryRow(2, "Classeur");
const ME: PlayerRow = { id: 1, name: "Moi", foldedName: "moi", isMe: true, gameCount: 0 };
const MARC: PlayerRow = { id: 2, name: "Marc", foldedName: "marc", isMe: false, gameCount: 0, loanCount: 1 };

const card = (id: number, name: string): CardRow => ({
  id,
  veknId: 100000 + id,
  name,
  foldedName: foldText(name),
  category: "library",
  clanName: null,
  capacity: null,
  groupCode: null,
  advanced: false,
  imageUrl: null,
  cardSetIds: [9],
  latestCardSetId: 9,
});

const stockRow = (inventoryId: number, cardId: number, quantityOwned: number): StockRow => ({
  inventoryId,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantityOwned,
  notes: null,
  cardName: `Carte ${cardId}`,
  foldedName: `carte ${cardId}`,
  category: "library",
});

const deckRow = (id: number, name = `Deck ${id}`): DeckRow => ({
  id,
  name,
  foldedName: foldText(name),
  discriminator: "0001",
  createdOn: null,
  status: "draft",
  archetype: null,
  notes: null,
  proxyAllowed: false,
  archivedAt: null,
  inventoryId: 1,
});

const deckCardRow = (deckId: number, cardId: number, quantity: number, proxyQuantity = 0): DeckCardRow => ({
  deckId,
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantity,
  proxyQuantity,
  cardName: `Carte ${cardId}`,
});

const lineRow = (cardId: number, quantity: number, source: Partial<LoanLineRow> = {}): LoanLineRow => ({
  cardId,
  languageCode: "FR",
  cardSetId: 9,
  quantity,
  inventoryId: null,
  deckId: null,
  returns: [],
  cardName: `Carte ${cardId}`,
  category: "library",
  ...source,
});

const loanRow = (id: number, lines: LoanLineRow[], partial: Partial<LoanRow> = {}): LoanRow => ({
  id,
  direction: "out",
  playerId: 2,
  lentOn: "2026-12-10",
  dueOn: null,
  notes: null,
  lines,
  createdAt: "2026-12-10T10:00:00Z",
  updatedAt: "2026-12-10T10:00:00Z",
  ...partial,
});

const snapshot = (partial: Partial<Snapshot> = {}): Snapshot => ({
  stock: [],
  decks: [],
  deckCards: [],
  cards: [card(1, "Élan vital"), card(2, "Œuvre")],
  refs: [],
  inventories: [UNSORTED_ROW, CLASSEUR],
  players: [ME, MARC],
  ...partial,
});

/** Départ commun du plan : une carte, trois exemplaires dans « Non rangé », un deck qui en joue deux. */
const base = (loans: LoanRow[]) =>
  snapshot({
    stock: [stockRow(1, 1, 3)],
    decks: [deckRow(1, "Banu")],
    deckCards: [deckCardRow(1, 1, 2)],
    loans,
  });

const lineOf = (snap: Snapshot, queue: VtesOperation[] = [], cardId = 1) => {
  const projection = project(snap, queue);
  return { projection, line: projectStockLines(projection).find((item) => item.cardId === cardId)! };
};

const loansZone = (line: { zones: unknown[] }) =>
  (line.zones as Array<{ kind: string }>).find((zone) => zone.kind === "loans") as LoansZone | undefined;

const sum = (line: { zones: Array<{ count: number }> }) => line.zones.reduce((total, zone) => total + zone.count, 0);

describe("le miroir des prêts dans la projection", () => {
  it("relit un prêt, ses lignes, ses retours et ses totaux", () => {
    const { projection } = lineOf(
      base([
        loanRow(5, [lineRow(1, 3, { inventoryId: 1, returns: [{ returnedOn: "2026-12-12", quantity: 1 }] })], {
          dueOn: "2026-12-20",
          notes: "pour le tournoi",
        }),
      ]),
    );
    expect(projection.loans).toHaveLength(1);
    expect(projection.loans[0]).toMatchObject({
      key: "id:5",
      id: 5,
      direction: "out",
      playerKey: "id:2",
      lentOn: "2026-12-10",
      dueOn: "2026-12-20",
      notes: "pour le tournoi",
      outstanding: 2,
      running: true,
      returnedOn: null,
      pending: false,
    });
    expect(projection.loans[0].lines[0]).toMatchObject({
      quantity: 3,
      returnedQuantity: 1,
      outstanding: 2,
      closedOn: null,
      inventoryKey: "id:1",
      deckKey: null,
    });
  });

  it("un prêt entièrement rendu ne court plus et garde son dernier jour de retour", () => {
    const { projection } = lineOf(
      base([
        loanRow(5, [
          lineRow(1, 2, {
            inventoryId: 1,
            returns: [
              { returnedOn: "2026-12-12", quantity: 1 },
              { returnedOn: "2026-12-14", quantity: 1 },
            ],
          }),
        ]),
      ]),
    );
    expect(projection.loans[0]).toMatchObject({ outstanding: 0, running: false, returnedOn: "2026-12-14" });
  });

  it("range les prêts comme GET /prets : sortants avant emprunts, en cours avant rendus, plus récents d'abord", () => {
    const { projection } = lineOf(
      snapshot({
        loans: [
          loanRow(1, [lineRow(1, 1)], { direction: "in", lentOn: "2026-12-01" }),
          loanRow(2, [lineRow(1, 1, { inventoryId: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }] })], { lentOn: "2026-12-09" }),
          loanRow(3, [lineRow(1, 1, { inventoryId: 1 })], { lentOn: "2026-12-05" }),
          loanRow(4, [lineRow(1, 1, { inventoryId: 1 })], { lentOn: "2026-12-08" }),
        ],
      }),
    );
    expect(projection.loans.map((loan) => loan.key)).toEqual(["id:4", "id:3", "id:2", "id:1"]);
  });

  it("la lecture d'un instantané d'avant le lot (sans prêts) est vide", () => {
    const projection = project(snapshot({ stock: [stockRow(1, 1, 3)] }), []);
    expect(projection.loans).toEqual([]);
    expect(projection.decks.every((deck) => deck.lentCount === 0)).toBe(true);
  });
});

describe("C5 : un prêt depuis un rangement n'est plus libre", () => {
  it("N1 : « Mes prêts » prend l'exemplaire, plus aucun libre, la somme des zones reste le total", () => {
    const { projection, line } = lineOf(base([loanRow(5, [lineRow(1, 1, { inventoryId: 1 })])]));
    expect(line.owned).toBe(3);
    expect(line.borrowed).toBe(0);
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", inventoryKey: "id:1", count: 0, owned: 3 }),
      expect.objectContaining({ kind: "deck", count: 2 }),
      { kind: "loans", takesFrom: null, count: 1, lent: 1, borrowed: 0 },
    ]);
    expect(sum(line)).toBe(3);
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(0);
  });

  it("un prêt depuis le classeur ne touche pas au libre de « Non rangé »", () => {
    const { line } = lineOf(
      snapshot({ stock: [stockRow(1, 1, 3), stockRow(2, 1, 2)], loans: [loanRow(5, [lineRow(1, 1, { inventoryId: 2 })])] }),
    );
    expect(line.zones.filter((zone) => zone.kind === "inventory").map((zone) => [(zone as { inventoryKey: string }).inventoryKey, zone.count])).toEqual([
      ["id:1", 3],
      ["id:2", 1],
    ]);
    expect(sum(line)).toBe(5);
  });

  it("le retour rend le libre", () => {
    const rows = [loanRow(5, [lineRow(1, 1, { inventoryId: 1, returns: [{ returnedOn: "2026-12-12", quantity: 1 }] })])];
    const { projection, line } = lineOf(base(rows));
    expect(loansZone(line)).toBeUndefined();
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(1);
  });

  it("un prélèvement au-delà du possédé (saisie que le serveur refusera) est ramené à ce qui reste", () => {
    const { line } = lineOf(base([loanRow(5, [lineRow(1, 5, { inventoryId: 1 })])]));
    expect(sum(line)).toBe(3);
    expect(loansZone(line)).toMatchObject({ count: 1, lent: 1 });
  });
});

describe("C6 : un prêt depuis un deck reste compté dans le deck (D12)", () => {
  const fromDeck = [loanRow(5, [lineRow(1, 1, { deckId: 1 })])];

  it("N2 : le libre ne bouge pas, le deck montre un exemplaire de moins en main et « Mes prêts » le compte", () => {
    const { projection, line } = lineOf(base(fromDeck));
    expect(line.zones).toEqual([
      expect.objectContaining({ kind: "inventory", count: 1, owned: 3 }),
      expect.objectContaining({ kind: "deck", count: 1 }),
      { kind: "loans", takesFrom: null, count: 1, lent: 1, borrowed: 0 },
    ]);
    expect(sum(line)).toBe(3);
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(1);
  });

  it("la ligne du deck garde sa quantité et ses réels, et expose les exemplaires prêtés", () => {
    const { projection } = lineOf(base(fromDeck));
    const [deckCardLine] = projection.deckCards.get("id:1")!;
    expect(deckCardLine).toMatchObject({ quantity: 2, proxyQuantity: 0, lentQuantity: 1 });
    expect(projection.decks[0].lentCount).toBe(1);
  });

  it("un retour partiel garde la mention, le dernier la retire", () => {
    const partial = base([loanRow(5, [lineRow(1, 2, { deckId: 1, returns: [{ returnedOn: "2026-12-12", quantity: 1 }] })])]);
    expect(lineOf(partial).projection.decks[0].lentCount).toBe(1);
    const done = base([loanRow(5, [lineRow(1, 2, { deckId: 1, returns: [{ returnedOn: "2026-12-12", quantity: 2 }] })])]);
    const { projection } = lineOf(done);
    expect(projection.decks[0].lentCount).toBe(0);
    expect(projection.deckCards.get("id:1")![0].lentQuantity).toBeUndefined();
  });

  it("les proxies ne se prêtent pas : seuls les réels comptent, jamais de proxy « prêté »", () => {
    const { projection } = lineOf(
      snapshot({
        stock: [stockRow(1, 1, 3)],
        decks: [deckRow(1)],
        deckCards: [deckCardRow(1, 1, 3, 1)],
        loans: [loanRow(5, [lineRow(1, 2, { deckId: 1 })])],
      }),
    );
    expect(projection.deckCards.get("id:1")![0]).toMatchObject({ quantity: 3, proxyQuantity: 1, lentQuantity: 2 });
  });
});

describe("C8 et D13 : une carte empruntée n'entre ni dans le stock ni dans un deck", () => {
  const borrowed = [loanRow(7, [lineRow(2, 4)], { direction: "in", playerId: 2 })];

  it("N3 : aucune entrée de collection, une ligne de zéro possédé avec « Mes prêts »", () => {
    const { projection, line } = lineOf(base(borrowed), [], 2);
    expect(projection.stock.some((entry) => entry.cardId === 2)).toBe(false);
    expect(line).toMatchObject({ owned: 0, borrowed: 4, cardName: "Carte 2", key: "2|FR|9", pending: false });
    expect(line.zones).toEqual([{ kind: "loans", takesFrom: null, count: 4, lent: 0, borrowed: 4 }]);
  });

  it("n'est jamais proposée à un deck : le libre d'un rangement est nul", () => {
    const { projection } = lineOf(base(borrowed), [], 2);
    for (const inventory of ["id:1", "id:2"] as const) {
      expect(availableStock(projection, { cardId: 2, languageCode: "FR", cardSetId: 9 }, undefined, inventory)).toBe(0);
    }
  });

  it("un emprunt d'une carte aussi possédée s'ajoute à la zone, sans toucher au libre ni aux decks", () => {
    const { line } = lineOf(base([loanRow(7, [lineRow(1, 2)], { direction: "in" })]));
    expect(line).toMatchObject({ owned: 3, borrowed: 2 });
    expect(line.zones.find((zone) => zone.kind === "inventory")).toMatchObject({ count: 1 });
    expect(loansZone(line)).toMatchObject({ count: 2, lent: 0, borrowed: 2 });
    expect(sum(line)).toBe(5);
  });

  it("un emprunt rendu disparaît de la collection", () => {
    const { projection } = lineOf(
      base([loanRow(7, [lineRow(2, 4, { returns: [{ returnedOn: "2026-12-12", quantity: 4 }] })], { direction: "in" })]),
    );
    expect(projectStockLines(projection).some((line) => line.cardId === 2)).toBe(false);
  });
});

describe("les opérations de prêt dans la file", () => {
  const out = (lines: ops.LoanLineInput[], extra: Partial<ops.LoanInput> = {}) =>
    ops.loanCreate(clock, "ref-loan-1", { direction: "out", player: "id:2", lentOn: "2026-12-10", lines, ...extra });
  const line = (quantity: number, source: Partial<ops.LoanLineInput> = {}): ops.LoanLineInput => ({
    cardId: 1,
    languageCode: "FR",
    cardSetId: 9,
    quantity,
    ...source,
  });

  it("loan.create : le prêt se lit aussitôt sous ref:<uuid>, en attente, source omise = « Non rangé »", () => {
    const { projection, line: stockLine } = lineOf(base([]), [out([line(1)])]);
    expect(projection.loans).toHaveLength(1);
    expect(projection.loans[0]).toMatchObject({
      key: "ref:ref-loan-1",
      clientRef: "ref-loan-1",
      id: null,
      pending: true,
      playerKey: "id:2",
      outstanding: 1,
    });
    expect(projection.loans[0].lines[0]).toMatchObject({ inventoryKey: "id:1", deckKey: null });
    expect(stockLine).toMatchObject({ pending: true });
    expect(loansZone(stockLine)).toMatchObject({ lent: 1 });
  });

  it("loan.create depuis un deck désigné par sa clé", () => {
    const { projection } = lineOf(base([]), [out([line(1, { deck: "id:1" })])]);
    expect(projection.loans[0].lines[0]).toMatchObject({ inventoryKey: null, deckKey: "id:1" });
    expect(projection.decks[0]).toMatchObject({ lentCount: 1, key: "id:1" });
  });

  it("une personne créée plus haut dans la file est désignée par sa référence (N4)", () => {
    const create = ops.playerCreate(clock, "ref-player-1", { name: "Julie" });
    const { projection } = lineOf(base([]), [create, out([line(1)], { player: "ref:ref-player-1" })]);
    expect(projection.loans[0].playerKey).toBe("ref:ref-player-1");
    expect(projection.players.map((player) => player.name)).toContain("Julie");
  });

  it("un prêt à « Moi », à une personne inconnue ou depuis une source inconnue est ignoré (le serveur le refuserait)", () => {
    const toMe = out([line(1)], { player: "id:1" });
    const ghost = ops.loanCreate(clock, "ref-ghost", { direction: "out", player: "ref:jamais-cree", lentOn: "2026-12-10", lines: [line(1)] });
    const unknownInventory = ops.loanCreate(clock, "ref-inv", {
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-10",
      lines: [line(1, { inventory: "ref:rangement-refuse" })],
    });
    const unknownDeck = ops.loanCreate(clock, "ref-deck", {
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-10",
      lines: [line(1, { deck: "ref:deck-refuse" })],
    });
    expect(lineOf(base([]), [toMe, ghost, unknownInventory, unknownDeck]).projection.loans).toEqual([]);
  });

  it("un emprunt n'est jamais rangé : un rangement sur sa ligne le rend inapplicable (R14, C2)", () => {
    const op = ops.loanCreate(clock, "ref-in", { direction: "in", player: "id:2", lentOn: "2026-12-10", lines: [line(2, { inventory: "id:2" })] });
    expect(lineOf(base([]), [op]).projection.loans).toEqual([]);
  });

  it("un emprunt sans deck garde ses lignes sans source (avant le lot : la forme de toute file déjà en attente)", () => {
    const op = ops.loanCreate(clock, "ref-in", { direction: "in", player: "id:2", lentOn: "2026-12-10", lines: [line(2)] });
    const { projection } = lineOf(base([]), [op]);
    expect(projection.loans[0].lines[0]).toMatchObject({ inventoryKey: null, deckKey: null });
  });

  it("N5 et N6 : loan.return est un delta, les retours du même jour s'additionnent, le prêt est soldé au dernier", () => {
    const rich = snapshot({ stock: [stockRow(1, 1, 6)], decks: [deckRow(1, "Banu")], deckCards: [deckCardRow(1, 1, 2)], loans: [] });
    const create = out([line(3)]);
    const give = (quantity: number, day: string) =>
      ops.loanReturn(clock, "ref:ref-loan-1", { returnedOn: day, lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity }] });
    const first = lineOf(rich, [create, give(1, "2026-12-12")]);
    expect(first.projection.loans[0]).toMatchObject({ outstanding: 2, running: true });
    expect(loansZone(first.line)).toMatchObject({ lent: 2 });

    const sameDay = lineOf(rich, [create, give(1, "2026-12-12"), give(1, "2026-12-12")]);
    expect(sameDay.projection.loans[0].lines[0].returns).toEqual([{ returnedOn: "2026-12-12", quantity: 2 }]);

    const done = lineOf(rich, [create, give(1, "2026-12-12"), give(2, "2026-12-14")]);
    expect(done.projection.loans[0]).toMatchObject({ outstanding: 0, running: false, returnedOn: "2026-12-14" });
    expect(loansZone(done.line)).toBeUndefined();
    expect(availableStock(done.projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(4);
  });

  it("un retour au-delà de ce qui court, ou d'une ligne absente, est refusé en bloc", () => {
    const create = out([line(1)]);
    const tooMany = ops.loanReturn(clock, "ref:ref-loan-1", {
      returnedOn: "2026-12-12",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2 }],
    });
    const absent = ops.loanReturn(clock, "ref:ref-loan-1", {
      returnedOn: "2026-12-12",
      lines: [{ cardId: 2, languageCode: "FR", cardSetId: 9, quantity: 1 }],
    });
    const wrongSource = ops.loanReturn(clock, "ref:ref-loan-1", {
      returnedOn: "2026-12-12",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, deck: "id:1" }],
    });
    for (const bad of [tooMany, absent, wrongSource]) {
      expect(lineOf(base([]), [create, bad]).projection.loans[0].outstanding).toBe(1);
    }
  });

  it("le retour désigne une ligne par son impression et sa source, comme à la saisie", () => {
    const create = out([line(1), line(1, { deck: "id:1" })]);
    const fromDeck = ops.loanReturn(clock, "ref:ref-loan-1", {
      returnedOn: "2026-12-12",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, deck: "id:1" }],
    });
    const { projection } = lineOf(base([]), [create, fromDeck]);
    const [first, second] = projection.loans[0].lines;
    expect([first.outstanding, second.outstanding]).toEqual([1, 0]);
  });

  it("N7 : loan.update avec lines remplace les lignes et leurs retours (correction d'un retour)", () => {
    const create = out([line(2, { returns: [{ returnedOn: "2026-12-12", quantity: 1 }] })]);
    const fix = ops.loanUpdate(clock, "ref:ref-loan-1", {
      lines: [line(2, { returns: [{ returnedOn: "2026-12-13", quantity: 1 }] })],
      dueOn: "2026-12-25",
      notes: "corrigé",
    });
    const { projection } = lineOf(base([]), [create, fix]);
    expect(projection.loans[0].lines[0].returns).toEqual([{ returnedOn: "2026-12-13", quantity: 1 }]);
    expect(projection.loans[0]).toMatchObject({ dueOn: "2026-12-25", notes: "corrigé", pending: true });
  });

  it("loan.update sans lines laisse les lignes, `null` efface la date prévue et les notes", () => {
    const create = out([line(1)], { dueOn: "2026-12-20", notes: "n" });
    const update = ops.loanUpdate(clock, "ref:ref-loan-1", { dueOn: null, notes: null, lentOn: "2026-12-09" });
    const { projection } = lineOf(base([]), [create, update]);
    expect(projection.loans[0]).toMatchObject({ dueOn: null, notes: null, lentOn: "2026-12-09", outstanding: 1 });
  });

  it("loan.update change la personne ; vers « Moi », il est ignoré", () => {
    const third: PlayerRow = { id: 3, name: "Julie", foldedName: "julie", isMe: false, gameCount: 0 };
    const snap = { ...base([]), players: [ME, MARC, third] };
    const create = out([line(1)]);
    expect(lineOf(snap, [create, ops.loanUpdate(clock, "ref:ref-loan-1", { player: "id:3" })]).projection.loans[0].playerKey).toBe("id:3");
    expect(lineOf(snap, [create, ops.loanUpdate(clock, "ref:ref-loan-1", { player: "id:1" })]).projection.loans[0].playerKey).toBe("id:2");
  });

  it("N8 : loan.delete retire le prêt, en cours ou rendu, et rend le libre", () => {
    const { projection, line: stockLine } = lineOf(base([loanRow(5, [lineRow(1, 1, { inventoryId: 1 })])]), [
      ops.loanDelete(clock, "id:5"),
    ]);
    expect(projection.loans).toEqual([]);
    expect(loansZone(stockLine)).toBeUndefined();
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(1);
  });

  it("une opération qui désigne un prêt inconnu est sans effet", () => {
    const give = ops.loanReturn(clock, "id:99", { returnedOn: "2026-12-12", lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 }] });
    expect(lineOf(base([]), [give, ops.loanDelete(clock, "ref:inconnu")]).projection.loans).toEqual([]);
  });

  it("un prêt créé hors ligne garde sa clé ref:<uuid> après son verdict, et se retrouve par son identifiant", () => {
    const create = out([line(1)]);
    const bound = { ...base([]), refs: [{ ref: "ref-loan-1", id: 12, boundAt: "2026-12-17T10:00:00Z", kind: "loan" }] };
    // Tranchée : la création n'est plus en file, le miroir ne l'a pas encore reprise.
    const settledOnly = project(bound, [], [create]);
    expect(settledOnly.loans[0]).toMatchObject({ key: "ref:ref-loan-1", id: 12, pending: false });
    expect(findByKey(settledOnly.loans, "id:12")?.key).toBe("ref:ref-loan-1");
    // Reprise par le miroir : même clé, une seule fois.
    const mirrored = project(
      { ...bound, loans: [loanRow(12, [lineRow(1, 1, { inventoryId: 1 })])] },
      [],
      [create],
    );
    expect(mirrored.loans).toHaveLength(1);
    expect(mirrored.loans[0].key).toBe("ref:ref-loan-1");
  });
});

describe("D14 : une ligne de deck qui baisse sous ses exemplaires prêtés", () => {
  const lentTwo = [loanRow(5, [lineRow(1, 2, { deckId: 1 })])];

  it("N10 : l'exemplaire en trop reste prêté et passe sur une ligne tirée de « Non rangé »", () => {
    const lower = ops.deckCardUpsert(clock, "id:1", { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    const { projection, line } = lineOf(base(lentTwo), [lower]);
    const lines = projection.loans[0].lines;
    expect(lines).toHaveLength(2);
    expect(lines.find((item) => item.deckKey === "id:1")).toMatchObject({ quantity: 1, outstanding: 1 });
    expect(lines.find((item) => item.inventoryKey === "id:1")).toMatchObject({ quantity: 1, outstanding: 1, deckKey: null });
    // La ligne du deck garde 1 prêté ; l'exemplaire déplacé n'est plus libre.
    expect(projection.deckCards.get("id:1")![0]).toMatchObject({ quantity: 1, lentQuantity: 1 });
    expect(projection.decks[0].lentCount).toBe(1);
    expect(sum(line)).toBe(3);
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(1);
  });

  it("un deck qui n'a plus de carte prêtée perd la mention", () => {
    const remove = ops.deckCardDelete(clock, "id:1", 1, "FR", 9);
    const { projection } = lineOf(base(lentTwo), [remove]);
    expect(projection.decks[0].lentCount).toBe(0);
    expect(projection.loans[0].lines).toHaveLength(1);
    expect(projection.loans[0].lines[0]).toMatchObject({ inventoryKey: "id:1", deckKey: null, quantity: 2, outstanding: 2 });
  });

  it("N11 : la suppression du deck passe tous les prêtés sur « Non rangé »", () => {
    const { projection, line } = lineOf(base(lentTwo), [ops.deckDelete(clock, "id:1")]);
    expect(projection.decks).toEqual([]);
    expect(projection.loans[0].lines).toEqual([expect.objectContaining({ inventoryKey: "id:1", deckKey: null, outstanding: 2 })]);
    // Le deck n'est plus là : les deux exemplaires prêtés sont pris dans « Non rangé ».
    expect(loansZone(line)).toMatchObject({ lent: 2 });
    expect(availableStock(projection, { cardId: 1, languageCode: "FR", cardSetId: 9 })).toBe(1);
  });

  it("les prêts les plus récents cèdent d'abord, seuls les exemplaires non rendus se déplacent", () => {
    const older = loanRow(5, [lineRow(1, 1, { deckId: 1, returns: [] })], { lentOn: "2026-12-01" });
    const newer = loanRow(6, [lineRow(1, 2, { deckId: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }] })], { lentOn: "2026-12-08" });
    // Le deck garde 1 réel : 2 exemplaires non rendus (1 + 1) sur 1.
    const snap = snapshot({
      stock: [stockRow(1, 1, 3)],
      decks: [deckRow(1)],
      deckCards: [deckCardRow(1, 1, 1)],
      loans: [older, newer],
    });
    const { projection } = lineOf(snap);
    const byId = (id: number) => projection.loans.find((loan) => loan.id === id)!;
    // Le plus récent (6) cède : son exemplaire non rendu passe sur « Non rangé », son retour reste sur la ligne d'origine.
    expect(byId(6).lines).toEqual([
      expect.objectContaining({ deckKey: "id:1", quantity: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }], outstanding: 0 }),
      expect.objectContaining({ inventoryKey: "id:1", deckKey: null, quantity: 1, returns: [], outstanding: 1 }),
    ]);
    expect(byId(5).lines).toEqual([expect.objectContaining({ deckKey: "id:1", quantity: 1 })]);
  });

  it("un deck que le miroir des decks n'a pas (pas encore relu) ne déplace rien", () => {
    const { projection } = lineOf(snapshot({ stock: [stockRow(1, 1, 3)], loans: lentTwo }));
    expect(projection.loans[0].lines).toEqual([expect.objectContaining({ deckKey: "id:1", quantity: 2 })]);
  });

  it("la lecture d'un miroir cohérent (le serveur a déjà déplacé) ne change rien", () => {
    const moved = [loanRow(5, [lineRow(1, 1, { deckId: 1 }), lineRow(1, 1, { inventoryId: 1 })])];
    const snap = snapshot({
      stock: [stockRow(1, 1, 3)],
      decks: [deckRow(1)],
      deckCards: [deckCardRow(1, 1, 1)],
      loans: moved,
    });
    expect(lineOf(snap).projection.loans[0].lines).toHaveLength(2);
  });
});

describe("P6 : la suppression d'un rangement fait passer ses lignes prêtées sur « Non rangé »", () => {
  it("fond la ligne dans celle de « Non rangé » du même prêt, retours additionnés jour par jour", () => {
    const snap = snapshot({
      stock: [stockRow(1, 1, 2), stockRow(2, 1, 3)],
      loans: [
        loanRow(5, [
          lineRow(1, 2, { inventoryId: 2, returns: [{ returnedOn: "2026-12-12", quantity: 1 }] }),
          lineRow(1, 2, { inventoryId: 1, returns: [{ returnedOn: "2026-12-12", quantity: 1 }] }),
        ]),
      ],
    });
    const { projection, line } = lineOf(snap, [ops.inventoryDelete(clock, "id:2")]);
    expect(projection.loans[0].lines).toEqual([
      expect.objectContaining({ inventoryKey: "id:1", quantity: 4, returns: [{ returnedOn: "2026-12-12", quantity: 2 }], outstanding: 2 }),
    ]);
    expect(loansZone(line)).toMatchObject({ lent: 2 });
  });

  it("sans jumeau, la ligne change simplement de rangement", () => {
    const snap = snapshot({ stock: [stockRow(2, 1, 3)], loans: [loanRow(5, [lineRow(1, 1, { inventoryId: 2 })])] });
    const { projection } = lineOf(snap, [ops.inventoryDelete(clock, "id:2")]);
    expect(projection.loans[0].lines[0].inventoryKey).toBe("id:1");
  });
});

describe("D9 : les prêts en retard se calculent à la date de l'appareil", () => {
  it("garde les prêts dont la date prévue est passée et qui courent, les plus anciennes échéances d'abord", () => {
    const snap = snapshot({
      loans: [
        loanRow(1, [lineRow(1, 1, { inventoryId: 1 })], { dueOn: "2026-12-12" }),
        loanRow(2, [lineRow(1, 1, { inventoryId: 1 })], { dueOn: "2026-12-05" }),
        loanRow(3, [lineRow(1, 1, { inventoryId: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }] })], { dueOn: "2026-12-01" }),
        loanRow(4, [lineRow(1, 1, { inventoryId: 1 })], { dueOn: "2026-12-20" }),
        loanRow(5, [lineRow(1, 1, { inventoryId: 1 })]),
        loanRow(6, [lineRow(1, 2)], { direction: "in", dueOn: "2026-12-10" }),
      ],
    });
    const late = overdueLoans(project(snap, []).loans, "2026-12-20");
    expect(late.map((loan: LocalLoan) => loan.id)).toEqual([2, 6, 1]);
  });
});

describe("le carnet", () => {
  it("le nombre de prêts d'une personne vient du serveur, 0 pour une ligne d'avant le lot", () => {
    const projection = project(snapshot({ players: [ME, { ...MARC }, { ...MARC, id: 3, name: "Zoé", loanCount: undefined }] }), []);
    expect(projection.players.map((player) => [player.name, player.loanCount])).toEqual([
      ["Moi", 0],
      ["Marc", 1],
      ["Zoé", 0],
    ]);
  });
});

/**
 * Lot 14b, C2 : un emprunt qui sert un deck (D19, C19 à C23). Départ commun de l'étape
 * A2 : trois exemplaires dans « Non rangé », un deck qui joue la carte en trois, dont un
 * proxy, d'où un libre, et un deck qui autorise les proxies.
 */
describe("un emprunt qui sert un deck", () => {
  const impression = { cardId: 1, languageCode: "FR", cardSetId: 9 };
  const proxied = (loans: LoanRow[] = [], extra: Partial<Snapshot> = {}) =>
    snapshot({
      stock: [stockRow(1, 1, 3)],
      decks: [{ ...deckRow(1, "Banu"), proxyAllowed: false }],
      deckCards: [deckCardRow(1, 1, 3, 1)],
      loans,
      ...extra,
    });
  const borrow = (extra: Partial<ops.LoanInput> = {}, source: Partial<ops.LoanLineInput> = { deck: "id:1" }) =>
    ops.loanCreate(clock, "ref-loan-1", {
      direction: "in",
      player: "id:2",
      lentOn: "2026-12-10",
      lines: [{ ...impression, quantity: 1, ...source }],
      ...extra,
    });
  const give = (day = "2026-12-12", source: Partial<ops.LoanReturnLineInput> = { deck: "id:1" }) =>
    ops.loanReturn(clock, "ref:ref-loan-1", { returnedOn: day, lines: [{ ...impression, quantity: 1, ...source }] });
  const cardOf = (projection: ReturnType<typeof project>) => projection.deckCards.get("id:1")![0];

  it("N14 : la ligne du deck compte la carte parmi ses réels, un proxy en moins, le libre inchangé", () => {
    const { projection, line } = lineOf(proxied(), [borrow()]);
    expect(projection.loans[0].lines[0]).toMatchObject({ deckKey: "id:1", inventoryKey: null, outstanding: 1 });
    expect(cardOf(projection)).toMatchObject({ quantity: 3, proxyQuantity: 0, borrowedQuantity: 1, pending: true });
    expect(projection.decks[0]).toMatchObject({ borrowedCount: 1, lentCount: 0, pending: true });
    expect(availableStock(projection, impression)).toBe(1);
    // La zone du deck ne compte que ses réels possédés ; l'emprunté reste dans « Mes prêts ».
    expect(line).toMatchObject({ owned: 3, borrowed: 1 });
    expect(line.zones.find((zone) => zone.kind === "deck")).toMatchObject({ count: 2 });
    expect(loansZone(line)).toMatchObject({ count: 1, lent: 0, borrowed: 1 });
    expect(sum(line)).toBe(4);
  });

  it("D21 : à l'entrée, l'appareil garde l'autorisation et le statut du serveur jusqu'à la synchronisation", () => {
    const snap = proxied([], { decks: [{ ...deckRow(1, "Banu"), proxyAllowed: true }] });
    const { projection } = lineOf(snap, [borrow()]);
    expect(projection.decks[0]).toMatchObject({ proxyAllowed: true, status: "draft" });
  });

  it("N15 : rendre depuis la ligne du deck remet le proxy et rend l'autorisation d'office (D21)", () => {
    const { projection } = lineOf(proxied(), [borrow(), give()]);
    expect(cardOf(projection)).toMatchObject({ quantity: 3, proxyQuantity: 1 });
    expect(cardOf(projection).borrowedQuantity).toBeUndefined();
    expect(projection.decks[0]).toMatchObject({ proxyAllowed: true, borrowedCount: 0 });
    expect(projection.loans[0]).toMatchObject({ outstanding: 0, running: false });
  });

  it("un retour partiel ne remet qu'un proxy par exemplaire rendu", () => {
    const two = borrow({ lines: [{ ...impression, quantity: 2, deck: "id:1" }] });
    const snap = proxied([], { deckCards: [deckCardRow(1, 1, 3, 2)] });
    const { projection } = lineOf(snap, [two, give()]);
    expect(cardOf(projection)).toMatchObject({ proxyQuantity: 1, borrowedQuantity: 1 });
  });

  it("N16 : la suppression de l'emprunt remet le proxy, même rendu en partie", () => {
    const { projection } = lineOf(proxied(), [borrow(), ops.loanDelete(clock, "ref:ref-loan-1")]);
    expect(cardOf(projection)).toMatchObject({ proxyQuantity: 1 });
    expect(projection.decks[0].proxyAllowed).toBe(true);
    const rendu = lineOf(proxied(), [borrow(), give(), ops.loanDelete(clock, "ref:ref-loan-1")]);
    expect(cardOf(rendu.projection)).toMatchObject({ proxyQuantity: 1 });
  });

  it("N17 : un emprunt en cours qui passe dans le deck par loan.update, puis en sort", () => {
    const plain = borrow({}, {});
    const into = ops.loanUpdate(clock, "ref:ref-loan-1", { lines: [{ ...impression, quantity: 1, deck: "id:1" }] });
    const out = ops.loanUpdate(clock, "ref:ref-loan-1", { lines: [{ ...impression, quantity: 1 }] });
    expect(cardOf(lineOf(proxied(), [plain]).projection)).toMatchObject({ proxyQuantity: 1 });
    expect(cardOf(lineOf(proxied(), [plain, into]).projection)).toMatchObject({ proxyQuantity: 0, borrowedQuantity: 1 });
    const back = lineOf(proxied(), [plain, into, out]).projection;
    expect(cardOf(back)).toMatchObject({ proxyQuantity: 1 });
    expect(back.decks[0].proxyAllowed).toBe(true);
  });

  it("une modification qui laisse le même exemplaire dans le deck ne change aucun proxy", () => {
    const rename = ops.loanUpdate(clock, "ref:ref-loan-1", { notes: "x", lines: [{ ...impression, quantity: 1, deck: "id:1" }] });
    expect(cardOf(lineOf(proxied(), [borrow(), rename]).projection)).toMatchObject({ proxyQuantity: 0, borrowedQuantity: 1 });
  });

  it("un deck qui n'a pas la ligne ne change pas, et l'autorisation n'est pas rendue (le serveur ne touche à rien)", () => {
    const snap = proxied([], { deckCards: [] });
    const { projection } = lineOf(snap, [borrow(), give()]);
    expect(projection.deckCards.get("id:1")).toBeUndefined();
    expect(projection.decks[0]).toMatchObject({ proxyAllowed: false, pending: false });
  });

  it("R14 et deck inconnu : l'opération est inapplicable, aucun proxy ne bouge", () => {
    const toInventory = borrow({}, { inventory: "id:1" });
    const toGhost = ops.loanCreate(clock, "ref-ghost", {
      direction: "in",
      player: "id:2",
      lentOn: "2026-12-10",
      lines: [{ ...impression, quantity: 1, deck: "ref:deck-refuse" }],
    });
    const { projection } = lineOf(proxied(), [toInventory, toGhost]);
    expect(projection.loans).toEqual([]);
    expect(cardOf(projection)).toMatchObject({ proxyQuantity: 1 });
  });

  it("le miroir qui contient déjà l'emprunt fait foi : la création tranchée ne baisse pas les proxies une seconde fois", () => {
    // Le serveur a déjà baissé les proxies (3, 0) et rend l'emprunt ; la création tranchée reste dans `settled`.
    const snap = proxied([loanRow(12, [lineRow(1, 1, { deckId: 1 })], { direction: "in" })], {
      deckCards: [deckCardRow(1, 1, 3, 0)],
      refs: [{ ref: "ref-loan-1", id: 12, boundAt: "2026-12-17T10:00:00Z", kind: "loan" }],
    });
    const projection = project(snap, [], [borrow()]);
    expect(cardOf(projection)).toMatchObject({ proxyQuantity: 0, borrowedQuantity: 1 });
    expect(projection.loans).toHaveLength(1);
  });

  it("une opération tranchée dont le miroir n'est pas à jour s'applique, puis le miroir la reprend sans double effet", () => {
    const settledOnly = project(proxied(), [], [borrow()]);
    expect(cardOf(settledOnly)).toMatchObject({ proxyQuantity: 0 });
    expect(settledOnly.loans[0].pending).toBe(false);
    expect(settledOnly.decks[0].pending).toBe(false);
  });

  it("une ligne de deck écrite plus bas dans la file l'emporte : la quantité de proxies est absolue", () => {
    const write = ops.deckCardUpsert(clock, "id:1", { ...impression, quantity: 3, proxyQuantity: 1 });
    const { projection } = lineOf(proxied(), [borrow(), write]);
    // Les réels (2) couvrent l'emprunté (1) : il reste dans le deck.
    expect(cardOf(projection)).toMatchObject({ quantity: 3, proxyQuantity: 1, borrowedQuantity: 1 });
  });

  it("N18 (C23) : une ligne qui baisse sous son emprunté le laisse partir, sans proxy remis", () => {
    const allProxies = ops.deckCardUpsert(clock, "id:1", { ...impression, quantity: 3, proxyQuantity: 3 });
    const { projection } = lineOf(proxied(), [borrow(), allProxies]);
    expect(projection.loans[0]).toMatchObject({ running: true, outstanding: 1 });
    expect(projection.loans[0].lines).toEqual([expect.objectContaining({ deckKey: null, inventoryKey: null, quantity: 1, outstanding: 1 })]);
    expect(cardOf(projection)).toMatchObject({ quantity: 3, proxyQuantity: 3 });
    expect(projection.decks[0].borrowedCount).toBe(0);
    // Il reste dans « Mes prêts », seulement emprunté.
    expect(loansZone(lineOf(proxied(), [borrow(), allProxies]).line)).toMatchObject({ borrowed: 1 });
  });

  it("N19 (C23, D14) : l'emprunté garde sa place avant le prêté, qui passe sur « Non rangé »", () => {
    const loans = [
      loanRow(5, [lineRow(1, 1, { deckId: 1 })], { direction: "in" }),
      loanRow(6, [lineRow(1, 1, { deckId: 1 })]),
    ];
    // Le deck joue 3 réels, dont l'emprunté ; le prêté est l'un des 2 possédés.
    const snap = proxied(loans, { deckCards: [deckCardRow(1, 1, 3, 0)] });
    const lower = ops.deckCardUpsert(clock, "id:1", { ...impression, quantity: 1, proxyQuantity: 0 });
    const { projection } = lineOf(snap, [lower]);
    const lent = projection.loans.find((loan) => loan.id === 6)!;
    const borrowedLoan = projection.loans.find((loan) => loan.id === 5)!;
    expect(borrowedLoan.lines).toEqual([expect.objectContaining({ deckKey: "id:1", outstanding: 1 })]);
    expect(lent.lines).toEqual([expect.objectContaining({ deckKey: null, inventoryKey: "id:1", outstanding: 1 })]);
    expect(cardOf(projection)).toMatchObject({ borrowedQuantity: 1 });
    expect(cardOf(projection).lentQuantity).toBeUndefined();
  });

  it("C23 : les emprunts les plus récents quittent le deck d'abord, leurs retours restent sur la ligne d'origine", () => {
    const older = loanRow(5, [lineRow(1, 1, { deckId: 1 })], { direction: "in", lentOn: "2026-12-01" });
    const newer = loanRow(6, [lineRow(1, 2, { deckId: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }] })], {
      direction: "in",
      lentOn: "2026-12-08",
    });
    // Deux exemplaires non rendus (1 + 1) pour un seul réel : le plus récent cède.
    const snap = proxied([older, newer], { deckCards: [deckCardRow(1, 1, 1, 0)] });
    const { projection } = lineOf(snap);
    const byId = (id: number) => projection.loans.find((loan) => loan.id === id)!;
    expect(byId(6).lines).toEqual([
      expect.objectContaining({ deckKey: "id:1", quantity: 1, returns: [{ returnedOn: "2026-12-11", quantity: 1 }], outstanding: 0 }),
      expect.objectContaining({ deckKey: null, inventoryKey: null, quantity: 1, returns: [], outstanding: 1 }),
    ]);
    expect(byId(5).lines).toEqual([expect.objectContaining({ deckKey: "id:1", quantity: 1 })]);
  });

  it("N20 : la suppression du deck laisse courir l'emprunt, sans deck, et passe les prêtés sur « Non rangé »", () => {
    const loans = [
      loanRow(5, [lineRow(1, 1, { deckId: 1 })], { direction: "in" }),
      loanRow(6, [lineRow(1, 1, { deckId: 1 })]),
    ];
    const { projection } = lineOf(proxied(loans, { deckCards: [deckCardRow(1, 1, 3, 0)] }), [ops.deckDelete(clock, "id:1")]);
    expect(projection.decks).toEqual([]);
    expect(projection.loans.find((loan) => loan.id === 5)!.lines).toEqual([
      expect.objectContaining({ deckKey: null, inventoryKey: null, outstanding: 1 }),
    ]);
    expect(projection.loans.find((loan) => loan.id === 6)!.lines).toEqual([
      expect.objectContaining({ deckKey: null, inventoryKey: "id:1", outstanding: 1 }),
    ]);
  });

  it("C20 : une carte empruntée ne prélève rien dans le rangement du deck, ni ne se prête", () => {
    const { projection, line } = lineOf(proxied([loanRow(5, [lineRow(1, 1, { deckId: 1 })], { direction: "in" })], { deckCards: [deckCardRow(1, 1, 3, 0)] }));
    // 3 possédés : le deck en prélève 2 (ses réels possédés), 1 est libre.
    expect(availableStock(projection, impression)).toBe(1);
    expect(line.zones.find((zone) => zone.kind === "inventory")).toMatchObject({ count: 1 });
    expect(lentFromDeck(projection.loans, "id:1", impression)).toBe(0);
    expect(borrowedInDeck(projection.loans, "id:1", impression)).toBe(1);
  });
});
