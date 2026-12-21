import { afterEach, describe, expect, it } from "vitest";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { LentDeckError, LoanRefusedError } from "../../../src/offline/vtes/loanChecks";
import { readDeck, readDeckCards, readLoan, readLoans, readOverdueLoans, readPlayers, readStockLines } from "../../../src/offline/vtes/reads";
import { refreshLoans, refreshPlayers } from "../../../src/offline/vtes/refresh";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

/**
 * Lot 14b, C1 : les écritures de prêt (file, sans réseau), leurs refus locaux, la
 * lecture de `GET /prets` dans le miroir, le rejeu vers `POST /sync`, et D12 aux
 * écritures de parties et de tournois (jumelle TypeScript, avant la file).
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

async function boot(server: FakeServer = createFakeServer()) {
  const clock = manualTimers();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("loans"),
    autoRefresh: false,
    engine: { isOnline: () => true, lockName: null, timers: clock.timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  return { server, runtime };
}

const stockOf = (server: FakeServer, cardId: number, quantity: number) =>
  server.state.stock.set(`${cardId}|FR|${CARD_SET_ID}`, {
    card_id: cardId,
    language_code: "FR",
    card_set_id: CARD_SET_ID,
    quantity_owned: quantity,
    notes: null,
  });

/** Départ du plan : trois exemplaires dans « Non rangé », un deck qui en joue deux, une amie au carnet. */
function seed(server: FakeServer) {
  stockOf(server, 1, 3);
  server.state.decks.push({ id: 1, name: "Grinder", discriminator: "0002", client_ref: null, proxy_allowed: false, archived_at: null });
  server.state.deckCards.push({ deck_id: 1, card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 2, proxy_quantity: 0 });
  server.state.players.push({ id: 2, name: "Marc", is_me: false });
}

const line = (quantity: number, extra: object = {}) => ({
  cardId: 1,
  languageCode: "FR",
  cardSetId: CARD_SET_ID,
  quantity,
  ...extra,
});

const queued = async (runtime: VtesOfflineRuntime) => (await runtime.outbox.list()).map((entry) => entry.operation.type);

describe("GET /prets dans le miroir", () => {
  it("refreshLoans range les prêts, leurs lignes et leurs retours, et refreshPlayers le nombre de prêts", async () => {
    const { server, runtime } = await boot();
    seed(server);
    server.state.loans.push({
      id: 4,
      direction: "out",
      player_id: 2,
      lent_on: "2026-12-10",
      due_on: "2026-12-20",
      notes: "n",
      lines: [
        {
          card_id: 1,
          language_code: "FR",
          card_set_id: CARD_SET_ID,
          quantity: 2,
          inventory_id: 1,
          deck_id: null,
          returned_quantity: 1,
          returns: [{ returned_on: "2026-12-12", quantity: 1 }],
          card: { id: 1, vekn_id: 100001, name: "Élan vital", category: "library" },
        },
      ],
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-10T10:00:00Z",
    });
    server.state.players[1] = { ...server.state.players[1], loan_count: 1 } as never;

    expect(await refreshLoans(server.client, runtime.db)).toBe(1);
    expect(await refreshPlayers(server.client, runtime.db)).toBe(2);
    expect(await runtime.db.loans.toArray()).toEqual([
      {
        id: 4,
        direction: "out",
        playerId: 2,
        lentOn: "2026-12-10",
        dueOn: "2026-12-20",
        notes: "n",
        lines: [
          {
            cardId: 1,
            languageCode: "FR",
            cardSetId: CARD_SET_ID,
            quantity: 2,
            inventoryId: 1,
            deckId: null,
            returns: [{ returnedOn: "2026-12-12", quantity: 1 }],
            cardName: "Élan vital",
            category: "library",
          },
        ],
        createdAt: "2026-12-10T10:00:00Z",
        updatedAt: "2026-12-10T10:00:00Z",
      },
    ]);
    expect((await readPlayers(runtime.db)).find((player) => player.name === "Marc")?.loanCount).toBe(1);
  });

  it("le rafraîchissement complet lit les prêts, après les rangements, les decks et les joueurs", async () => {
    const { server, runtime } = await boot();
    seed(server);
    const report = await runtime.refresh();
    expect(report.errors).toEqual([]);
    const order = report.refreshed;
    expect(order).toContain("loans");
    expect(order.indexOf("loans")).toBeGreaterThan(order.indexOf("stock"));
    expect(order.indexOf("loans")).toBeGreaterThan(order.indexOf("decks"));
    expect(order.indexOf("loans")).toBeGreaterThan(order.indexOf("players"));
    expect(server.state.requests.some((request) => request.path === "/prets")).toBe(true);
  });

  it("un échec de GET /prets laisse le miroir tel qu'il était", async () => {
    const { server, runtime } = await boot();
    await runtime.db.loans.put({
      id: 1,
      direction: "in",
      playerId: 2,
      lentOn: "2026-12-10",
      dueOn: null,
      notes: null,
      lines: [],
      createdAt: "t",
      updatedAt: "t",
    });
    server.next.getStatus = 500;
    await expect(refreshLoans(server.client, runtime.db)).rejects.toThrow(/GET \/prets : HTTP 500/);
    expect(await runtime.db.loans.count()).toBe(1);
  });
});

