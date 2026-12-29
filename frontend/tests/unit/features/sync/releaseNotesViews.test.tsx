import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JOURNAL_EMPTY, JOURNAL_OFFLINE, ReleaseJournalPage } from "../../../../src/features/sync/ReleaseJournalPage";
import { ReleaseNotesView } from "../../../../src/features/sync/ReleaseNotesView";
import type { ReleaseEntry } from "../../../../src/offline/core/appUpdate";
import { RELEASE_NOTES_COPY_KEY } from "../../../../src/offline/releaseNotes";

// D29 : un bloc par version, dans la popup et au journal des versions.

const entry = (tag: string): ReleaseEntry => ({
  tag,
  name: `Titre ${tag}`,
  publishedAt: "2026-12-28T12:00:00Z",
  body: `## Rubrique ${tag}\n\n- Une puce`,
});

const served = (...tags: string[]) => {
  const releases = tags.map((tag) => ({ tag, name: "", published_at: "2026-12-28T12:00:00Z", body: `Notes ${tag}` }));
  return { ...releases[0], releases };
};

const stubFetch = (answer: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(answer));
const offline = () => Promise.reject(new TypeError("Failed to fetch"));
const titles = () =>
  screen.getAllByTestId("release-journal-entry").map((block) => within(block).getByRole("heading", { level: 3 }).textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("ReleaseNotesView", () => {
  it("un bloc par version, dans l'ordre reçu : titre, sous-titre et notes", () => {
    render(<ReleaseNotesView releases={[entry("v2.6.0"), entry("v2.5.1")]} />);
    const blocks = screen.getAllByTestId("app-update-release");
    expect(blocks.map((block) => within(block).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "v2.6.0 · 28 décembre 2026",
      "v2.5.1 · 28 décembre 2026",
    ]);
    expect(blocks[0]).toHaveTextContent("Titre v2.6.0");
    // Le titre du Markdown passe sous celui du bloc.
    expect(within(blocks[0]).getByRole("heading", { level: 4 })).toHaveTextContent("Rubrique v2.6.0");
    expect(screen.getByTestId("app-update-notes")).toContainElement(blocks[1]);
  });
});

describe("ReleaseJournalPage", () => {
  it("toutes les releases, de la plus récente à la plus ancienne, celle de l'appareil signalée", async () => {
    // La coquille de test est en 0.0.0-test (vitest.config.ts).
    stubFetch(async () => new Response(JSON.stringify(served("v0.0.0", "v2.10.0", "v2.9.0"))));
    render(<ReleaseJournalPage />);
    await screen.findAllByTestId("release-journal-entry");
    expect(titles()).toEqual(["v2.10.0 · 28 décembre 2026", "v2.9.0 · 28 décembre 2026", "v0.0.0 · 28 décembre 2026"]);
    const marked = screen.getAllByTestId("release-journal-entry").filter((block) => block.textContent?.includes("Version de cet appareil"));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("Notes v0.0.0");
  });

  it("hors ligne avec une copie : la copie", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    window.localStorage.setItem(RELEASE_NOTES_COPY_KEY, JSON.stringify(served("v2.5.0", "v2.4.0")));
    stubFetch(offline);
    render(<ReleaseJournalPage />);
    expect(await screen.findAllByTestId("release-journal-entry")).toHaveLength(2);
    expect(screen.queryByTestId("release-journal-message")).not.toBeInTheDocument();
  });

  it("hors ligne sans copie : le journal se lit avec le réseau", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    stubFetch(offline);
    render(<ReleaseJournalPage />);
    expect(await screen.findByTestId("release-journal-message")).toHaveTextContent(JOURNAL_OFFLINE);
  });

  it("fichier absent (staging) : aucune note disponible", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    stubFetch(async () => new Response("<!doctype html><html></html>"));
    render(<ReleaseJournalPage />);
    expect(await screen.findByTestId("release-journal-message")).toHaveTextContent(JOURNAL_EMPTY);
  });

  it("le retour mène au Compte", async () => {
    stubFetch(async () => new Response(JSON.stringify(served("v2.5.0"))));
    render(<ReleaseJournalPage />);
    fireEvent.click(await screen.findByTestId("release-journal-back"));
    expect(window.location.hash).toBe("#/compte");
  });
});
