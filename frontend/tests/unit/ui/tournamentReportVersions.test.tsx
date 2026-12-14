import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import { createFakeServer } from "../offline/fakeServer";
import { renderApp, setOnline } from "./harness";

/**
 * Compte-rendu d'un tournoi qui a déjà des versions figées : choisir une version
 * ou l'aperçu, lire ce que dit l'écran de chacune, voir le lien public, et
 * supprimer le compte-rendu (par la file, après confirmation).
 */

const snapshot = (notes: string, rounds = 1) => ({
  format_version: 1,
  my_display_name: null,
  tournament: {
    name: "Open de Lyon",
    start_date: "2026-10-24",
    end_date: null,
    venue: null,
    deck_policy: "mono",
    format: "constructed",
    event_tier: "standard",
    final_deck_rule: null,
    round_count: 2,
    player_count: 18,
    my_ranking: 4,
    notes,
  },
  summary: { preliminary_game_wins: 1, preliminary_victory_points: 2, rounds_played: rounds, final_victory_points: null, final_game_win: null },
  decks: [],
  rounds: [],
});

function serverWithVersions() {
  const server = createFakeServer();
  server.state.tournaments.push({
    id: 1,
    name: "Open de Lyon",
    start_date: "2026-10-24",
    end_date: null,
    venue_id: null,
    deck_policy: "mono",
    format: "constructed",
    event_tier: "standard",
    final_deck_rule: null,
    round_count: 2,
    player_count: 18,
    my_ranking: 4,
    notes: "Bonne journée.",
    updated_at: "2026-10-24T10:00:00Z",
  });
  server.state.reports.set(1, {
    read: {
      tournament_id: 1,
      include_opponent_notes: false,
      include_my_notes: true,
      show_previous_versions: true,
      token: "aB3x_9pQ",
      created_at: "2026-10-25T20:00:00Z",
      versions: [
        { number: 1, created_at: "2026-10-25T20:00:00Z" },
        { number: 2, created_at: "2026-11-01T20:00:00Z" },
      ],
    },
    snapshots: new Map([
      [1, snapshot("Version un")],
      [2, snapshot("Version deux", 2)],
    ]),
  });
  return server;
}

async function openReport() {
  const server = serverWithVersions();
  const app = await renderApp({ server, hash: "#/tournois/id:1/compte-rendu", online: true });
  await act(async () => {
    await app.runtime.refresh();
  });
  await app.settle();
  await screen.findByTestId("report");
  return app;
}

const queued = async (app: { runtime: VtesOfflineRuntime }) => (await app.runtime.outbox.list()).map((entry) => entry.operation);

describe("compte-rendu avec versions figées", () => {
  it("propose chaque version et l'aperçu ; une version figée se lit sans se modifier", async () => {
    await openReport();
    const bar = await screen.findByTestId("report-versions");
    const chips = within(bar).getAllByTestId("report-version");
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveTextContent(/^v1 · 25 octobre 2026$/);
    expect(chips[1]).toHaveTextContent(/^v2 · 1er novembre 2026$/);

    fireEvent.click(chips[0]);
    expect(chips[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("report-status")).toHaveTextContent("Version figée, en lecture seule.");

    fireEvent.click(screen.getByTestId("report-version-preview"));
    expect(screen.getByTestId("report-version-preview")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("report-status")).toHaveTextContent("Les notes se modifient sur place.");
  });

  it("l'aperçu dit s'il diffère de la dernière version", async () => {
    await openReport();
    fireEvent.click(await screen.findByTestId("report-version-preview"));
    expect(await screen.findByTestId("report-preview-diff")).toHaveTextContent(/version 2/);
  });

  it("montre le lien public et le bouton de purge pour un compte-rendu partagé", async () => {
    await openReport();
    expect(await screen.findByTestId("report-link")).toHaveTextContent("/#/compte-rendu/aB3x_9pQ");
    expect(screen.getByTestId("report-link-purge")).toBeEnabled();
    expect(screen.getByTestId("report-show-previous")).toBeInTheDocument();
  });

  it("supprimer le compte-rendu demande confirmation, puis met la suppression en file", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const app = await openReport();
    await act(async () => {
      setOnline(false);
    });
    const remove = await screen.findByTestId("report-delete");
    fireEvent.click(remove);
    expect(await queued(app)).toEqual([]);

    fireEvent.click(remove);
    await waitFor(async () => {
      expect(await queued(app)).toEqual([
        expect.objectContaining({ type: "tournament.update", data: { report: { action: "delete" } } }),
      ]);
    });
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
