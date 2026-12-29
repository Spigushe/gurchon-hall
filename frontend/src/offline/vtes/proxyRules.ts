import type { EventTier } from "./types";

/**
 * Règle D20 du Lot 14b : un deck qui joue un proxy ne se joue pas en championnat
 * national, en Grand Prix ni en championnat continental (VEKN 4.5). Jumelle
 * TypeScript des fonctions pures de `backend/app/services/vtes_rules.py`
 * (`PROXY_FORBIDDEN_TIERS`, `BorrowedCopies`, `DeckProxyLine`,
 * `borrowed_outstanding`, `borrowed_throughout`, `tournament_proxy_count`,
 * `proxy_deck_issues`), vérifiée sur la même table de cas
 * (`backend/tests/fixtures/proxy_deck_cases.json`) : une évolution de la règle
 * touche les deux implémentations et la table. Le message est identique à celui
 * du serveur.
 *
 * Une carte empruntée qui tient la place d'un proxy compte comme réelle si elle
 * est dans le deck du premier au dernier jour du tournoi : empruntée au plus
 * tard le premier jour, pas rendue au plus tard le dernier. Le client **refuse**
 * ici avant de ranger l'écriture ; le serveur reste seul juge au rejeu (verdict
 * `conflict`).
 *
 * Les dates sont des jours de calendrier `AAAA-MM-JJ`, comparés comme du texte.
 */

/** Niveaux sans proxy (VEKN 4.5, D20) : une règle à part de celles du multi-deck et de D12. */
export const PROXY_FORBIDDEN_TIERS: ReadonlySet<EventTier> = new Set<EventTier>([
  "national_championship",
  "grand_prix",
  "continental_championship",
]);

/** Une ligne d'emprunt affectée à une ligne de deck : jour de l'emprunt, quantité, retours `[jour, exemplaires]`. */
export interface BorrowedCopies {
  lentOn: string;
  quantity: number;
  returns: ReadonlyArray<readonly [string, number]>;
}

/**
 * Une ligne de deck : ses proxies **d'aujourd'hui** (déjà diminués des exemplaires
 * empruntés qu'elle tient encore) et les lignes d'emprunt qui la servent ou l'ont servie.
 */
export interface DeckProxyLine {
  proxyQuantity: number;
  borrowed?: readonly BorrowedCopies[];
}

/** Exemplaires encore dans le deck : la quantité moins tous les retours, quelle que soit leur date ; jamais sous zéro. */
export function borrowedOutstanding(copies: BorrowedCopies): number {
  return Math.max(copies.quantity - copies.returns.reduce((total, [, count]) => total + count, 0), 0);
}

/**
 * Exemplaires présents dans le deck chaque jour du tournoi, de `start` à `end`
 * inclus (`end` nul ou avant `start` : un seul jour). Zéro si l'emprunt date
 * d'après le premier jour ; sinon la quantité moins les retours faits au plus
 * tard le dernier jour.
 */
export function borrowedThroughout(copies: BorrowedCopies, start: string, end: string | null): number {
  const last = end === null || end < start ? start : end;
  if (copies.lentOn > start) return 0;
  const returned = copies.returns.reduce((total, [day, count]) => (day <= last ? total + count : total), 0);
  return Math.max(copies.quantity - returned, 0);
}

/**
 * Proxies que le deck joue pendant tout le tournoi. Par ligne : ses proxies
 * d'aujourd'hui, plus les empruntés qu'elle tient encore, moins ceux qui sont dans
 * le deck du premier au dernier jour ; jamais sous zéro.
 */
export function tournamentProxyCount(lines: Iterable<DeckProxyLine>, start: string, end: string | null): number {
  let total = 0;
  for (const line of lines) {
    const borrowed = line.borrowed ?? [];
    const held = borrowed.reduce((sum, copies) => sum + borrowedOutstanding(copies), 0);
    const covered = borrowed.reduce((sum, copies) => sum + borrowedThroughout(copies, start, end), 0);
    total += Math.max(line.proxyQuantity + held - covered, 0);
  }
  return total;
}

/** D20 : un deck qui joue un proxy ne se joue pas dans un des trois championnats. `label` nomme le deck. */
export function proxyDeckIssues(
  eventTier: EventTier,
  start: string,
  end: string | null,
  lines: Iterable<DeckProxyLine>,
  label = "Ce deck",
): string[] {
  if (!PROXY_FORBIDDEN_TIERS.has(eventTier)) return [];
  const count = tournamentProxyCount(lines, start, end);
  if (count === 0) return [];
  const cards = count === 1 ? "carte proxy" : "cartes proxy";
  return [
    `${label} joue ${count} ${cards} pendant le tournoi : les proxies ne sont ` +
      "pas admis en championnat national, en Grand Prix ni en championnat " +
      "continental (VEKN 4.5). Une carte empruntée ne compte comme réelle que " +
      "si elle est dans le deck du premier au dernier jour du tournoi.",
  ];
}

/**
 * D22 : un tournoi est terminé quand son dernier jour (`endDate`, à défaut
 * `startDate`) est strictement avant `today`, le jour de l'appareil (jour UTC
 * du serveur de l'autre côté). Le dernier jour lui-même, le tournoi est contrôlé.
 * D20 ne contrôle pas un tournoi terminé : l'état actuel du deck ne dit rien de
 * ce qu'il était ce jour-là. D12 n'est pas concerné.
 */
export function tournamentIsOver(tournament: { startDate: string; endDate: string | null }, today: string): boolean {
  const last = tournament.endDate ?? tournament.startDate;
  return last < today;
}
