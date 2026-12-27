import { useCallback, useMemo, useState } from "react";
import {
  ArrowUpRightIcon,
  ArrowsClockwiseIcon,
  CardsIcon,
  CheckIcon,
  DatabaseIcon,
  PlusIcon,
  TrophyIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { DarkPackNotice } from "../../components/DarkPackNotice";
import { LoadingState } from "../../components/Loading";
import { useGuardedAction } from "../../components/useGuardedAction";
import { Kbd } from "../../components/Kbd";
import { useIsDesktop } from "../../components/useIsDesktop";
import { isInteractiveTarget, useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import { CATEGORY_LABELS, DECK_STATUS_LABELS, plural } from "../../labels";
import { useFlush, useLiveQuery, useSyncStatus } from "../../offline/react";
import {
  DECK_ARCHETYPE_LABELS,
  DISCOVER_TUTORIAL_KEY,
  readLocalAccount,
  useShouldProposeDiscovery,
  useLocalDeckCards,
  useLocalDecks,
  useLocalGames,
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
import { HelpLink } from "../help/HelpLink";
import { useTour } from "../tour/TourContext";
import { GameForm } from "../games/GameForm";
import { lastRoundLine, nextRoundOf, roundsOf, tournamentInProgress } from "../games/tournamentModel";
import { useLocalDeckCounts } from "../decks/useLocalDeckCounts";
import {
  collectionTotal,
  draftNames,
  gameResult,
  greetingFor,
  lastPlayedByDeck,
  legalityVerdict,
  onboardingSteps,
  onboardingState,
  ONBOARDING_STATE_LABELS,
  playedLabel,
  recentGames,
  roundTrack,
  summaryLine,
  syncTodo,
  todoDecks,
  winRecord,
  type DeckTodos,
  type LegalityMap,
  type OnboardingStep,
  type SyncTodo,
} from "./homeModel";

const TODAY = new Date().toLocaleDateString("fr-FR", {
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
    label: verdict.isLegal ? "Légal" : "Illégal",
  };
}

/** Comptes crypte / bibliothèque lus dans le miroir local, « — » tant qu'ils ne le sont pas. */
function countsLabel(counts: { crypt: number; library: number } | null): string {
  return counts === null
    ? "—"
    : `${counts.crypt} ${CATEGORY_LABELS.crypt.toLowerCase()} · ${counts.library} ${CATEGORY_LABELS.library.toLowerCase()}`;
}

/** Discriminant et statut sous le nom d'un deck (Lot 5c, étape 5). */
function deckIdentity(deck: LocalDeck): string {
  return `${deck.discriminator ? `#${deck.discriminator}` : "numéro à l'attribution"} · ${DECK_STATUS_LABELS[deck.status].toLowerCase()}`;
}

interface DeckRowProps {
  deck: LocalDeck;
  /** Verdict de la jumelle locale, `null` s'il est indisponible. */
  verdict: DeckLegalityVerdict | null;
  /** Dernière partie jouée avec ce deck, déjà en mots (« Joué aujourd'hui »), `null` si jamais joué. */
  played: string | null;
}

/**
 * Ligne du tableau « Joués » bureau (d08) : nom, comptes, dernière partie,
 * légalité, flèche. Comptes et verdict viennent du miroir local (Lot 15, D6) :
 * aucun appel serveur, même ligne en ligne et hors ligne.
 */
function HomeDeckTableRow({ deck, verdict, played }: DeckRowProps) {
  const lines = useLocalDeckCards(deck.key);
  const counts = useLocalDeckCounts(lines);

  return (
    <Link to={{ name: "deck", key: deck.key }} className="home-deck-row" data-testid="home-deck-row">
      <span className="home-deck-row__name">
        {deck.name}
        {/* Discriminant et statut sous le nom (Lot 5c, étape 5), comme la liste mobile. */}
        <span className="home-deck-row__meta" data-testid="home-deck-row-meta">
          <span data-testid="home-deck-row-discriminator">
            {deck.discriminator ? `#${deck.discriminator}` : "numéro à l'attribution"}
          </span>
          {" · "}
          <span data-testid="home-deck-row-status" data-status={deck.status}>
            {DECK_STATUS_LABELS[deck.status].toLowerCase()}
          </span>
        </span>
      </span>
      <span className="home-deck-row__counts" data-testid="home-deck-row-counts">
        {countsLabel(counts)}
      </span>
      <span className="home-deck-row__played" data-testid="home-deck-row-played">
        {played}
      </span>
      <span className="home-deck-row__legality">
        {verdict !== null && (
          <span
            className={legalityBadge(verdict).className}
            data-legal={verdict.isLegal}
            data-testid="home-deck-row-legality"
          >
            {legalityBadge(verdict).label}
          </span>
        )}
      </span>
      <ArrowUpRightIcon size={18} className="home-deck-row__arrow" />
    </Link>
  );
}

/**
 * Ligne de la liste « Joués » mobile : nom, puis discriminant, statut,
 * archétype et comptes crypte / bibliothèque (Lot 5c, étape 5), la date de la
 * dernière partie, et le badge Légal / Illégal à droite (Lot 15, D4).
 */
function HomeDeckListItem({ deck, verdict, played }: DeckRowProps) {
  const lines = useLocalDeckCards(deck.key);
  const counts = useLocalDeckCounts(lines);

  return (
    <li className="row" key={deck.key}>
      <Link to={{ name: "deck", key: deck.key }} className="row__link">
        <span>
          <span className="row__name">{deck.name}</span>
          <p className="row__meta">
            {deckIdentity(deck)}
            {deck.archetype ? ` · ${DECK_ARCHETYPE_LABELS[deck.archetype]}` : ""}
            {counts && (
              <span data-testid="home-deck-counts">
                {" · "}
                {counts.crypt} {CATEGORY_LABELS.crypt.toLowerCase()} · {counts.library}{" "}
                {CATEGORY_LABELS.library.toLowerCase()}
              </span>
            )}
          </p>
          {played !== null && (
            <span className="row__meta" data-testid="home-deck-played">
              {played}
            </span>
          )}
        </span>
        <span className="home-deck-side">
          {verdict !== null && (
            <span
              className={legalityBadge(verdict).className}
              data-legal={verdict.isLegal}
              data-testid="home-deck-legality"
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
  const label = next === null ? null : next.kind === "final" ? "Saisir la finale" : `Saisir la ronde ${next.number}`;
  const track = roundTrack({
    played: rounds.preliminaries.flatMap((game) => (game.roundNumber === null ? [] : [game.roundNumber])),
    roundCount: tournament.roundCount,
    finalPlayed: rounds.final !== null,
  });

  useKeyboardShortcuts(
    [{ keys: ["enter"], ignoreTarget: isInteractiveTarget, onTrigger: () => setEntering(true), legend: "Nouvelle partie" }],
    { enabled: isDesktop && next !== null && games !== undefined && !entering },
  );

  return (
    <section className="current-tournament" data-testid="home-tournament">
      <p className="kicker current-tournament__kicker">Maintenant · tournoi en cours</p>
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
        <ol className="round-track" aria-label="Avancement du tournoi" data-testid="home-tournament-track">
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
          Saisir le classement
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
    title: "Remplir ta collection",
    text: "Ajoute tes cartes une à une, ou verse un produit entier.",
    action: "Ajouter une carte",
    route: { name: "stock", intent: "add" },
  },
  deck: {
    title: "Créer ton premier deck",
    text: "Importe une liste VDB ou pars de zéro : la légalité est vérifiée pour toi.",
    action: "Nouveau deck",
    route: { name: "decks", intent: "new" },
  },
  game: {
    title: "Noter une partie",
    text: "Deck, table, VP et GW : le bilan se construit à partir de là.",
    action: "Nouvelle partie",
    route: { name: "games", intent: "new" },
  },
};

/**
 * Mise en route (refonte de l'accueil, D1, D7) : les trois étapes tant qu'une
 * manque. Elles sont concurrentes : chaque étape non faite porte son bouton, en
 * même temps que les autres, dans l'ordre de l'écran. Au bureau, un tableau (une
 * ligne par étape : état « Faite » ou « À faire », titre, phrase, bouton) ; au
 * téléphone, une liste.
 */
function Onboarding({ steps, isDesktop }: { steps: OnboardingStep[]; isDesktop: boolean }) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section className="onboarding" aria-labelledby="home-onboarding-title" data-testid="home-onboarding">
      <p className="kicker">Bienvenue</p>
      <h3 id="home-onboarding-title" className="onboarding__title">
        Trois étapes pour démarrer
      </h3>
      <p className="hint" data-testid="home-onboarding-progress">
        {plural(done, "étape faite", "étapes faites")} sur {steps.length}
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
          <th scope="col">État</th>
          <th scope="col">Étape</th>
          <th scope="col">Action</th>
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
                {step.done && <span className="sr-only"> (faite)</span>}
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
        Faire le tour de l'application
      </h3>
      <p className="row__meta">Quelques étapes pour repérer les rubriques et savoir où trouver l'aide. Rien n'est modifié.</p>
      <div className="tour-proposal__actions">
        <button
          type="button"
          className="btn btn-secondary"
          data-testid="home-tour-start"
          onClick={() => start(DISCOVER_TUTORIAL_KEY)}
        >
          Faire le tour
        </button>
        <button
          type="button"
          className="btn-text"
          data-testid="home-tour-later"
          onClick={() => void actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "dismissed").catch(() => null)}
        >
          Plus tard
        </button>
      </div>
    </section>
  );
}

/** Ligne « À faire » de synchronisation : refus, attente hors ligne ou échec, et « Synchroniser maintenant ». */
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
              Synchroniser maintenant
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

function IllegalDeckRow({ deck }: { deck: DeckTodos["illegal"][number] }) {
  return (
    <li className="row">
      <Link to={{ name: "deck", key: deck.key }} className="row__link todo-item" data-testid="home-todo-illegal">
        <span className="todo-item__icon" aria-hidden="true">
          <WarningIcon size={18} />
        </span>
        <span className="todo-item__body">
          <span className="row__name">{deck.name} est illégal</span>
          <span className="row__meta">{deck.reason}</span>
          <span className="todo-item__action">Corriger le deck</span>
        </span>
        <ArrowUpRightIcon size={18} className="row__arrow" />
      </Link>
    </li>
  );
}

function WaitingDecksRow({ drafts }: { drafts: DeckTodos["waiting"] }) {
  return (
    <li className="row">
      <Link to={{ name: "decks", filter: "draft" }} className="row__link todo-item" data-testid="home-todo-drafts">
        <span className="todo-item__icon" aria-hidden="true">
          <CardsIcon size={18} />
        </span>
        <span className="todo-item__body">
          <span className="row__name">
            {drafts.length === 1 ? "1 deck en préparation" : `${drafts.length} decks en préparation`}
          </span>
          <span className="row__meta">
            {draftNames(drafts)} {drafts.length === 1 ? "attend" : "attendent"} des cartes avant d'être complet
            {drafts.length === 1 ? "" : "s"}.
          </span>
        </span>
        <ArrowUpRightIcon size={18} className="row__arrow" />
      </Link>
    </li>
  );
}

/**
 * « À faire » (Lot 15, D2) : ce qui attend une action, avec sa raison, dans cet
 * ordre : decks illégaux (un par ligne), decks en préparation légaux qui
 * attendent des cartes, puis la synchronisation (saisies en attente ou
 * refusées). Rien n'est rendu quand tout est vide.
 */
function TodoList({ decks, legalities }: { decks: LocalDeck[]; legalities: LegalityMap | undefined }) {
  const status = useSyncStatus();
  const { illegal, waiting } = todoDecks(decks, legalities);
  const sync = syncTodo(status);
  if (illegal.length === 0 && waiting.length === 0 && sync === null) return null;
  return (
    <section aria-labelledby="home-todo-title" data-testid="home-todo">
      <h3 id="home-todo-title" className="kicker">
        À faire
      </h3>
      <ul className="list">
        {illegal.map((deck) => (
          <IllegalDeckRow key={deck.key} deck={deck} />
        ))}
        {waiting.length > 0 && <WaitingDecksRow drafts={waiting} />}
        {sync !== null && <SyncTodoRow todo={sync} running={status.running} />}
      </ul>
    </section>
  );
}

const PLAYED_ON = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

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
          Dernières parties
        </h3>
        <Link to={{ name: "bilan" }} className="home-section-head__link" data-testid="home-recent-bilan">
          Bilan →
        </Link>
      </div>
      <ul className="list">
        {recent.map((game) => {
          const deck = game.me.deckKey === null ? null : decks.find((candidate) => candidate.key === game.me.deckKey);
          const context =
            game.tournamentName === null
              ? "partie libre"
              : game.roundType === "final"
                ? `${game.tournamentName} · finale`
                : `${game.tournamentName}${game.roundNumber === null ? "" : ` · ronde ${game.roundNumber}`}`;
          return (
            <li key={game.key} className="row recent-game" data-testid="home-recent-game">
              <span>
                <span className="recent-game__deck">{deck?.name ?? "Deck non renseigné"}</span>
                <span className="row__meta">
                  Le {PLAYED_ON.format(new Date(game.playedAt))} · {context}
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
    nextRound: next === null ? null : next.kind === "final" ? "la finale" : `la ronde ${next.number}`,
    draftCount,
  });
  return (
    <div>
      <p className="kicker" data-testid="home-date">
        {TODAY}
      </p>
      <h2 className="page-title" data-testid="home-greeting">
        {greetingFor(new Date())}
        {username ? ` ${username}` : ""}
      </h2>
      {summary && (
        <p className="page-meta" data-testid="home-summary">
          {summary}
        </p>
      )}
      <HelpLink topic="start" testId="help-link-home" />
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
  const draftCount = decks?.filter((deck) => deck.status === "draft").length;
  const isDesktop = useIsDesktop();
  const tournaments = useLocalTournaments();
  const current = tournaments ? tournamentInProgress(tournaments) : null;
  const tournamentCard = current ? <CurrentTournament key={current.key} tournament={current} /> : null;
  const games = useLocalGames();
  const allDecks = useLocalDecks({ state: "all" });
  const drafts = decks?.filter((deck) => deck.status === "draft") ?? [];
  // Légalité jugée dans le miroir local (D2, D6) : aucun appel serveur sur l'accueil.
  const legalities = useDeckLegalities();
  const lastPlayed = useMemo(() => lastPlayedByDeck(games ?? []), [games]);
  const now = new Date();
  const rowProps = (deck: LocalDeck): DeckRowProps => {
    const playedAt = lastPlayed.get(deck.key);
    return {
      deck,
      verdict: legalityVerdict(legalities, deck.key),
      played: playedAt === undefined ? null : playedLabel(playedAt, now),
    };
  };
  const steps = onboardingSteps({ stock: stock?.length, decks: decks?.length, games: games?.length });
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

          {!isDesktop && (
            <Link to={{ name: "games", intent: "new" }} className="home-new-game" data-testid="home-shortcut-game">
              <TrophyIcon size={18} />
              Nouvelle partie
            </Link>
          )}

          {stock === undefined || decks === undefined ? (
            <LoadingState />
          ) : (
            // D8 : une case n'existe que si son chiffre est non nul ; la rangée entière disparaît
            // tant qu'il n'y a rien à compter (compte neuf : l'onboarding dit déjà où l'on en est).
            (cardTotal > 0 || (activeCount ?? 0) > 0 || (draftCount ?? 0) > 0 || record.total > 0) && (
              <div className="stat-row" data-testid="home-stats">
                {cardTotal > 0 && (
                  <Link to={{ name: "stock" }} className="stat" data-testid="home-stock">
                    <span className="stat__value">{cardTotal}</span>
                    <span className="stat__label">cartes en collection</span>
                  </Link>
                )}
                {(activeCount ?? 0) > 0 && (
                  <Link to={{ name: "decks", filter: "active" }} className="stat" data-testid="home-decks">
                    <span className="stat__value">{activeCount}</span>
                    <span className="stat__label">decks complets</span>
                  </Link>
                )}
                {(draftCount ?? 0) > 0 && (
                  <Link to={{ name: "decks", filter: "draft" }} className="stat" data-testid="home-drafts">
                    <span className="stat__value">{draftCount}</span>
                    <span className="stat__label">en préparation</span>
                  </Link>
                )}
                {record.total > 0 && (
                  <Link to={{ name: "games" }} className="stat" data-testid="home-games">
                    <span className="stat__value">{record.wins} GW</span>
                    <span className="stat__label">sur {plural(record.total, "partie")}</span>
                  </Link>
                )}
              </div>
            )
          )}

          {isDesktop && tournamentCard && <div className="home-tournament-slot">{tournamentCard}</div>}

          <TodoList decks={decks ?? []} legalities={legalities} />

          {decks !== undefined && decks.length > 0 && (
            <div>
              <p className="kicker">Joués</p>
              {isDesktop ? (
                <div className="home-deck-table" data-testid="home-deck-table">
                  {decks.map((deck) => (
                    <HomeDeckTableRow key={deck.key} {...rowProps(deck)} />
                  ))}
                </div>
              ) : (
                <ul className="list">
                  {decks.map((deck) => (
                    <HomeDeckListItem key={deck.key} {...rowProps(deck)} />
                  ))}
                </ul>
              )}
            </div>
          )}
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
                Nouvelle partie
              </Link>
            )}
            <Link
              to={{ name: "decks", intent: "new" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-deck"
            >
              <CardsIcon size={18} />
              Nouveau deck
            </Link>
            <Link
              to={{ name: "stock", intent: "add" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-stock"
            >
              <PlusIcon size={18} />
              Ajouter une carte
            </Link>
            <Link
              to={{ name: "stock", intent: "bundle" }}
              className="btn btn-secondary home-shortcuts__item"
              data-testid="home-shortcut-bundle"
            >
              <DatabaseIcon size={18} />
              Verser un produit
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