describe("saisir, rendre, modifier et supprimer un prêt (D7)", () => {
  it("createLoan par nom : un player.create puis un loan.create, en une transaction, sans appel réseau", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    const before = server.state.requests.length;

    const created = await runtime.actions.createLoan({
      direction: "out",
      player: { name: "Julie" },
      lentOn: "2026-12-17",
      lines: [line(1)],
    });
    expect(created.key).toBe(`ref:${created.clientRef}`);
    expect(created.entries.map((entry) => entry.operation.type)).toEqual(["player.create", "loan.create"]);
    expect(await queued(runtime)).toEqual(["player.create", "loan.create"]);
    expect(server.state.requests.length).toBe(before); // §10 : jamais d'appel dans le chemin de saisie

    const [loan] = await readLoans(runtime.db);
    expect(loan).toMatchObject({ key: created.key, pending: true, direction: "out", outstanding: 1 });
    expect((await readPlayers(runtime.db)).map((player) => player.name)).toContain("Julie");
    expect(loan.playerKey).toBe(`ref:${(created.entries[0].operation as { client_ref: string }).client_ref}`);
  });

  it("createLoan par nom d'un joueur connu : aucun player.create", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    const created = await runtime.actions.createLoan({
      direction: "in",
      player: { name: " marc " },
      lentOn: "2026-12-17",
      lines: [line(2)],
    });
    expect(created.entries).toHaveLength(1);
    expect(await queued(runtime)).toEqual(["loan.create"]);
    expect((await readLoans(runtime.db, { direction: "in" }))[0].playerKey).toBe("id:2");
  });

  it("la langue de chaque ligne est résolue comme partout (saisie en minuscules)", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(1, { languageCode: "fr" })] });
    const [entry] = await runtime.outbox.list();
    expect((entry.operation as { data: { lines: Array<{ language_code: string }> } }).data.lines[0].language_code).toBe("FR");
  });

  it("rendre : un delta daté, le libre revient au dernier ; modifier ; supprimer", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    const a = runtime.actions;
    const { key } = await a.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-10", lines: [line(1)] });
    const free = async () => {
      const [stock] = await readStockLines(runtime.db);
      return stock.zones.find((zone) => zone.kind === "inventory")?.count;
    };
    expect(await free()).toBe(0);

    await a.returnLoan(key, { returnedOn: "2026-12-12", lines: [line(1)] });
    expect(await free()).toBe(1);
    expect(await readLoan(runtime.db, key)).toMatchObject({ outstanding: 0, running: false, returnedOn: "2026-12-12" });

    await a.updateLoan(key, { notes: "rendu", dueOn: null });
    expect(await readLoan(runtime.db, key)).toMatchObject({ notes: "rendu", dueOn: null });
    await a.deleteLoan(key);
    expect(await readLoans(runtime.db)).toEqual([]);
    expect(await queued(runtime)).toEqual(["loan.create", "loan.return", "loan.update", "loan.delete"]);
  });

  it("readOverdueLoans compte à la date donnée, file comprise", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-01", dueOn: "2026-12-10", lines: [line(1)] });
    expect(await readOverdueLoans(runtime.db, "2026-12-10")).toEqual([]);
    expect(await readOverdueLoans(runtime.db, "2026-12-11")).toHaveLength(1);
  });
});

