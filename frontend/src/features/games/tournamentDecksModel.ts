import type { LocalGame } from "../../offline/vtes";
import type { LegalityTagKind } from "../decks/legalityTagModel";
import { legalityReasons } from "../decks/useDeckLegality";
import type { VersionLegalityOutcome } from "./useVersionLegality";
import { roundsText } from "./freezeModel";
import { byRound, roundLabel } from "./gameFormat";
import { formatDate } from "../../i18n/format";
import { t } from "../../i18n/translate";

/** Libellés du bloc « Decks joués » d'un tournoi (Lot 8, 1b-54, d32). */

/** « ronde 2 », « rondes 2 et 3 », « rondes 1, 2 et 3, finale », « finale ». */
export function roundsPlayedLabel(games: readonly LocalGame[]): string {
  const numbers = games
    .filter((game) => game.roundType === "preliminary" && game.roundNumber !== null)
    .map((game) => game.roundNumber as number)
    .sort((a, b) => a - b);
  return roundsText(numbers, games.some((game) => game.roundType === "final"));
}

/** « figée à la ronde 2 », « figée à la finale » ; `null` si la partie n'est pas sur cet appareil. */
export function frozenAtLabel(game: LocalGame | undefined): string | null {
  if (!game) return null;
  if (roundLabel(game) === null) return null;
  return byRound(game, { final: "games.frozenAtFinal", round: "games.frozenAtRound", other: "games.frozenAtRound" });
}

/** « 24 octobre », avec l'année quand ce n'est pas celle de `now`. */
export function legalityDayLabel(value: string, now: Date = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const year = Number(match[1]);
  const date = new Date(year, Number(match[2]) - 1, Number(match[3]));
  const options: Intl.DateTimeFormatOptions =
    year === now.getFullYear() ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" };
  return formatDate(date, options);
}

export interface VersionLegalityTag {
  kind: LegalityTagKind;
  label: string;
  /** Motifs en clair, pour l'infobulle ; `null` sans verdict ou pour une version légale. */
  detail: string | null;
}

/**
 * Pastille de légalité d'une version à la date du tournoi (Lot 8, P11 ; 1b-54,
 * d32) : « Légal le 24 octobre », « Illégal le 24 octobre » (motifs dans
 * l'infobulle, v1.2.2 P1), « Légalité hors ligne » (1b-58), sinon un état
 * d'attente ou d'erreur.
 */
export function versionLegalityTag(
  on: string,
  online: boolean,
  outcome: VersionLegalityOutcome | null,
  now: Date = new Date(),
): VersionLegalityTag {
  if (!online) return { kind: "unknown", label: t("games.legalityOffline"), detail: null };
  if (outcome === null) return { kind: "unknown", label: t("games.legalityLoading"), detail: null };
  if (outcome.kind === "error") return { kind: "unknown", label: t("games.legalityUnavailable"), detail: null };
  const day = legalityDayLabel(on, now);
  if (outcome.legality.is_legal) return { kind: "legal", label: t("games.legalOn", { date: day }), detail: null };
  return {
    kind: "illegal",
    label: t("games.illegalOn", { date: day }),
    detail: legalityReasons(outcome.legality).join(" ") || null,
  };
}
