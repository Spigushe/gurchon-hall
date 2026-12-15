/**
 * Ce que l'accueil dit à l'utilisateur, en fonctions pures (refonte de
 * l'accueil, branche `feat/accueil-guide`). Tout est calculé depuis le miroir
 * local : aucune de ces fonctions ne suppose un appel serveur, l'accueil
 * mobile n'en fait aucun (voir `HomePage.tsx`).
 */
import type { LocalDeck, LocalGame } from "../../offline/vtes";
import { plural } from "../../labels";

/** « Bonjour » jusqu'à 18 h, « Bonsoir » ensuite (heure locale de l'appareil). */
export function greetingFor(now: Date): string {
  return now.getHours() >= 18 ? "Bonsoir" : "Bonjour";
}

export interface OnboardingStep {
  id: "stock" | "deck" | "game";
  done: boolean;
}

/**
 * Les trois étapes de mise en route, dans l'ordre de l'écran : remplir la
 * collection, créer un deck, noter une partie. `null` tant qu'un compte n'est
 * pas lu (`undefined`), ou dès que les trois sont faites : l'accueil redevient
 * alors un tableau de bord.
 */
export function onboardingSteps(counts: {
  stock: number | undefined;
  decks: number | undefined;
  games: number | undefined;
}): OnboardingStep[] | null {
  if (counts.stock === undefined || counts.decks === undefined || counts.games === undefined) return null;
  const steps: OnboardingStep[] = [
    { id: "stock", done: counts.stock > 0 },
    { id: "deck", done: counts.decks > 0 },
    { id: "game", done: counts.games > 0 },
  ];
  return steps.every((step) => step.done) ? null : steps;
}

/** La première étape non faite : celle que l'écran met en avant. */
export function currentStep(steps: readonly OnboardingStep[]): OnboardingStep["id"] | null {
  return steps.find((step) => !step.done)?.id ?? null;
}

/**
 * « Haqim's Law et Molly », « A, B et 2 autres » : les noms des decks en
 * préparation, pour dire lesquels attendent encore des cartes.
 */
export function draftNames(drafts: readonly Pick<LocalDeck, "name">[], shown = 2): string {
  const names = drafts.map((deck) => deck.name);
  if (names.length <= shown) {
    return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`;
  }
  return `${names.slice(0, shown).join(", ")} et ${plural(names.length - shown, "autre")}`;
}

/** Parties notées et Game Wins, en nombres écrits (jamais de pourcentage, Lot 8). */
export function winRecord(games: readonly Pick<LocalGame, "me">[]): { wins: number; total: number } {
  return { wins: games.filter((game) => game.me.gameWin === true).length, total: games.length };
}

/** Les `count` parties les plus récentes, la plus récente d'abord. */
export function recentGames<T extends Pick<LocalGame, "playedAt">>(games: readonly T[], count = 3): T[] {
  return [...games].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, count);
}

/** « 2 VP · 1 GW », « 1,5 VP », « — » si rien n'est saisi. */
export function gameResult(game: Pick<LocalGame, "me">): string {
  const parts: string[] = [];
  if (game.me.victoryPoints !== null) parts.push(`${game.me.victoryPoints.toLocaleString("fr-FR")} VP`);
  if (game.me.gameWin) parts.push("1 GW");
  return parts.length > 0 ? parts.join(" · ") : "—";
}

/**
 * La phrase sous le titre : ce qui attend l'utilisateur, la prochaine ronde
 * d'abord, puis les decks en préparation. `null` quand rien n'attend.
 */
export function summaryLine(input: { nextRound: string | null; draftCount: number }): string | null {
  const parts: string[] = [];
  if (input.nextRound) parts.push(`${input.nextRound} du tournoi est à saisir`);
  if (input.draftCount > 0) {
    parts.push(
      input.draftCount === 1
        ? "un deck attend encore des cartes"
        : `${plural(input.draftCount, "deck")} attendent encore des cartes`,
    );
  }
  if (parts.length === 0) return null;
  const sentence = parts.join(", et ");
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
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
    steps.push({ label: `Ronde ${number}`, state });
  }
  if (input.roundCount !== null || input.finalPlayed) {
    steps.push({ label: "Finale", state: input.finalPlayed ? "done" : currentTaken ? "todo" : "current" });
  }
  return steps;
}