describe("les refus hors ligne : rien n'est mis en file", () => {
  async function ready() {
    const booted = await boot();
    seed(booted.server);
    await booted.runtime.refresh();
    return booted;
  }

  const refused = async (runtime: VtesOfflineRuntime, action: Promise<unknown>, pattern: RegExp) => {
    await expect(action).rejects.toBeInstanceOf(LoanRefusedError);
    await expect(action).rejects.toThrow(pattern);
    expect(await queued(runtime)).toEqual([]);
  };

  it("R3 : « Moi » comme personne", async () => {
    const { runtime } = await ready();
    await refused(
      runtime,
      runtime.actions.createLoan({ direction: "out", player: "id:1", lentOn: "2026-12-17", lines: [line(1)] }),
      /« Moi »/,
    );
  });

  it("R4 : une date prévue ou un retour avant le prêt", async () => {
    const { runtime } = await ready();
    await refused(
      runtime,
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", dueOn: "2026-12-16", lines: [line(1)] }),
      /retour prévue/,
    );
    await refused(
      runtime,
      runtime.actions.createLoan({
        direction: "out",
        player: "id:2",
        lentOn: "2026-12-17",
        lines: [line(1, { returns: [{ returnedOn: "2026-12-16", quantity: 1 }] })],
      }),
      /retour précède/,
    );
  });

  it("R1 : au-delà des libres d'un rangement", async () => {
    const { runtime } = await ready();
    // 3 possédés, 2 joués par le deck : un seul libre.
    await refused(
      runtime,
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(2)] }),
      /libres insuffisants : 2 à prêter, 1 libre/,
    );
    await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(1)] });
    await expect(
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(1)] }),
    ).rejects.toThrow(/0 libre/);
  });

  it("R2 : au-delà des réels non prêtés d'un deck, un proxy ne se prête pas", async () => {
    const { server, runtime } = await boot();
    seed(server);
    server.state.deckCards[0] = { ...server.state.deckCards[0], quantity: 3, proxy_quantity: 1 };
    await runtime.refresh();
    await expect(
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(3, { deck: "id:1" })] }),
    ).rejects.toThrow(/n'a que 2 exemplaire\(s\) réel\(s\) non prêté\(s\)/);
    await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(2, { deck: "id:1" })] });
    await expect(
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(1, { deck: "id:1" })] }),
    ).rejects.toThrow(/0 exemplaire/);
  });

  it("un deck inconnu de l'appareil ne prête pas", async () => {
    const { runtime } = await ready();
    await refused(
      runtime,
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-17", lines: [line(1, { deck: "id:99" })] }),
      /n'est pas sur cet appareil/,
    );
  });

  it("un emprunt n'est contrôlé que sur la personne et les dates : aucun prélèvement", async () => {
    const { runtime } = await ready();
    await runtime.actions.createLoan({ direction: "in", player: "id:2", lentOn: "2026-12-17", lines: [line(40)] });
    expect(await queued(runtime)).toEqual(["loan.create"]);
  });

  it("R5 : un retour au-delà de ce qui court, ou d'une ligne absente, ou d'un prêt inconnu", async () => {
    const { runtime } = await ready();
    const { key } = await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-10", lines: [line(1)] });
    await expect(runtime.actions.returnLoan(key, { returnedOn: "2026-12-12", lines: [line(2)] })).rejects.toThrow(/2 exemplaire\(s\) rendu\(s\) pour 1/);
    await expect(
      runtime.actions.returnLoan(key, { returnedOn: "2026-12-12", lines: [{ ...line(1), cardId: 2 }] }),
    ).rejects.toThrow(/pas dans le prêt/);
    await expect(runtime.actions.returnLoan(key, { returnedOn: "2026-12-09", lines: [line(1)] })).rejects.toThrow(/retour précède/);
    await expect(runtime.actions.returnLoan("id:404", { returnedOn: "2026-12-12", lines: [line(1)] })).rejects.toThrow(
      /pas sur cet appareil/,
    );
    expect(await queued(runtime)).toEqual(["loan.create"]);
  });

  it("une modification des lignes se contrôle sur l'état final, sans compter ce que le prêt prélevait déjà", async () => {
    const { runtime } = await ready();
    const { key } = await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-10", lines: [line(1)] });
    // Passer de 1 à 1 ne dépasse pas : le prêt ne se compte pas deux fois.
    await runtime.actions.updateLoan(key, { lines: [line(1, { returns: [{ returnedOn: "2026-12-11", quantity: 1 }] })] });
    await expect(runtime.actions.updateLoan(key, { lines: [line(2)] })).rejects.toBeInstanceOf(LoanRefusedError);
    await expect(runtime.actions.updateLoan(key, { player: "id:1" })).rejects.toThrow(/« Moi »/);
    await expect(runtime.actions.updateLoan(key, { dueOn: "2026-12-01" })).rejects.toThrow(/retour prévue/);
  });

  it("une modification des notes n'est pas bloquée par un prélèvement que la file n'a pas tranché", async () => {
    const { runtime } = await ready();
    const { key } = await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-10", lines: [line(1)] });
    // Le deck monte à 3 réels dans la file : plus rien de libre, le prêt existant n'est pas pour autant refusé.
    await runtime.actions.saveDeckCard("id:1", { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 3 });
    await expect(runtime.actions.updateLoan(key, { notes: "ok" })).resolves.toBeDefined();
  });
});

