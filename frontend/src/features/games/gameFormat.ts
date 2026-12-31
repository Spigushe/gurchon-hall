import { findByKey, type GameRoundType, type LocalGame, type LocalPlayer, type ResourceKey } from "../../offline/vtes";
import { formatDate, formatNumber } from "../../i18n/format";
import { intlTag, t, type MessageParams } from "../../i18n/translate";
import type { MessageKey } from "../../i18n/types";

/**
 * Mise en forme des parties (Lot 7, D1). Fonctions pures : l'affichage se fait
 * toujours en heure locale (risque « fuseau de `played_at` » du plan).
 */

/** Une ligne de table sans joueur (Lot 8, P6), libellé du handoff (1b-48, 1b-50). */
export const UNNAMED_OPPONENT = t("games.unnamedPlayer");

/**
 * Nom d'un adversaire d'une table. Une ligne sans joueur (Lot 8, P6) se dit
 * « Joueur non nommé » ; un joueur absent du carnet local, « Joueur inconnu ».
 */
export function opponentName(players: readonly LocalPlayer[] | undefined, key: ResourceKey | null): string {
  if (key === null) return UNNAMED_OPPONENT;
  return (players && findByKey(players, key)?.name) ?? t("games.unknownPlayer");
}

const NUMBER_WORDS: Record<number, string> = {
  1: t("games.number1"),
  2: t("games.number2"),
  3: t("games.number3"),
  4: t("games.number4"),
  5: t("games.number5"),
  6: t("games.number6"),
};

/** « quatre » pour 4 (les tables vont de 2 à 6) ; le chiffre au-delà. */
export function numberWord(value: number): string {
  return NUMBER_WORDS[value] ?? String(value);
}

/** « 2,5 » : les VP vont par demi-points, séparateur décimal de la langue. */
export function formatVp(vp: number): string {
  return formatNumber(vp, { useGrouping: false });
}

/** « 3 VP » (« 1 VP », « 2,5 VP »), ou `null` si rien n'est saisi. */
export function vpLabel(vp: number | null): string | null {
  return vp === null ? null : `${formatVp(vp)} VP`;
}

type RoundOfGame = { roundType: GameRoundType; roundNumber: number | null };

/** « finale », « ronde 2 », ou `null` pour une partie amicale. */
export function roundLabel(game: RoundOfGame): string | null {
  if (game.roundType === "final") return t("games.finalInline");
  if (game.roundNumber !== null) return t("games.roundInline", { number: game.roundNumber });
  return null;
}

/** A whole sentence per case (final, numbered round, neither): languages agree words differently. */
export function byRound(
  game: RoundOfGame,
  keys: { final: MessageKey; round: MessageKey; other: MessageKey },
  params: MessageParams = {},
): string {
  if (game.roundType === "final") return t(keys.final, params);
  if (game.roundNumber !== null) return t(keys.round, { ...params, number: game.roundNumber });
  return t(keys.other, params);
}

/** First letter in upper case, for a date that opens a line. */
function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(intlTag()) + text.slice(1);
}

/** « samedi 24 octobre », with the casing of the language. */
export function weekdayDate(date: Date): string {
  return formatDate(date, { weekday: "long", day: "numeric", month: "long" });
}

/** « 24/10 ». */
export function numericDayMonth(date: Date): string {
  return formatDate(date, { day: "2-digit", month: "2-digit" });
}

function validDate(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Jour local `AAAA-MM-JJ`, clé de regroupement de la liste. */
export function dayKey(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « Samedi 24 octobre ». */
export function dayHeading(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  return capitalize(weekdayDate(date));
}

/** « 16:35 ». */
export function timeOfDay(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** « 24/10 16:35 », la date de la première colonne du tableau bureau. */
export function shortDateTime(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  return `${numericDayMonth(date)} ${timeOfDay(iso)}`;
}

/** « Samedi 24/10/2026, 16:35 » : la date complète du détail. */
export function fullDateTime(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  return t("games.fullDateTime", {
    weekday: capitalize(formatDate(date, { weekday: "long" })),
    date: formatDate(date, { day: "2-digit", month: "2-digit", year: "numeric" }),
    time: timeOfDay(iso),
  });
}

/** « Samedi 24 octobre 2026 à 16:35 » : la date de la page d'une partie. */
export function longDateTime(iso: string): string {
  const date = validDate(iso);
  if (!date) return iso;
  const day = formatDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return t("games.longDateTime", { date: capitalize(day), time: timeOfDay(iso) });
}

/** Valeur d'un `<input type="datetime-local">` (heure locale, à la minute) pour un instant. */
export function toLocalInput(value: string | Date): string {
  const date = typeof value === "string" ? validDate(value) : value;
  if (!date) return "";
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Instant ISO (UTC, « …Z ») d'une valeur `datetime-local`, `null` si elle est vide ou illisible. */
export function fromLocalInput(value: string): string | null {
  if (value.trim() === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** « Aujourd'hui, 21:42 » ou « 24/10, 21:42 », pour le champ « Quand ». */
export function whenLabel(localValue: string, now: Date = new Date()): string {
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) return t("games.dateToEnter");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (dayKey(date.toISOString()) === dayKey(now.toISOString())) return t("games.todayAt", { time });
  return t("games.dateAt", { date: numericDayMonth(date), time });
}

/** Ma ligne d'une partie en un mot : « 3 VP », « 3 VP · GW ». */
export function resultText(game: Pick<LocalGame, "me">): string {
  const vp = vpLabel(game.me.victoryPoints);
  if (vp === null) return game.me.gameWin ? "GW" : "—";
  return game.me.gameWin ? `${vp} · GW` : vp;
}

/** « 24 oct. 2026 » pour une date locale `AAAA-MM-JJ` (tournois). */
export function formatLocalDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return formatDate(date, { day: "numeric", month: "short", year: "numeric" });
}
