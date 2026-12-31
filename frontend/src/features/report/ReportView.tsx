import { useMemo, type ReactNode } from "react";
import type { LocalDeckCard } from "../../offline/vtes";
import { CardNamePreview } from "../decks/CardNamePreview";
import { DeckTables } from "../decks/DeckTables";
import { buildDeckTables, type DeckCardFacts, type DeckTableRow } from "../decks/deckTablesModel";
import { formatVp } from "../games/gameFormat";
import { ResultMark } from "../games/ResultMark";
import "../games/gamePage.css";
import "../games/tournamentPage.css";
import {
  deckTitle,
  headerFacts,
  myPositions,
  preliminaryScore,
  rankingParts,
  roundsPlayedLabel,
  roundTitle,
  seatDeck,
  seatName,
  tournamentDates,
  type ReportDeck,
  type ReportRound,
  type ReportSeat,
  type ReportSnapshot,
} from "./reportModel";
import "./reportView.css";
import { t } from "../../i18n/translate";

/**
 * La trame du compte-rendu (lot Compte-rendu, P2, P3) : elle met en page un
 * instantané, et rien d'autre. La même pour l'écran du propriétaire, la page
 * publique et l'impression, où seule la feuille de styles change
 * (`@media print`, P6, P11).
 *
 * Les notes s'affichent en texte, sauts de ligne gardés, jamais interprétées.
 * L'écran du propriétaire peut remplacer leur rendu par un éditeur
 * (`renderTournamentNotes`, `renderRoundNotes`) dans l'aperçu.
 */
export interface ReportViewProps {
  snapshot: ReportSnapshot;
  /** Faits des cartes des listes jouées : miroir local, ou réponse publique. */
  facts: ReadonlyMap<number, DeckCardFacts>;
  author: string | null;
  /** « Version 2 du 24 novembre 2026 », « Aperçu, non synchronisé »… */
  versionLabel: string;
  /** Badge de version à côté du kicker : l'écran du propriétaire seulement. */
  showVersionBadge?: boolean;
  renderTournamentNotes?: (notes: string | null) => ReactNode;
  renderRoundNotes?: (index: number, notes: string | null) => ReactNode;
}

export function NotesText({ notes, testId }: { notes: string | null; testId?: string }) {
  if (!notes || notes.trim() === "") return null;
  return (
    <p className="report__notes" data-testid={testId}>
      {notes}
    </p>
  );
}

function deckLines(deck: ReportDeck): LocalDeckCard[] {
  return deck.cards.map((card) => ({
    cardId: card.card_id,
    languageCode: "",
    cardSetId: 0,
    quantity: card.quantity,
    proxyQuantity: 0,
    cardName: null,
    pending: false,
  }));
}

function ReportHeader({
  snapshot,
  author,
  versionLabel,
  showVersionBadge,
}: {
  snapshot: ReportSnapshot;
  author: string | null;
  versionLabel: string;
  showVersionBadge: boolean;
}) {
  const { tournament } = snapshot;
  const facts = headerFacts(tournament).join(" · ");
  const ranking = rankingParts(tournament.my_ranking, tournament.player_count);
  return (
    <header className="report__header">
      <div className="report__kicker-row">
        <p className="kicker report__kicker">{t("report.kicker")}</p>
        {showVersionBadge && (
          <span className="report__badge" data-testid="report-version-badge">
            {versionLabel}
          </span>
        )}
      </div>
      <h1 className="page-title report__title" data-testid="report-title">
        {tournament.name}
      </h1>
      {ranking && (
        <p className="game-hero__result report__rank">
          <span className="game-hero__vp" data-testid="report-ranking">
            {ranking.place}
            {ranking.of && <small> {ranking.of}</small>}
          </span>
          {snapshot.summary.final_victory_points !== null && <span className="game-hero__win">{t("report.finalist")}</span>}
        </p>
      )}
      {snapshot.decks.length > 0 && (
        <p className="report__decks" data-testid="report-decks">
          {snapshot.decks.map(deckTitle).join(" · ")}
        </p>
      )}
      <p className="report__meta">
        <span className="report__dates">{tournamentDates(tournament.start_date, tournament.end_date)}</span>
        {facts !== "" && (
          <>
            {" · "}
            <span data-testid="report-facts">{facts}</span>
          </>
        )}
      </p>
      {author && <p className="page-meta report__author">{t("report.byAuthor", { author })}</p>}
    </header>
  );
}

