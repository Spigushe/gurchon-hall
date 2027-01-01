import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SCAN_RETENTION_MS,
  addScan,
  createVtesOffline,
  deleteExpiredScans,
  listScans,
  readLocalAccount,
  readStock,
  saveLocalAccount,
  saveReading,
  scansDbOf,
  takeNextPhoto,
  type ScanReading,
  type VtesOfflineRuntime,
} from "../../../src/offline/vtes";
import { refreshCardSets, refreshCatalog } from "../../../src/offline/vtes/refresh";
import { createFakeServer } from "./fakeServer";
import { freshDbName, manualTimers } from "./helpers";

/** Lot 22: the scans of a device, in line with those of the account on the server. */

// jsdom's `Blob` can neither be read nor copied into IndexedDB: Node's takes its place before Dexie
// loads, since Dexie remembers the types it can copy.
await vi.hoisted(async () => {
  globalThis.Blob = (await import("node:buffer")).Blob as unknown as typeof Blob;
});

const photo = (text = "photo") => new Blob([text], { type: "image/jpeg" });
const READING: ScanReading = { cardIds: [1, 2], cardSetId: 9, setSure: true, languageCode: "FR" };
const DEVICE = { device: "Pixel 8", browser: "Chrome 143" };
const ANSWER = { cardId: 1, languageCode: "FR", cardSetId: 9 };

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

async function setup() {
  const server = createFakeServer();
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("scans"),
    autoRefresh: false,
    engine: { lockName: null, timers: manualTimers().timers, backoff: { jitter: 0 } },
  });
  runtimes.push(runtime);
  await refreshCatalog(server.client, runtime.db);
  await refreshCardSets(server.client, runtime.db);
  const scans = scansDbOf(runtime.db.name);
  const list = () => listScans(runtime.db, scans);
  /** A photo already read, waiting to be sent. */
  const read = async (reading: ScanReading | null = READING, takenAt?: number) => {
    const id = await addScan(scans, photo(), { capture: "auto", zoom: 2 }, takenAt);
    await saveReading(scans, id, { reading, preview: photo("small"), ms: 2400 });
    return id;
  };
  const send = () => runtime.sendScans(DEVICE);
  const flush = async () => {
    runtime.start();
    await runtime.engine.flush();
    await runtime.engine.whenIdle();
  };
  return { server, runtime, scans, list, read, send, flush };
}

const serverScan = (over: object = {}) => ({
  id: "elsewhere",
  taken_at: new Date().toISOString(),
  expires_at: new Date().toISOString(),
  card_ids: [2],
  card_set_id: null,
  set_sure: false,
  language_code: null,
  kept_if_corrected: false,
  ...over,
});

describe("retention", () => {
  it("a scan goes after seven days, recognised or not, sent or not", async () => {
    const { scans, list, read } = await setup();
    await read(READING, 1000);
    await deleteExpiredScans(scans, 1000 + SCAN_RETENTION_MS - 1);
    expect(await list()).toHaveLength(1);
    await deleteExpiredScans(scans, 1000 + SCAN_RETENTION_MS);
    expect(await list()).toEqual([]);
  });

  it("signing out keeps the scans: unsent photos leave at the next sign-in", async () => {
    const { runtime, scans, read } = await setup();
    const id = await read();
    await runtime.purge();
    expect((await scans.scans.get(id))?.photo).not.toBeNull();
  });
});

it("a photo can be added over plain HTTP, where `crypto.randomUUID` does not exist", async () => {
  const { scans, list } = await setup();
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
  const id = await addScan(scans, photo());
  vi.unstubAllGlobals();
  expect((await list()).map((row) => row.id)).toEqual([id]);
});

describe("the next photo to read", () => {
  it("is the oldest; one that stopped the page three times is given up", async () => {
    const { runtime, scans, list } = await setup();
    const second = await addScan(scans, photo(), undefined, 2);
    const first = await addScan(scans, photo(), undefined, 1);
    for (let i = 0; i < 3; i += 1) expect((await takeNextPhoto(runtime.db, scans))?.id).toBe(first);
    expect((await takeNextPhoto(runtime.db, scans))?.id).toBe(second);
    expect((await list())[0]).toMatchObject({ id: first, status: "read", reading: null });
  });
});

describe("the study set", () => {
  it("a scan knows, once sent, whether its photo would be kept; the answer says if the person can be contacted", async () => {
    const { server, runtime, list, read, send } = await setup();
    server.state.scanKept = true;
    const id = await read();
    expect((await list())[0].keptIfCorrected).toBeUndefined();
    await send();
    expect((await list())[0].keptIfCorrected).toBe(true);
    await runtime.actions.confirmScan(id, { ...ANSWER, contact: true });
    await runtime.actions.confirmScan(id, ANSWER);
    const [first, second] = (await runtime.outbox.list()).map(({ operation }) => (operation as { data: object }).data);
    expect(first).toMatchObject({ contact: true });
    expect(second).not.toHaveProperty("contact");
  });

  it("a choice about sharing applies here at once, and wins over an older answer", async () => {
    const { runtime } = await setup();
    const account = { id: 1, email: "a@example.com", username: "a", role: "user" as const, scan_sharing: null };
    await saveLocalAccount(runtime.db, account);
    await runtime.actions.setScanSharing(true);
    await runtime.actions.setScanSharing(false);
    expect((await readLocalAccount(runtime.db))?.scan_sharing).toBe(false);
    await saveLocalAccount(runtime.db, account);
    expect((await readLocalAccount(runtime.db))?.scan_sharing).toBe(false);
    expect((await runtime.outbox.list()).map(({ operation }) => operation)).toMatchObject([
      { type: "account.set_scan_sharing", data: { enabled: true } },
      { type: "account.set_scan_sharing", data: { enabled: false } },
    ]);
  });
});

