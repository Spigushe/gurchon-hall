import type { ReactNode } from "react";
import { ClockCountdownIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { ClanGlyph } from "../../components/glyphs/Glyph";
import type { LocalGame } from "../../offline/vtes";
import { positionLabel, positionsOfSeat } from "../analysis/analysisModel";
import { formatVp, longDateTime, roundLabel } from "./gameFormat";
import type { SeatRow } from "./GameDetail";
import "./gamePage.css";
import { t } from "../../i18n/translate";

/** Le résultat en grand, puis la date et le lieu sur une ligne. */
function GameHero({ game, venueName }: { game: LocalGame; venueName: string | undefined }) {
  const vp = game.me.victoryPoints;
  return (
    <div>
      <p className="kicker" data-testid="game-detail-kicker">
        {game.tournamentName ? [game.tournamentName, roundLabel(game)].filter(Boolean).join(" · ") : t("games.casualGame")}
      </p>
      <h2 className="game-hero__result" data-testid="game-detail-title">
        {vp === null ? (
          <span className="game-hero__empty">{t("games.noVp")}</span>
        ) : (
          <span className="game-hero__vp">
            {formatVp(vp)}
            <small> {t("games.vp")}</small>
          </span>
        )}
        {game.me.gameWin === true && (
          <>
            <span className="sr-only"> · </span>
            <span className="game-hero__win">{t("games.gameWin")}</span>
          </>
        )}
      </h2>
      <p className="game-hero__meta" data-testid="game-facts">
        {[longDateTime(game.playedAt), venueName].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}

/** Mon deck, où sa liste a été figée, et l'accès à cette liste. */
function DeckCard({
  game,
  myDeck,
  note,
}: {
  game: LocalGame;
  myDeck: ReactNode;
  note: { text: string; pending: boolean } | null;
}) {
  const { deckKey, deckVersionNumber: number } = game.me;
  return (
    <section className="game-page__deck">
      <h3 className="game-page__heading">{t("games.myDeck")}</h3>
      <div className="game-deck">
        <div className="game-deck__main">
          <p className="game-deck__name" data-testid="game-fact-deck">
            {deckKey === null ? t("games.noDeckEntered") : myDeck}
          </p>
          {note && (
            <p
              className={note.pending ? "facts__note facts__note--pending" : "facts__note"}
              data-testid="game-fact-version-note"
            >
              {note.pending && <ClockCountdownIcon size={13} aria-hidden="true" />}
              {note.text}
            </p>
          )}
        </div>
        {deckKey && number !== null && (
          <Link
            to={{ name: "deckVersion", key: deckKey, number }}
            className="btn btn-secondary"
            aria-label={t("games.viewListVersion", { number })}
            data-testid="game-fact-version-link"
          >
            {t("games.viewList")}
          </Link>
        )}
      </div>
    </section>
  );
}

/** Aucun adversaire saisi (une partie reçue, le plus souvent) : la table se lit d'un coup d'œil. */
function SeatStrip({ game, rows }: { game: LocalGame; rows: SeatRow[] }) {
  const seats = rows.filter((row) => row.seat !== null && row.seat <= game.playerCount);
  return (
    <ol className="seat-strip" data-many={seats.length > 4} data-testid="game-table">
      {seats.map((row) => (
        <li key={row.key} data-testid="game-seat" data-me={row.me} data-unnamed={row.unnamed}>
          <b>
            <span className="sr-only">{t("games.seatSpoken")} </span>
            {row.seat}
          </b>{" "}
          <span>{row.me ? t("games.seatMe") : positionLabel(positionsOfSeat(game.me.seat, game.playerCount, row.seat))}</span>
        </li>
      ))}
    </ol>
  );
}

function SeatRows({ rows }: { rows: SeatRow[] }) {
  return (
    <ul className="seat-rows" data-testid="game-table">
      {rows.map((row) => (
        <li key={row.key} data-testid="game-seat" data-me={row.me} data-unnamed={row.unnamed}>
          <span className="seat-rows__num">{row.seat ?? "·"}</span>
          <span className="seat-list__main">
            <span className="seat-rows__name">{row.name}</span>
            {row.sub && (
              <span className="seat-list__sub" data-testid="game-seat-deck">
                {row.clan && <ClanGlyph name={row.clan} decorative />}
                {row.sub}
              </span>
            )}
          </span>
          {row.position && (
            <span
              className={row.near ? "seat-list__position" : "seat-list__position seat-list__position--far"}
              data-testid="game-seat-position"
            >
              {row.position}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function TableSection({
  game,
  rows,
  disabled,
  onEditTable,
}: {
  game: LocalGame;
  rows: SeatRow[];
  disabled: boolean;
  onEditTable: () => void;
}) {
  const anonymous = rows.every((row) => row.me || row.unnamed);
  return (
    <section className="game-page__table">
      <h3 className="game-page__heading">{t("games.tableOfPlayers", { count: game.playerCount })}</h3>
      {game.table === null && (
        <p className="hint" data-testid="game-table-unknown">
          {t("games.tableUnknown")}
        </p>
      )}
      {game.table !== null && (anonymous ? <SeatStrip game={game} rows={rows} /> : <SeatRows rows={rows} />)}
      {game.table !== null && game.me.seat === null && <p className="hint">{t("games.seatNotEntered")}</p>}
      {game.table !== null && (
        <button
          type="button"
          className="btn btn-secondary game-page__table-edit"
          disabled={disabled}
          data-testid="game-edit-table"
          aria-keyshortcuts="t"
          onClick={onEditTable}
        >
          {anonymous ? t("games.nameOpponents") : t("games.editTable")}
        </button>
      )}
    </section>
  );
}

/**
 * Le détail d'une partie, sur sa page et dans le panneau de la liste (Lot 20) : le
 * résultat d'abord, puis mon deck et la table. `actions` se place en tête sur une page
 * large (`wide`), à la fin sinon.
 */
export function GamePageView({
  game,
  myDeck,
  note,
  venueName,
  rows,
  wide,
  disabled,
  onEditTable,
  actions,
}: {
  game: LocalGame;
  myDeck: ReactNode;
  note: { text: string; pending: boolean } | null;
  venueName: string | undefined;
  rows: SeatRow[];
  wide: boolean;
  disabled: boolean;
  onEditTable: () => void;
  actions: ReactNode;
}) {
  return (
    <>
      <div className="game-page__head">
        <GameHero game={game} venueName={venueName} />
        {wide && <div className="game-page__actions">{actions}</div>}
      </div>
      {game.pending && (
        <p className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          {t("games.pendingSync")}
        </p>
      )}
      <div className="game-page__body">
        <DeckCard game={game} myDeck={myDeck} note={note} />
        <TableSection game={game} rows={rows} disabled={disabled} onEditTable={onEditTable} />
        {game.notes && (
          <section className="game-page__notes">
            <h3 className="game-page__heading">{t("games.notes")}</h3>
            <p>{game.notes}</p>
          </section>
        )}
      </div>
      {!wide && actions}
    </>
  );
}