describe("D12 : une partie de championnat avec un deck dont une carte est prêtée", () => {
  async function lent() {
    const booted = await boot();
    seed(booted.server);
    await booted.runtime.refresh();
    const loan = await booted.runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-01",
      lines: [line(1, { deck: "id:1" })],
    });
    const tournament = (tier: "standard" | "grand_prix" | "national_championship" | "continental_championship", extra: object = {}) =>
      booted.runtime.actions.createTournament({ name: `Tournoi ${tier}`, startDate: "2026-12-10", eventTier: tier, ...extra });
    const game = (tournamentKey: string, deck: string | null = "id:1") =>
      booted.runtime.actions.createGame({
        playedAt: "2026-12-10T19:00:00+01:00",
        tournament: tournamentKey as never,
        roundType: "preliminary",
        roundNumber: 1,
        playerCount: 4,
        participations: [{ player: "me", deck: deck as never, seat: 1 }, { player: "id:2", seat: 2 }],
      });
    return { ...booted, loan, tournament, game };
  }

  it("R7 : refusée en Grand Prix, en championnat national et continental, rien en file", async () => {
    const { runtime, tournament, game } = await lent();
    for (const tier of ["grand_prix", "national_championship", "continental_championship"] as const) {
      const { key } = await tournament(tier);
      const before = (await runtime.outbox.list()).length;
      await expect(game(key)).rejects.toBeInstanceOf(LentDeckError);
      await expect(game(key)).rejects.toThrow(/Grinder#0002 a une carte prêtée pendant le tournoi/);
      expect((await runtime.outbox.list()).length).toBe(before);
    }
  });

  it("N12 : acceptée dans un tournoi standard ; sans tournoi ; avec un autre deck (D16 : ma ligne seule)", async () => {
    const { runtime, tournament, game, server } = await lent();
    const standard = await tournament("standard");
    await expect(game(standard.key)).resolves.toBeDefined();
    const gp = await tournament("grand_prix");
    server.state.decks.push({ id: 3, name: "Autre", discriminator: "0003", client_ref: null, proxy_allowed: false, archived_at: null });
    await runtime.refresh();
    await expect(game(gp.key, "id:3")).resolves.toBeDefined();
    await expect(game(gp.key, null)).resolves.toBeDefined();
  });

  it("une partie amicale hors tournoi n'est pas contrôlée", async () => {
    const { runtime } = await lent();
    await expect(
      runtime.actions.createGame({
        playedAt: "2026-12-10T19:00:00+01:00",
        playerCount: 3,
        participations: [{ player: "me", deck: "id:1" }],
      }),
    ).resolves.toBeDefined();
  });

  it("N13 : une carte rendue le jour même du tournoi est revenue à temps ; rendue le lendemain, non", async () => {
    const { runtime, loan, tournament, game } = await lent();
    const gp = await tournament("grand_prix");
    await runtime.actions.returnLoan(loan.key, { returnedOn: "2026-12-11", lines: [line(1, { deck: "id:1" })] });
    await expect(game(gp.key)).rejects.toBeInstanceOf(LentDeckError);
    // Le retour est corrigé au jour du tournoi (loan.update, la seule façon de corriger un retour).
    await runtime.actions.updateLoan(loan.key, {
      lines: [line(1, { deck: "id:1", returns: [{ returnedOn: "2026-12-10", quantity: 1 }] })],
    });
    await expect(game(gp.key)).resolves.toBeDefined();
  });

  it("R7 : un tournoi standard passé en Grand Prix, ou dont les dates changent, est refusé s'il joue le deck", async () => {
    const { runtime, tournament, game } = await lent();
    const standard = await tournament("standard");
    await game(standard.key);
    await expect(runtime.actions.updateTournament(standard.key, { eventTier: "grand_prix" })).rejects.toBeInstanceOf(LentDeckError);
    await expect(runtime.actions.updateTournament(standard.key, { name: "Renommé" })).resolves.toBeDefined();
    const national = await tournament("national_championship", { startDate: "2026-11-20" });
    await expect(runtime.actions.updateTournament(national.key, { startDate: "2026-12-10" })).resolves.toBeDefined();
  });

  it("une partie déplacée vers un championnat, ou dont la table change de deck, est jugée à son tour", async () => {
    const { runtime, tournament, game } = await lent();
    const standard = await tournament("standard");
    const gp = await tournament("grand_prix");
    const played = await game(standard.key);
    await expect(runtime.actions.updateGame(played.key, { fields: { tournament: gp.key } })).rejects.toBeInstanceOf(LentDeckError);
    // Une modification qui ne touche ni la table ni le tournoi est sans contrôle local.
    await expect(runtime.actions.updateGame(played.key, { fields: { notes: "x" } })).resolves.toBeDefined();
    await expect(
      runtime.actions.updateGame(played.key, { table: [{ player: "me", deck: "id:1" }, { player: "id:2" }] }),
    ).resolves.toBeDefined();
    const inGp = await game(gp.key, null);
    await expect(
      runtime.actions.updateGame(inGp.key, { table: [{ player: "me", deck: "id:1" }, { player: "id:2" }] }),
    ).rejects.toBeInstanceOf(LentDeckError);
  });

  it("R8 : un prêt depuis le deck qui couvre une partie de Grand Prix déjà saisie est refusé, daté du lendemain il passe", async () => {
    const { server, runtime, tournament, game } = await boot().then(async (booted) => {
      seed(booted.server);
      await booted.runtime.refresh();
      return {
        ...booted,
        tournament: (tier: "grand_prix") =>
          booted.runtime.actions.createTournament({ name: "GP", startDate: "2026-12-10", eventTier: tier }),
        game: (tournamentKey: string) =>
          booted.runtime.actions.createGame({
            playedAt: "2026-12-10T19:00:00+01:00",
            tournament: tournamentKey as never,
            roundType: "preliminary",
            roundNumber: 1,
            playerCount: 4,
            participations: [{ player: "me", deck: "id:1", seat: 1 }, { player: "id:2", seat: 2 }],
          }),
      };
    });
    expect(server).toBeDefined();
    const gp = await tournament("grand_prix");
    await game(gp.key);
    await expect(
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-01", lines: [line(1, { deck: "id:1" })] }),
    ).rejects.toThrow(/Tournoi « GP » : Grinder#0002 a une carte prêtée/);
    // Prêté le lendemain d'un tournoi d'un jour : le tournoi est passé.
    await expect(
      runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-11", lines: [line(1, { deck: "id:1" })] }),
    ).resolves.toBeDefined();
    // Prêté puis rendu avant le tournoi : sans effet non plus.
    await expect(
      runtime.actions.createLoan({
        direction: "out",
        player: "id:2",
        lentOn: "2026-12-01",
        lines: [line(1, { deck: "id:1", returns: [{ returnedOn: "2026-12-09", quantity: 1 }] })],
      }),
    ).resolves.toBeDefined();
  });
});

