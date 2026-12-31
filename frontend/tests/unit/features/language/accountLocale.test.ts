import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAccountLocale, applyAccountLocaleAtStartup } from "../../../../src/features/language/accountLocale";
import { describeOperation, type DescribeContext } from "../../../../src/features/sync/describeOperation";
import { LOCALE_KEY } from "../../../../src/i18n/storage";
import { createVtesOffline, type ApiClient, type VtesOfflineRuntime } from "../../../../src/offline/vtes";

// The suite displays French (`tests/setup.ts`).
const DB = "locale-test";
let runtime: VtesOfflineRuntime | null = null;

const open = () => (runtime = createVtesOffline({ dbName: DB, autoRefresh: false }));

/** A client that only answers `GET /moi`. */
const moi = (locale: unknown, before: () => Promise<void> = async () => {}) => {
  const GET = vi.fn(async () => {
    await before();
    return { data: { id: 1, locale } };
  });
  return { client: { GET } as unknown as ApiClient, GET };
};

const keep = async () => {};

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

afterEach(async () => {
  runtime?.dispose();
  runtime = null;
  window.localStorage.clear();
  vi.restoreAllMocks();
  await Dexie.delete(DB);
});

describe("account.set_locale in the queue", () => {
  it("is stored before the action resolves, and described with the language's name", async () => {
    const { actions, outbox } = open();
    await actions.setAccountLocale("de");
    const [entry] = await outbox.list();
    expect(entry.state).toBe("pending");
    expect(entry.operation).toMatchObject({ type: "account.set_locale", data: { locale: "de" } });
    expect(describeOperation(entry.operation, {} as DescribeContext)).toBe("Langue de l'interface : Deutsch");
  });

  it("keeps the details of a refusal on the rejected entry", async () => {
    const { actions, outbox } = open();
    const { operationId } = await actions.setAccountLocale("de");
    const details = { reason: "venue_name_taken", params: { name: "Club" } };
    await outbox.settle([
      { operationId, outcome: "rejected", error: { code: "conflict", message: "en", ...details }, refs: [] },
    ]);
    expect((await outbox.get(operationId))?.rejection).toEqual({
      code: "conflict",
      message: "en",
      replayed: false,
      ...details,
    });
  });
});

describe("applyAccountLocale", () => {
  const apply = async (locale: unknown, canReload = true) => {
    const reload = vi.fn();
    const reloading = await applyAccountLocale(runtime!.outbox, locale, { canReload, reload });
    return { reload, reloading };
  };

  it("stores the account language and reloads once: no loop", async () => {
    open();
    const first = await apply("es");
    expect(first.reloading).toBe(true);
    expect(first.reload).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LOCALE_KEY)).toBe("es");
    // After the reload the displayed language is the account's (here: the one installed).
    const again = await apply("fr");
    expect(again.reload).not.toHaveBeenCalled();
  });

  it("changes nothing for a null or unknown language", async () => {
    open();
    for (const locale of [null, undefined, "it"]) {
      expect((await apply(locale)).reload).not.toHaveBeenCalled();
    }
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });

  it("lets a queued choice win", async () => {
    open();
    await runtime!.actions.setAccountLocale("de");
    expect((await apply("es")).reload).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });

  it("only stores it when reloading could lose an entry", async () => {
    open();
    expect((await apply("es", false)).reload).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBe("es");
  });

  it("does not reload when the device refuses storage", async () => {
    open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect((await apply("es")).reload).not.toHaveBeenCalled();
  });
});

describe("applyAccountLocaleAtStartup", () => {
  it("reloads when the user has touched nothing yet", async () => {
    const reload = vi.fn();
    const stop = applyAccountLocaleAtStartup(moi("es").client, open().outbox, reload, keep);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    stop();
  });

  it("only stores the language once the user has started", async () => {
    const reload = vi.fn();
    const { client } = moi("es", async () => {
      window.dispatchEvent(new Event("keydown"));
    });
    const stop = applyAccountLocaleAtStartup(client, open().outbox, reload, keep);
    await vi.waitFor(() => expect(window.localStorage.getItem(LOCALE_KEY)).toBe("es"));
    expect(reload).not.toHaveBeenCalled();
    stop();
  });

  it("does not ask while a choice is queued", async () => {
    await open().actions.setAccountLocale("de");
    const { client, GET } = moi("es");
    const stop = applyAccountLocaleAtStartup(client, runtime!.outbox, vi.fn(), keep);
    await settle();
    expect(GET).not.toHaveBeenCalled();
    stop();
  });

  it("ignores an answer read while the choice was being sent", async () => {
    const { actions, outbox } = open();
    const reload = vi.fn();
    const { client, GET } = moi("es", async () => {
      const { operationId } = await actions.setAccountLocale("de");
      await outbox.settle([{ operationId, outcome: "applied", error: null, refs: [] }]);
    });
    const stop = applyAccountLocaleAtStartup(client, outbox, reload, keep);
    await vi.waitFor(() => expect(GET).toHaveBeenCalled());
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
    stop();
  });
});
