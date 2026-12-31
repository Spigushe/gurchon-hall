/**
 * Ce que l'accueil dit à l'utilisateur, en fonctions pures (refonte de
 * l'accueil, branche `feat/accueil-guide`). Tout est calculé depuis le miroir
 * local : aucune de ces fonctions ne suppose un appel serveur, l'accueil
 * mobile n'en fait aucun (voir `HomePage.tsx`).
 */
import type { DeckKey, DeckLegalityResult, LocalDeck, LocalGame } from "../../offline/vtes";
import { isoInstant } from "../../offline/vtes";
import { formatTime } from "../../labels";
import { formatDate, formatNumber, t } from "../../i18n";

/** « Bonjour » jusqu'à 18 h, « Bonsoir » ensuite (heure locale de l'appareil). */
export function greetingFor(now: Date): string {
  return now.getHours() >= 18 ? t("home.greetingEvening") : t("home.greetingDay");
}

/** The greeting as a whole sentence, with the account name when it is known. */
export function greetingLine(now: Date, name: string | null): string {
  if (!name) return greetingFor(now);
  return t(now.getHours() >= 18 ? "home.greetingEveningNamed" : "home.greetingDayNamed", { name });
}

export interface OnboardingStep {
  id: "stock" | "deck" | "game" | "loan";
  done: boolean;
}

/**
 * Les trois étapes de mise en route, dans l'ordre de l'écran : remplir la
 * collection, créer un deck, noter une partie. Elles sont concurrentes : chacune
 * se coche seule, sur les comptes du miroir local. `null` tant qu'un compte n'est
 * pas lu (`undefined`), ou dès que les trois sont faites : l'accueil redevient
 * alors un tableau de bord.
 */
export function onboardingSteps(counts: {
  stock: number | undefined;
  decks: number | undefined;
  games: number | undefined;
  /** Prêts et emprunts, en cours ou rendus (Lot 15, D10). */
  loans: number | undefined;
}): OnboardingStep[] | null {
  if (counts.stock === undefined || counts.decks === undefined || counts.games === undefined) return null;
  if (counts.loans === undefined) return null;
  const steps: OnboardingStep[] = [
    { id: "stock", done: counts.stock > 0 },
    { id: "deck", done: counts.decks > 0 },
    { id: "game", done: counts.games > 0 },
    { id: "loan", done: counts.loans > 0 },
  ];
  return steps.every((step) => step.done) ? null : steps;
}

/**
 * Le nombre de cartes de la collection : le total des exemplaires possédés, tous
 * rangements réunis, et non le nombre de lignes (carte × langue × extension). Trois
 * exemplaires d'une même carte comptent pour trois.
 */
export function collectionTotal(lines: readonly { owned: number }[]): number {
  return lines.reduce((total, line) => total + line.owned, 0);
}

/** Fenêtre du compteur « GW » de l'accueil, en mois (D9) : les parties plus anciennes n'y comptent pas. */
export const WIN_RECORD_MONTHS = 3;

/** Le jour d'il y a `months` mois, à la même heure ; le 31 d'un mois qui n'a que 30 jours retombe sur son dernier jour. */
export function monthsBefore(now: Date, months: number): Date {
  const since = new Date(now);
  since.setDate(1);
  since.setMonth(since.getMonth() - months);
  const lastDay = new Date(since.getFullYear(), since.getMonth() + 1, 0).getDate();
  since.setDate(Math.min(now.getDate(), lastDay));
  return since;
}

/**
 * Parties notées et Game Wins des `WIN_RECORD_MONTHS` derniers mois, en nombres écrits
 * (jamais de pourcentage, Lot 8). Une partie sans date lisible n'est pas comptée.
 */
export function winRecord(
  games: readonly Pick<LocalGame, "me" | "playedAt">[],
  now: Date = new Date(),
  months: number = WIN_RECORD_MONTHS,
): { wins: number; total: number } {
  const since = monthsBefore(now, months).getTime();
  const inWindow = games.filter((game) => isoInstant(game.playedAt) >= since);
  return { wins: inWindow.filter((game) => game.me.gameWin === true).length, total: inWindow.length };
}

