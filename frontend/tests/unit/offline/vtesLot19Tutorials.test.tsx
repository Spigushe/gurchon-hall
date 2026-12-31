import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { describeOperation, type DescribeContext } from "../../../src/features/sync/describeOperation";
import { CORE_STORES_V1, CORE_STORES_V2, OfflineCoreDb } from "../../../src/offline/core/db";
import { Outbox } from "../../../src/offline/core/outbox";
import {
  VtesOfflineDb,
  VTES_STORES_V1,
  VTES_STORES_V2,
  VTES_STORES_V3,
  VTES_STORES_V4,
  VTES_STORES_V5,
  VTES_STORES_V6,
  VTES_STORES_V7,
  VTES_STORES_V8,
  VTES_STORES_V9,
  VTES_STORES_V10,
  type TutorialProgressRow,
} from "../../../src/offline/vtes/db";
import { isTutorialOperation, operationFamily } from "../../../src/offline/vtes/families";
import * as ops from "../../../src/offline/vtes/operations";
import { project, type Snapshot } from "../../../src/offline/vtes/overlay";
import { readProjection, readTutorialProgress } from "../../../src/offline/vtes/reads";
import { refreshTutorialProgress } from "../../../src/offline/vtes/refresh";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import {
  ADD_CARD_TUTORIAL_KEY,
  DISCOVER_TUTORIAL_KEY,
  TUTORIAL_KEYS,
  mergeTutorialStatus,
  shouldProposeDiscovery,
} from "../../../src/offline/vtes/tutorials";
import type { TutorialStatus, VtesOperation } from "../../../src/offline/vtes/types";
import { useShouldProposeDiscovery, useTutorialProgress } from "../../../src/offline/vtes/useTutorialProgress";
import { VtesOfflineProvider } from "../../../src/offline/vtes/VtesOfflineProvider";
import { CARD_SET_ID, createFakeServer, type FakeServer } from "./fakeServer";
import { freshDbName, manualTimers, restoreNavigatorOnLine } from "./helpers";