describe("D14 hors ligne : une ligne de deck écrite sous ses exemplaires prêtés", () => {
  it("le deck garde ce qu'il peut, le reste reste prêté depuis « Non rangé »", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    const { key } = await runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-01",
      lines: [line(2, { deck: "id:1" })],
    });
    await runtime.actions.saveDeckCard("id:1", { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1 });
    const loan = (await readLoan(runtime.db, key))!;
    expect(loan.lines.map((item) => [item.deckKey, item.inventoryKey, item.outstanding])).toEqual([
      ["id:1", null, 1],
      [null, "id:1", 1],
    ]);
    expect((await readDeck(runtime.db, "id:1"))?.lentCount).toBe(1);
    expect((await readDeckCards(runtime.db, "id:1"))[0]).toMatchObject({ quantity: 1, lentQuantity: 1 });
  });
});

describe("le rejeu d'une file de prêts vers /sync", () => {
  it("player.create, loan.create, loan.return, loan.update puis loan.delete : tout appliqué, la clé du prêt reste ref:<uuid>", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    const a = runtime.actions;
    const created = await a.createLoan({ direction: "out", player: { name: "Julie" }, lentOn: "2026-12-10", lines: [line(1)] });
    await a.returnLoan(created.key, { returnedOn: "2026-12-12", lines: [line(1)] });
    const second = await a.createLoan({ direction: "in", player: "id:2", lentOn: "2026-12-11", lines: [line(2)] });
    await a.updateLoan(second.key, { notes: "pour le tournoi" });

    const summary = await runtime.engine.flush();
    expect(summary).toMatchObject({ result: "drained", sent: 5, applied: 5, rejected: 0 });
    const sent = (server.state.requests.find((request) => request.path === "/sync")!.body as { operations: Array<{ type: string }> }).operations;
    expect(sent.map((op) => op.type)).toEqual(["player.create", "loan.create", "loan.return", "loan.create", "loan.update"]);

    // La correspondance référence -> identifiant est rangée avec son genre.
    expect(await runtime.db.refs.get(created.clientRef)).toMatchObject({ id: 1, kind: "loan" });
    expect(await runtime.db.refs.get(second.clientRef)).toMatchObject({ id: 2, kind: "loan" });
    // Avant la relecture, les opérations tranchées restent projetées, sous la même clé.
    expect((await readLoans(runtime.db)).map((loan) => [loan.key, loan.pending])).toEqual([
      [created.key, false],
      [second.key, false],
    ]);

    const report = await runtime.refresh();
    expect(report).toMatchObject({ complete: true, errors: [] });
    expect(await runtime.db.settled.count()).toBe(0);
    expect(await runtime.db.loans.count()).toBe(2);
    const loans = await readLoans(runtime.db);
    expect(loans.map((loan) => loan.key).sort()).toEqual([created.key, second.key].sort());
    expect(loans.find((loan) => loan.key === created.key)).toMatchObject({ id: 1, outstanding: 0, running: false });
    expect(loans.find((loan) => loan.key === second.key)).toMatchObject({ id: 2, notes: "pour le tournoi", direction: "in" });

    await a.deleteLoan(created.key);
    await runtime.engine.flush();
    await runtime.refresh();
    expect((await readLoans(runtime.db)).map((loan) => loan.key)).toEqual([second.key]);
  });

  it("une opération de prêt refusée par le serveur sort de la projection, sans état local à défaire", async () => {
    const { server, runtime } = await boot();
    seed(server);
    await runtime.refresh();
    server.state.refusedTypes.add("loan.create");
    await runtime.actions.createLoan({ direction: "out", player: "id:2", lentOn: "2026-12-10", lines: [line(1)] });
    expect(await readLoans(runtime.db)).toHaveLength(1);
    await runtime.engine.flush();
    expect(await runtime.outbox.counts()).toMatchObject({ rejected: 1, pending: 0 });
    expect(await readLoans(runtime.db)).toEqual([]);
    const [stock] = await readStockLines(runtime.db);
    expect(stock.zones.some((zone) => zone.kind === "loans")).toBe(false);
  });
});
