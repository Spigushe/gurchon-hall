import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Le point d'entrée (`bootstrap.tsx`, que `main.tsx` charge après la langue) : il monte `Root` dans `#root`, puis, après ce
 * premier rendu seulement, branche le service worker, les polices d'icônes et la
 * demande de stockage persistant (CLAUDE.md §3 : le rendu de la coquille ne
 * dépend jamais du service worker ni du réseau). Les modules du navigateur sont
 * remplacés ; on lit l'ordre et les arguments des appels.
 */

const calls = vi.hoisted(() => ({ order: [] as string[], render: vi.fn(), register: vi.fn() }));

vi.mock("react-dom/client", () => ({
  createRoot: vi.fn(() => ({
    render: (node: unknown) => {
      calls.order.push("render");
      calls.render(node);
    },
  })),
}));
vi.mock("../../../src/app/Root", () => ({ Root: () => null }));
vi.mock("../../../src/offline/registerServiceWorker", () => ({
  registerServiceWorker: (...args: unknown[]) => {
    calls.order.push("service-worker");
    calls.register(...args);
  },
}));
vi.mock("../../../src/components/glyphs/preloadGlyphFonts", () => ({
  preloadGlyphFonts: vi.fn(async () => {
    calls.order.push("fonts");
  }),
}));
vi.mock("../../../src/offline/core/storage", () => ({
  requestPersistentStorage: vi.fn(async () => "granted"),
}));
vi.mock("../../../src/features/auth/accountApi", () => ({
  readServerVersion: vi.fn(async () => "9.9.9"),
}));
vi.mock("../../../src/offline/releaseNotes", () => ({
  fetchReleaseNotes: vi.fn(async () => null),
}));
const fixture = vi.hoisted(() => ({ offer: vi.fn() }));
vi.mock("../../../src/dev/updateNotesFixture", () => ({ offerUpdateNotesFixture: fixture.offer }));

beforeEach(() => {
  vi.resetModules();
  calls.order.length = 0;
  calls.render.mockClear();
  calls.register.mockClear();
  fixture.offer.mockClear();
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("bootstrap.tsx", () => {
  it("monte l'application avant de brancher le service worker et les polices", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await import("../../../src/bootstrap");
    expect(calls.order.slice(0, 3)).toEqual(["render", "service-worker", "fonts"]);
    expect(calls.render).toHaveBeenCalledTimes(1);
  });

  it("donne au service worker la version de la coquille, la lecture de la version du serveur et celle des notes", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await import("../../../src/bootstrap");
    const [, , probe, loadNotes] = calls.register.mock.calls[0] as [unknown, unknown, { appVersion: string; readServerVersion: () => Promise<string> }, () => Promise<unknown>];
    expect(probe.appVersion).toBe("0.0.0-test");
    await expect(probe.readServerVersion()).resolves.toBe("9.9.9");
    await expect(loadNotes()).resolves.toBeNull();
  });

  it("note en console le résultat de la demande de stockage persistant", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await import("../../../src/bootstrap");
    await vi.waitFor(() => expect(info).toHaveBeenCalledWith("[offline] stockage persistant : granted"));
  });

  it("n'offre la popup de démonstration qu'en développement avec la variable posée", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await import("../../../src/bootstrap");
    expect(fixture.offer).not.toHaveBeenCalled();

    vi.resetModules();
    vi.stubEnv("VITE_UPDATE_NOTES_FIXTURE", "1");
    await import("../../../src/bootstrap");
    await vi.waitFor(() => expect(fixture.offer).toHaveBeenCalledTimes(1));
    const deps = fixture.offer.mock.calls[0][0] as { loadNotes: () => Promise<unknown> };
    await expect(deps.loadNotes()).resolves.toBeNull();
  });
});
