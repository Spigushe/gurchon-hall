import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RELEASE_NOTES_COPY_KEY,
  RELEASE_NOTES_TIMEOUT_MS,
  RELEASE_NOTES_URL,
  compareVersions,
  fetchReleaseNotes,
  loadReleaseJournal,
  parseReleaseEntries,
  parseReleaseNotes,
  versionOfTag,
} from "../../../src/offline/releaseNotes";

// Notes des releases servies (`release-notes.json`, écrit par le playbook),
// lues pour la popup « nouvelle version » et le journal des versions.

const RELEASE = {
  tag: "v2.1.0",
  name: "Prêts",
  published_at: "2026-12-20T10:00:00Z",
  body: "## Prêts\n\n- Prêter une carte",
};

const jsonResponse = (value: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(value), { status: 200, headers: { "Content-Type": "application/json" }, ...init });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("versionOfTag", () => {
  it("retire le « v » d'une étiquette, et seulement devant un chiffre", () => {
    expect(versionOfTag("v2.1.0")).toBe("2.1.0");
    expect(versionOfTag(" V2.1.0 ")).toBe("2.1.0");
    expect(versionOfTag("2.1.0")).toBe("2.1.0");
    expect(versionOfTag("version")).toBe("version");
  });
});

const release = (tag: string, body = `Notes ${tag}`) => ({ tag, name: "", published_at: "2026-12-20T10:00:00Z", body });
const listed = (...tags: string[]) => ({ ...release(tags[0]), releases: tags.map((tag) => release(tag)) });
const tagsOf = (value: unknown, appVersion: string) =>
  parseReleaseNotes(value, appVersion)?.releases.map((entry) => entry.tag) ?? null;

describe("compareVersions", () => {
  it("compare les numéros, pas le texte, « v » facultatif", () => {
    expect(compareVersions("v2.10.0", "v2.9.0")).toBeGreaterThan(0);
    expect(compareVersions("2.0.9", "v2.0.10")).toBeLessThan(0);
    expect(compareVersions("v10.0.0", "v9.99.99")).toBeGreaterThan(0);
    expect(compareVersions("v2.5.0", "2.5.0")).toBe(0);
  });
});

