import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ClockCountdownIcon, NotebookIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { Kbd } from "../../components/Kbd";
import { RefusalMessage } from "../../components/RefusalMessage";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import {
  findByKey,
  useLocalDecks,
  useLocalGames,
  useLocalPlayers,
  useLocalVenues,
  useVtesOffline,
  type LocalGame,
  type LocalTournament,
} from "../../offline/vtes";
import { GameForm } from "./GameForm";
import { InlineEditorHold } from "./InlineEditorHold";
import { ResultMark } from "./ResultMark";
import { TournamentDecks } from "./TournamentDecks";
import { formatVp, opponentName, roundLabel, timeOfDay } from "./gameFormat";
import { TournamentForm } from "./TournamentForm";
import "./gamePage.css";
import "./tournamentPage.css";
import {
  canAddRound,
  defaultRanking,
  deleteRefusal,
  finalDeckInfo,
  nextRoundOf,
  ordinal,
  provisionalLine,
  rankingProblem,
  rankSuffix,
  roundsOf,
  tournamentDetailMeta,
  tournamentKicker,
  type TournamentRounds,
} from "./tournamentModel";
import { t } from "../../i18n/translate";

type Editing = null | "tournament" | "round" | "final";

/** Ligne d'une ronde, lien vers la partie : son numéro, les adversaires ou à défaut son nom, le résultat. */
function RoundRow({ game, deckName, opponents }: { game: LocalGame; deckName: string | null; opponents: string }) {
  const final = game.roundType === "final";
  const label = roundLabel(game) ?? t("games.roundFallback");
  const title = label.charAt(0).toUpperCase() + label.slice(1);
  const name = final ? title : opponents || title;
  const meta = [
    deckName ?? t("games.noDeck"),
    timeOfDay(game.playedAt),
    t("games.playerCount", { count: game.playerCount }),
  ].join(" · ");
  return (
    <li data-testid="tournament-round" data-game-key={game.key} data-pending={game.pending}>
      <Link
        to={{ name: "game", key: game.key }}
        className={final ? "round-card round-card--final" : "round-card"}
        data-testid="tournament-round-link"
      >
        <span className="round-card__num" aria-hidden="true">
          {/* i18n-ignore: F stands for the final in every language */ final ? "F" : (game.roundNumber ?? "·")}
        </span>
        <span className="round-card__main">
          <span className="round-card__name">
            {name !== title && <span className="sr-only">{t("games.roundTitleSpoken", { title })}</span>}
            {name}{" "}
            {game.pending && (
              <ClockCountdownIcon size={14} className="round-card__pending" data-testid="pending-badge" aria-label={t("games.pendingSync")} />
            )}
          </span>
          {final && opponents && <span className="round-card__meta">{opponents}</span>}
          <span className="round-card__meta">{meta}</span>
        </span>
        <ResultMark victoryPoints={game.me.victoryPoints} gameWin={game.me.gameWin} />
      </Link>
    </li>
  );
}