/** Les `count` parties les plus récentes, la plus récente d'abord. */
export function recentGames<T extends Pick<LocalGame, "playedAt">>(games: readonly T[], count = 3): T[] {
  return [...games].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, count);
}

/** « 2 VP · 1 GW », « 1,5 VP », « — » si rien n'est saisi. */
export function gameResult(game: Pick<LocalGame, "me">): string {
  const parts: string[] = [];
  if (game.me.victoryPoints !== null) parts.push(`${formatNumber(game.me.victoryPoints)} VP`);
  if (game.me.gameWin) parts.push("1 GW");
  return parts.length > 0 ? parts.join(" · ") : "—";
}

/**
 * La phrase sous le titre : ce qui attend l'utilisateur, la prochaine ronde
 * d'abord, puis les decks en préparation. `null` quand rien n'attend.
 */
export function summaryLine(input: { nextRound: string | null; draftCount: number }): string | null {
  const clauses: string[] = [];
  if (input.nextRound) clauses.push(t("home.summaryNextRound", { round: input.nextRound }));
  if (input.draftCount > 0) clauses.push(t("home.summaryDrafts", { count: input.draftCount }));
  if (clauses.length === 0) return null;
  const [first, second] = clauses;
  const sentence = second === undefined ? t("home.summaryOne", { clause: first }) : t("home.summaryTwo", { first, second });
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;
}

export interface RoundStep {
  label: string;
  state: "done" | "current" | "todo";
}

/**
 * Les pastilles d'avancement d'un tournoi : chaque ronde prévue ou jouée, puis
 * la finale quand le nombre de rondes est connu ou la finale jouée. La
 * première ronde non jouée est la ronde courante ; la finale le devient une
 * fois toutes les rondes prévues jouées.
 */
export function roundTrack(input: {
  played: readonly number[];
  roundCount: number | null;
  finalPlayed: boolean;
}): RoundStep[] {
  const highest = Math.max(0, ...input.played);
  // Même borne que `nextRoundOf` : au-delà des rondes prévues vient la finale,
  // pas une ronde de plus ; sans nombre prévu, la prochaine ronde tant que la
  // finale n'est pas jouée.
  const last =
    input.roundCount !== null
      ? Math.max(input.roundCount, highest)
      : input.finalPlayed
        ? highest
        : highest + 1;
  const steps: RoundStep[] = [];
  let currentTaken = input.finalPlayed;
  for (let number = 1; number <= last; number += 1) {
    const done = input.played.includes(number);
    const state = done ? "done" : currentTaken ? "todo" : "current";
    if (state === "current") currentTaken = true;
    steps.push({ label: t("home.roundStep", { number }), state });
  }
  if (input.roundCount !== null || input.finalPlayed) {
    steps.push({ label: t("home.finalStep"), state: input.finalPlayed ? "done" : currentTaken ? "todo" : "current" });
  }
  return steps;
}

/** État d'une étape de mise en route : faite ou à faire. Les étapes sont concurrentes (D7), aucune n'attend l'autre. */
export type OnboardingState = "done" | "todo";

export function onboardingState(step: OnboardingStep): OnboardingState {
  return step.done ? "done" : "todo";
}

/** Le mot de l'état, lu dans le tableau du bureau. */
export const ONBOARDING_STATE_LABELS: Record<OnboardingState, string> = {
  done: t("home.onboardingDone"),
  todo: t("home.onboardingTodo"),
};

/** Verdicts de la jumelle de légalité, par deck (`useDeckLegalities`). */
export type LegalityMap = ReadonlyMap<DeckKey, DeckLegalityResult>;

/** Le verdict d'un deck, `null` quand il manque ou qu'il est indisponible : aucun badge trompeur. */
export function legalityVerdict(legalities: LegalityMap | undefined, key: DeckKey) {
  const result = legalities?.get(key);
  return result?.available ? result : null;
}

export interface SyncTodo {
  title: string;
  /** Avec des refus : où les corriger. */
  hint: string | null;
  /** Le bouton « Synchroniser maintenant » est proposé. */
  canFlush: boolean;
}