describe("sending", () => {
  it("sends the photo and its reading once, then keeps the lighter copy", async () => {
    const { server, list, read, send } = await setup();
    const id = await read();
    await send();
    await send();
    const sent = server.state.requests.filter(({ method }) => method === "PUT");
    expect(sent).toEqual([
      {
        method: "PUT",
        path: `/scans/${id}`,
        body: {
          photo: btoa("photo"),
          taken_at: expect.any(String),
          capture: "auto",
          zoom: 2,
          ...DEVICE,
          card_ids: [1, 2],
          card_set_id: 9,
          set_sure: true,
          language_code: "FR",
          read_ms: 2400,
        },
      },
    ]);
    const [row] = await list();
    expect(row.sentAt).not.toBeNull();
    expect(await row.photo?.text()).toBe("small");
  });

  it("a photo not read yet, or a card not recognised: the first waits, the second leaves", async () => {
    const { server, scans, read, send } = await setup();
    await addScan(scans, photo());
    const unknown = await read(null);
    await send();
    expect(server.state.scans).toEqual([expect.objectContaining({ id: unknown, card_ids: [] })]);
  });

  it.each(["scan_already_handled", "scan_expired"])("%s: the scan is over, here too", async (code) => {
    const { server, list, read, send } = await setup();
    await read();
    server.state.scanAnswers = [{ status: 409, code }];
    await send();
    expect(await list()).toEqual([]);
  });

  it("refused for good: stays here, is not sent again, does not hold back the next", async () => {
    const { server, list, read, send } = await setup();
    await read(READING, Date.now() - 1000);
    await read();
    server.state.scanAnswers = [{ status: 422 }];
    await send();
    await send();
    expect((await list()).map((row) => row.refused ?? false)).toEqual([true, false]);
    expect(server.state.scans).toHaveLength(1);
  });

  it.each([401, 503, 507])("HTTP %i may pass: stops there and starts again next time", async (status) => {
    const { server, list, read, send } = await setup();
    await read(READING, Date.now() - 1000);
    await read();
    server.state.scanAnswers = [{ status }];
    await send();
    expect(server.state.scans).toHaveLength(0);
    expect((await list()).every((row) => row.sentAt === null)).toBe(true);
    await send();
    expect(server.state.scans).toHaveLength(2);
  });
});

describe("the answer", () => {
  it("validated offline: hidden at once, one more copy, and the photo never leaves", async () => {
    const { server, runtime, scans, list, read, send, flush } = await setup();
    const id = await read();
    await runtime.actions.confirmScan(id, ANSWER);
    expect(await list()).toEqual([]);
    expect(await readStock(runtime.db, {})).toEqual([
      expect.objectContaining({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 }),
    ]);
    await send();
    expect(server.state.requests.filter(({ method }) => method === "PUT")).toEqual([]);

    await flush();
    await runtime.refresh();
    expect(await scans.scans.count()).toBe(0);
    expect(await readStock(runtime.db, {})).toEqual([expect.objectContaining({ cardId: 1, quantityOwned: 1 })]);
  });

  it("adds to the copies already owned", async () => {
    const { runtime, read } = await setup();
    await runtime.actions.confirmScan(await read(), ANSWER);
    await runtime.actions.confirmScan(await read(), ANSWER);
    expect(await readStock(runtime.db, {})).toEqual([expect.objectContaining({ quantityOwned: 2 })]);
  });

  it("discarded: nothing enters the collection", async () => {
    const { runtime, scans, list, read, flush } = await setup();
    await runtime.actions.deleteScan(await read());
    expect(await list()).toEqual([]);
    await flush();
    await runtime.refresh();
    expect(await scans.scans.count()).toBe(0);
    expect(await readStock(runtime.db, {})).toEqual([]);
  });

  it("refused by the server: the scan comes back", async () => {
    const { server, runtime, list, read, flush } = await setup();
    server.state.refusedTypes.add("scan.confirm");
    await runtime.actions.confirmScan(await read(), ANSWER);
    await flush();
    expect(await list()).toHaveLength(1);
  });
});

describe("the other devices", () => {
  it("their scans come in, without a photo here", async () => {
    const { server, runtime, list } = await setup();
    server.state.scans = [serverScan(), serverScan({ id: "unknown", card_ids: [] })];
    await runtime.refresh();
    const rows = await list();
    expect(rows.find((row) => row.id === "elsewhere")).toMatchObject({
      photo: null,
      status: "read",
      reading: { cardIds: [2], cardSetId: null, setSure: false, languageCode: null },
    });
    expect(rows.find((row) => row.id === "unknown")?.reading).toBeNull();
  });

  it("answered elsewhere, a scan sent goes; one not sent yet stays", async () => {
    const { server, runtime, scans, list, read, send } = await setup();
    const sent = await read();
    await send();
    await runtime.refresh();
    expect((await list())[0]).toMatchObject({ id: sent });
    expect(await (await list())[0].photo?.text()).toBe("small");
    await scans.scans.update(sent, { sentAt: Date.now() - 1000 });
    const waiting = await read();
    server.state.scans = [];
    await runtime.refresh();
    expect((await list()).map((row) => row.id)).toEqual([waiting]);
  });
});
