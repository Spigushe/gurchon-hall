import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PlayCorrectionFields } from "../../../src/features/sync/PlayCorrectionFields";
import { applyDraft, initialDraft } from "../../../src/features/sync/playCorrection";
import * as ops from "../../../src/offline/vtes/operations";
import { VtesOfflineProvider } from "../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../src/offline/vtes/runtime";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { createFakeServer } from "../offline/fakeServer";
import { freshDbName } from "../offline/helpers";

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
  newId: () => "00000000-0000-4000-8000-000000000001",
  now: () => "2026-10-24T20:00:00.000+02:00",
};

let latest: VtesOperation | null = null;

function Form({ operation }: { operation: VtesOperation }) {
  const [draft, setDraft] = useState(() => initialDraft(operation));
  const result = applyDraft(operation, draft);
  latest = "operation" in result ? result.operation : null;
  return <PlayCorrectionFields operation={operation} draft={draft} setDraft={setDraft} rejectionCode="invalid" />;
}

function show(operation: VtesOperation) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("pcf"),
    autoRefresh: false,
  });
  runtimes.push(runtime);
  return render(
    <VtesOfflineProvider runtime={runtime}>
      <Form operation={operation} />
    </VtesOfflineProvider>,
  );
}

describe("correction de la règle de finale seule", () => {
  it("garde le sélecteur visible, sans texte d'effacement, et envoie la règle choisie", () => {
    show(ops.tournamentUpdate(clock, "id:1", { finalDeckRule: "best_performing" }));
    expect(screen.queryByTestId("correction-final-rule-reset")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Deck de la finale"), { target: { value: "free_choice" } });
    expect((latest as unknown as { data: object }).data).toEqual({ final_deck_rule: "free_choice" });
  });

  it("un passage en mono cache le sélecteur et annonce l'effacement", () => {
    show(ops.tournamentUpdate(clock, "id:1", { deckPolicy: "mono" }));
    expect(screen.queryByLabelText("Deck de la finale")).not.toBeInTheDocument();
    expect(screen.getByTestId("correction-final-rule-reset")).toBeInTheDocument();
  });
});

describe("corrections de joueur, de lieu et de tournoi", () => {
  it("un joueur se renomme", () => {
    show(ops.playerCreate(clock, "p1", { name: "Marc" }));
    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Marco" } });
    expect((latest as unknown as { data: object }).data).toEqual({ name: "Marco" });
  });

  it("un lieu change de nom et de ville", () => {
    show(ops.venueCreate(clock, "v1", { name: "Club", city: "Lyon" }));
    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Tripot" } });
    fireEvent.change(screen.getByLabelText("Ville"), { target: { value: "Paris" } });
    expect((latest as unknown as { data: object }).data).toMatchObject({ name: "Tripot", city: "Paris" });
  });

  it("un tournoi change de politique, de niveau, de nombre de rondes, de joueurs et de classement", () => {
    show(ops.tournamentCreate(clock, "t1", { name: "Locaux", startDate: "2026-10-24", deckPolicy: "multi" }));
    fireEvent.change(screen.getByLabelText("Politique de deck"), { target: { value: "multi" } });
    fireEvent.change(screen.getByLabelText("Niveau"), { target: { value: "grand_prix" } });
    fireEvent.change(screen.getByLabelText("Nombre de rondes"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Nombre de personnes"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Classement final"), { target: { value: "2" } });
    expect((latest as unknown as { data: object }).data).toMatchObject({
      deck_policy: "multi",
      event_tier: "grand_prix",
      round_count: 3,
      player_count: 20,
      my_ranking: 2,
    });
    fireEvent.change(screen.getByLabelText("Politique de deck"), { target: { value: "mono" } });
    expect(screen.getByTestId("correction-final-rule-reset")).toHaveTextContent("En mono-deck, la règle du deck de finale est effacée.");
  });
});

describe("correction d'une partie", () => {
  const game = ops.gameCreate(clock, "g1", {
    playedAt: "2026-10-24T12:00:00Z",
    roundType: "preliminary",
    roundNumber: 1,
    playerCount: 4,
    participations: [{ player: "me", seat: 1, victoryPoints: 2, gameWin: true }],
  });

  it("change la ronde, les joueurs, mon siège, mes VP, le Game Win et mon deck", () => {
    show(game);
    fireEvent.change(screen.getByLabelText("Numéro de ronde"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter : Personnes à la table" }));
    fireEvent.change(screen.getByLabelText("Mon siège"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Mes points de victoire"), { target: { value: "1.5" } });
    fireEvent.change(screen.getByLabelText("Game Win"), { target: { value: "no" } });
    expect(screen.getByLabelText("Mon deck")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Mon deck"), { target: { value: "" } });
    const data = (latest as unknown as { data: { round_number: number; player_count: number; participations: Array<Record<string, unknown>> } }).data;
    expect(data.round_number).toBe(2);
    expect(data.player_count).toBe(5);
    expect(data.participations[0]).toMatchObject({ seat: 3, victory_points: 1.5, game_win: false });
  });
});