/**
 * Lot 19, A9 : la couche locale de la progression des tutoriels. La règle de
 * fusion (le plus avancé l'emporte), la surcouche, le miroir `tutorialProgress`
 * (version 11 de la base), l'action `recordTutorial` (une transaction : miroir et
 * file), le rejeu, le refus de plafond, la purge et le hook de lecture.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `dddddddd-1900-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-12-19T10:00:00.000+01:00",
};

const runtimes: VtesOfflineRuntime[] = [];

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
  restoreNavigatorOnLine();
});

function boot(options: { online?: boolean; dbName?: string; server?: FakeServer } = {}) {
  const server = options.server ?? createFakeServer();
  const state = { online: options.online ?? false };
  const runtime = createVtesOffline({
    client: server.client,
    dbName: options.dbName ?? freshDbName("lot19"),
    autoRefresh: false,
    clock,
    engine: { isOnline: () => state.online, lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  return { server, runtime, state };
}

const row = (tutorialKey: string, status: TutorialStatus): TutorialProgressRow => ({
  tutorialKey,
  status,
  createdAt: "2026-12-18T09:00:00Z",
  updatedAt: "2026-12-18T09:00:00Z",
});

const STATUSES: TutorialStatus[] = ["dismissed", "completed"];

describe("règle de fusion : le plus avancé l'emporte", () => {
  it("une table de tous les cas, sans régression", () => {
    expect(mergeTutorialStatus(undefined, "dismissed")).toBe("dismissed");
    expect(mergeTutorialStatus(undefined, "completed")).toBe("completed");
    expect(mergeTutorialStatus("dismissed", "dismissed")).toBe("dismissed");
    expect(mergeTutorialStatus("dismissed", "completed")).toBe("completed");
    expect(mergeTutorialStatus("completed", "dismissed")).toBe("completed");
    expect(mergeTutorialStatus("completed", "completed")).toBe("completed");
  });

  it("est idempotente : renvoyer le même statut ne change rien", () => {
    for (const current of [undefined, ...STATUSES]) {
      for (const incoming of STATUSES) {
        const once = mergeTutorialStatus(current, incoming);
        expect(mergeTutorialStatus(once, incoming)).toBe(once);
      }
    }
  });

  it("est indifférente à l'ordre : toutes les séquences d'un même multiensemble aboutissent au même état", () => {
    const orderings = (items: TutorialStatus[]): TutorialStatus[][] =>
      items.length <= 1
        ? [items]
        : items.flatMap((item, index) =>
            orderings([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]),
          );
    const fold = (sequence: TutorialStatus[]) =>
      sequence.reduce<TutorialStatus | undefined>((state, status) => mergeTutorialStatus(state, status), undefined);
    for (const items of [
      ["dismissed", "completed", "dismissed"],
      ["dismissed", "dismissed", "completed", "completed"],
      ["dismissed", "dismissed"],
    ] as TutorialStatus[][]) {
      const results = new Set(orderings(items).map(fold));
      expect(results.size).toBe(1);
      expect(results.has(items.includes("completed") ? "completed" : "dismissed")).toBe(true);
    }
  });
});

describe("clés et proposition du premier lancement", () => {
  it("les clés sont celles d'A5, de la forme que le serveur exige", () => {
    expect(DISCOVER_TUTORIAL_KEY).toBe("decouvrir-l-application");
    expect(ADD_CARD_TUTORIAL_KEY).toBe("ajouter-une-carte");
    for (const key of TUTORIAL_KEYS) {
      expect(key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(key.length).toBeLessThanOrEqual(64);
    }
  });

  it("se propose sans ligne pour « découvrir l'application », quel que soit le statut des autres", () => {
    expect(shouldProposeDiscovery(new Map())).toBe(true);
    expect(shouldProposeDiscovery(new Map([[ADD_CARD_TUTORIAL_KEY, "completed"]]))).toBe(true);
  });

  it("ne se propose plus dès qu'une issue existe, quitté compris, et pas avant la première lecture", () => {
    expect(shouldProposeDiscovery(new Map([[DISCOVER_TUTORIAL_KEY, "dismissed"]]))).toBe(false);
    expect(shouldProposeDiscovery(new Map([[DISCOVER_TUTORIAL_KEY, "completed"]]))).toBe(false);
    expect(shouldProposeDiscovery(undefined)).toBe(false);
  });
});

describe("l'opération tutorial.record", () => {
  it("a la forme du contrat, sans champ en trop", () => {
    expect(ops.tutorialRecord(clock, DISCOVER_TUTORIAL_KEY, "completed")).toEqual({
      type: "tutorial.record",
      operation_id: expect.stringMatching(/^dddddddd-1900-/),
      recorded_at: "2026-12-19T10:00:00.000+01:00",
      tutorial_key: "decouvrir-l-application",
      data: { status: "completed" },
    });
  });

  it("appartient à sa propre famille, que seul le miroir des tutoriels reprend", () => {
    expect(operationFamily("tutorial.record")).toBe("tutorial");
    expect(isTutorialOperation("tutorial.record")).toBe(true);
    expect(isTutorialOperation("stock.upsert")).toBe(false);
  });

  it("se décrit en français pour l'écran Synchronisation", () => {
    const ctx = {} as DescribeContext;
    const describe = (key: string, status: TutorialStatus) =>
      describeOperation(ops.tutorialRecord(clock, key, status) as VtesOperation, ctx);
    expect(describe(DISCOVER_TUTORIAL_KEY, "completed")).toBe("Tutoriel « Découvrir l'application » : terminé");
    expect(describe(ADD_CARD_TUTORIAL_KEY, "dismissed")).toBe(
      "Tutoriel « Ajouter une carte à sa collection » : quitté",
    );
    // Une clé d'une version plus récente du client se lit telle quelle, sans lever.
    expect(describe("trier-les-decks", "dismissed")).toBe("Tutoriel « trier-les-decks » : quitté");
    expect(describe("constructor", "completed")).toBe("Tutoriel « constructor » : terminé");
  });
});

describe("projection : un tutorial.record en file se lit tout de suite", () => {
  const snapshot = (tutorialProgress: TutorialProgressRow[] = []): Snapshot => ({
    stock: [],
    decks: [],
    deckCards: [],
    cards: [],
    refs: [],
    tutorialProgress,
  });
  const record = (key: string, status: TutorialStatus) => ops.tutorialRecord(clock, key, status);

  it("sans miroir ni file, aucune issue", () => {
    expect(project(snapshot(), []).tutorials.size).toBe(0);
    expect(project({ stock: [], decks: [], deckCards: [], cards: [], refs: [] }, []).tutorials.size).toBe(0);
  });

  it("l'opération en file crée l'issue, marquée en attente", () => {
    const { tutorials } = project(snapshot(), [record(DISCOVER_TUTORIAL_KEY, "dismissed")]);
    expect(tutorials.get(DISCOVER_TUTORIAL_KEY)).toEqual({
      key: DISCOVER_TUTORIAL_KEY,
      status: "dismissed",
      pending: true,
    });
  });

  it("le plus avancé l'emporte sur le miroir, dans les deux sens", () => {
    const completed = snapshot([row(DISCOVER_TUTORIAL_KEY, "completed")]);
    expect(project(completed, [record(DISCOVER_TUTORIAL_KEY, "dismissed")]).tutorials.get(DISCOVER_TUTORIAL_KEY)).toEqual({
      key: DISCOVER_TUTORIAL_KEY,
      status: "completed",
      pending: false, // rien d'avancé : la ligne du serveur reste telle quelle
    });
    const dismissed = snapshot([row(DISCOVER_TUTORIAL_KEY, "dismissed")]);
    expect(project(dismissed, [record(DISCOVER_TUTORIAL_KEY, "completed")]).tutorials.get(DISCOVER_TUTORIAL_KEY)).toEqual({
      key: DISCOVER_TUTORIAL_KEY,
      status: "completed",
      pending: true,
    });
  });

  it("l'ordre de la file ne change pas le résultat", () => {
    const a = project(snapshot(), [record("x", "dismissed"), record("x", "completed")]).tutorials.get("x");
    const b = project(snapshot(), [record("x", "completed"), record("x", "dismissed")]).tutorials.get("x");
    expect(a?.status).toBe("completed");
    expect(b?.status).toBe("completed");
  });

  it("une opération tranchée se lit sans marque d'attente, avant la file", () => {
    const { tutorials } = project(snapshot(), [record("y", "dismissed")], [record("y", "completed")]);
    expect(tutorials.get("y")).toEqual({ key: "y", status: "completed", pending: false });
  });

  it("deux tutoriels restent indépendants", () => {
    const { tutorials } = project(snapshot([row("a", "completed")]), [record("b", "dismissed")]);
    expect([...tutorials.entries()].map(([key, tutorial]) => [key, tutorial.status])).toEqual([
      ["a", "completed"],
      ["b", "dismissed"],
    ]);
  });
});

describe("recordTutorial : une transaction, miroir et file, sans réseau", () => {
  it("hors ligne, range l'opération et fusionne le miroir, sans aucun appel réseau", async () => {
    const { server, runtime } = boot();
    const entry = await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");

    expect(server.state.requests).toEqual([]);
    expect(entry).toMatchObject({ type: "tutorial.record", state: "pending" });
    expect(entry?.operation).toMatchObject({
      type: "tutorial.record",
      tutorial_key: DISCOVER_TUTORIAL_KEY,
      data: { status: "dismissed" },
    });
    expect(entry?.operationId).toBe(entry?.operation.operation_id);
    expect(await runtime.db.tutorialProgress.toArray()).toEqual([
      {
        tutorialKey: DISCOVER_TUTORIAL_KEY,
        status: "dismissed",
        createdAt: "2026-12-19T10:00:00.000+01:00",
        updatedAt: "2026-12-19T10:00:00.000+01:00",
      },
    ]);
    expect((await runtime.outbox.list()).map((item) => item.type)).toEqual(["tutorial.record"]);
    expect([...(await readTutorialProgress(runtime.db))]).toEqual([[DISCOVER_TUTORIAL_KEY, "dismissed"]]);
    // Le miroir porte déjà l'issue (A9) : la file n'apporte rien de plus, la ligne n'est pas « en attente ».
    expect((await readProjection(runtime.db)).tutorials.get(DISCOVER_TUTORIAL_KEY)).toEqual({
      key: DISCOVER_TUTORIAL_KEY,
      status: "dismissed",
      pending: false,
    });
  });

  it("monte de « quitté » à « terminé », en gardant la première date du miroir", async () => {
    const { runtime } = boot();
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");

    expect([...(await readTutorialProgress(runtime.db))]).toEqual([[DISCOVER_TUTORIAL_KEY, "completed"]]);
    expect((await runtime.outbox.list()).map((item) => (item.operation as { data: { status: string } }).data.status)).toEqual([
      "dismissed",
      "completed",
    ]);
  });

  it("ne régresse jamais : un « quitté » après un « terminé » ne met rien en file", async () => {
    const { runtime } = boot();
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    expect(await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed")).toBeNull();
    expect(await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed")).toBeNull();

    expect(await runtime.outbox.list()).toHaveLength(1);
    expect((await runtime.db.tutorialProgress.get(DISCOVER_TUTORIAL_KEY))?.status).toBe("completed");
  });

  it("ne régresse pas non plus contre une ligne que le serveur a rendue", async () => {
    const { runtime } = boot();
    await runtime.db.tutorialProgress.put(row(DISCOVER_TUTORIAL_KEY, "completed"));
    expect(await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed")).toBeNull();
    expect(await runtime.outbox.list()).toEqual([]);
    expect(await runtime.db.tutorialProgress.get(DISCOVER_TUTORIAL_KEY)).toEqual(row(DISCOVER_TUTORIAL_KEY, "completed"));
  });

  it("une clé tient ses issues à part de l'autre", async () => {
    const { runtime } = boot();
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    await runtime.actions.recordTutorial(ADD_CARD_TUTORIAL_KEY, "dismissed");
    expect([...(await readTutorialProgress(runtime.db))].sort()).toEqual([
      [ADD_CARD_TUTORIAL_KEY, "dismissed"],
      [DISCOVER_TUTORIAL_KEY, "completed"],
    ]);
  });

  it("est atomique : si la mise en file échoue, le miroir n'est pas touché", async () => {
    const reused = "eeeeeeee-1900-4000-8000-000000000001";
    const fixed: ops.OperationClock = { newId: () => reused, now: () => "2026-12-19T10:00:00.000+01:00" };
    const server = createFakeServer();
    const runtime = createVtesOffline({
      client: server.client,
      dbName: freshDbName("lot19-atomic"),
      autoRefresh: false,
      clock: fixed,
      engine: { isOnline: () => false, lockName: null, timers: manualTimers().timers },
    });
    runtimes.push(runtime);

    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    // Même clé d'idempotence : la file la refuse, et la montée du miroir est annulée avec elle.
    await expect(runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed")).rejects.toThrow(/already queued/);
    expect((await runtime.db.tutorialProgress.get(DISCOVER_TUTORIAL_KEY))?.status).toBe("dismissed");
    expect(await runtime.outbox.list()).toHaveLength(1);
  });
});

describe("rejeu vers /sync", () => {
  it("rejoue l'issue au retour du réseau : le serveur la garde, la file se vide", async () => {
    const { server, runtime, state } = boot();
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    expect(server.state.tutorials.size).toBe(0);

    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 1, applied: 1, rejected: 0 });
    expect(server.state.tutorials.get(DISCOVER_TUTORIAL_KEY)).toMatchObject({ status: "completed" });
    expect(await runtime.outbox.list()).toEqual([]);
    // Tranchée, elle reste lue (sans marque d'attente) jusqu'au rafraîchissement.
    expect((await readProjection(runtime.db)).tutorials.get(DISCOVER_TUTORIAL_KEY)).toMatchObject({
      status: "completed",
      pending: false,
    });
  });

  it("idempotent : une réponse perdue fait rejouer la même clé, sans second effet", async () => {
    const { server, runtime } = boot({ online: true });
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    server.next.loseResponse = true;
    await runtime.engine.flush(); // le serveur a appliqué, la réponse s'est perdue
    expect(server.state.tutorials.size).toBe(1);
    expect(await runtime.outbox.list()).toHaveLength(1);

    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", replayed: 1, rejected: 0 });
    expect(await runtime.outbox.list()).toEqual([]);
    expect(server.state.tutorials.size).toBe(1);
    const sentIds = server.state.requests
      .filter((request) => request.path === "/sync")
      .flatMap((request) => (request.body as { operations: Array<{ operation_id: string }> }).operations)
      .map((operation) => operation.operation_id);
    expect(new Set(sentIds).size).toBe(1);
  });

  it("deux appareils aboutissent au même état, quel que soit l'ordre de leurs synchronisations", async () => {
    for (const order of [
      ["dismissed", "completed"],
      ["completed", "dismissed"],
    ] as const) {
      const server = createFakeServer();
      const phone = boot({ server });
      const laptop = boot({ server });
      await phone.runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
      await laptop.runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
      const devices = { dismissed: phone, completed: laptop };
      for (const status of order) {
        devices[status].state.online = true;
        await devices[status].runtime.engine.flush();
      }
      expect(server.state.tutorials.get(DISCOVER_TUTORIAL_KEY)?.status).toBe("completed");
      // Chaque appareil relit le même état au rafraîchissement.
      for (const device of [phone, laptop]) {
        await device.runtime.refresh();
        expect([...(await readTutorialProgress(device.runtime.db))]).toEqual([[DISCOVER_TUTORIAL_KEY, "completed"]]);
      }
    }
  });
});

describe("refus du plafond (conflict)", () => {
  it("reste en « refusées », sans renvoi automatique, et ne bloque pas le reste de la file", async () => {
    const { server, runtime, state } = boot();
    server.state.tutorialLimit = 0;
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 2 });

    state.online = true;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 2, applied: 1, rejected: 1 });
    const [refused] = await runtime.outbox.list("rejected");
    expect(refused).toMatchObject({ type: "tutorial.record", rejection: { code: "conflict" } });
    expect(server.state.stock.size).toBe(1);

    // Aucune boucle : un nouveau rejeu n'envoie rien, la refusée attend la décision de l'utilisateur.
    const before = server.state.requests.length;
    expect(await runtime.engine.flush()).toMatchObject({ result: "drained", sent: 0 });
    expect(server.state.requests).toHaveLength(before);
    expect(await runtime.outbox.counts()).toMatchObject({ pending: 0, rejected: 1 });
  });

  it("l'opération refusée n'a plus d'effet : le miroir relu ne garde pas l'issue que le serveur n'a pas", async () => {
    const { server, runtime, state } = boot();
    server.state.tutorialLimit = 0;
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    state.online = true;
    await runtime.engine.flush();
    await runtime.refresh();

    expect(await runtime.db.tutorialProgress.count()).toBe(0);
    expect((await readTutorialProgress(runtime.db)).size).toBe(0);
    // L'utilisateur peut abandonner la saisie : la file est alors propre.
    const [refused] = await runtime.outbox.list("rejected");
    await runtime.outbox.discard(refused.operationId);
    expect(await runtime.outbox.list()).toEqual([]);
  });

  it("une clé déjà connue passe malgré le plafond (il ne joue que pour une clé nouvelle)", async () => {
    const { server, runtime } = boot({ online: true });
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    await runtime.engine.flush();
    server.state.tutorialLimit = 1;
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    expect(await runtime.engine.flush()).toMatchObject({ applied: 1, rejected: 0 });
    expect(server.state.tutorials.get(DISCOVER_TUTORIAL_KEY)?.status).toBe("completed");
  });
});

describe("miroir : GET /moi/tutoriels", () => {
  it("remplit `tutorialProgress` avec les dates du serveur, et l'étape figure au rapport", async () => {
    const { server, runtime } = boot({ online: true });
    server.state.tutorials.set(DISCOVER_TUTORIAL_KEY, {
      tutorial_key: DISCOVER_TUTORIAL_KEY,
      status: "completed",
      created_at: "2026-12-10T08:00:00Z",
      updated_at: "2026-12-11T08:00:00Z",
    });
    const report = await runtime.refresh();

    expect(report).toMatchObject({ complete: true, errors: [], authRequired: false });
    expect(report.refreshed).toContain("tutorialProgress");
    expect(await runtime.db.tutorialProgress.toArray()).toEqual([
      {
        tutorialKey: DISCOVER_TUTORIAL_KEY,
        status: "completed",
        createdAt: "2026-12-10T08:00:00Z",
        updatedAt: "2026-12-11T08:00:00Z",
      },
    ]);
  });

  it("remplace le miroir d'un bloc : une ligne que le serveur n'a plus disparaît", async () => {
    const { server, runtime } = boot({ online: true });
    await runtime.db.tutorialProgress.put(row("ancien", "completed"));
    server.state.tutorials.set("nouveau", {
      tutorial_key: "nouveau",
      status: "dismissed",
      created_at: "t",
      updated_at: "t",
    });
    await runtime.refresh();
    expect((await runtime.db.tutorialProgress.toArray()).map((item) => item.tutorialKey)).toEqual(["nouveau"]);
  });

  it("reprend les opérations tranchées de sa famille, et seulement elles", async () => {
    const { server, runtime, state } = boot();
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 1 });
    state.online = true;
    await runtime.engine.flush();
    expect((await runtime.db.settled.toArray()).map((entry) => entry.type).sort()).toEqual(["stock.upsert", "tutorial.record"]);

    await refreshTutorialProgress(server.client, runtime.db);
    expect((await runtime.db.settled.toArray()).map((entry) => entry.type)).toEqual(["stock.upsert"]);
    expect([...(await readTutorialProgress(runtime.db))]).toEqual([[DISCOVER_TUTORIAL_KEY, "completed"]]);
  });

  it("une lecture qui échoue (401 ou serveur) ne touche pas au miroir, et ne bloque pas les autres", async () => {
    const { server, runtime } = boot({ online: true });
    await runtime.db.tutorialProgress.put(row(DISCOVER_TUTORIAL_KEY, "dismissed"));
    const original = server.client.GET;
    const failing = {
      ...server.client,
      GET: ((path: string, init: never) =>
        path === "/moi/tutoriels"
          ? Promise.resolve({ data: undefined, response: new Response("{}", { status: 401 }) })
          : (original as (p: string, i: never) => Promise<unknown>)(path, init)) as never,
    };
    await expect(refreshTutorialProgress(failing as never, runtime.db)).rejects.toThrow(/authentification requise/);
    expect(await runtime.db.tutorialProgress.count()).toBe(1);
  });

  it("le rafraîchissement signale la reconnexion sur 401 sans effacer les autres miroirs", async () => {
    const { server, runtime } = boot({ online: true });
    const original = server.client.GET;
    (server.client as { GET: unknown }).GET = ((path: string, init: never) =>
      path === "/moi/tutoriels"
        ? Promise.resolve({ data: undefined, response: new Response("{}", { status: 401 }) })
        : (original as (p: string, i: never) => Promise<unknown>)(path, init)) as never;
    const report = await runtime.refresh();
    expect(report.authRequired).toBe(true);
    expect(report.refreshed).toContain("games");
    expect(report.refreshed).not.toContain("tutorialProgress");
  });
});

describe("déconnexion confirmée : la progression part avec la base du compte", () => {
  it("`purge()` supprime le miroir et la file, et une base rouverte est vide", async () => {
    const dbName = freshDbName("lot19-purge");
    const { runtime } = boot({ dbName });
    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    await runtime.db.tutorialProgress.put(row(ADD_CARD_TUTORIAL_KEY, "dismissed"));
    expect(await runtime.db.tutorialProgress.count()).toBe(2);

    await runtime.purge();

    const reopened = new VtesOfflineDb(dbName);
    try {
      expect(await reopened.tutorialProgress.count()).toBe(0);
      expect(await reopened.outbox.count()).toBe(0);
      expect((await readTutorialProgress(reopened)).size).toBe(0);
    } finally {
      reopened.close();
    }
  });
});

/** Base au schéma de la v2.4 (versions 1 à 10) : l'« ancien code » d'avant le Lot 19. */
class Lot18Db extends OfflineCoreDb {
  constructor(name: string) {
    super(name);
    this.version(1).stores({ ...CORE_STORES_V1, ...VTES_STORES_V1 });
    this.version(2).stores({ ...CORE_STORES_V2 });
    this.version(3).stores({ ...VTES_STORES_V2 });
    this.version(4).stores({ ...VTES_STORES_V3 });
    this.version(5).stores({ ...VTES_STORES_V4 });
    this.version(6).stores({ ...VTES_STORES_V5 });
    this.version(7).stores({ ...VTES_STORES_V6 });
    this.version(8).stores({ ...VTES_STORES_V7 });
    this.version(9).stores({ ...VTES_STORES_V8 });
    this.version(10).stores({ ...VTES_STORES_V9 });
    this.version(11).stores({ ...VTES_STORES_V10 });
  }
}

