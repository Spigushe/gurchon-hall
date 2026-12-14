import { cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PlayCorrectionFields } from "../../../src/features/sync/PlayCorrectionFields";
import { initialDraft } from "../../../src/features/sync/playCorrection";
import type { ResourceTarget } from "../../../src/offline/vtes";
import type { GameRow, TournamentRow } from "../../../src/offline/vtes/db";
import * as ops from "../../../src/offline/vtes/operations";
import { VtesOfflineProvider } from "../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { createFakeServer } from "../offline/fakeServer";
import { freshDbName } from "../offline/helpers";

/**
 * Après un refus « conflit » sur le deck d'une partie de tournoi, la feuille de
 * correction rappelle les decks admis en finale, d'après les rondes déjà saisies.
 */

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  cleanup();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

const clock: ops.OperationClock = {
  newId: () => "00000000-0000-4000-8000-000000000002",
  now: () => "2026-10-24T20:00:00.000+02:00",
};

const tournamentRow = (admissibleFinalDecks: number[] | null): TournamentRow => ({
  id: 1,
  name: "Open de Lyon",
  startDate: "2026-10-24",
  endDate: null,
  venueId: null,
  deckPolicy: "multi",
  format: "constructed",
  eventTier: "standard",
  finalDeckRule: "best_performing",
  roundCount: null,
  playerCount: null,
  myRanking: null,
  summary: {
    preliminaryGameWins: 0,
    preliminaryVictoryPoints: 0,
    roundsPlayed: 0,
    finalVictoryPoints: null,
    finalGameWin: null,
  },
  admissibleFinalDecks,
  notes: null,
  updatedAt: "2026-10-24T00:00:00Z",
});

const gameRow: GameRow = {
  id: 5,
  playedAt: "2026-10-24T12:00:00Z",
  venueId: null,
  tournamentId: 1,
  tournamentName: "Open de Lyon",
  roundNumber: 1,
  roundType: "preliminary",
  playerCount: 4,
  me: { deckId: null, seat: 1, victoryPoints: 2, gameWin: true },
  notes: null,
  updatedAt: "2026-10-24T12:00:00Z",
  table: null,
};

function Form({ operation }: { operation: VtesOperation }) {
  const [draft, setDraft] = useState(() => initialDraft(operation));
  return <PlayCorrectionFields operation={operation} draft={draft} setDraft={setDraft} rejectionCode="conflict" />;
}

async function show(operation: VtesOperation, admissible: number[] | null, withGame = false) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("pcf-admitted"),
    autoRefresh: false,
  });
  runtimes.push(runtime);
  await runtime.db.tournaments.put(tournamentRow(admissible));
  if (withGame) await runtime.db.games.put(gameRow);
  return render(
    <VtesOfflineProvider runtime={runtime}>
      <Form operation={operation} />
    </VtesOfflineProvider>,
  );
}

const finalGame = (tournament: ResourceTarget) =>
  ops.gameCreate(clock, "g9", {
    playedAt: "2026-10-24T18:00:00Z",
    tournament,
    roundType: "final",
    playerCount: 5,
    participations: [{ player: "me", seat: 1, victoryPoints: 2, gameWin: false }],
  });

describe("correction d'un deck refusé en finale : rappel des decks admis", () => {
  it("une saisie qui vise le tournoi par sa clé : les decks admis sont nommés (à défaut de nom, par leur clé)", async () => {
    await show(finalGame("id:1"), [3, 4]);
    expect(await screen.findByTestId("correction-admitted-decks")).toHaveTextContent("Decks admis en finale : « id:3 », « id:4 ».");
  });

  it("aucun deck admis d'après les rondes : le rappel le dit", async () => {
    await show(finalGame("id:1"), []);
    expect(await screen.findByTestId("correction-admitted-decks")).toHaveTextContent("Aucun deck n'est admis en finale");
  });

  it("tournoi sans contrôle possible : aucun rappel", async () => {
    await show(finalGame("id:1"), null);
    expect(await screen.findByLabelText("Mon deck")).toBeInTheDocument();
    expect(screen.queryByTestId("correction-admitted-decks")).not.toBeInTheDocument();
  });

  it("la correction d'une partie déjà créée retrouve son tournoi par la partie visée", async () => {
    const update = ops.gameUpdate(clock, "id:5", {
      table: [{ player: "me", seat: 1, victoryPoints: 2, gameWin: false }],
    });
    await show(update, [3], true);
    expect(await screen.findByTestId("correction-admitted-decks")).toHaveTextContent("« id:3 »");
  });

  it("une correction de partie rattachée explicitement à un tournoi suit la désignation de l'opération", async () => {
    const update = ops.gameUpdate(clock, "id:5", {
      fields: { tournament: "id:1" },
      table: [{ player: "me", seat: 1, victoryPoints: 2, gameWin: false }],
    });
    await show(update, [4], true);
    expect(await screen.findByTestId("correction-admitted-decks")).toHaveTextContent("« id:4 »");
  });
});
