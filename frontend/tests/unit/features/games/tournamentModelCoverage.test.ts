import { describe, expect, it } from "vitest";
import {
  defaultRanking,
  finalRuleHelp,
  formatTournamentDates,
  longTournamentDates,
  roundResult,
  tournamentFormErrors,
  type TournamentDraft,
} from "../../../../src/features/games/tournamentModel";
import type { LocalGame, LocalTournament } from "../../../../src/offline/vtes";

/** Règles de saisie d'un tournoi (Lot 7) : messages, place proposée, dates de liste. */

const draft = (over: Partial<TournamentDraft> = {}) => ({ name: "Coupe", startDate: "2026-11-14", endDate: "", ...over }) as TournamentDraft;
const me = (victoryPoints: number | null, gameWin: boolean) => ({ me: { victoryPoints, gameWin } }) as unknown as LocalGame;

describe("tournamentFormErrors", () => {
  it("nom obligatoire, 120 caractères au plus", () => {
    expect(tournamentFormErrors(draft({ name: "  " })).name).toBe("Le nom du tournoi est obligatoire.");
    expect(tournamentFormErrors(draft({ name: "x".repeat(121) })).name).toBe("Au plus 120 caractères.");
    expect(tournamentFormErrors(draft({ name: "x".repeat(120) })).name).toBeUndefined();
  });

  it("date de début obligatoire et fin non antérieure au début", () => {
    expect(tournamentFormErrors(draft({ startDate: "" })).startDate).toBe("La date de début est obligatoire.");
    expect(tournamentFormErrors(draft({ endDate: "2026-11-13" })).endDate).toBe("La fin ne peut pas précéder le début.");
    expect(tournamentFormErrors(draft({ endDate: "2026-11-14" }))).toEqual({});
    // Sans début valable, la fin n'est pas comparée.
    expect(tournamentFormErrors(draft({ startDate: "", endDate: "2026-11-13" })).endDate).toBeUndefined();
  });
});

describe("règle de finale et place proposée", () => {
  it("dit la règle choisie, ou que l'organisateur l'annonce", () => {
    expect(finalRuleHelp("free_choice")).toBe("En finale, n'importe quel deck joué en préliminaires.");
    expect(finalRuleHelp("best_performing")).toMatch(/meilleure ronde préliminaire/);
    expect(finalRuleHelp(null)).toBe("L'organisateur l'annonce avant la ronde 1.");
  });

  it("propose la première place avec un GW en finale, sinon rien ; le classement saisi prime", () => {
    const tournament = (myRanking: number | null) => ({ myRanking }) as LocalTournament;
    expect(defaultRanking(tournament(3), null)).toBe(3);
    expect(defaultRanking(tournament(null), me(2, true))).toBe(1);
    expect(defaultRanking(tournament(null), me(2, false))).toBeNull();
    expect(defaultRanking(tournament(null), null)).toBeNull();
  });
});

describe("résultat d'une ronde", () => {
  it("VP, VP et GW, GW seul, rien de saisi", () => {
    expect(roundResult(me(3, false))).toBe("3 VP");
    expect(roundResult(me(3, true))).toBe("3 VP · GW");
    expect(roundResult(me(null, true))).toBe("GW");
    expect(roundResult(me(null, false))).toBe("—");
  });
});

describe("dates de liste", () => {
  it("une date illisible reste telle quelle", () => {
    expect(formatTournamentDates("bientôt", null)).toBe("bientôt");
    expect(longTournamentDates("bientôt", null)).toBe("bientôt");
  });

  it("un jour, un week-end, un chevauchement de mois, une autre année", () => {
    const now = new Date(2026, 10, 1);
    expect(formatTournamentDates("2026-10-24", null, now)).toBe("24 oct.");
    expect(formatTournamentDates("2026-10-10", "2026-10-11", now)).toBe("10–11 oct.");
    expect(formatTournamentDates("2026-10-30", "2026-11-01", now)).toBe("30 oct. – 1 nov.");
    expect(formatTournamentDates("2025-10-24", null, now)).toBe("24 oct. 2025");
  });

  it("version longue : un jour, ou deux jours de suite", () => {
    expect(longTournamentDates("2026-10-24", null)).toBe("Samedi 24 octobre");
    expect(longTournamentDates("2026-10-24", "2026-10-25")).toBe("Samedi 24 octobre – dimanche 25 octobre");
  });
});
