import { useCallback, useMemo, useState } from "react";
import { ArrowUpRightIcon, CardsIcon, CheckIcon, DatabaseIcon, PlusIcon, TrophyIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { DarkPackNotice } from "../../components/DarkPackNotice";
import { LoadingState } from "../../components/Loading";
import { useGuardedAction } from "../../components/useGuardedAction";
import { Kbd } from "../../components/Kbd";
import { useIsDesktop } from "../../components/useIsDesktop";
import { isInteractiveTarget, useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import { CATEGORY_LABELS, DECK_STATUS_LABELS, formatTime, plural } from "../../labels";
import { useConnectivity, useFlush, useLiveQuery, useSyncStatus } from "../../offline/react";
import {
  DECK_ARCHETYPE_LABELS,
  readLocalAccount,
  useLocalDeckCards,
  useLocalDecks,
  useLocalGames,
  useLocalStockLines,
  useLocalTournaments,
  useVtesOffline,
  type LocalDeck,
  type LocalGame,
  type LocalTournament,
} from "../../offline/vtes";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { GameForm } from "../games/GameForm";
import { lastRoundLine, nextRoundOf, roundsOf, tournamentInProgress } from "../games/tournamentModel";
import { deckLegalityVersion } from "../decks/deckLegalityVersion";
import { useDeckLegality, type LegalityOutcome } from "../decks/useDeckLegality";
import { useLocalDeckCounts } from "../decks/useLocalDeckCounts";
import {
  currentStep,
  draftNames,
  gameResult,
  greetingFor,
  onboardingSteps,
  recentGames,
  roundTrack,
  summaryLine,
  winRecord,
  type OnboardingStep,
} from "./homeModel";

const TODAY = new Date().toLocaleDateString("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/**
 * Alerte de synchronisation : rendue seulement quand quelque chose ne va pas
 * (refus, attente hors ligne, ou dernier échec). Remplace l'ancienne barre
 * `.topbar` toujours visible.
 */
function SyncAlert() {
  const status = useSyncStatus();
  const flush = useFlush();
  const action = useGuardedAction();
  const show = status.rejected > 0 || (!status.online && status.pending > 0) || Boolean(status.lastError);
  if (!show) return null;

  const title =
    status.rejected > 0
      ? plural(status.rejected, "opération refusée", "opérations refusées")
      : !status.online && status.pending > 0
        ? `Hors ligne : ${plural(status.pending, "opération")} en attente`
        : `${plural(status.pending, "opération")} en attente : serveur injoignable` +
          (status.nextRetryAt ? `, nouvel essai à ${formatTime(status.nextRetryAt)}` : "…");

  return (
    <div className="sync-alert" data-testid="sync-alert">
      <p className="sync-alert__title">{title}</p>
      {/*
       * Plus de lien vers Synchronisation (Lot 12, A11, voulu par l'utilisateur,
       * qui revient sur le lien porté au mobile par le Lot 5c) : l'écran
       * s'ouvre depuis Compte, aux deux largeurs. Avec des refus, l'alerte dit
       * où les corriger ; « Synchroniser maintenant » agit sans quitter l'écran.
       */}
      {status.rejected > 0 && (
        <p className="hint" data-testid="sync-alert-hint">
          À corriger depuis Compte › Synchronisation
        </p>
      )}
      {status.online && status.pending > 0 && (
        <button
          type="button"
          className="chip-action chip-action--accent"
          data-testid="sync-flush"
          disabled={action.pending || status.running}
          onClick={() => void action.run(flush)}
          style={{ alignSelf: "flex-start" }}
        >
          Synchroniser maintenant
        </button>
      )}
    </div>
  );
}

/**
 * Verdict de légalité et comptes réduits à une ligne de tableau (colonnes
 * « comptes » et « légalité », d08). Ne recode aucune règle VtES : mêmes
 * états que `DeckLegalityDetails` (indisponible hors ligne, création pas
 * encore synchronisée, erreur), juste condensés pour tenir sur une ligne.
 */
function legalityDisplay(
  deck: LocalDeck,
  online: boolean,
  outcome: LegalityOutcome | null,
): { label: string; counts: string; legal?: boolean } {
  if (deck.id === null) return { label: "En attente de synchronisation", counts: "—" };
  if (!online) return { label: "Indisponible hors ligne", counts: "—" };
  if (outcome === null) return { label: "Calcul du verdict…", counts: "—" };
  if (outcome.kind === "error") return { label: "Verdict indisponible", counts: "—" };
  const { legality } = outcome;
  return {
    label: legality.is_legal ? "Légal" : "Illégal",
    counts: `${legality.crypt_count} ${CATEGORY_LABELS.crypt.toLowerCase()} · ${legality.library_count} ${CATEGORY_LABELS.library.toLowerCase()}`,
    legal: legality.is_legal,
  };
}

/**
 * Ligne du tableau « Joués » bureau (d08) : nom, comptes, légalité, flèche.
 * Verdict lu **en ligne** (`GET /decks/{id}/legalite`, comme
 * `DeckLegalityBadge`) : indisponible hors ligne plutôt que recalculé
 * localement, sans appel bloquant (l'effet se résout en arrière-plan). Rendue
 * seulement en disposition bureau (`useIsDesktop`, voir `HomePage`) : la
 * lecture par deck ne part jamais sur l'écran mobile, qui n'affiche pas cette
 * colonne.
 */
function HomeDeckTableRow({ deck }: { deck: LocalDeck }) {
  const online = useConnectivity();
  const lines = useLocalDeckCards(deck.key);
  const version = useMemo(() => deckLegalityVersion(deck, lines), [deck, lines]);
  const outcome = useDeckLegality(deck.id, online, version);
  const display = legalityDisplay(deck, online, outcome);

  return (
    <Link
      to={{ name: "deck", key: deck.key }}
      className="home-deck-row"
      data-testid="home-deck-row"
    >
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
        {display.counts}
      </span>
      <span
        className="home-deck-row__legality"
        data-testid="home-deck-row-legality"
        data-legal={display.legal}
      >
        {display.label}
      </span>
      <ArrowUpRightIcon size={18} className="home-deck-row__arrow" />
    </Link>
  );
}

/**
 * Ligne de la liste « Joués » mobile : nom, puis discriminant, statut,
 * archétype et — depuis le Lot 5c (étape 5) — les comptes crypte / bibliothèque
 * du bureau. Comptes **locaux** (composition du miroir croisée avec la catégorie
 * du catalogue, `useLocalDeckCounts`) : pas de verdict de légalité ici, qui
 * demanderait un appel serveur par deck et reste propre au tableau bureau.
 */
function HomeDeckListItem({ deck }: { deck: LocalDeck }) {
  const lines = useLocalDeckCards(deck.key);
  const counts = useLocalDeckCounts(lines);

  return (
    <li className="row" key={deck.key}>
      <Link to={{ name: "deck", key: deck.key }} className="row__link">
        <span>
          <span className="row__name">{deck.name}</span>
          <p className="row__meta">
            {deck.discriminator ? `#${deck.discriminator}` : "numéro à l'attribution"} ·{" "}
            {DECK_STATUS_LABELS[deck.status].toLowerCase()}
            {deck.archetype ? ` · ${DECK_ARCHETYPE_LABELS[deck.archetype]}` : ""}
            {counts && (
              <span data-testid="home-deck-counts">
                {" · "}
                {counts.crypt} {CATEGORY_LABELS.crypt.toLowerCase()} · {counts.library}{" "}
                {CATEGORY_LABELS.library.toLowerCase()}
              </span>
            )}
          </p>
        </span>
        <ArrowUpRightIcon size={18} className="row__arrow" />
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
 * Mise en route (refonte de l'accueil) : les trois étapes tant qu'une manque.
 * Seule la première étape non faite porte un bouton ; les autres restent des
 * repères, faites ou à venir.
 */
function Onboarding({ steps }: { steps: OnboardingStep[] }) {
  const current = currentStep(steps);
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
      <ol className="onboarding__steps">
        {steps.map((step, index) => {
          const copy = ONBOARDING_COPY[step.id];
          const state = step.done ? "done" : step.id === current ? "current" : "todo";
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
                {state === "current" && (
                  <Link to={copy.route} className="btn btn-primary btn--pill onboarding__cta">
                    {copy.action}
                  </Link>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * « À faire » : ce qui attend une action, avec sa raison. Aujourd'hui les
 * decks en préparation (statut calculé par le serveur, Lot 17) ; l'alerte de
 * synchronisation garde son propre composant juste au-dessus.
 */
function TodoList({ drafts }: { drafts: LocalDeck[] }) {
  if (drafts.length === 0) return null;
  return (
    <section aria-labelledby="home-todo-title" data-testid="home-todo">
      <h3 id="home-todo-title" className="kicker">
        À faire
      </h3>
      <ul className="list">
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
      </ul>
    </section>
  );
}

const PLAYED_ON = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });

/** Les trois dernières parties : deck, date et résultat, lus dans le miroir local. */
function RecentGames({ games, decks }: { games: LocalGame[]; decks: LocalDeck[] }) {
  const recent = recentGames(games);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="home-recent-title" data-testid="home-recent-games">
      <h3 id="home-recent-title" className="kicker">
        Dernières parties
      </h3>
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
    </div>
  );
}

/** Point d'entrée : chiffres du jour, alerte de synchronisation, decks joués (non archivés). */
export function HomePage() {
  // Une entrée de la collection = une ligne carte × langue × extension, tous rangements réunis (Lot 14).
  const stock = useLocalStockLines();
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

          {!isDesktop && tournamentCard}

          {steps && <Onboarding steps={steps} />}

          {!isDesktop && (
            <Link to={{ name: "games", intent: "new" }} className="home-new-game" data-testid="home-shortcut-game">
              <TrophyIcon size={18} />
              Nouvelle partie
            </Link>
          )}

          {stock === undefined || decks === undefined ? (
            <LoadingState />
          ) : (
            <div className="stat-row">
              <Link to={{ name: "stock" }} className="stat" data-testid="home-stock">
                <span className="stat__value">{stock.length}</span>
                <span className="stat__label">{plural(stock.length, "entrée")}</span>
              </Link>
              <Link to={{ name: "decks", filter: "active" }} className="stat" data-testid="home-decks">
                <span className="stat__value">{activeCount ?? 0}</span>
                <span className="stat__label">decks complets</span>
              </Link>
              <Link to={{ name: "decks", filter: "draft" }} className="stat" data-testid="home-drafts">
                <span className="stat__value">{draftCount ?? 0}</span>
                <span className="stat__label">en préparation</span>
              </Link>
              {record.total > 0 && (
                <Link to={{ name: "games" }} className="stat" data-testid="home-games">
                  <span className="stat__value">{record.wins} GW</span>
                  <span className="stat__label">sur {plural(record.total, "partie")}</span>
                </Link>
              )}
            </div>
          )}

          {isDesktop && tournamentCard && <div className="home-tournament-slot">{tournamentCard}</div>}

          <SyncAlert />

          <TodoList drafts={drafts} />

          {decks !== undefined && decks.length > 0 && (
            <div>
              <p className="kicker">Joués</p>
              {isDesktop ? (
                <div className="home-deck-table" data-testid="home-deck-table">
                  {decks.map((deck) => (
                    <HomeDeckTableRow key={deck.key} deck={deck} />
                  ))}
                </div>
              ) : (
                <ul className="list">
                  {decks.map((deck) => (
                    <HomeDeckListItem key={deck.key} deck={deck} />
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
