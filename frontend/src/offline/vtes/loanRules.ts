import type { EventTier } from "./types";

/**
 * Règle D12 du Lot 14b : un deck dont une carte est prêtée ne se joue pas en
 * championnat national, en Grand Prix ni en championnat continental tant que le
 * prêt court. Jumelle TypeScript des fonctions pures de
 * `backend/app/services/vtes_rules.py` (`LENT_DECK_FORBIDDEN_TIERS`, `LoanSpan`,
 * `loan_line_closed_on`, `loan_runs_during`, `LentCopies`, `lent_copies_during`,
 * `tournament_lent_count`, `lent_deck_issues`), vérifiée sur la
 * même table de cas (`backend/tests/fixtures/lent_deck_cases.json`) : une
 * évolution de la règle touche les deux implémentations et la table.
 *
 * Le client **refuse** ici, avant de ranger l'écriture, comme il refuse déjà ce
 * que le serveur refuserait de façon certaine ; le serveur reste seul juge au
 * rejeu (verdict `conflict`).
 *
 * Les dates sont des jours de calendrier `AAAA-MM-JJ`, comparés comme du texte
 * (le format se trie dans l'ordre chronologique), sans heure ni fuseau.
 */

/**
 * Niveaux où un deck ne se joue pas pendant qu'une de ses cartes est prêtée
 * (D12). Les mêmes que ceux du multi-deck, mais une règle à part : l'une peut
 * changer sans l'autre.
 */
export const LENT_DECK_FORBIDDEN_TIERS: ReadonlySet<EventTier> = new Set<EventTier>([
  "national_championship",
  "grand_prix",
  "continental_championship",
]);

/**
 * La durée d'une ligne de prêt depuis un deck : du jour du prêt, inclus, au jour
 * du retour qui l'a soldée, exclu ; `closedOn` nul tant qu'elle court.
 */
export interface LoanSpan {
  lentOn: string;
  closedOn: string | null;
}

/**
 * Le jour où une ligne de `quantity` exemplaires a été entièrement rendue, ou
 * `null` si elle court encore. `returns` donne chaque retour, [jour, exemplaires],
 * dans n'importe quel ordre : la ligne est soldée au premier jour où la somme des
 * retours atteint sa quantité. Un retour partiel ne la solde pas.
 */
export function loanLineClosedOn(
  quantity: number,
  returns: Iterable<readonly [string, number]>,
): string | null {
  if (quantity < 1) throw new Error(`Ligne de prêt sans exemplaire : ${quantity}.`);
  let remaining = quantity;
  const ordered = [...returns].sort(([dayA, countA], [dayB, countB]) =>
    dayA < dayB ? -1 : dayA > dayB ? 1 : countA - countB,
  );
  for (const [returnedOn, count] of ordered) {
    remaining -= count;
    if (remaining <= 0) return returnedOn;
  }
  return null;
}

/**
 * Vrai si la ligne court au moins un jour du tournoi, de `start` à `end` inclus
 * (`end` nul : le tournoi tient en un jour ; une fin avant le début se lit comme
 * un seul jour).
 */
export function loanRunsDuring(span: LoanSpan, start: string, end: string | null): boolean {
  const last = end === null || end < start ? start : end;
  const first = span.lentOn > start ? span.lentOn : start;
  if (first > last) return false;
  return span.closedOn === null || span.closedOn > first;
}

/** Une ligne de prêt depuis un deck (D12) : jour du prêt, exemplaires, retours `[jour, exemplaires]`. */
export interface LentCopies {
  lentOn: string;
  quantity: number;
  returns: ReadonlyArray<readonly [string, number]>;
}

/**
 * Exemplaires de la ligne dehors au moins un jour du tournoi, de `start` à `end`
 * inclus (`end` nul ou avant `start` : un seul jour). Une carte ne revient jamais
 * d'elle-même sur une ligne : c'est le nombre dehors au premier jour commun à la
 * ligne et au tournoi. Zéro si la ligne est prêtée après le dernier jour ; sinon
 * la quantité moins les retours faits au plus tard ce premier jour, jamais sous
 * zéro (C47).
 */
export function lentCopiesDuring(copies: LentCopies, start: string, end: string | null): number {
  const last = end === null || end < start ? start : end;
  const first = copies.lentOn > start ? copies.lentOn : start;
  if (first > last) return 0;
  const returned = copies.returns.reduce((total, [day, count]) => (day <= first ? total + count : total), 0);
  return Math.max(copies.quantity - returned, 0);
}

/**
 * Cartes prêtées depuis le deck pendant le tournoi : la somme de ses lignes. Un
 * exemplaire rendu puis reprêté pendant un même tournoi, sur deux lignes, compte
 * deux fois (C47).
 */
export function tournamentLentCount(lines: Iterable<LentCopies>, start: string, end: string | null): number {
  let total = 0;
  for (const line of lines) total += lentCopiesDuring(line, start, end);
  return total;
}

/**
 * D12 : un deck dont une carte prêtée court pendant le tournoi ne s'y joue pas,
 * à trois niveaux de championnat. `lines` : les lignes de prêt **depuis ce
 * deck**, rendues ou non (une ligne prêtée depuis un rangement n'en fait pas
 * partie). `label` nomme le deck dans le message, identique à celui du serveur.
 */
export function lentDeckIssues(
  eventTier: EventTier,
  start: string,
  end: string | null,
  lines: Iterable<LentCopies>,
  label = "Ce deck",
): string[] {
  if (!LENT_DECK_FORBIDDEN_TIERS.has(eventTier)) return [];
  const count = tournamentLentCount(lines, start, end);
  if (count === 0) return [];
  const [cards, held, standIn] =
    count === 1
      ? ["carte prêtée", "qu'elle est prêtée", "un proxy à sa place, il"]
      : ["cartes prêtées", "qu'elles sont prêtées", "des proxies à leur place, il"];
  return [
    `${label} a ${count} ${cards} pendant le tournoi : il ne se joue pas en ` +
      "championnat national, en Grand Prix ni en championnat continental tant " +
      `${held} (avec ${standIn} ne serait pas admis).`,
  ];
}

/** La date du jour de l'appareil, en jour de calendrier local `AAAA-MM-JJ` (D6, D9). */
export function todayLocal(now: Date = new Date()): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * D9 : un prêt est en retard quand sa date de retour prévue (facultative) est
 * strictement passée à la date locale `today` et qu'il reste des exemplaires à
 * rendre. Le serveur ne rend aucun champ qui dépende du jour : le retard se
 * calcule ici, à la date de l'appareil.
 */
export function isLoanOverdue(
  loan: { dueOn: string | null; outstanding: number },
  today: string,
): boolean {
  return loan.dueOn !== null && loan.outstanding > 0 && loan.dueOn < today;
}
