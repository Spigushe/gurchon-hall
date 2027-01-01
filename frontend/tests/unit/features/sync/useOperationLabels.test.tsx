import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { GameRow, InventoryRow, TournamentRow } from "../../../../src/offline/vtes/db";
import { useOperationDescriber } from "../../../../src/features/sync/useOperationLabels";
import type { OutboxEntry } from "../../../../src/offline/core";
import * as ops from "../../../../src/offline/vtes/operations";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import type { VtesOperation } from "../../../../src/offline/vtes/types";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers } from "../../offline/helpers";

/**
 * « Que dit la file ? » : une opération refusée parle d'une ressource qui peut
 * ne plus exister dans les lectures locales. Le libellé retombe alors sur la
 * création encore en file (par sa référence client), puis sur le numéro, puis
 * sur une phrase sans numéro quand il n'y a rien à citer.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-10-24T20:00:00.000+02:00",
};

const entry = (operation: VtesOperation, rank: number): OutboxEntry<VtesOperation> => ({
  operationId: operation.operation_id,
  rank,
  type: operation.type,
  state: "rejected",
  operation,
  recordedAt: operation.recorded_at,
  attempts: 1,
});

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  cleanup();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

function describerFor(entries: Array<OutboxEntry<VtesOperation>>) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("labels"),
    autoRefresh: false,
    engine: { lockName: null, timers: manualTimers().timers },
  });
  runtimes.push(runtime);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <VtesOfflineProvider runtime={runtime}>{children}</VtesOfflineProvider>
  );
  return { runtime, ...renderHook(() => useOperationDescriber(entries), { wrapper }) };
}

describe("useOperationDescriber", () => {
  const creates = [
    ops.deckCreate(clock, "d1", { name: "Guns" }),
    ops.playerCreate(clock, "p1", { name: "Marc" }),
    ops.venueCreate(clock, "v1", { name: "Club" }),
    ops.tournamentCreate(clock, "t1", { name: "Locaux", startDate: "2026-10-24" }),
    ops.gameCreate(clock, "g1", {
      playedAt: "2026-10-24T12:00:00Z",
      roundType: "preliminary",
      roundNumber: 2,
      playerCount: 4,
      participations: [{ player: "me" }],
    }),
    ops.inventoryCreate(clock, "i1", { name: "Classeur", kind: "binder" }),
  ];
  const entries = creates.map((operation, index) => entry(operation, index + 1));

  it("retrouve une ressource par la création encore en file (référence client)", async () => {
    const { result } = describerFor(entries);
    await waitFor(() => expect(result.current(ops.deckDelete(clock, "ref:d1"))).toBe("Suppression du deck « Guns »"));
    expect(result.current(ops.playerDelete(clock, "ref:p1"))).toBe("Suppression de la personne « Marc »");
    expect(result.current(ops.venueDelete(clock, "ref:v1"))).toBe("Suppression du lieu « Club »");
    expect(result.current(ops.tournamentDelete(clock, "ref:t1"))).toBe("Suppression du tournoi « Locaux »");
    expect(result.current(ops.gameDelete(clock, "ref:g1"))).toBe("Suppression de la partie du 24/10, ronde 2");
    expect(result.current(ops.inventoryDelete(clock, "ref:i1"))).toBe(
      "Suppression du rangement « Classeur » (son contenu va dans « Non rangé »)",
    );
  });

  it("à défaut, cite le numéro de la ressource, ou dit qu'elle est introuvable", async () => {
    const { result } = describerFor([]);
    await waitFor(() => expect(result.current(ops.deckDelete(clock, "id:9"))).toBe("Suppression du deck n° 9"));
    expect(result.current(ops.deckDelete(clock, "ref:inconnu"))).toBe("Suppression du deck introuvable localement (supprimé ?)");
    expect(result.current(ops.playerDelete(clock, "id:9"))).toBe("Suppression de la personne n° 9");
    expect(result.current(ops.playerDelete(clock, "ref:x"))).toBe("Suppression de la personne introuvable localement (supprimée ?)");
    expect(result.current(ops.venueDelete(clock, "id:9"))).toBe("Suppression du lieu n° 9");
    expect(result.current(ops.venueDelete(clock, "ref:x"))).toBe("Suppression du lieu introuvable localement (supprimé ?)");
    expect(result.current(ops.tournamentDelete(clock, "id:9"))).toBe("Suppression du tournoi n° 9");
    expect(result.current(ops.tournamentDelete(clock, "ref:x"))).toBe("Suppression du tournoi introuvable localement (supprimé ?)");
    expect(result.current(ops.gameDelete(clock, "id:9"))).toBe("Suppression de la partie n° 9");
    expect(result.current(ops.gameDelete(clock, "ref:x"))).toBe("Suppression de la partie introuvable localement (supprimée ?)");
    expect(result.current(ops.inventoryDelete(clock, "id:9"))).toContain("rangement supprimé");
    expect(result.current(ops.inventoryDelete(clock, "ref:x"))).toContain("rangement introuvable localement (supprimé ?)");
  });

  it("nomme les cartes absentes du catalogue local par leur numéro, et lit celles des opérations en file", async () => {
    const stock = ops.stockUpsert(clock, { cardId: 5, languageCode: "fr", cardSetId: 1, quantityOwned: 2 });
    const del = ops.stockDelete(clock, 6, "en", 1);
    const upsert = ops.deckCardUpsert(clock, "id:1", { cardId: 7, languageCode: "fr", cardSetId: 1, quantity: 1 });
    const { result } = describerFor([entry(stock, 1), entry(del, 2), entry(upsert, 3), entry(stock, 4)]);
    await waitFor(() => expect(result.current(del)).toContain("« carte n° 6 »"));
    expect(result.current(stock)).toContain("« carte n° 5 »");
    expect(result.current(upsert)).toContain("« carte n° 7 »");
  });
});

describe("useOperationDescriber : ressources présentes dans le miroir local", () => {
  it("nomme joueur, lieu, tournoi, partie et rangement connus par leur identifiant", async () => {
    const { result, runtime } = describerFor([]);
    await runtime.db.players.put({ id: 2, name: "Alice", foldedName: "alice", isMe: false, gameCount: 0 });
    await runtime.db.venues.put({ id: 3, name: "Café", foldedName: "cafe", city: null, notes: null, gameCount: 0, tournamentCount: 0 });
    await runtime.db.tournaments.put({
      id: 4,
      name: "Nationaux",
      startDate: "2026-10-24",
      endDate: null,
      venueId: null,
      deckPolicy: "mono",
      format: "constructed",
      eventTier: "standard",
      finalDeckRule: null,
      roundCount: null,
      playerCount: null,
      myRanking: null,
      summary: { preliminaryGameWins: 0, preliminaryVictoryPoints: 0, roundsPlayed: 0, finalVictoryPoints: null, finalGameWin: null },
      admissibleFinalDecks: null,
      notes: null,
      updatedAt: "2026-10-24T00:00:00Z",
    } satisfies TournamentRow);
    await runtime.db.games.put({
      id: 5,
      playedAt: "2026-10-24T12:00:00Z",
      venueId: null,
      tournamentId: null,
      tournamentName: null,
      roundNumber: 3,
      roundType: "preliminary",
      playerCount: 4,
      me: { deckId: null, seat: null, victoryPoints: null, gameWin: null },
      notes: null,
      updatedAt: "2026-10-24T12:00:00Z",
      table: null,
    } satisfies GameRow);
    await runtime.db.inventories.put({ id: 6, name: "Échanges", kind: "binder" } as InventoryRow);
    await waitFor(() => expect(result.current(ops.playerDelete(clock, "id:2"))).toBe("Suppression de la personne « Alice »"));
    await waitFor(() => expect(result.current(ops.venueDelete(clock, "id:3"))).toBe("Suppression du lieu « Café »"));
    await waitFor(() => expect(result.current(ops.tournamentDelete(clock, "id:4"))).toBe("Suppression du tournoi « Nationaux »"));
    await waitFor(() => expect(result.current(ops.gameDelete(clock, "id:5"))).toBe("Suppression de la partie du 24/10, ronde 3"));
    await waitFor(() => expect(result.current(ops.inventoryDelete(clock, "id:6"))).toContain("rangement « Échanges »"));
  });
});

describe("useOperationDescriber : prêts (Lot 14b)", () => {
  it("nomme un prêt du miroir avec sa personne, un prêt encore en file, puis un numéro ou rien", async () => {
    const created = ops.loanCreate(clock, "l1", {
      direction: "in",
      player: "id:2",
      lentOn: "2026-12-17",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 }],
    });
    const { result, runtime } = describerFor([entry(created, 1)]);
    await runtime.db.players.put({ id: 2, name: "Alice", foldedName: "alice", isMe: false, gameCount: 0 });
    await runtime.db.loans.put({
      id: 8,
      direction: "out",
      playerId: 2,
      lentOn: "2026-12-10",
      dueOn: null,
      notes: null,
      lines: [],
      createdAt: "t",
      updatedAt: "t",
    });
    await waitFor(() =>
      expect(result.current(ops.loanDelete(clock, "id:8"))).toContain("prêt du 10/12, personne « Alice »"),
    );
    expect(result.current(ops.loanDelete(clock, "ref:l1"))).toContain("emprunt du 17/12");
    expect(result.current(ops.loanDelete(clock, "id:99"))).toContain("prêt n° 99");
    expect(result.current(ops.loanDelete(clock, "ref:inconnu"))).toContain("introuvable");
  });
});