/** Classement final (écran 20, d12) : « Ma place [ ] sur [ ] joueurs », envoi refusé tant qu'une erreur s'affiche. */
function RankingSection({
  tournament,
  final,
  placeRef,
}: {
  tournament: LocalTournament;
  final: LocalGame | null;
  /** « Saisir le classement », en haut de la page, y pose le focus. */
  placeRef: RefObject<HTMLInputElement | null>;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const id = useId();
  const alertRef = useRef<HTMLParagraphElement>(null);
  // `undefined` : champ non touché, la valeur vient du tournoi (ou de la finale gagnée).
  const [rankingDraft, setRankingDraft] = useState<number | null | undefined>(undefined);
  const [playersDraft, setPlayersDraft] = useState<number | null | undefined>(undefined);
  const [saved, setSaved] = useState(false);

  const ranking = rankingDraft === undefined ? defaultRanking(tournament, final) : rankingDraft;
  const players = playersDraft === undefined ? tournament.playerCount : playersDraft;
  const problem = rankingProblem(ranking, players, { played: final !== null, gameWin: final?.me.gameWin ?? null });

  const parse = (raw: string): number | null => {
    if (raw.trim() === "") return null;
    const value = Math.round(Number(raw));
    return Number.isNaN(value) ? null : value;
  };

  const submit = async () => {
    if (ranking === null) return;
    if (problem !== null) {
      requestAnimationFrame(() => alertRef.current?.focus());
      return;
    }
    const patch: { myRanking?: number; playerCount?: number } = {};
    if (ranking !== tournament.myRanking) patch.myRanking = ranking;
    if (players !== null && players !== tournament.playerCount) patch.playerCount = players;
    if (Object.keys(patch).length === 0) {
      setSaved(true);
      return;
    }
    const done = await action.run(() => actions.updateTournament(tournament.key, patch));
    setSaved(done);
  };

  return (
    <section className="ranking" data-testid="tournament-ranking" aria-labelledby={`${id}-title`}>
      <h3 className="game-page__heading" id={`${id}-title`}>
        {t("games.finalRanking")}
      </h3>
      {!saved && (rankingDraft !== undefined || playersDraft !== undefined) && <InlineEditorHold />}
      <div className="ranking__row">
        <label htmlFor={`${id}-place`} className="ranking__label">
          {t("games.myRank")}
        </label>
        <span className="ranking__field">
          <input
            id={`${id}-place`}
            ref={placeRef}
            type="number"
            inputMode="numeric"
            min={1}
            className="underline-field ranking__input"
            value={ranking ?? ""}
            placeholder="—"
            onChange={(event) => {
              setRankingDraft(parse(event.target.value));
              setSaved(false);
            }}
            data-testid="tournament-ranking-place"
          />
          <span className="ranking__suffix">{rankSuffix(ranking)}</span>
        </span>
        <label htmlFor={`${id}-players`} className="ranking__label">
          {t("games.outOf")}
        </label>
        <span className="ranking__field">
          <input
            id={`${id}-players`}
            type="number"
            inputMode="numeric"
            min={2}
            className="underline-field ranking__input"
            value={players ?? ""}
            placeholder={t("games.playersPlaceholder")}
            onChange={(event) => {
              setPlayersDraft(parse(event.target.value));
              setSaved(false);
            }}
            data-testid="tournament-ranking-players"
          />
          <span className="ranking__suffix">{t("games.playersSuffix")}</span>
        </span>
        <button
          type="button"
          className="btn btn-primary"
          disabled={ranking === null || action.pending}
          onClick={() => void submit()}
          data-testid="tournament-ranking-submit"
        >
          {t("games.saveRanking")}
        </button>
      </div>
      {tournament.playerCount === null && (
        <p className="hint" data-testid="tournament-ranking-players-help">
          {t("games.rankingPlayersHelp")}
        </p>
      )}
      {final !== null && (
        <p className="hint" data-testid="tournament-ranking-final-help">
          {final.me.gameWin === true ? t("games.finalWinHelp") : t("games.finalistHelp")}
        </p>
      )}
      {problem && (
        <p ref={alertRef} className="error-text" role="alert" tabIndex={-1} data-testid="tournament-ranking-error">
          {problem}
        </p>
      )}
      {action.error && (
        <p className="error-text" role="alert" data-testid="tournament-ranking-action-error">
          <RefusalMessage message={action.error} />
        </p>
      )}
      {saved && !problem && (
        <p className="hint" role="status" data-testid="tournament-ranking-saved">
          {t("games.rankingSaved")}
        </p>
      )}
    </section>
  );
}

/**
 * Détail d'un tournoi (écrans 19 et 20, d12). Utilisé par la page `#/tournois/<clé>` et par
 * le panneau de droite de la liste au bureau (`dense` : quatre chiffres, sans la ligne de finale,
 * actions sous le titre). Tout part par la file ; le bilan et le deck de finale se lisent
 * sur l'appareil (le bilan se recalcule, les decks admis restent ceux du dernier
 * rafraîchissement).
 *
 * Raccourcis bureau `R` (ajouter la ronde) et `F` (finale), inactifs dans un champ et
 * pendant qu'une feuille est ouverte.
 */
export function TournamentDetail({
  tournament,
  dense = false,
  shortcuts = true,
  onEditingChange,
  onDeleted,
}: {
  tournament: LocalTournament;
  dense?: boolean;
  /** Faux quand une feuille de la page parente est ouverte. */
  shortcuts?: boolean;
  /** Dit à la page parente qu'une feuille est ouverte (elle coupe alors `N`). */
  onEditingChange?: (editing: boolean) => void;
  onDeleted?: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const games = useLocalGames({ tournamentKey: tournament.key });
  const decks = useLocalDecks({ state: "all" });
  const venues = useLocalVenues();
  const players = useLocalPlayers();
  const [editing, setEditing] = useState<Editing>(null);
  const placeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onEditingChange?.(editing !== null);
    return () => onEditingChange?.(false);
  }, [editing, onEditingChange]);

  const rounds: TournamentRounds = roundsOf(games ?? [], [tournament], tournament);
  const addNumber = canAddRound(tournament, rounds);
  const canFinal = rounds.final === null;
  // Rondes prévues atteintes : la finale est l'action suivante, donc le bouton principal.
  const finalIsNext = nextRoundOf(tournament, rounds)?.kind === "final";

  useKeyboardShortcuts(
    [
      ...(addNumber !== null ? [{ keys: ["r"], onTrigger: () => setEditing("round"), legend: t("games.shortcutAddRound") }] : []),
      ...(canFinal ? [{ keys: ["f"], onTrigger: () => setEditing("final"), legend: t("games.enterFinal") }] : []),
    ],
    { enabled: isDesktop && shortcuts && editing === null && games !== undefined },
  );

  const deckName = (key: LocalGame["me"]["deckKey"]): string | null => {
    if (key === null) return null;
    return decks?.find((deck) => deck.key === key)?.name ?? (decks ? t("games.unknownDeckHere") : "…");
  };
  const venue = tournament.venueKey && venues ? findByKey(venues, tournament.venueKey) : undefined;
  const opponentsOf = (game: LocalGame): string =>
    (game.table ?? [])
      .filter((line) => !line.isMe)
      .map((line) => opponentName(players, line.playerKey))
      .join(", ");

  const deckInfo = finalDeckInfo(tournament, rounds, (key) => deckName(key) ?? t("games.deckFallback"));
  const gameCount = games?.length ?? 0;

  // Tournoi en cours : la ronde suivante est ce qu'on vient faire, elle passe en tête.
  const running = tournament.myRanking === null;
  const nextRound = (
    <NextRoundActions
      addNumber={addNumber}
      canFinal={canFinal}
      finalIsNext={finalIsNext}
      pending={action.pending}
      running={running}
      isDesktop={isDesktop}
      onEdit={setEditing}
      onRank={() => {
        placeRef.current?.scrollIntoView?.({ block: "center" });
        placeRef.current?.focus({ preventScroll: true });
      }}
    />
  );

  return (
    <div className="tournament-detail" data-testid="tournament-detail" data-tournament-key={tournament.key}>
      <TournamentHero
        tournament={tournament}
        meta={tournamentDetailMeta(tournament, venue?.name ?? null, dense)}
        finalist={rounds.final !== null}
      />

      {tournament.pending && (
        <p className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          {t("games.pendingSync")}
        </p>
      )}

      {running && nextRound}

      <TournamentSummary tournament={tournament} rounds={rounds} dense={dense} />

      <div className="tournament-body">
        {(deckInfo || tournament.deckVersions.length > 0) && (
          <div className="tournament-body__side">
            {deckInfo && (
              <div className="tournament-final-deck" data-testid="tournament-final-deck">
                <p className="tournament-final-deck__title" data-testid="tournament-final-deck-title">
                  {deckInfo.title}
                </p>
                {deckInfo.help && (
                  <p className="tournament-final-deck__help" data-testid="tournament-final-deck-help">
                    {deckInfo.help}
                  </p>
                )}
              </div>
            )}
            {games !== undefined && <TournamentDecks tournament={tournament} games={games} deckName={deckName} />}
          </div>
        )}
        <div className="tournament-body__rounds">
          <TournamentRoundList games={games} rounds={rounds} deckName={deckName} opponentsOf={opponentsOf} />
        </div>
      </div>

      {tournament.notes && (
        <section className="game-page__notes">
          <h3 className="game-page__heading">{t("games.notes")}</h3>
          <p>{tournament.notes}</p>
        </section>
      )}

      {!running && nextRound}

      <div className="confirm-row" role="group" aria-label={t("games.tournamentActions")} data-testid="tournament-report-entry">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={action.pending}
          onClick={() => setEditing("tournament")}
          data-testid="tournament-edit"
        >
          {t("games.edit")}
        </button>
        <Link
          to={{ name: "tournamentReport", key: tournament.key }}
          className="btn btn-secondary"
          data-testid="tournament-report-link"
        >
          <NotebookIcon size={16} aria-hidden="true" /> {t("games.report")}
        </Link>
        <span className="page-meta" data-testid="tournament-report-status">
          {reportStatus(tournament)}
        </span>
      </div>

      {games !== undefined && <RankingSection tournament={tournament} final={rounds.final} placeRef={placeRef} />}

      {action.error && (
        <p className="error-text" role="alert">
          <RefusalMessage message={action.error} />
        </p>
      )}

      <TournamentDeletion action={action} ready={games !== undefined} gameCount={gameCount} hasReport={tournament.report !== null} onDelete={() => actions.deleteTournament(tournament.key)} onDeleted={onDeleted} />

      {editing === "tournament" && <TournamentForm tournament={tournament} onClose={() => setEditing(null)} />}
      {(editing === "round" || editing === "final") && (
        <GameForm
          initial={{ tournamentKey: tournament.key, roundType: editing === "final" ? "final" : "preliminary" }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** Le tournoi, puis ma place en grand, ou « En cours » tant qu'elle n'est pas saisie. */
function TournamentHero({ tournament, meta, finalist }: { tournament: LocalTournament; meta: string; finalist: boolean }) {
  return (
    <div>
      <p className="kicker" data-testid="tournament-detail-kicker">
        {tournamentKicker(tournament)}
      </p>
      <h2 className="page-title" data-testid="tournament-detail-title">
        {tournament.name}
      </h2>
      <p className="game-hero__result tournament-hero__rank" data-testid="tournament-detail-rank">
        {tournament.myRanking === null ? (
          <span className="game-hero__empty">{t("games.inProgress")}</span>
        ) : (
          <span className="game-hero__vp">
            {ordinal(tournament.myRanking)}
            {tournament.playerCount !== null && <small> / {tournament.playerCount}</small>}
          </span>
        )}
        {finalist && <span className="game-hero__win">{t("games.finalistBadge")}</span>}
      </p>
      <p className="game-hero__meta" data-testid="tournament-detail-meta">
        {meta}
      </p>
    </div>
  );
}

/**
 * Ajouter la ronde, saisir la finale, puis le classement, qui seul termine le tournoi :
 * proposé après la finale, ou à côté d'elle quand les rondes prévues sont jouées (on
 * n'est pas toujours finaliste). Rien quand tout est saisi.
 */
function NextRoundActions({
  addNumber,
  canFinal,
  finalIsNext,
  pending,
  running,
  isDesktop,
  onEdit,
  onRank,
}: {
  addNumber: number | null;
  canFinal: boolean;
  finalIsNext: boolean;
  pending: boolean;
  running: boolean;
  isDesktop: boolean;
  onEdit: (editing: Exclude<Editing, null>) => void;
  onRank: () => void;
}) {
  const canRank = running && (!canFinal || finalIsNext);
  if (addNumber === null && !canFinal && !canRank) return null;
  return (
    <div className="confirm-row" role="group" aria-label={t("games.nextRoundGroup")}>
      {addNumber !== null && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          aria-keyshortcuts="r"
          onClick={() => onEdit("round")}
          data-testid="tournament-add-round"
        >
          <PlusIcon size={16} />
          {t("games.addRoundNumber", { number: addNumber })}
          {/* i18n-ignore: keyboard key */}
          {isDesktop && <Kbd>R</Kbd>}
        </button>
      )}
      {canFinal && (
        <button
          type="button"
          className={finalIsNext ? "btn btn-primary" : "btn btn-secondary"}
          disabled={pending}
          aria-keyshortcuts="f"
          onClick={() => onEdit("final")}
          data-testid="tournament-add-final"
        >
          {t("games.enterFinal")}
          {/* i18n-ignore: keyboard key */}
          {isDesktop && <Kbd>F</Kbd>}
        </button>
      )}
      {canRank && (
        <button
          type="button"
          className={canFinal ? "btn btn-secondary" : "btn btn-primary"}
          onClick={onRank}
          data-testid="tournament-go-ranking"
        >
          {t("games.enterRanking")}
        </button>
      )}
    </div>
  );
}

function Figure({ value, label, "data-testid": testId }: { value: string | number; label: string; "data-testid": string }) {
  return (
    <span className="play-figures__item" data-testid={testId}>
      <span className="play-figures__value">{value}</span>
      <span className="play-figures__label">{label}</span>
    </span>
  );
}

/** GW et VP des rondes, résultat de la finale. */
function TournamentSummary({
  tournament,
  rounds,
  dense,
}: {
  tournament: LocalTournament;
  rounds: TournamentRounds;
  dense: boolean;
}) {
  const { preliminaryGameWins, preliminaryVictoryPoints, finalVictoryPoints, finalGameWin } = tournament.summary;
  return (
    <div data-testid="tournament-summary">
      <div className="play-figures">
        <Figure value={preliminaryGameWins} label={t("games.statGwRounds")} data-testid="tournament-stat-gw" />
        <Figure value={formatVp(preliminaryVictoryPoints)} label={t("games.statVpRounds")} data-testid="tournament-stat-vp" />
        <Figure
          value={finalVictoryPoints === null ? "—" : formatVp(finalVictoryPoints)}
          label={t("games.statVpFinal")}
          data-testid="tournament-stat-final-vp"
        />
        {dense && (
          <Figure
            value={finalGameWin === null ? "—" : finalGameWin ? "GW" : t("games.no")}
            label={t("games.statGwFinal")}
            data-testid="tournament-stat-final-gw"
          />
        )}
      </div>
      {!dense && finalVictoryPoints !== null && (
        <p className="hint tournament-final-line" data-testid="tournament-final-line">
          {t(finalGameWin ? "games.vpInFinalWin" : "games.vpInFinalNoWin", { vp: formatVp(finalVictoryPoints) })}
        </p>
      )}
      {tournament.summaryProvisional && (
        <p className="row__pending" data-testid="tournament-provisional">
          <ClockCountdownIcon size={14} />
          {provisionalLine(rounds)}
        </p>
      )}
    </div>
  );
}

/** « Banu Princes · v2 » : la version jouée s'ajoute au deck de la ronde (d32). */
function withVersion(name: string | null, game: LocalGame): string | null {
  return name !== null && game.me.deckVersionNumber !== null ? `${name} · v${game.me.deckVersionNumber}` : name;
}

/** Mes rondes préliminaires, puis la finale (jouée ou non). */
function TournamentRoundList({
  games,
  rounds,
  deckName,
  opponentsOf,
}: {
  games: LocalGame[] | undefined;
  rounds: TournamentRounds;
  deckName: (key: LocalGame["me"]["deckKey"]) => string | null;
  opponentsOf: (game: LocalGame) => string;
}) {
  const row = (game: LocalGame) => (
    <RoundRow key={game.key} game={game} deckName={withVersion(deckName(game.me.deckKey), game)} opponents={opponentsOf(game)} />
  );
  return (
    <section className="game-page__table">
      <h3 className="game-page__heading">{t("games.myRounds")}</h3>
      {games === undefined ? (
        <p className="hint">{t("games.readingRounds")}</p>
      ) : (
        <div>
          <ul className="round-cards" data-testid="tournament-rounds">
            {rounds.preliminaries.map(row)}
          </ul>
          <ul className="round-cards" data-testid="tournament-final">
            {rounds.final ? (
              row(rounds.final)
            ) : (
              <li className="round-card round-card--idle" data-testid="tournament-final-idle">
                <span className="round-card__num" aria-hidden="true">
                  {/* i18n-ignore: F stands for the final in every language */}
                  F
                </span>
                <span className="round-card__main">
                  <span className="round-card__name">{t("games.final")}</span>
                  <span className="round-card__meta">{t("games.notPlayedYet")}</span>
                </span>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Suppression : refusée tant que des parties y sont rattachées, sinon confirmée. */
function TournamentDeletion({
  action,
  ready,
  gameCount,
  hasReport,
  onDelete,
  onDeleted,
}: {
  action: ReturnType<typeof useGuardedAction>;
  ready: boolean;
  gameCount: number;
  hasReport: boolean;
  onDelete: () => Promise<unknown>;
  onDeleted?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <>
      <div className="confirm-row">
        {!confirming && (
          <button
            type="button"
            className="btn-danger-text"
            disabled={action.pending || !ready}
            data-testid="tournament-delete"
            onClick={() => {
              const text = deleteRefusal(gameCount, hasReport);
              setRefusal(text);
              setConfirming(text === null);
            }}
          >
            <TrashIcon size={16} />
            {t("games.deleteTournament")}
          </button>
        )}
      </div>

      {refusal && (
        <p className="error-text" role="alert" data-testid="tournament-delete-refused">
          {refusal}
        </p>
      )}

      {confirming && (
        <div data-testid="tournament-delete-confirmation">
          <p className="error-text" role="alert">
            {t("games.deleteTournamentQuestion")}
          </p>
          <div className="confirm-row" role="group" aria-label={t("games.confirmDeletion")}>
            <button
              type="button"
              className="chip-action chip-action--accent"
              disabled={action.pending}
              data-testid="tournament-delete-confirm"
              onClick={() =>
                void action
                  .run(() => onDelete())
                  .then((done) => {
                    if (done) {
                      setConfirming(false);
                      onDeleted?.();
                    }
                  })
              }
            >
              {t("games.confirmDeletion")}
            </button>
            <button
              type="button"
              className="chip-action chip-action--neutral"
              disabled={action.pending}
              data-testid="tournament-delete-keep"
              onClick={() => setConfirming(false)}
            >
              {t("games.keep")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** État du compte-rendu sous son lien (lot Compte-rendu). */
function reportStatus(tournament: { report: { versions: unknown[] } | null; reportRequest: string | null }): string {
  if (tournament.reportRequest === "update") return t("games.reportUpdatePending");
  const count = tournament.report?.versions.length ?? 0;
  if (count === 0) return t("games.noVersionYet");
  return t("games.versionCount", { count });
}
