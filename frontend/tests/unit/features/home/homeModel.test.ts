import { describe, expect, it } from "vitest";
import type { DeckKey, DeckLegalityResult } from "../../../../src/offline/vtes";
import {
  collectionTotal,
  gameResult,
  greetingFor,
  lastPlayedByDeck,
  legalityVerdict,
  onboardingState,
  onboardingSteps,
  playedLabel,
  recentGames,
  roundTrack,
  summaryLine,
  syncTodo,
  dayLabel,
  monthsBefore,
  recentlyModified,
  recentlyPlayed,
  winRecord,
  type LegalityMap,
} from "../../../../src/features/home/homeModel";

function me(victoryPoints: number | null, gameWin: boolean | null, playedAt = "2026-12-10T20:00:00Z") {
  return { me: { victoryPoints, gameWin }, playedAt } as never;
}

describe("greetingFor", () => {
  it("dit bonjour jusqu'à 18 h, bonsoir ensuite", () => {
    expect(greetingFor(new Date(2026, 11, 13, 9, 30))).toBe("Bonjour");
    expect(greetingFor(new Date(2026, 11, 13, 17, 59))).toBe("Bonjour");
    expect(greetingFor(new Date(2026, 11, 13, 18, 0))).toBe("Bonsoir");
  });
});

describe("onboardingSteps", () => {
  it("attend que les quatre comptes soient lus", () => {
    expect(onboardingSteps({ stock: undefined, decks: 0, games: 0, loans: 0 })).toBeNull();
    expect(onboardingSteps({ stock: 0, decks: undefined, games: 0, loans: 0 })).toBeNull();
    expect(onboardingSteps({ stock: 0, decks: 0, games: undefined, loans: 0 })).toBeNull();
    expect(onboardingSteps({ stock: 0, decks: 0, games: 0, loans: undefined })).toBeNull();
  });

  it("liste les quatre étapes tant qu'une manque, et disparaît quand toutes sont faites", () => {
    expect(onboardingSteps({ stock: 12, decks: 0, games: 0, loans: 0 })).toEqual([
      { id: "stock", done: true },
      { id: "deck", done: false },
      { id: "game", done: false },
      { id: "loan", done: false },
    ]);
    expect(onboardingSteps({ stock: 1, decks: 1, games: 1, loans: 1 })).toBeNull();
  });
});

describe("collection", () => {
  it("compte les exemplaires possédés, pas les lignes", () => {
    expect(collectionTotal([{ owned: 3 }, { owned: 1 }, { owned: 0 }, { owned: 5 }])).toBe(9);
  });

  it("vaut 0 pour une collection vide", () => {
    expect(collectionTotal([])).toBe(0);
  });
});