/** Un téléphone de la v2.5 : miroirs remplis, file saisie hors ligne (dont une refusée), une opération tranchée, une correspondance. */
async function seedLot18(name: string) {
  const before = new Lot18Db(name);
  const outbox = new Outbox<VtesOperation>(before, { retainSettled: true });
  await before.table("inventories").put({
    id: 1, name: "Non rangé", foldedName: "non range", kind: "unsorted", icon: null, color: null,
    notes: null, entryCount: 1, copyCount: 2, deckCount: 1,
  });
  await before.table("stock").put({
    inventoryId: 1, cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 2,
    notes: null, cardName: "Élan vital", foldedName: "elan vital", category: "library",
  });
  await before.table("decks").put({
    id: 4, name: "Banu", foldedName: "banu", discriminator: "0001", createdOn: null, status: "draft",
    archetype: null, notes: null, proxyAllowed: false, archivedAt: null, inventoryId: 1,
  });
  const stock = await outbox.enqueue(
    ops.stockUpsert(clock, { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantityOwned: 5 }),
  );
  const deckRef = "aaaaaaaa-1900-4000-8000-00000000d001";
  const created = await outbox.enqueue(ops.deckCreate(clock, deckRef, { name: "Malkavien" }), { createsRef: deckRef });
  const refused = await outbox.enqueue(
    ops.stockUpsert(clock, { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID, quantityOwned: 1 }),
  );
  await before.table("outbox").update(refused.operationId, {
    state: "rejected",
    rejection: { code: "conflict", message: "refus", replayed: false },
  });
  await before.settled.add({
    operationId: "ffffffff-1900-4000-8000-00000000aaaa",
    type: "stock.upsert",
    operation: ops.stockUpsert(clock, { cardId: 1, languageCode: "ES", cardSetId: CARD_SET_ID, quantityOwned: 1 }) as never,
    settledAt: "2026-12-19T09:59:00.000+01:00",
  });
  await before.table("loans").put({
    id: 1, direction: "out", playerId: 2, lentOn: "2026-12-01", dueOn: null, notes: null, lines: [],
    createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
  });
  await before.refs.put({ ref: "r-deck", id: 4, boundAt: "2026-12-01T00:00:00Z" });
  const queued = await outbox.list();
  expect(queued.map((entry) => entry.operationId)).toEqual([stock, created, refused].map((entry) => entry.operationId));
  outbox.close();
  before.close();
  return { queued };
}

