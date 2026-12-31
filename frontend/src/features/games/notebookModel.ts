import { foldText } from "../../offline/core";
import {
  findByKey,
  type LocalGame,
  type LocalPlayer,
  type LocalTournament,
  type LocalVenue,
} from "../../offline/vtes";
import { t } from "../../i18n/translate";

/**
 * Règles du Carnet (Lot 7, D2) : ce qui empêche de supprimer un adversaire ou un lieu, et la
 * façon de le dire. Pures, testées sans interface. Les compteurs du serveur (`gameCount`,
 * `tournamentCount`) ne suivent pas la file : on retient le plus grand entre eux et ce que
 * montrent les parties et tournois lus sur l'appareil, pour ne jamais sous-estimer l'usage.
 */

/** Nombre de tables où figure l'adversaire (ma ligne exclue). */
export function playerTableCount(player: LocalPlayer, games: readonly LocalGame[]): number {
  const local = games.filter((game) =>
    game.table?.some(
      (line) => !line.isMe && line.playerKey !== null && findByKey([player], line.playerKey) !== undefined,
    ),
  ).length;
  return Math.max(player.gameCount, local);
}

export interface VenueUsage {
  games: number;
  tournaments: number;
}

export function venueUsage(
  venue: LocalVenue,
  games: readonly LocalGame[],
  tournaments: readonly LocalTournament[],
): VenueUsage {
  const localGames = games.filter((game) => game.venueKey !== null && findByKey([venue], game.venueKey)).length;
  const localTournaments = tournaments.filter(
    (tournament) => tournament.venueKey !== null && findByKey([venue], tournament.venueKey),
  ).length;
  return {
    games: Math.max(venue.gameCount, localGames),
    tournaments: Math.max(venue.tournamentCount, localTournaments),
  };
}

/** « à 4 tables », « à 1 table », « à aucune table ». */
export function tablesLabel(count: number): string {
  return count === 0 ? t("games.tablesNone") : t("games.tablesAt", { count });
}

/** « 7 parties · 1 tournoi », « 5 parties », « aucune partie ». */
export function venueUsageLabel(usage: VenueUsage): string {
  const parts: string[] = [];
  if (usage.games > 0) parts.push(t("games.gameCount", { count: usage.games }));
  if (usage.tournaments > 0) parts.push(t("games.tournamentCount", { count: usage.tournaments }));
  return parts.length > 0 ? parts.join(" · ") : t("games.noGameUsage");
}

/**
 * Motif de refus de la suppression d'un adversaire, `null` s'il n'est à aucune table et n'a
 * aucun prêt (Lot 14b, C13 : une personne qui a un prêt, en cours ou rendu, ne se supprime
 * pas, on supprime d'abord ses prêts).
 */
export function playerDeleteRefusal(name: string, tables: number, loans = 0): string | null {
  if (tables === 0 && loans === 0) return null;
  if (loans === 0) return t("games.playerAtTables", { name, count: tables });
  if (tables === 0) return t("games.playerHasLoans", { name, count: loans });
  const key = tables > 1 ? "games.playerAtTablesWithLoans" : "games.playerAtOneTableWithLoans";
  return t(key, { name, tables, count: loans });
}

/** « 2 prêts », « 1 prêt » : à la suite de l'usage d'une personne, vide sans prêt. */
export function loansLabel(loans: number): string {
  return loans === 0 ? "" : t("games.loanCount", { count: loans });
}

/** Motif de refus de la suppression d'un lieu, `null` s'il ne sert à rien. */
export function venueDeleteRefusal(name: string, usage: VenueUsage): string | null {
  if (usage.games === 0 && usage.tournaments === 0) return null;
  if (usage.tournaments === 0) return t("games.venueUsedGames", { name, count: usage.games });
  if (usage.games === 0) return t("games.venueUsedTournaments", { name, count: usage.tournaments });
  const games = t("games.gameCount", { count: usage.games });
  return t("games.venueUsedBoth", { name, games, count: usage.tournaments });
}

/**
 * Le nom replié (casse et accents ignorés, comme `fold_text` côté serveur, P5) est-il déjà
 * porté par une autre ressource ? Le renommage refuse un doublon, y compris celui du « Moi ».
 */
export function duplicateName(
  name: string,
  others: ReadonlyArray<{ key: string; name: string }>,
  selfKey: string,
): boolean {
  const folded = foldText(name.trim());
  return others.some((other) => other.key !== selfKey && foldText(other.name.trim()) === folded);
}