describe("résultats", () => {
  it("compte les GW sur les parties notées", () => {
    expect(winRecord([me(3, true), me(1, false), me(null, null)], new Date(2026, 11, 27))).toEqual({ wins: 1, total: 3 });
  });

  it("ne compte que les trois derniers mois, la borne comprise", () => {
    const now = new Date(2026, 11, 27, 12, 0);
    const games = [
      me(3, true, new Date(2026, 11, 20, 20, 0).toISOString()),
      me(2, true, new Date(2026, 8, 27, 12, 0).toISOString()), // pile il y a trois mois
      me(1, true, new Date(2026, 8, 26, 20, 0).toISOString()), // la veille de la borne : hors fenêtre
      me(0, false, new Date(2026, 0, 3, 20, 0).toISOString()),
    ];
    expect(winRecord(games, now)).toEqual({ wins: 2, total: 2 });
    expect(winRecord([me(1, true, new Date(2026, 8, 26, 20, 0).toISOString())], now)).toEqual({ wins: 0, total: 0 });
  });

  it("le 31 d'un mois remonte au dernier jour du mois plus court", () => {
    expect(monthsBefore(new Date(2026, 11, 31, 10, 0), 3).getTime()).toBe(new Date(2026, 8, 30, 10, 0).getTime());
    expect(monthsBefore(new Date(2026, 4, 31, 10, 0), 3).getTime()).toBe(new Date(2026, 1, 28, 10, 0).getTime());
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

const key = (id: number) => `id:${id}` as DeckKey;
const verdict = (isLegal: boolean, issues: string[] = []): DeckLegalityResult => ({
  available: true,
  evaluatedOn: "2026-12-19",
  cryptCount: 12,
  libraryCount: 60,
  cryptGroups: [],
  bannedCards: [],
  notYetLegalCards: [],
  isLegal,
  issues,
});
const UNAVAILABLE: DeckLegalityResult = { available: false, evaluatedOn: "2026-12-19", missingCardIds: [3] };

describe("onboardingState", () => {
  it("une étape est faite ou à faire : les étapes sont concurrentes, aucune n'attend l'autre", () => {
    const states = (onboardingSteps({ stock: 0, decks: 2, games: 0, loans: 0 }) ?? []).map(onboardingState);
    expect(states).toEqual(["todo", "done", "todo", "todo"]);
    expect((onboardingSteps({ stock: 0, decks: 0, games: 0, loans: 0 }) ?? []).map(onboardingState)).toEqual(["todo", "todo", "todo", "todo"]);
  });
});

describe("legalityVerdict", () => {
  it("rend le verdict disponible, jamais un verdict indisponible ou absent", () => {
    const map: LegalityMap = new Map([
      [key(1), verdict(true)],
      [key(2), UNAVAILABLE],
    ]);
    expect(legalityVerdict(map, key(1))?.isLegal).toBe(true);
    expect(legalityVerdict(map, key(2))).toBeNull();
    expect(legalityVerdict(map, key(3))).toBeNull();
    expect(legalityVerdict(undefined, key(1))).toBeNull();
  });
});

describe("syncTodo", () => {
  const ok = { online: true, pending: 0, rejected: 0, lastError: null, nextRetryAt: null };

  it("ne dit rien quand tout va bien, ou qu'on est en ligne avec des saisies en route", () => {
    expect(syncTodo(ok)).toBeNull();
    expect(syncTodo({ ...ok, pending: 2 })).toBeNull();
  });

  it("dit les refus, renvoie vers Synchronisation et propose d'envoyer s'il reste des saisies", () => {
    expect(syncTodo({ ...ok, rejected: 1 })).toEqual({
      title: "1 opération refusée",
      hint: "À corriger depuis Compte › Synchronisation",
      canFlush: false,
    });
    expect(syncTodo({ ...ok, rejected: 2, pending: 1 })).toMatchObject({ title: "2 opérations refusées", canFlush: true });
  });

  it("dit l'attente hors ligne, sans bouton", () => {
    expect(syncTodo({ ...ok, online: false, pending: 3 })).toEqual({
      title: "Hors ligne : 3 opérations en attente",
      hint: null,
      canFlush: false,
    });
  });

  it("dit le serveur injoignable, avec le bouton et l'heure du prochain essai quand elle est connue", () => {
    expect(syncTodo({ ...ok, pending: 1, lastError: "réseau" })).toEqual({
      title: "1 opération en attente : serveur injoignable…",
      hint: null,
      canFlush: true,
    });
    expect(syncTodo({ ...ok, pending: 1, lastError: "réseau", nextRetryAt: "2026-12-19T10:00:00Z" })?.title).toMatch(
      /^1 opération en attente : serveur injoignable, nouvel essai à /,
    );
  });
});

describe("lastPlayedByDeck", () => {
  it("garde la partie la plus récente de chaque deck, et ignore les parties sans deck", () => {
    const game = (deckKey: DeckKey | null, playedAt: string) => ({ me: { deckKey }, playedAt }) as never;
    const last = lastPlayedByDeck([
      game(key(1), "2026-11-02T19:00:00Z"),
      game(key(1), "2026-11-28T19:00:00Z"),
      game(key(2), "2026-10-01T19:00:00Z"),
      game(null, "2026-12-01T19:00:00Z"),
    ]);
    expect([...last]).toEqual([
      [key(1), "2026-11-28T19:00:00Z"],
      [key(2), "2026-10-01T19:00:00Z"],
    ]);
  });
});

describe("playedLabel", () => {
  const now = new Date(2026, 11, 19, 15, 0);
  const at = (month: number, day: number, hour = 21) => new Date(2026, month, day, hour, 0).toISOString();

  it("compte en jours calendaires de l'appareil", () => {
    expect(playedLabel(at(11, 19, 1), now)).toBe("Joué aujourd'hui");
    expect(playedLabel(at(11, 18, 23), now)).toBe("Joué hier");
    expect(playedLabel(at(11, 16), now)).toBe("Il y a 3 jours");
    expect(playedLabel(at(11, 13), now)).toBe("Il y a 6 jours");
  });

  it("passe à la date en toutes lettres à partir d'une semaine, avec l'année hors année en cours", () => {
    expect(playedLabel(at(11, 12), now)).toBe("Le 12 décembre");
    expect(playedLabel(at(10, 28), now)).toBe("Le 28 novembre");
    expect(playedLabel(new Date(2025, 10, 28, 20, 0).toISOString(), now)).toBe("Le 28 novembre 2025");
  });

  it("traite une date future comme aujourd'hui", () => {
    expect(playedLabel(at(11, 25), now)).toBe("Joué aujourd'hui");
  });
});

describe("dayLabel", () => {
  const now = new Date(2026, 11, 27, 15, 0);
  it("dit le verbe aujourd'hui et hier, puis les jours, puis la date", () => {
    expect(dayLabel(new Date(2026, 11, 27, 9, 0).toISOString(), now, "modified")).toBe("Modifié aujourd'hui");
    expect(dayLabel(new Date(2026, 11, 26, 23, 0).toISOString(), now, "played")).toBe("Joué hier");
    expect(dayLabel(new Date(2026, 11, 24, 20, 0).toISOString(), now, "modified")).toBe("Il y a 3 jours");
    expect(dayLabel(new Date(2026, 10, 28, 20, 0).toISOString(), now, "played")).toBe("Le 28 novembre");
    expect(dayLabel(new Date(2025, 10, 28, 20, 0).toISOString(), now, "played")).toBe("Le 28 novembre 2025");
  });

  it("lit un horodatage du serveur, UTC sans suffixe, comme de l'UTC", () => {
    // Lu en heure locale, l'écart avec `now` changerait avec le fuseau ; lu en UTC, il vaut un jour partout.
    expect(dayLabel("2026-12-26T12:00:00.123456", new Date("2026-12-27T12:00:00Z"), "modified")).toBe("Modifié hier");
  });
});

describe("recentlyModified et recentlyPlayed", () => {
  const decks = (specs: Array<[number, string, string | null]>) =>
    specs.map(([id, name, modifiedAt]) => ({ key: key(id), name, modifiedAt })) as never[];

  it("trie par date de modification décroissante, écarte un deck sans date et plafonne", () => {
    const list = decks([
      [1, "A", "2026-12-01T10:00:00Z"],
      [2, "B", "2026-12-20T10:00:00Z"],
      [3, "C", null],
      [4, "D", "2026-12-10T10:00:00"],
      [5, "E", "2026-12-15T10:00:00Z"],
    ]);
    expect(recentlyModified(list, 3).map((entry) => entry.deck.name)).toEqual(["B", "E", "D"]);
    expect(recentlyModified(list).map((entry) => entry.deck.name)).toEqual(["B", "E", "D", "A"]);
  });

  it("garde cinq decks par défaut, et départage deux dates égales par le nom", () => {
    const same = "2026-12-20T10:00:00Z";
    const list = decks(Array.from({ length: 7 }, (_, index) => [index + 1, `Deck ${7 - index}`, same] as [number, string, string]));
    expect(recentlyModified(list).map((entry) => entry.deck.name)).toEqual(["Deck 1", "Deck 2", "Deck 3", "Deck 4", "Deck 5"]);
  });

  it("recentlyPlayed ne garde que les decks qui ont une partie, la plus récente d'abord", () => {
    const list = decks([
      [1, "A", null],
      [2, "B", null],
      [3, "C", null],
    ]);
    const played = new Map<DeckKey, string>([
      [key(3), "2026-12-25T20:00:00Z"],
      [key(1), "2026-12-26T20:00:00Z"],
    ]);
    expect(recentlyPlayed(list, played).map((entry) => [entry.deck.name, entry.at])).toEqual([
      ["A", "2026-12-26T20:00:00Z"],
      ["C", "2026-12-25T20:00:00Z"],
    ]);
  });
});
