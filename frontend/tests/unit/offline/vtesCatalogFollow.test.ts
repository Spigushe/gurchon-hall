import { afterEach, describe, expect, it, vi } from "vitest";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { createFakeServer, type FakeServer } from "./fakeServer";
import { bulkCatalog } from "./fixtures/syntheticCatalog";
import { freshDbName, manualTimers } from "./helpers";

/** Lot 22: the catalogue downloaded again, in the background, when the server's has changed. */

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

/** A device whose catalogue (10 cards) is that of version `v1`. */
async function device(version: string | null = "v1") {
  const server = createFakeServer();
  server.state.catalog = bulkCatalog(10);
  server.state.catalogVersion = version;
  const runtime = createVtesOffline({
    client: server.client,
    dbName: freshDbName("follow"),
    engine: { isOnline: () => true, lockName: null, timers: manualTimers().timers },
  });
  runtimes.push(runtime);
  await runtime.refresh({ catalog: true });
  return { server, runtime };
}

const count = (server: FakeServer, path: string) => server.state.requests.filter((r) => r.path === path).length;
/** One more comparison than `before`, and its consequences over. */
const settled = async (server: FakeServer, before: number) => {
  await vi.waitFor(() => expect(count(server, "/cartes/version")).toBeGreaterThan(before));
  await new Promise((resolve) => setTimeout(resolve, 50));
};

describe("catalogue followed by its version", () => {
  it("downloads nothing while the version is the same", async () => {
    const { server, runtime } = await device();
    const [pages, compared] = [count(server, "/cartes"), count(server, "/cartes/version")];
    await runtime.refresh();
    await settled(server, compared);
    expect(count(server, "/cartes")).toBe(pages);
  });

  it("downloads the new catalogue by itself, once, the old one serving until then", async () => {
    const { server, runtime } = await device();
    let open = () => {};
    server.next.catalogGate = new Promise((resolve) => (open = resolve));
    server.state.catalog = bulkCatalog(12);
    server.state.catalogVersion = "v2";

    // The refresh does not wait for the cards.
    const report = await runtime.refresh();
    expect(report.complete).toBe(true);
    await vi.waitFor(() => expect(count(server, "/cartes")).toBe(2));
    expect(await runtime.db.cards.count()).toBe(10);

    open();
    await vi.waitFor(async () => expect(await runtime.db.cards.count()).toBe(12));
    expect(await runtime.db.cardDetails.count()).toBe(12);
    const [pages, compared] = [count(server, "/cartes"), count(server, "/cartes/version")];
    await runtime.refresh();
    await settled(server, compared);
    expect(count(server, "/cartes")).toBe(pages);
  });

  it("a device that never kept a version updates once", async () => {
    const { server, runtime } = await device(null);
    server.state.catalogVersion = "v1";
    await runtime.refresh();
    await vi.waitFor(async () => expect((await runtime.db.meta.get("catalogVersion"))?.value).toBe("v1"));
    expect(count(server, "/cartes")).toBe(2);
  });

  it("an “Update” pressed during the background download joins it", async () => {
    const { server, runtime } = await device();
    let open = () => {};
    server.next.catalogGate = new Promise((resolve) => (open = resolve));
    server.state.catalogVersion = "v2";
    await runtime.refresh();
    await vi.waitFor(() => expect(count(server, "/cartes")).toBe(2));

    const asked = runtime.refresh({ catalog: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    open();
    expect((await asked).refreshed).toContain("catalog");
    expect(count(server, "/cartes")).toBe(2);
  });

  it("keeps the old copy after a failure, and waits a quarter of an hour before trying again", async () => {
    const { server, runtime } = await device();
    server.state.catalog = bulkCatalog(12);
    server.state.catalogVersion = "v2";
    server.next.getStatus = 500;
    server.next.getStatusOn = "/cartes";
    await runtime.refresh();
    await vi.waitFor(() => expect(count(server, "/cartes")).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await runtime.db.cards.count()).toBe(10);

    server.next.getStatus = null;
    await runtime.refresh();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(count(server, "/cartes")).toBe(2);

    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 16 * 60_000);
    await runtime.refresh();
    await vi.waitFor(async () => expect(await runtime.db.cards.count()).toBe(12));
    vi.restoreAllMocks();
  });

  it("a server without the route changes nothing: no error, no download", async () => {
    const { server, runtime } = await device();
    server.next.getStatus = 422;
    server.next.getStatusOn = "/cartes/version";
    const before = count(server, "/cartes/version");
    const report = await runtime.refresh();
    await settled(server, before);
    expect(report).toMatchObject({ complete: true, errors: [] });
    expect(count(server, "/cartes")).toBe(1);
  });
});
