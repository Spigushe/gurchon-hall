import { describe, expect, it } from "vitest";
import {
  dayHeading,
  dayKey,
  formatLocalDate,
  formatVp,
  fromLocalInput,
  fullDateTime,
  numberWord,
  opponentName,
  resultText,
  roundLabel,
  shortDateTime,
  timeOfDay,
  toLocalInput,
  UNNAMED_OPPONENT,
  vpLabel,
  whenLabel,
} from "../../../../src/features/games/gameFormat";
import type { LocalGame, LocalPlayer, ResourceKey } from "../../../../src/offline/vtes";

/**
 * Mise en forme des parties (Lot 7, D1) : l'affichage est en heure locale, et une
 * date illisible (donnée d'un autre appareil, saisie vide) ne fait jamais planter
 * la liste : elle s'affiche telle quelle.
 */

const me = (victoryPoints: number | null, gameWin: boolean) => ({ me: { victoryPoints, gameWin } }) as Pick<LocalGame, "me">;

describe("dates illisibles", () => {
  it("restent telles quelles dans les libellés de la liste", () => {
    for (const format of [dayKey, dayHeading, timeOfDay, shortDateTime, fullDateTime]) {
      expect(format("pas une date")).toBe("pas une date");
    }
  });

  it("donnent un champ vide, nul ou « Date à saisir » pour la saisie", () => {
    expect(toLocalInput("pas une date")).toBe("");
    expect(fromLocalInput("   ")).toBeNull();
    expect(fromLocalInput("pas une date")).toBeNull();
    expect(whenLabel("pas une date")).toBe("Date à saisir");
  });
});

describe("dates lisibles, en heure locale", () => {
  const local = new Date(2026, 9, 24, 16, 5);

  it("clé de jour, titre, heure, date courte et date complète", () => {
    const iso = local.toISOString();
    expect(dayKey(iso)).toBe("2026-10-24");
    expect(dayHeading(iso)).toMatch(/^Samedi 24 octobre$/);
    expect(timeOfDay(iso)).toBe("16:05");
    expect(shortDateTime(iso)).toBe("24/10 16:05");
    expect(fullDateTime(iso)).toBe("Samedi 24/10/2026, 16:05");
  });

  it("aller-retour avec le champ datetime-local", () => {
    expect(toLocalInput(local)).toBe("2026-10-24T16:05");
    expect(toLocalInput(local.toISOString())).toBe("2026-10-24T16:05");
    expect(fromLocalInput("2026-10-24T16:05")).toBe(local.toISOString());
  });

  it("« Aujourd'hui » pour le jour courant, la date sinon", () => {
    expect(whenLabel("2026-10-24T16:05", new Date(2026, 9, 24, 23, 0))).toBe("Aujourd'hui, 16:05");
    expect(whenLabel("2026-10-24T16:05", new Date(2026, 9, 25, 9, 0))).toBe("24/10, 16:05");
  });

  it("date locale de tournoi : lue sans fuseau, ou rendue telle quelle si elle n'a pas la forme", () => {
    expect(formatLocalDate("2026-10-24")).toMatch(/^24 oct\.? 2026$/);
    expect(formatLocalDate("24/10/2026")).toBe("24/10/2026");
  });
});

describe("résultat et libellés", () => {
  it("ma ligne en un mot : VP et GW, GW seul, rien", () => {
    expect(resultText(me(3, false))).toBe("3 VP");
    expect(resultText(me(2.5, true))).toBe("2,5 VP · GW");
    expect(resultText(me(null, true))).toBe("GW");
    expect(resultText(me(null, false))).toBe("—");
  });

  it("VP à la virgule, mots de nombre, ronde ou finale", () => {
    expect(formatVp(2.5)).toBe("2,5");
    expect(vpLabel(null)).toBeNull();
    expect(numberWord(4)).toBe("quatre");
    expect(numberWord(9)).toBe("9");
    expect(roundLabel({ roundType: "final", roundNumber: null })).toBe("finale");
    expect(roundLabel({ roundType: "preliminary", roundNumber: 2 })).toBe("ronde 2");
    expect(roundLabel({ roundType: "casual", roundNumber: null })).toBeNull();
  });

  it("nom d'un adversaire : non nommé, inconnu du carnet, ou le nom du carnet", () => {
    const marc = { key: "id:1", id: 1, clientRef: null, aliases: [], name: "Marc" } as unknown as LocalPlayer;
    expect(opponentName([marc], null)).toBe(UNNAMED_OPPONENT);
    expect(opponentName([marc], "id:2" as ResourceKey)).toBe("Personne inconnue");
    expect(opponentName(undefined, "id:1" as ResourceKey)).toBe("Personne inconnue");
    expect(opponentName([marc], "id:1" as ResourceKey)).toBe("Marc");
  });
});