/** Les chiffres du tournoi, dans les mêmes cases que sa page (Lot 20). */
function ReportResult({ snapshot }: { snapshot: ReportSnapshot }) {
  const { summary } = snapshot;
  const hasFinal = summary.final_victory_points !== null || summary.final_game_win === true;
  return (
    <section className="play-figures report__figures" aria-label={t("report.resultRegion")} data-testid="report-result">
      <div className="play-figures__item">
        <span className="play-figures__value" data-testid="report-preliminaries">
          {preliminaryScore(summary)}
        </span>
        <span className="play-figures__label">{t("report.preliminariesPlayed", { rounds: roundsPlayedLabel(summary) })}</span>
      </div>
      {hasFinal && (
        <div className="play-figures__item">
          <span className="play-figures__value report__final" data-testid="report-final">
            {summary.final_victory_points !== null && `${formatVp(summary.final_victory_points)} VP`}
            {summary.final_game_win && (
              <>
                <span className="sr-only"> · </span>
                {/* i18n-ignore: game term, never translated */}
                <span className="result-mark__win">Game Win</span>
              </>
            )}
          </span>
          <span className="play-figures__label">{t("report.final")}</span>
        </div>
      )}
    </section>
  );
}

/**
 * Le nom d'une ligne de la table et son badge « Moi » (P4, A12). Seul endroit
 * qui décide du nom de ma ligne : B6 y branche le nom à afficher du compte.
 * Le badge repère ma ligne quand le nom dit autre chose que « Moi » (un nom
 * ou un pseudo), pour ne pas redire le mot.
 */
function seatLabel(
  seat: ReportSeat,
  author: string | null,
  displayName: string | null,
): { name: string; badge: boolean } {
  const name = seatName(seat, author, displayName);
  return { name, badge: seat.is_me && name !== t("report.me") };
}

function RoundSeat({
  seat,
  author,
  displayName,
}: {
  seat: ReportSeat;
  author: string | null;
  displayName: string | null;
}) {
  const label = seatLabel(seat, author, displayName);
  const deck = seatDeck(seat);
  return (
    <li data-testid="report-seat" data-me={seat.is_me}>
      <span className="seat-rows__num">{seat.seat ?? "–"}</span>
      <span className="report__seat-main">
        <span className="seat-rows__name">{label.name}</span>
        {deck && <span className="seat-list__sub">{deck}</span>}
        <NotesText notes={seat.notes} testId="report-seat-notes" />
      </span>
      {label.badge && (
        <span className="report__badge" data-testid="report-seat-me-badge">
          {t("report.me")}
        </span>
      )}
    </li>
  );
}

