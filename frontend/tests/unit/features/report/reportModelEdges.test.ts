import { describe, expect, it } from "vitest";
import {
  gameOrder,
  myPositions,
  tournamentDates,
  versionDate,
  type ReportRound,
} from "../../../../src/features/report/reportModel";
import type { LocalGame } from "../../../../src/offline/vtes";

/**
 * Bords du modèle de compte-rendu : l'ordre des parties à égalité, les dates
 * que le serveur ou un autre appareil ont mal formées, et les positions à la
 * table quand un siège manque.
 */

const game = (over: Partial<LocalGame>) => ({ roundType: "preliminary", roundNumber: 1, playedAt: "2026-11-14T10:00:00Z", ...over }) as LocalGame;

describe("gameOrder", () => {
  it("préliminaires par ronde, la finale en dernier, puis par heure à ronde égale", () => {
    const early = game({ playedAt: "2026-11-14T10:00:00Z" });
    const late = game({ playedAt: "2026-11-14T12:00:00Z" });
    expect(gameOrder(early, late)).toBeLessThan(0);
    expect(gameOrder(late, early)).toBeGreaterThan(0);
    expect(gameOrder(game({ roundNumber: 2 }), early)).toBeGreaterThan(0);
    expect(gameOrder(game({ roundType: "final", roundNumber: null }), late)).toBeGreaterThan(0);
  });
});

describe("dates du compte-rendu", () => {
  it("une date de début illisible est rendue telle quelle", () => {
    expect(tournamentDates("bientôt", null)).toBe("bientôt");
  });

  it("une date de version illisible est rendue telle quelle", () => {
    expect(versionDate("hier")).toBe("hier");
  });

  it("une fin de tournoi illisible se lit comme un jour seul", () => {
    expect(tournamentDates("2026-11-14", "n'importe quoi")).toBe("Samedi 14 novembre 2026");
  });
});

describe("myPositions", () => {
  const seat = (n: number | null, name: string, isMe = false) =>
    ({ seat: n, player_name: name, is_me: isMe }) as ReportRound["seats"][number];

  it("nomme ma proie et mon prédateur, ou « siège N » quand la ligne manque", () => {
    const round = { player_count: 4, seats: [seat(1, "Moi", true), seat(2, "Marc")] } as unknown as ReportRound;
    const found = myPositions(round);
    expect(Object.values(found).sort()).toEqual(["Marc", "siège 4"].sort());
  });

  it("rien quand mon siège n'est pas saisi", () => {
    const round = { player_count: 4, seats: [seat(null, "Moi", true)] } as unknown as ReportRound;
    expect(myPositions(round)).toEqual({ prey: null, predator: null });
  });
});
