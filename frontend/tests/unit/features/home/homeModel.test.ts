import { describe, expect, it } from "vitest";
import {
  currentStep,
  draftNames,
  gameResult,
  greetingFor,
  onboardingSteps,
  recentGames,
  roundTrack,
  summaryLine,
  winRecord,
} from "../../../../src/features/home/homeModel";

function me(victoryPoints: number | null, gameWin: boolean | null) {
  return { me: { victoryPoints, gameWin } } as never;
}

describe("greetingFor", () => {
  it("dit bonjour jusqu'à 18 h, bonsoir ensuite", () => {
    expect(greetingFor(new Date(2026, 11, 13, 9, 30))).toBe("Bonjour");
    expect(greetingFor(new Date(2026, 11, 13, 17, 59))).toBe("Bonjour");
    expect(greetingFor(new Date(2026, 11, 13, 18, 0))).toBe("Bonsoir");
  });
});

describe("onboardingSteps", () => {
  it("attend que les trois comptes soient lus", () => {
    expect(onboardingSteps({ stock: undefined, decks: 0, games: 0 })).toBeNull();
    expect(onboardingSteps({ stock: 0, decks: undefined, games: 0 })).toBeNull();
    expect(onboardingSteps({ stock: 0, decks: 0, games: undefined })).toBeNull();
  });

  it("liste les trois étapes tant qu'une manque, et disparaît quand toutes sont faites", () => {
    expect(onboardingSteps({ stock: 12, decks: 0, games: 0 })).toEqual([
      { id: "stock", done: true },
      { id: "deck", done: false },
      { id: "game", done: false },
    ]);
    expect(onboardingSteps({ stock: 1, decks: 1, games: 1 })).toBeNull();
  });

  it("désigne la première étape non faite, quel que soit l'ordre suivi", () => {
    expect(currentStep(onboardingSteps({ stock: 0, decks: 2, games: 0 }) ?? [])).toBe("stock");
    expect(currentStep(onboardingSteps({ stock: 3, decks: 2, games: 0 }) ?? [])).toBe("game");
    expect(currentStep([{ id: "stock", done: true }])).toBeNull();
  });
});

describe("draftNames", () => {
  it("nomme un, deux ou plusieurs decks", () => {
    expect(draftNames([])).toBe("");
    expect(draftNames([{ name: "Molly" }])).toBe("Molly");
    expect(draftNames([{ name: "SSH Tunnel" }, { name: "Molly" }])).toBe("SSH Tunnel et Molly");
    expect(draftNames([{ name: "A" }, { name: "B" }, { name: "C" }])).toBe("A, B et 1 autre");
    expect(draftNames([{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }])).toBe("A, B et 2 autres");
  });
});

describe("résultats", () => {
  it("compte les GW sur les parties notées", () => {
    expect(winRecord([me(3, true), me(1, false), me(null, null)])).toEqual({ wins: 1, total: 3 });
  });

  it("écrit VP et GW, ou un tiret quand rien n'est saisi", () => {
    expect(gameResult(me(2, true))).toBe("2 VP · 1 GW");
    expect(gameResult(me(1.5, false))).toBe("1,5 VP");
    expect(gameResult(me(null, null))).toBe("—");
  });

  it("garde les parties les plus récentes d'abord", () => {
    const games = [
      { playedAt: "2026-12-01T20:00:00Z" },
      { playedAt: "2026-12-12T21:00:00Z" },
      { playedAt: "2026-12-12T19:00:00Z" },
      { playedAt: "2026-11-01T20:00:00Z" },
    ];
    expect(recentGames(games).map((game) => game.playedAt)).toEqual([
      "2026-12-12T21:00:00Z",
      "2026-12-12T19:00:00Z",
      "2026-12-01T20:00:00Z",
    ]);
  });
});

describe("summaryLine", () => {
  it("annonce la ronde à saisir puis les decks en préparation", () => {
    expect(summaryLine({ nextRound: "la ronde 3", draftCount: 2 })).toBe(
      "La ronde 3 du tournoi est à saisir, et 2 decks attendent encore des cartes.",
    );
    expect(summaryLine({ nextRound: null, draftCount: 1 })).toBe("Un deck attend encore des cartes.");
    expect(summaryLine({ nextRound: "la finale", draftCount: 0 })).toBe("La finale du tournoi est à saisir.");
    expect(summaryLine({ nextRound: null, draftCount: 0 })).toBeNull();
  });
});

describe("roundTrack", () => {
  it("rondes prévues connues : faites, courante, à venir, puis la finale", () => {
    expect(roundTrack({ played: [1, 2], roundCount: 3, finalPlayed: false })).toEqual([
      { label: "Ronde 1", state: "done" },
      { label: "Ronde 2", state: "done" },
      { label: "Ronde 3", state: "current" },
      { label: "Finale", state: "todo" },
    ]);
  });

  it("toutes les rondes jouées : la finale devient courante", () => {
    expect(roundTrack({ played: [1, 2, 3], roundCount: 3, finalPlayed: false }).at(-1)).toEqual({
      label: "Finale",
      state: "current",
    });
  });

  it("nombre de rondes inconnu : la prochaine ronde, sans finale annoncée", () => {
    expect(roundTrack({ played: [1], roundCount: null, finalPlayed: false })).toEqual([
      { label: "Ronde 1", state: "done" },
      { label: "Ronde 2", state: "current" },
    ]);
  });

  it("finale jouée : plus rien de courant", () => {
    expect(roundTrack({ played: [1, 2], roundCount: null, finalPlayed: true })).toEqual([
      { label: "Ronde 1", state: "done" },
      { label: "Ronde 2", state: "done" },
      { label: "Finale", state: "done" },
    ]);
  });

  it("une ronde sautée reste à saisir, la première manquante est courante", () => {
    expect(roundTrack({ played: [2], roundCount: 2, finalPlayed: false }).map((step) => step.state)).toEqual([
      "current",
      "done",
      "todo",
    ]);
  });
});