/**
 * La ligne de synchronisation de l'accueil : rien tant que tout va bien, sinon
 * les refus, l'attente hors ligne ou le dernier échec (comportement de l'ancienne
 * alerte de l'accueil).
 */
export function syncTodo(status: {
  online: boolean;
  pending: number;
  rejected: number;
  lastError: string | null;
  nextRetryAt: string | null;
}): SyncTodo | null {
  const show = status.rejected > 0 || (!status.online && status.pending > 0) || Boolean(status.lastError);
  if (!show) return null;
  const count = status.pending;
  const title =
    status.rejected > 0
      ? t("common.rejectedOperations", { count: status.rejected })
      : !status.online && count > 0
        ? t("home.syncOfflinePending", { count })
        : status.nextRetryAt
          ? t("home.syncRetry", { count, time: formatTime(status.nextRetryAt) })
          : t("home.syncUnreachable", { count });
  return {
    title,
    hint: status.rejected > 0 ? t("home.syncRefusedHint") : null,
    canFlush: status.online && status.pending > 0,
  };
}

/** La date de la dernière partie de chaque deck (ISO), lue dans les parties du miroir local. */
export function lastPlayedByDeck(games: readonly Pick<LocalGame, "me" | "playedAt">[]): Map<DeckKey, string> {
  const last = new Map<DeckKey, string>();
  for (const game of games) {
    const key = game.me.deckKey;
    if (key === null) continue;
    const seen = last.get(key);
    if (seen === undefined || game.playedAt > seen) last.set(key, game.playedAt);
  }
  return last;
}

const dayNumber = (date: Date): number => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

/**
 * « Joué aujourd'hui », « Joué hier », « Il y a 3 jours » (jusqu'à six jours),
 * puis « Le 28 novembre » (avec l'année si ce n'est pas l'année en cours). Jours
 * calendaires de l'appareil. Une date future vaut aujourd'hui. `verb` dit ce qui
 * s'est passé : « played » pour une partie, « modified » pour un deck (D9).
 */
export function dayLabel(iso: string, now: Date, verb: "played" | "modified"): string {
  const date = new Date(isoInstant(iso));
  const days = dayNumber(now) - dayNumber(date);
  if (days <= 0) return t(verb === "played" ? "home.playedToday" : "home.modifiedToday");
  if (days === 1) return t(verb === "played" ? "home.playedYesterday" : "home.modifiedYesterday");
  if (days < 7) return t("home.daysAgo", { count: days });
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return t("home.onDate", { date: formatDate(date, { day: "numeric", month: "long", year }) });
}

export const playedLabel = (playedAt: string, now: Date): string => dayLabel(playedAt, now, "played");

/** Nombre de decks de chaque liste de « Reprendre » (D9). */
export const RECENT_DECK_LIMIT = 5;

export interface RecentDeck {
  deck: LocalDeck;
  /** Instant ISO de la dernière modification, ou de la dernière partie, selon la liste. */
  at: string;
}

/** Les decks les plus récemment modifiés, du plus récent au plus ancien ; un deck sans date de modification n'y figure pas. */
export function recentlyModified(decks: readonly LocalDeck[], limit = RECENT_DECK_LIMIT): RecentDeck[] {
  return decks
    .flatMap((deck) => (deck.modifiedAt === null ? [] : [{ deck, at: deck.modifiedAt }]))
    .sort((a, b) => isoInstant(b.at) - isoInstant(a.at) || a.deck.name.localeCompare(b.deck.name))
    .slice(0, limit);
}

/** Les decks joués le plus récemment, du plus récent au plus ancien ; un deck jamais joué n'y figure pas. */
export function recentlyPlayed(
  decks: readonly LocalDeck[],
  lastPlayed: ReadonlyMap<DeckKey, string>,
  limit = RECENT_DECK_LIMIT,
): RecentDeck[] {
  return decks
    .flatMap((deck) => {
      const at = lastPlayed.get(deck.key);
      return at === undefined ? [] : [{ deck, at }];
    })
    .sort((a, b) => isoInstant(b.at) - isoInstant(a.at) || a.deck.name.localeCompare(b.deck.name))
    .slice(0, limit);
}
