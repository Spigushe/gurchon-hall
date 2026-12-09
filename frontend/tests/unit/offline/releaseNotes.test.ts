import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RELEASE_NOTES_TIMEOUT_MS,
  RELEASE_NOTES_URL,
  fetchReleaseNotes,
  parseReleaseNotes,
  versionOfTag,
} from "../../../src/offline/releaseNotes";

// Notes de la release servie (`release-notes.json`, écrit par le playbook),
// lues pour la popup « nouvelle version ».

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
});

describe("versionOfTag", () => {
  it("retire le « v » d'une étiquette, et seulement devant un chiffre", () => {
    expect(versionOfTag("v2.1.0")).toBe("2.1.0");
    expect(versionOfTag(" V2.1.0 ")).toBe("2.1.0");
    expect(versionOfTag("2.1.0")).toBe("2.1.0");
    expect(versionOfTag("version")).toBe("version");
  });
});

describe("parseReleaseNotes", () => {
  it("garde l'étiquette, le titre, la date et le corps", () => {
    expect(parseReleaseNotes(RELEASE, "2.0.0")).toEqual({
      tag: "v2.1.0",
      name: "Prêts",
      publishedAt: "2026-12-20T10:00:00Z",
      body: RELEASE.body,
    });
  });

  it("titre et date facultatifs", () => {
    expect(parseReleaseNotes({ tag: "v2.1.0", body: "Prêts", name: "", published_at: null }, "2.0.0")).toEqual({
      tag: "v2.1.0",
      name: null,
      publishedAt: null,
      body: "Prêts",
    });
  });

  it("rien sans étiquette ni corps, ou sur un contenu qui n'est pas un objet", () => {
    expect(parseReleaseNotes({ body: "Prêts" }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes({ tag: "v2.1.0" }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes({ tag: "v2.1.0", body: "  " }, "2.0.0")).toBeNull();
    expect(parseReleaseNotes(null, "2.0.0")).toBeNull();
    expect(parseReleaseNotes("<!doctype html>", "2.0.0")).toBeNull();
  });

  it("rien quand les notes décrivent la version qui tourne déjà", () => {
    expect(parseReleaseNotes(RELEASE, "2.1.0")).toBeNull();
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