describe("parseReleaseNotes", () => {
  it("ancien format : l'objet seul se lit comme une liste d'une release", () => {
    expect(parseReleaseNotes(RELEASE, "2.0.0")).toEqual({
      tag: "v2.1.0",
      releases: [{ tag: "v2.1.0", name: "Prêts", publishedAt: "2026-12-20T10:00:00Z", body: RELEASE.body }],
    });
  });

  it("titre et date facultatifs", () => {
    expect(parseReleaseNotes({ tag: "v2.1.0", body: "Prêts", name: "", published_at: null }, "2.0.0")?.releases).toEqual([
      { tag: "v2.1.0", name: null, publishedAt: null, body: "Prêts" },
    ]);
  });

  it("liste : seulement les versions postérieures à la coquille et au plus égales à celle qui s'installe", () => {
    const value = { ...release("v2.6.0"), releases: ["v2.7.0", "v2.6.0", "v2.5.1", "v2.5.0", "v2.4.0"].map((t) => release(t)) };
    expect(tagsOf(value, "2.5.0")).toEqual(["v2.6.0", "v2.5.1"]);
  });

  it("de la plus récente à la plus ancienne, numéros à deux chiffres compris", () => {
    const value = { ...release("v2.10.0"), releases: ["v2.9.0", "v2.10.0", "v2.9.10", "v2.9.2"].map((t) => release(t)) };
    expect(tagsOf(value, "2.5.0")).toEqual(["v2.10.0", "v2.9.10", "v2.9.2", "v2.9.0"]);
  });

  it("retour arrière : rien, aucune version n'est plus récente que la coquille", () => {
    expect(parseReleaseNotes(listed("v2.4.0", "v2.3.0"), "2.5.0")).toBeNull();
    expect(parseReleaseNotes(listed("v2.5.0", "v2.4.0"), "2.5.0")).toBeNull();
  });

  it("une entrée malformée ou au corps vide est ignorée, les autres restent", () => {
    const value = {
      ...release("v2.3.0"),
      releases: [release("v2.3.0"), null, "v2.2.0", { tag: "v2.2.0" }, { body: "x" }, release("demain"), release("v2.2.5", "  "), release("v2.1.0")],
    };
    expect(tagsOf(value, "2.0.0")).toEqual(["v2.3.0", "v2.1.0"]);
  });

  it("la version qui s'installe reste annoncée quand elle n'a pas de notes", () => {
    const value = { ...release("v2.3.0", ""), releases: [release("v2.3.0", ""), release("v2.2.0")] };
    expect(parseReleaseNotes(value, "2.0.0")).toMatchObject({ tag: "v2.3.0", releases: [{ tag: "v2.2.0" }] });
  });

  it("rien sans étiquette de version, sans corps, ou sur un contenu qui n'est pas un objet", () => {
    expect(parseReleaseNotes({ body: "Prêts" }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes({ tag: "v2.1.0" }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes({ tag: "v2.1.0", body: "  " }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes({ tag: "prochaine", body: "Prêts" }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes(null, "2.0.0")).toBeNull();
    expect(parseReleaseNotes("<!doctype html>", "2.0.0")).toBeNull();
    expect(parseReleaseEntries(undefined)).toEqual([]);
  });
});

describe("loadReleaseJournal", () => {
  const offline = async () => {
    throw new TypeError("Failed to fetch");
  };
  const absent = async () => new Response("<!doctype html><html></html>", { status: 200 });
  const served = async () => jsonResponse(listed("v2.5.0", "v2.4.0"));

  it("toutes les releases, et une copie gardée sur l'appareil", async () => {
    const journal = await loadReleaseJournal({ fetchImpl: served });
    expect(journal.failure).toBeNull();
    expect(journal.releases.map((entry) => entry.tag)).toEqual(["v2.5.0", "v2.4.0"]);
    expect(window.localStorage.getItem(RELEASE_NOTES_COPY_KEY)).toContain("v2.4.0");
  });

  it("hors ligne : la copie, sinon rien et « network »", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await loadReleaseJournal({ fetchImpl: offline })).toEqual({ releases: [], failure: "network" });
    await loadReleaseJournal({ fetchImpl: served });
    const journal = await loadReleaseJournal({ fetchImpl: offline });
    expect(journal.failure).toBe("network");
    expect(journal.releases).toHaveLength(2);
  });

  it("fichier absent ou en erreur : « missing », la copie restant intacte", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await loadReleaseJournal({ fetchImpl: absent })).toEqual({ releases: [], failure: "missing" });
    expect(await loadReleaseJournal({ fetchImpl: async () => jsonResponse({}, { status: 500 }) })).toEqual({
      releases: [],
      failure: "missing",
    });
    await loadReleaseJournal({ fetchImpl: served });
    expect((await loadReleaseJournal({ fetchImpl: absent })).releases).toHaveLength(2);
  });

  it("un stockage refusé ne fait pas échouer la lecture", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("plein", "QuotaExceededError");
    });
    expect((await loadReleaseJournal({ fetchImpl: served })).releases).toHaveLength(2);
  });

  it("une copie illisible vaut aucune copie", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    window.localStorage.setItem(RELEASE_NOTES_COPY_KEY, "{pas du json");
    expect(await loadReleaseJournal({ fetchImpl: offline })).toEqual({ releases: [], failure: "network" });
  });
});

describe("fetchReleaseNotes", () => {
  it("lit le fichier hors cache du navigateur", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(RELEASE));
    const notes = await fetchReleaseNotes({ appVersion: "2.0.0", fetchImpl });
    expect(notes?.tag).toBe("v2.1.0");
    expect(fetchImpl).toHaveBeenCalledWith(RELEASE_NOTES_URL, expect.objectContaining({ cache: "no-store" }));
  });

  it("rien sur une erreur HTTP", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, { status: 404 }));
    expect(await fetchReleaseNotes({ appVersion: "2.0.0", fetchImpl })).toBeNull();
  });

  it("rien quand le serveur rend la coquille HTML (fichier absent)", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => new Response("<!doctype html><html></html>", { status: 200 }));
    expect(await fetchReleaseNotes({ appVersion: "2.0.0", fetchImpl })).toBeNull();
  });

  it("rien hors ligne", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await fetchReleaseNotes({ appVersion: "2.0.0", fetchImpl })).toBeNull();
  });

  it("abandonne au-delà du délai", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("délai", "AbortError")));
        }),
    );
    const pending = fetchReleaseNotes({ appVersion: "2.0.0", fetchImpl });
    await vi.advanceTimersByTimeAsync(RELEASE_NOTES_TIMEOUT_MS);
    expect(await pending).toBeNull();
  });
});
