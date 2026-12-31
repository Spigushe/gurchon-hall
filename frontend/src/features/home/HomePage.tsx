import { useCallback, useMemo, useState } from "react";
import {
  ArrowUpRightIcon,
  ArrowsClockwiseIcon,
  CardsIcon,
  CheckIcon,
  DatabaseIcon,
  PlusIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { PasteVdbLinkButton } from "../decks/vdb/PasteVdbLinkButton";
import { Link } from "../../app/Link";
import { DarkPackNotice } from "../../components/DarkPackNotice";
import { LoadingState } from "../../components/Loading";
import { useGuardedAction } from "../../components/useGuardedAction";
import { Kbd } from "../../components/Kbd";
import { useIsDesktop } from "../../components/useIsDesktop";
import { isInteractiveTarget, useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import { formatDate, t } from "../../i18n";
import { useFlush, useLiveQuery, useSyncStatus } from "../../offline/react";
import {
  DISCOVER_TUTORIAL_KEY,
  ONBOARDING_HIDDEN_KEY,
  readLocalAccount,
  useShouldProposeDiscovery,
  useTutorialProgress,
  useLocalDecks,
  useLocalGames,
  useLocalLoans,
  useLocalStockLines,
  useDeckLegalities,
  useLocalTournaments,
  useVtesOffline,
  type DeckLegalityVerdict,
  type LocalDeck,
  type LocalGame,
  type LocalTournament,
} from "../../offline/vtes";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { LentDeckNote } from "../loans/LentMark";
import { HomeLoansButton } from "../loans/HomeLoansButton";
import { OverdueLoansAlert } from "../loans/OverdueLoansAlert";
import { useTour } from "../tour/TourContext";
import { GameForm } from "../games/GameForm";
import { lastRoundLine, nextRoundOf, roundsOf, tournamentInProgress } from "../games/tournamentModel";
import {
  collectionTotal,
  dayLabel,
  gameResult,
  greetingLine,
  lastPlayedByDeck,
  legalityVerdict,
  onboardingSteps,
  onboardingState,
  ONBOARDING_STATE_LABELS,
  recentlyModified,
  recentlyPlayed,
  recentGames,
  roundTrack,
  summaryLine,
  syncTodo,
  winRecord,
  type RecentDeck,
  type LegalityMap,
  type OnboardingStep,
  type SyncTodo,
} from "./homeModel";

const TODAY = formatDate(new Date(), {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/**
 * Classe et libellé du badge « Légal » / « Illégal » tiré de la jumelle locale de la règle (Lot 15,
 * D4), le même aux deux largeurs. Sans verdict (carte absente du catalogue
 * local, lecture en cours) : aucun badge, jamais un « Légal » par défaut.
 */
function legalityBadge(verdict: DeckLegalityVerdict) {
  return {
    className: `legality-tag legality-tag--${verdict.isLegal ? "legal" : "illegal"}`,
    label: verdict.isLegal ? t("home.legal") : t("home.illegal"),
  };
}

interface RecentRowProps {
  deck: LocalDeck;
  /** Quand : « Modifié hier », « Joué aujourd'hui », « Le 28 novembre ». */
  when: string;
  /** Verdict de la jumelle locale, `null` s'il est indisponible. */
  verdict: DeckLegalityVerdict | null;
}

/** Une ligne de « Reprendre » : le nom, quand, et le badge Légal / Illégal. Même ligne aux deux largeurs. */
function RecentDeckRow({ deck, when, verdict }: RecentRowProps) {
  return (
    <li className="row" data-testid="home-recent-row">
      <Link to={{ name: "deck", key: deck.key }} className="row__link">
        <span>
          <span className="row__name">{deck.name}</span>
          <span className="row__meta" data-testid="home-recent-when">
            {when}
          </span>
          <LentDeckNote deck={deck} />
        </span>
        <span className="home-deck-side">
          {verdict !== null && (
            <span
              className={legalityBadge(verdict).className}
              data-legal={verdict.isLegal}
              data-testid="home-recent-legality"
            >
              {legalityBadge(verdict).label}
            </span>
          )}
          <ArrowUpRightIcon size={18} className="row__arrow" />
        </span>
      </Link>
    </li>
  );
}

interface RecentListProps {
  title: string;
  testId: string;
  verb: "played" | "modified";
  items: RecentDeck[];
  legalities: LegalityMap | undefined;
  now: Date;
}

function RecentList({ title, testId, verb, items, legalities, now }: RecentListProps) {
  return (
    <section className="home-recent__list" aria-label={title} data-testid={testId}>
      <h3 className="kicker">{title}</h3>
      <ul className="list">
        {items.map(({ deck, at }) => (
          <RecentDeckRow key={deck.key} deck={deck} when={dayLabel(at, now, verb)} verdict={legalityVerdict(legalities, deck.key)} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Decks récents (D9) : les cinq decks modifiés le plus récemment et les cinq joués le plus
 * récemment, côte à côte au bureau et l'un sous l'autre au téléphone. Une liste vide
 * n'apparaît pas, et le bloc entier disparaît quand les deux le sont : sur un compte neuf,
 * l'onboarding occupe la place. Tout vient du miroir local, sans appel serveur.
 */
function RecentDecks({
  decks,
  games,
  legalities,
}: {
  decks: readonly LocalDeck[];
  games: readonly LocalGame[];
  legalities: LegalityMap | undefined;
}) {
  const now = new Date();
  const modified = recentlyModified(decks);
  const played = useMemo(
    () => recentlyPlayed(decks, lastPlayedByDeck(games)),
    [decks, games],
  );
  if (modified.length === 0 && played.length === 0) return null;
  return (
    <section className="home-recent" aria-label={t("home.recentDecks")} data-testid="home-recent">
      <div className="home-recent__grid">
        {modified.length > 0 && (
          <RecentList title={t("home.recentlyModified")} testId="home-recent-modified" verb="modified" items={modified} legalities={legalities} now={now} />
        )}
        {played.length > 0 && (
          <RecentList title={t("home.recentlyPlayed")} testId="home-recent-played" verb="played" items={played} legalities={legalities} now={now} />
        )}
      </div>
    </section>
  );
}

/**
 * Carte « Tournoi en cours » (P8, écran 22, d15) : un tournoi commencé depuis moins de deux
 * jours, sans classement final saisi. Son nom, ma dernière ronde, et le bouton « Saisir la
 * ronde N » (ou « Saisir la finale » quand les rondes prévues sont jouées) qui ouvre la
 * saisie pré-remplie. Au bureau, `↵` hors d'un contrôle interactif fait de même. Rien n'est
 * lu en ligne : tout vient du miroir local.
 */
function CurrentTournament({ tournament }: { tournament: LocalTournament }) {
  const isDesktop = useIsDesktop();
  const games = useLocalGames({ tournamentKey: tournament.key });
  const decks = useLocalDecks({ state: "all" });
  const [entering, setEntering] = useState(false);

  const rounds = roundsOf(games ?? [], [tournament], tournament);
  const next = nextRoundOf(tournament, rounds);
  const last = lastRoundLine(rounds, (game) =>
    game.me.deckKey === null ? null : (decks?.find((deck) => deck.key === game.me.deckKey)?.name ?? null),
  );
  const label =
    next === null ? null : next.kind === "final" ? t("home.enterFinal") : t("home.enterRound", { number: next.number });
  const track = roundTrack({
    played: rounds.preliminaries.flatMap((game) => (game.roundNumber === null ? [] : [game.roundNumber])),
    roundCount: tournament.roundCount,
    finalPlayed: rounds.final !== null,
  });

  useKeyboardShortcuts(
    [{ keys: ["enter"], ignoreTarget: isInteractiveTarget, onTrigger: () => setEntering(true), legend: t("home.newGame") }],
    { enabled: isDesktop && next !== null && games !== undefined && !entering },
  );

  return (
    <section className="current-tournament" data-testid="home-tournament">
      <p className="kicker current-tournament__kicker">{t("home.currentTournament")}</p>
      <h3 className="current-tournament__name" data-testid="home-tournament-name">
        <Link to={{ name: "tournament", key: tournament.key }} className="current-tournament__link">
          {tournament.name}
        </Link>
      </h3>
      {games !== undefined && (
        <p className="current-tournament__last" data-testid="home-tournament-last">
          {last}
        </p>
      )}
      {games !== undefined && (
        <ol className="round-track" aria-label={t("home.tournamentProgress")} data-testid="home-tournament-track">
          {track.map((step) => (
            <li key={step.label} className="round-track__step" data-state={step.state}>
              {step.state === "done" && <CheckIcon size={14} aria-hidden="true" />}
              {step.label}
            </li>
          ))}
        </ol>
      )}
      {label !== null ? (
        <button
          type="button"
          className="btn btn-primary btn--pill current-tournament__cta"
          disabled={games === undefined}
          onClick={() => setEntering(true)}
          data-testid="home-tournament-enter"
        >
          {label}
          {isDesktop && <Kbd>↵</Kbd>}
        </button>
      ) : (
        <Link
          to={{ name: "tournament", key: tournament.key }}
          className="btn btn-primary btn--pill current-tournament__cta"
          data-testid="home-tournament-ranking"
        >
          {t("home.enterRanking")}
        </Link>
      )}
      {entering && next !== null && (
        <GameForm
          initial={{ tournamentKey: tournament.key, roundType: next.kind === "final" ? "final" : "preliminary" }}
          onClose={() => setEntering(false)}
        />
      )}
    </section>
  );
}


const ONBOARDING_COPY: Record<
  OnboardingStep["id"],
  { title: string; text: string; action: string; route: Parameters<typeof Link>[0]["to"] }
> = {
  stock: {
    title: t("home.stepStockTitle"),
    text: t("home.stepStockText"),
    action: t("home.stepStockAction"),
    route: { name: "stock", intent: "add" },
  },
  deck: {
    title: t("home.stepDeckTitle"),
    text: t("home.stepDeckText"),
    action: t("home.stepDeckAction"),
    route: { name: "decks", intent: "new" },
  },
  game: {
    title: t("home.stepGameTitle"),
    text: t("home.stepGameText"),
    action: t("home.stepGameAction"),
    route: { name: "games", intent: "new" },
  },
  loan: {
    title: t("home.stepLoanTitle"),
    text: t("home.stepLoanText"),
    action: t("home.stepLoanAction"),
    route: { name: "stock", inventory: "loans" },
  },
};

/**
 * Mise en route (refonte de l'accueil, D1, D7) : les quatre étapes tant qu'une
 * manque. Elles sont concurrentes : chaque étape non faite porte son bouton, en
 * même temps que les autres, dans l'ordre de l'écran. Au bureau, un tableau (une
 * ligne par étape : état « Faite » ou « À faire », titre, phrase, bouton) ; au
 * téléphone, une liste. « Masquer » retire le bloc pour le compte (D12) ; rien ne s'affiche
 * tant que ce choix n'a pas été lu.
 */
function Onboarding({ steps, isDesktop }: { steps: OnboardingStep[]; isDesktop: boolean }) {
  const progress = useTutorialProgress();
  const { actions } = useVtesOffline();
  if (progress === undefined || progress.has(ONBOARDING_HIDDEN_KEY)) return null;
  const done = steps.filter((step) => step.done).length;
  return (
    <section className="onboarding" aria-labelledby="home-onboarding-title" data-testid="home-onboarding">
      <div className="onboarding__head">
        <p className="kicker">{t("home.welcome")}</p>
        <button
          type="button"
          className="btn-text"
          data-testid="home-onboarding-hide"
          aria-label={t("home.hideOnboarding")}
          onClick={() => void actions.recordTutorial(ONBOARDING_HIDDEN_KEY, "dismissed").catch(() => null)}
        >
          {t("home.hide")}
        </button>
      </div>
      <h3 id="home-onboarding-title" className="onboarding__title">
        {t("home.fourSteps")}
      </h3>
      <p className="hint" data-testid="home-onboarding-progress">
        {t("home.stepsDone", { count: done, total: steps.length })}
      </p>
      {isDesktop ? <OnboardingTable steps={steps} /> : <OnboardingList steps={steps} />}
    </section>
  );
}

function OnboardingTable({ steps }: { steps: OnboardingStep[] }) {
  return (
    <table className="onboarding-table" data-testid="home-onboarding-table">
      <thead className="sr-only">
        <tr>
          <th scope="col">{t("home.columnState")}</th>
          <th scope="col">{t("home.columnStep")}</th>
          <th scope="col">{t("home.columnAction")}</th>
        </tr>
      </thead>
      <tbody>
        {steps.map((step, index) => {
          const copy = ONBOARDING_COPY[step.id];
          const state = onboardingState(step);
          return (
            <tr key={step.id} className="onboarding-table__row" data-state={state} data-testid={`home-onboarding-${step.id}`}>
              <td className="onboarding-table__state">
                <span className="onboarding__mark" aria-hidden="true">
                  {step.done ? <CheckIcon size={16} /> : index + 1}
                </span>
                <span className="onboarding-table__state-label">{ONBOARDING_STATE_LABELS[state]}</span>
              </td>
              <th scope="row" className="onboarding-table__step">
                <span className="row__name">{copy.title}</span>
                <span className="row__meta">{copy.text}</span>
              </th>
              <td className="onboarding-table__action">
                {state === "todo" && (
                  <Link to={copy.route} className="btn btn-primary btn--pill onboarding__cta">
                    {copy.action}
                  </Link>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function OnboardingList({ steps }: { steps: OnboardingStep[] }) {
  return (
    <ol className="onboarding__steps">
      {steps.map((step, index) => {
        const copy = ONBOARDING_COPY[step.id];
        const state = onboardingState(step);
        return (
          <li key={step.id} className="onboarding__step" data-state={state} data-testid={`home-onboarding-${step.id}`}>
            <span className="onboarding__mark" aria-hidden="true">
              {step.done ? <CheckIcon size={16} /> : index + 1}
            </span>
            <span className="onboarding__body">
              <span className="row__name">
                {copy.title}
                {step.done && <span className="sr-only">{t("home.stepDoneSr")}</span>}
              </span>
              <span className="row__meta">{copy.text}</span>
              {state === "todo" && (
                <Link to={copy.route} className="btn btn-primary btn--pill onboarding__cta">
                  {copy.action}
                </Link>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Proposition du premier lancement (Lot 19, D3) : une carte discrète, jamais un
 * démarrage automatique ni une fenêtre qui bloque. « Faire le tour » lance le
 * tutoriel « Découvrir l'application » ; « Plus tard » l'écarte (statut « quitté »
 * dans la progression, par la couche locale, hors ligne comme en ligne) et la
 * proposition ne revient pas, le tutoriel restant disponible dans l'aide. Rien
 * ne s'affiche tant que la progression n'a pas été lue, ni pendant le tour.
 */
function TourProposal() {
  const propose = useShouldProposeDiscovery();
  const { actions } = useVtesOffline();
  const { activeKey, start } = useTour();
  if (!propose || activeKey !== null) return null;
  return (
    <section className="tour-proposal" aria-labelledby="home-tour-title" data-testid="home-tour-proposal">
      <h3 id="home-tour-title" className="tour-proposal__title">
        {t("home.tourTitle")}
      </h3>
      <p className="row__meta">{t("home.tourText")}</p>
      <div className="tour-proposal__actions">
        <button
          type="button"
          className="btn btn-secondary"
          data-testid="home-tour-start"
          onClick={() => start(DISCOVER_TUTORIAL_KEY)}
        >
          {t("home.tourStart")}
        </button>
        <button
          type="button"
          className="btn-text"
          data-testid="home-tour-later"
          onClick={() => void actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed").catch(() => null)}
        >
          {t("home.tourLater")}
        </button>
      </div>
    </section>
  );
}

/** Ligne de synchronisation : refus, attente hors ligne ou échec, et « Synchroniser maintenant ». */
function SyncTodoRow({ todo, running }: { todo: SyncTodo; running: boolean }) {
  const flush = useFlush();
  const action = useGuardedAction();
  return (
    <li className="row">
      <div className="todo-item" data-testid="sync-alert">
        <span className="todo-item__icon" aria-hidden="true">
          <ArrowsClockwiseIcon size={18} />
        </span>
        <span className="todo-item__body">
          <span className="row__name">{todo.title}</span>
          {/*
           * Plus de lien vers Synchronisation (Lot 12, A11, voulu par l'utilisateur,
           * qui revient sur le lien porté au mobile par le Lot 5c) : l'écran
           * s'ouvre depuis Compte, aux deux largeurs. Avec des refus, la ligne dit
           * où les corriger ; « Synchroniser maintenant » agit sans quitter l'écran.
           */}
          {todo.hint !== null && (
            <span className="row__meta" data-testid="sync-alert-hint">
              {todo.hint}
            </span>
          )}
          {todo.canFlush && (
            <button
              type="button"
              className="chip-action chip-action--accent todo-item__button"
              data-testid="sync-flush"
              disabled={action.pending || running}
              onClick={() => void action.run(flush)}
            >
              {t("home.syncNow")}
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/**
 * Alerte de synchronisation (saisies en attente ou refusées) : rien tant que tout va bien. Seule
 * ligne qui reste de l'ancien bloc « À faire » (D2), retiré par D9 : un refus ne doit pas passer
 * inaperçu.
 */
function SyncAlert() {
  const status = useSyncStatus();
  const sync = syncTodo(status);
  if (sync === null) return null;
  return (
    <ul className="list" data-testid="home-sync">
      <SyncTodoRow todo={sync} running={status.running} />
    </ul>
  );
}

/**
 * Les trois dernières parties : deck, date et résultat, lus dans le miroir
 * local, avec le lien « Bilan → » (Lot 15, D5), aux deux largeurs.
 */
function RecentGames({ games, decks }: { games: LocalGame[]; decks: LocalDeck[] }) {
  const recent = recentGames(games);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="home-recent-title" data-testid="home-recent-games">
      <div className="home-section-head">
        <h3 id="home-recent-title" className="kicker">
          {t("home.lastGames")}
        </h3>
        <Link to={{ name: "bilan" }} className="home-section-head__link" data-testid="home-recent-bilan">
          {t("home.bilanLink")}
        </Link>
      </div>
      <ul className="list">
        {recent.map((game) => {
          const deck = game.me.deckKey === null ? null : decks.find((candidate) => candidate.key === game.me.deckKey);
          const tournament = game.tournamentName;
          const context =
            tournament === null
              ? t("home.casualGame")
              : game.roundType === "final"
                ? t("home.contextFinal", { tournament })
                : game.roundNumber === null
                  ? tournament
                  : t("home.contextRound", { tournament, number: game.roundNumber });
          return (
            <li key={game.key} className="row recent-game" data-testid="home-recent-game">
              <span>
                <span className="recent-game__deck">{deck?.name ?? t("home.deckUnknown")}</span>
                <span className="row__meta">
                  {t("home.playedOn", { date: formatDate(new Date(game.playedAt), { day: "numeric", month: "long" }), context })}
                </span>
              </span>
              <span className="recent-game__result">{gameResult(game)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Le prénom affiché dans le bonjour : le nom du compte, s'il est déjà lu. */
function useAccountName(): string | null {
  const { db } = useVtesOffline();
  const query = useCallback(() => readLocalAccount(db), [db]);
  const account = useLiveQuery(query);
  return account?.username ?? null;
}

/**
 * En-tête de l'accueil : la date, le bonjour avec le nom du compte, puis la
 * phrase qui dit ce qui attend (prochaine ronde, decks en préparation).
 */
function HomeHeader({
  current,
  games,
  tournaments,
  draftCount,
}: {
  current: LocalTournament | null;
  games: LocalGame[] | undefined;
  tournaments: LocalTournament[] | undefined;
  draftCount: number;
}) {
  const username = useAccountName();
  const next = current && games && tournaments ? nextRoundOf(current, roundsOf(games, tournaments, current)) : null;
  const summary = summaryLine({
    nextRound:
      next === null ? null : next.kind === "final" ? t("home.theFinal") : t("home.theRound", { number: next.number }),
    draftCount,
  });
  return (
    <div>
      <p className="kicker" data-testid="home-date">
        {TODAY}
      </p>
      <h2 className="page-title" data-testid="home-greeting">
        {greetingLine(new Date(), username)}
      </h2>
      {summary && (
        <p className="page-meta" data-testid="home-summary">
          {summary}
        </p>
      )}
    </div>
  );
}

/**
 * Compteurs de l'accueil (D8) : une case n'existe que si son chiffre est non nul ; la rangée entière
 * disparaît tant qu'il n'y a rien à compter (compte neuf : l'onboarding dit déjà où l'on en est).
 */
function HomeStats({
  cardTotal,
  activeCount,
  draftCount,
  record,
}: {
  cardTotal: number;
  activeCount: number;
  draftCount: number;
  record: ReturnType<typeof winRecord>;
}) {
  if (cardTotal === 0 && activeCount === 0 && draftCount === 0 && record.total === 0) return null;
  return (
    <div className="stat-row stat-row--home" data-testid="home-stats">
      {cardTotal > 0 && (
        <Link to={{ name: "stock" }} className="stat" data-testid="home-stock">
          <span className="stat__value">{cardTotal}</span>
          <span className="stat__label">{t("home.cardsInCollection", { count: cardTotal })}</span>
        </Link>
      )}
      {activeCount > 0 && (
        <Link to={{ name: "decks", filter: "active" }} className="stat" data-testid="home-decks">
          <span className="stat__value">{activeCount}</span>
          <span className="stat__label">{t("home.completeDecks", { count: activeCount })}</span>
        </Link>
      )}
      {draftCount > 0 && (
        <Link to={{ name: "decks", filter: "draft" }} className="stat" data-testid="home-drafts">
          <span className="stat__value">{draftCount}</span>
          <span className="stat__label">{t("home.decksInPreparation")}</span>
        </Link>
      )}
      {record.total > 0 && (
        <Link to={{ name: "games" }} className="stat" data-testid="home-games">
          <span className="stat__value">{t("home.gameWins", { count: record.wins })}</span>
          <span className="stat__label">{t("home.outOfGames", { count: record.total })}</span>
        </Link>
      )}
    </div>
  );
}

/** Point d'entrée : chiffres du jour, « À faire », decks joués (non archivés), dernières parties. */
export function HomePage() {
  // Une ligne de la collection = une carte × langue × extension, tous rangements réunis (Lot 14) ;
  // le chiffre de l'accueil est le total des exemplaires possédés, pas le nombre de lignes.
  const stock = useLocalStockLines();
  const cardTotal = stock ? collectionTotal(stock) : 0;
  const decks = useLocalDecks({ state: "active" });
  const activeCount = decks?.filter((deck) => deck.status === "active").length;
  const isDesktop = useIsDesktop();
  const tournaments = useLocalTournaments();
  const current = tournaments ? tournamentInProgress(tournaments) : null;
  const tournamentCard = current ? <CurrentTournament key={current.key} tournament={current} /> : null;
  const games = useLocalGames();
  const allDecks = useLocalDecks({ state: "all" });
  const drafts = decks?.filter((deck) => deck.status === "draft") ?? [];
  // Légalité jugée dans le miroir local (D2, D6) : aucun appel serveur sur l'accueil.
  const legalities = useDeckLegalities();
  const loans = useLocalLoans();
  const steps = onboardingSteps({ stock: stock?.length, decks: decks?.length, games: games?.length, loans: loans?.length });
  const record = winRecord(games ?? []);

  return (
    <div className="page page--atelier" data-testid="home-page">
      {/*
       * `.home-grid` ne prend effet qu'à partir de 1024px (index.css) : en
       * dessous, il vaut `display: contents` et ses deux enfants directs
       * (`.home-main`, `.home-aside`) rejoignent le flux vertical de `.page`
       * exactement comme avant cette étape — même ordre, même espacement
       * (chacun garde le `gap: 26px` que `.page` portait seul jusqu'ici).
       * Un seul jeu de composants pour les deux dispositions
       * (`docs/lots/05bis-design-bureau/plan.md`, § Risques), pas une deuxième copie.
       */}
      <div className="home-grid">
        <div className="home-main">
          <HomeHeader current={current} games={games} tournaments={tournaments} draftCount={drafts.length} />

          <TourProposal />

          {!isDesktop && tournamentCard}

          {steps && <Onboarding steps={steps} isDesktop={isDesktop} />}

          {/* Mobile : « Nouvelle partie », action principale, et les prêts en action secondaire (Lot 15, D11). */}
          {!isDesktop && (
            <div className="home-actions">
              <Link to={{ name: "games", intent: "new" }} className="btn btn-primary btn--pill home-actions__main" data-testid="home-shortcut-game">
                <TrophyIcon size={18} aria-hidden="true" />
                {t("home.newGame")}
              </Link>
              <HomeLoansButton short className="btn btn-secondary btn--pill home-actions__side" />
            </div>
          )}
          {!isDesktop && <PasteVdbLinkButton />}

          <OverdueLoansAlert />

          {stock === undefined || decks === undefined ? (
            <LoadingState />
          ) : (
            <HomeStats cardTotal={cardTotal} activeCount={activeCount ?? 0} draftCount={drafts.length} record={record} />
          )}

          {isDesktop && tournamentCard && <div className="home-tournament-slot">{tournamentCard}</div>}

          <SyncAlert />

          {decks !== undefined && <RecentDecks decks={decks} games={games ?? []} legalities={legalities} />}
        </div>

        {/*
         * Colonne bureau (d08) : raccourcis principaux, filet estompé, état du
         * catalogue. Les deux derniers existaient déjà en pied de mobile
         * (`rule--faded` + `CatalogPanel compact`) : ils rejoignent cette
         * colonne sans changer de contenu, seul `.home-shortcuts` est propre
         * au bureau et masqué en dessous de 1024px (index.css) — aucun
         * équivalent mobile ne lui correspond, ce qui est assumé (plan du Lot
         * 5bis, « Pas de conception mobile en cours de route »). Chaque raccourci
         * ouvre la feuille annoncée à l'arrivée (intention dans le hash, Lot 5c
         * étape 5, consommée une fois — voir `app/routes.ts`).
         */}
        <div className="home-aside">
          <div className="home-shortcuts" data-testid="home-shortcuts">
            {isDesktop && (
              <Link
                to={{ name: "games", intent: "new" }}
                className="btn btn-primary home-shortcuts__item"
                data-testid="home-shortcut-game"
              >
                <TrophyIcon size={18} />
                {t("home.newGame")}
              </Link>
            )}
            <Link
              to={{ name: "decks", intent: "new" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-deck"
            >
              <CardsIcon size={18} />
              {t("home.shortcutDeck")}
            </Link>
            <Link
              to={{ name: "stock", intent: "add" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-stock"
            >
              <PlusIcon size={18} />
              {t("home.shortcutStock")}
            </Link>
            {isDesktop && <HomeLoansButton className="btn btn-secondary home-shortcuts__item" />}
            <Link
              to={{ name: "stock", intent: "bundle" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-bundle"
            >
              <DatabaseIcon size={18} />
              {t("home.shortcutBundle")}
            </Link>
          </div>

          {games !== undefined && allDecks !== undefined && <RecentGames games={games} decks={allDecks} />}

          <hr className="rule--faded" />
          <CatalogPanel compact />
        </div>
      </div>

      <DarkPackNotice />
    </div>
  );
}
