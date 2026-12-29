import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { UPDATE_FIXTURE_APPLIED_KEY, offerUpdateNotesFixture } from "../../../src/dev/updateNotesFixture";
import { AppUpdateStore } from "../../../src/offline/core/appUpdate";
import { parseReleaseNotes } from "../../../src/offline/releaseNotes";

// Fixture de la popup « nouvelle version » en développement (`run.ps1 dev -UpdateNote`).

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

const NOTES = { tag: "v9.9.9", releases: [{ tag: "v9.9.9", name: null, publishedAt: null, body: "## Prêts" }] };

describe("offerUpdateNotesFixture", () => {
  it("offre une version avec les notes lues ; « Mettre à jour » marque l'onglet et recharge", async () => {
    const store = new AppUpdateStore();
    const storage = memoryStorage();
    const reload = vi.fn();
    await offerUpdateNotesFixture({ store, loadNotes: async () => NOTES, storage, reload });
    expect(store.getSnapshot()).toMatchObject({ available: true, notes: NOTES });

    await store.apply();
    expect(storage.getItem(UPDATE_FIXTURE_APPLIED_KEY)).toBe("1");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("rien dans un onglet qui l'a déjà « installée »", async () => {
    const store = new AppUpdateStore();
    const storage = memoryStorage();
    storage.setItem(UPDATE_FIXTURE_APPLIED_KEY, "1");
    const loadNotes = vi.fn(async () => NOTES);
    await offerUpdateNotesFixture({ store, loadNotes, storage, reload: () => {} });
    expect(loadNotes).not.toHaveBeenCalled();
    expect(store.getSnapshot().available).toBe(false);
  });

  it("sans notes lisibles, la popup s'ouvre quand même", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = new AppUpdateStore();
    await offerUpdateNotesFixture({ store, loadNotes: async () => null, storage: memoryStorage(), reload: () => {} });
    expect(store.getSnapshot()).toMatchObject({ available: true, notes: null });
  });
});

describe("frontend/dev/release-notes.fixture.json", () => {
  const fixture = JSON.parse(readFileSync("dev/release-notes.fixture.json", "utf-8")) as Record<string, unknown> & {
    releases: Record<string, unknown>[];
  };

  it("couvre trois versions plus récentes que la coquille", () => {
    const notes = parseReleaseNotes(fixture, "2.5.0");
    expect(notes?.tag).toBe("v9.9.9");
    expect(notes?.releases.map((release) => release.tag)).toEqual(["v9.9.9", "v9.9.8", "v9.9.0"]);
  });

  it("garde en tête les champs de la release déployée, ce que lisent les coquilles v2.5.0", () => {
    const { releases, ...top } = fixture;
    expect(releases[0]).toEqual(top);
  });
});
