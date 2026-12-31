import { useMemo, useState } from "react";
import { AddressBookIcon, ClockCountdownIcon, PlusIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { navigate } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { LoadingState } from "../../components/Loading";
import { Pill } from "../../components/Pill";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import {
  findByKey,
  useLocalGames,
  useLocalTournaments,
  useLocalVenues,
  type LocalTournament,
  type LocalVenue,
  type ResourceKey,
} from "../../offline/vtes";
import { PlaySwitcher } from "./PlaySwitcher";
import "./playModule.css";
import { TournamentDetail } from "./TournamentDetail";
import { TournamentForm } from "./TournamentForm";
import { ordinal, summaryLine, tournamentMeta } from "./tournamentModel";
import { t } from "../../i18n/translate";

/** Classement à droite de la ligne : « 3e / 27 », ou « en cours » tant qu'il n'est pas saisi. */
function RankingCell({ tournament }: { tournament: LocalTournament }) {
  if (tournament.myRanking === null) {
    return (
      <span className="result-mark__win" data-testid="tournament-ranking-cell">
        {t("games.inProgressInline")}
      </span>
    );
  }
  return (
    <span className="result-mark" data-testid="tournament-ranking-cell">
      <span className="result-mark__value">
        {ordinal(tournament.myRanking)}
        {tournament.playerCount !== null && <small> / {tournament.playerCount}</small>}
      </span>
    </span>
  );
}

function TournamentItem({
  tournament,
  venues,
  selected,
  onSelect,
}: {
  tournament: LocalTournament;
  venues: LocalVenue[] | undefined;
  selected: boolean;
  /** Au bureau, une ligne sélectionne le détail du panneau ; au mobile, elle navigue. */
  onSelect: (() => void) | null;
}) {
  const venueName = tournament.venueKey && venues ? (findByKey(venues, tournament.venueKey)?.name ?? null) : null;
  const content = (
    <>
      <span className="play-card__main">
        <span className="play-card__name">{tournament.name}</span>
        <span className="play-card__meta" data-testid="tournament-meta">
          {tournamentMeta(tournament, venueName)}
        </span>
        <span className="play-card__meta" data-testid="tournament-summary-line">
          {summaryLine(tournament)}
        </span>
        {tournament.pending && (
          <span className="row__pending" data-testid="pending-badge">
            <ClockCountdownIcon size={14} />
            {t("games.pendingSync")}
          </span>
        )}
      </span>
      <RankingCell tournament={tournament} />
    </>
  );
  return (
    <li
      className="play-card"
      data-testid="tournament-item"
      data-tournament-key={tournament.key}
      data-pending={tournament.pending}
      data-selected={onSelect ? selected : undefined}
    >
      {onSelect ? (
        <button
          type="button"
          className="play-card__link"
          aria-current={selected ? "true" : undefined}
          onClick={onSelect}
          data-testid="tournament-select"
        >
          {content}
        </button>
      ) : (
        <Link to={{ name: "tournament", key: tournament.key }} className="play-card__link" data-testid="tournament-link">
          {content}
        </Link>
      )}
    </li>
  );
}

/**
 * Tournois (Lot 7, D2 ; écran 17, d12) : liste locale, création, détail. Mobile : une ligne
 * ouvre `#/tournois/<clé>` et la création y mène ; bureau : liste et panneau, une
 * ligne sélectionne et la création sélectionne le nouveau tournoi. Le sélecteur
 * « Parties | Tournois » est une route à part. `N` ouvre ici la création d'un tournoi.
 */
export function TournamentsPage() {
  const isDesktop = useIsDesktop();
  const tournaments = useLocalTournaments();
  const games = useLocalGames();
  const venues = useLocalVenues();
  const [creating, setCreating] = useState(false);
  const [detailEditing, setDetailEditing] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ResourceKey | null>(null);

  const selected = useMemo(
    () => (tournaments ? ((selectedKey && findByKey(tournaments, selectedKey)) || tournaments[0] || null) : null),
    [tournaments, selectedKey],
  );

  useKeyboardShortcuts([{ keys: ["n"], onTrigger: () => setCreating(true), legend: t("games.newTournament") }], {
    enabled: isDesktop && !creating && !detailEditing,
  });

  const onSaved = (key: ResourceKey) => {
    if (isDesktop) setSelectedKey(key);
    else navigate({ name: "tournament", key });
  };

  return (
    <div className="page page--with-floating page--games" data-testid="tournaments-page">
      <div className="decks-header play-header">
        <div>
          <h2 className="page-title">{t("games.gamesTitle")}</h2>
          <p className="page-meta" data-testid="tournaments-count">
            {tournaments ? t("games.tournamentCount", { count: tournaments.length }) : "…"}
          </p>
        </div>
        <div className="play-header__actions">
          <Link to={{ name: "notebook" }} className="btn btn-secondary" data-testid="notebook-open">
            <AddressBookIcon size={16} />
            {t("games.addressBook")}
          </Link>
          {isDesktop && (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="tournaments-new-desktop"
              aria-keyshortcuts="n"
              onClick={() => setCreating(true)}
            >
              <PlusIcon size={16} />
              {t("games.newTournament")}
              {/* i18n-ignore: keyboard key */}
              <Kbd>N</Kbd>
            </button>
          )}
        </div>
      </div>

      <div className="games-toolbar">
        <PlaySwitcher active="tournaments" gameCount={games?.length} tournaments={tournaments} />
      </div>

      <div className="play-grid play-grid--wide-panel">
        <div className="play-list">
          {tournaments === undefined ? (
            <LoadingState variant={isDesktop ? "table" : "list"} caption={t("games.readingTournaments")} />
          ) : tournaments.length === 0 ? (
            <div className="empty-state" data-testid="tournaments-empty">
              <h3 className="empty-state__title">{t("games.noTournamentsTitle")}</h3>
              <p className="empty-state__body">{t("games.noTournamentsBody")}</p>
              <div className="empty-state__actions">
                <button
                  type="button"
                  className="btn btn-primary btn--pill"
                  data-testid="tournaments-empty-create"
                  onClick={() => setCreating(true)}
                >
                  <PlusIcon size={18} />
                  {t("games.newTournament")}
                </button>
              </div>
            </div>
          ) : (
            <ul className="play-cards" data-testid="tournament-list">
              {tournaments.map((tournament) => (
                <TournamentItem
                  key={tournament.key}
                  tournament={tournament}
                  venues={venues}
                  selected={selected?.key === tournament.key}
                  onSelect={isDesktop ? () => setSelectedKey(tournament.key) : null}
                />
              ))}
            </ul>
          )}
        </div>

        {isDesktop && (
          <div className="play-panel" data-testid="tournaments-detail">
            {selected ? (
              <TournamentDetail
                key={selected.key}
                tournament={selected}
                dense
                shortcuts={!creating}
                onEditingChange={setDetailEditing}
              />
            ) : (
              <p className="empty-state__body" data-testid="tournaments-detail-empty">
                {t("games.noTournamentToShow")}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="floating-actions">
        <Pill onClick={() => setCreating(true)} data-testid="tournament-add">
          <PlusIcon size={20} />
          {t("games.newTournament")}
        </Pill>
      </div>

      {creating && <TournamentForm onClose={() => setCreating(false)} onSaved={onSaved} />}
    </div>
  );
}