function RoundSection({
  round,
  index,
  snapshot,
  author,
  renderNotes,
}: {
  round: ReportRound;
  index: number;
  snapshot: ReportSnapshot;
  author: string | null;
  renderNotes?: ReportViewProps["renderRoundNotes"];
}) {
  const me = round.seats.find((seat) => seat.is_me);
  const myDeck = me?.deck_id == null ? undefined : snapshot.decks.find((deck) => deck.deck_id === me.deck_id);
  const displayName = snapshot.my_display_name ?? null;
  const { prey, predator } = myPositions(round, author, displayName);
  const multi = snapshot.tournament.deck_policy === "multi";
  const positionsText = [prey && t("report.prey", { name: prey }), predator && t("report.predator", { name: predator })]
    .filter(Boolean)
    .join(" · ");
  const scored = me !== undefined && (me.victory_points !== null || me.game_win === true);
  return (
    <section
      className={round.round_type === "final" ? "report__card report__card--final" : "report__card"}
      data-testid="report-round"
    >
      <div className="report__card-head">
        <div>
          <h2 className="report__heading">{roundTitle(round)}</h2>
          {positionsText && (
            <p className="report__positions" data-testid="report-positions">
              {positionsText}
            </p>
          )}
          {multi && myDeck && <p className="report__positions">{t("report.deckPlayed", { deck: deckTitle(myDeck) })}</p>}
        </div>
        {scored && <ResultMark victoryPoints={me.victory_points} gameWin={me.game_win} />}
      </div>
      {round.seats.length > 1 && (
        <ol className="seat-rows report__seats" aria-label={t("report.tableLabel", { count: round.player_count })}>
          {round.seats.map((seat, position) => (
            <RoundSeat key={position} seat={seat} author={author} displayName={displayName} />
          ))}
        </ol>
      )}
      {renderNotes ? renderNotes(index, round.notes) : <NotesText notes={round.notes} testId="report-round-notes" />}
    </section>
  );
}

function PlayedLists({ decks, facts }: { decks: readonly ReportDeck[]; facts: ReadonlyMap<number, DeckCardFacts> }) {
  const tables = useMemo(() => decks.map((deck) => buildDeckTables(deckLines(deck), facts)), [decks, facts]);
  if (decks.length === 0) return null;
  return (
    <section className="report__section report__lists" data-testid="report-lists">
      <h2 className="report__heading">{t("report.playedList", { count: decks.length })}</h2>
      {decks.map((deck, index) => (
        <div key={deck.deck_id} className="report__list" data-testid="report-list">
          <h3 className="report__list-title">
            {deckTitle(deck)}
            {/* i18n-ignore: version prefix, same in every language */}
            {deck.version_number !== null && <span className="page-meta"> · v{deck.version_number}</span>}
          </h3>
          <DeckTables
            tables={tables[index]}
            showProxies={false}
            // Le nom montre l'image de la carte, comme sur une liste partagée
            // (issue #71) : au survol au bureau, au toucher de la ligne au
            // téléphone.
            renderName={(row: DeckTableRow) => (
              <CardNamePreview name={row.name} imageUrl={row.facts?.card.imageUrl} wholeRow={{}} />
            )}
          />
        </div>
      ))}
    </section>
  );
}

export function ReportView({
  snapshot,
  facts,
  author,
  versionLabel,
  showVersionBadge = false,
  renderTournamentNotes,
  renderRoundNotes,
}: ReportViewProps) {
  const notes = snapshot.tournament.notes;
  return (
    <article className="report" data-testid="report">
      <ReportHeader snapshot={snapshot} author={author} versionLabel={versionLabel} showVersionBadge={showVersionBadge} />
      <ReportResult snapshot={snapshot} />
      {(renderTournamentNotes || (notes && notes.trim() !== "")) && (
        <section className="report__card" data-testid="report-tournament-notes">
          <h2 className="report__heading">{t("report.notes")}</h2>
          {renderTournamentNotes ? renderTournamentNotes(notes) : <NotesText notes={notes} />}
        </section>
      )}
      {snapshot.rounds.length > 0 && (
        <div className="report__rounds">
          {snapshot.rounds.map((round, index) => (
            <RoundSection
              key={index}
              round={round}
              index={index}
              snapshot={snapshot}
              author={author}
              renderNotes={renderRoundNotes}
            />
          ))}
        </div>
      )}
      <PlayedLists decks={snapshot.decks} facts={facts} />
      <footer className="report__footer page-meta" data-testid="report-footer">
        {t("report.footerLine", { name: snapshot.tournament.name, version: versionLabel, site: "Gurchon Hall" })}
      </footer>
    </article>
  );
}