describe("montée de la version 11 à la version 12 (Lot 19)", () => {
  it("ajoute `tutorialProgress` sans rien vider : file, refusées, tranchées, correspondances et miroirs restent", async () => {
    const name = freshDbName("lot19-upgrade");
    const { queued } = await seedLot18(name);

    const after = new VtesOfflineDb(name);
    try {
      await after.open();
      expect(after.verno).toBe(12);
      expect(await after.tutorialProgress.count()).toBe(0);
      expect(await after.loans.count()).toBe(1);
      // Aucun `upgrade` : tous les miroirs gardent leurs lignes (contrairement aux versions 4, 7 et 10).
      expect(await after.inventories.count()).toBe(1);
      expect(await after.stock.count()).toBe(1);
      expect(await after.decks.count()).toBe(1);
      expect(await after.settled.count()).toBe(1);
      expect(await after.refs.get("r-deck")).toEqual({ ref: "r-deck", id: 4, boundAt: "2026-12-01T00:00:00Z" });

      const survivors = await after.outbox.orderBy("rank").toArray();
      expect(survivors.map((entry) => entry.operationId)).toEqual(queued.map((entry) => entry.operationId));
      expect(survivors.map((entry) => entry.operation)).toEqual(queued.map((entry) => entry.operation));
      expect(survivors.map((entry) => entry.state)).toEqual(["pending", "pending", "rejected"]);
    } finally {
      after.close();
    }
  });

  it("la file se rejoue sans perte sur le serveur, avec une issue de tutoriel saisie après la montée", async () => {
    const name = freshDbName("lot19-replay");
    const { queued } = await seedLot18(name);
    const { server, runtime, state } = boot({ dbName: name });

    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    state.online = true;
    const summary = await runtime.engine.flush();
    expect(summary).toMatchObject({ result: "drained", sent: 3 }); // 2 pending d'avant + l'issue ; la refusée attend
    const sent = (server.state.requests.find((request) => request.path === "/sync")?.body as {
      operations: VtesOperation[];
    }).operations;
    expect(sent.slice(0, 2)).toEqual(queued.slice(0, 2).map((entry) => entry.operation));
    expect(sent[2]).toMatchObject({ type: "tutorial.record" });
    expect(server.state.tutorials.get(DISCOVER_TUTORIAL_KEY)?.status).toBe("dismissed");
    expect((await runtime.outbox.list()).map((entry) => entry.state)).toEqual(["rejected"]);
  });

  it("l'ancienne coquille garde la file lisible contre la base montée", async () => {
    // Un onglet resté sur le code d'avant le lot face à une base que l'autre onglet a montée.
    const name = freshDbName("lot19-old-code");
    const { queued } = await seedLot18(name);
    const upgraded = new VtesOfflineDb(name);
    await upgraded.open();
    upgraded.close();

    const old = new Lot18Db(name);
    try {
      await old.open();
      expect((await old.table("outbox").toArray()).map((entry) => entry.operationId).sort()).toEqual(
        queued.map((entry) => entry.operationId).sort(),
      );
      expect(await old.table("stock").count()).toBe(1);
    } finally {
      old.close();
    }
  });
});

describe("useTutorialProgress", () => {
  function Probe() {
    const progress = useTutorialProgress();
    const propose = useShouldProposeDiscovery();
    return (
      <>
        <p data-testid="progress">
          {progress === undefined
            ? "non lu"
            : progress.size === 0
              ? "aucune"
              : [...progress].map(([key, status]) => `${key}=${status}`).join(",")}
        </p>
        <p data-testid="propose">{String(propose)}</p>
      </>
    );
  }

  it("rend `undefined` avant la première lecture, puis l'état local, qui suit une saisie hors ligne", async () => {
    const { runtime } = boot();
    render(
      <VtesOfflineProvider runtime={runtime}>
        <Probe />
      </VtesOfflineProvider>,
    );
    expect(screen.getByTestId("progress")).toHaveTextContent("non lu");
    expect(screen.getByTestId("propose")).toHaveTextContent("false"); // pas de proposition avant la première lecture
    await waitFor(() => expect(screen.getByTestId("progress")).toHaveTextContent("aucune"));
    await waitFor(() => expect(screen.getByTestId("propose")).toHaveTextContent("true"));

    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed");
    await waitFor(() =>
      expect(screen.getByTestId("progress")).toHaveTextContent("decouvrir-l-application=dismissed"),
    );
    expect(screen.getByTestId("propose")).toHaveTextContent("false");

    await runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    await waitFor(() =>
      expect(screen.getByTestId("progress")).toHaveTextContent("decouvrir-l-application=completed"),
    );
  });

  it("se met à jour quand le miroir est relu (un autre appareil a terminé le tutoriel)", async () => {
    const { server, runtime } = boot({ online: true });
    render(
      <VtesOfflineProvider runtime={runtime}>
        <Probe />
      </VtesOfflineProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("propose")).toHaveTextContent("true"));

    server.state.tutorials.set(DISCOVER_TUTORIAL_KEY, {
      tutorial_key: DISCOVER_TUTORIAL_KEY,
      status: "completed",
      created_at: "t",
      updated_at: "t",
    });
    await runtime.refresh();
    await waitFor(() => expect(screen.getByTestId("propose")).toHaveTextContent("false"));
    // Deux lectures `liveQuery` indépendantes : la seconde peut aboutir après la première.
    await waitFor(() =>
      expect(screen.getByTestId("progress")).toHaveTextContent("decouvrir-l-application=completed"),
    );
  });
});
