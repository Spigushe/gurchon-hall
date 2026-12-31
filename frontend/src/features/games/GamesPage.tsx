import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AddressBookIcon, CaretDownIcon, CaretUpIcon, ClockCountdownIcon, FunnelIcon, PlusIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { consumeIntent, type GamesIntent } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { LoadingState } from "../../components/Loading";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet } from "../../components/Sheet";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import {
  findByKey,
  useLocalDecks,
  useLocalGames,
  useLocalTournaments,
  useLocalVenues,
  type DeckKey,
  type LocalDeck,
  type LocalGame,
  type LocalVenue,
  type ResourceKey,
} from "../../offline/vtes";
import { GameDetail } from "./GameDetail";
import { GameForm } from "./GameForm";
import { dayHeading, dayKey, roundLabel, shortDateTime, timeOfDay } from "./gameFormat";
import { PasteGameLink } from "./PasteGameLink";
import { useReceivedHead } from "./gameLinkStore";
import { ReceivedSlot } from "./ReceivedGame";
import { ResultMark } from "./ResultMark";
import { PlaySwitcher } from "./PlaySwitcher";
import { compareText } from "../../i18n/format";
import { t } from "../../i18n/translate";

type GameType = "all" | "tournament" | "casual";

// `inline` is the lower-case form of the desktop selector: not every language can lower a label.
const TYPES: Array<{ value: GameType; label: string; inline: string }> = [
  { value: "all", label: t("games.typeAll"), inline: t("games.typeAllInline") },
  { value: "tournament", label: t("games.tournament"), inline: t("games.typeTournamentInline") },
  { value: "casual", label: t("games.casual"), inline: t("games.typeCasualInline") },
];

type SortColumn = "date" | "deck" | "tournament" | "venue" | "result";
type SortDir = "asc" | "desc";

const COLUMNS: Array<{ key: SortColumn; label: string }> = [
  { key: "date", label: t("games.columnDate") },
  { key: "deck", label: t("games.myDeck") },
  { key: "tournament", label: t("games.columnTournamentRound") },
  { key: "venue", label: t("games.venue") },
  { key: "result", label: t("games.columnResult") },
];

/** Ce que la liste lit en plus de la partie : noms de deck et de lieu. */
interface Lookups {
  deckName(game: LocalGame): string;
  venueName(game: LocalGame): string | null;
  tournamentText(game: LocalGame): string;
}

function makeLookups(decks: LocalDeck[] | undefined, venues: LocalVenue[] | undefined): Lookups {
  return {
    deckName: (game) =>
      game.me.deckKey === null
        ? t("games.noDeck")
        : (decks?.find((deck) => deck.key === game.me.deckKey)?.name ?? (decks ? t("games.unknownDeckHere") : "…")),
    venueName: (game) => (game.venueKey && venues ? (findByKey(venues, game.venueKey)?.name ?? null) : null),
    tournamentText: (game) =>
      game.tournamentName ? [game.tournamentName, roundLabel(game)].filter(Boolean).join(" · ") : t("games.casual"),
  };
}

const byText = (a: string, b: string) => compareText(a, b);

/** Un comparateur par colonne du tableau ; l'ordre décroissant s'obtient en inversant la liste. */
const COMPARATORS: Record<SortColumn, (a: LocalGame, b: LocalGame, lookups: Lookups) => number> = {
  date: (a, b) => (a.playedAt < b.playedAt ? -1 : a.playedAt > b.playedAt ? 1 : 0),
  deck: (a, b, lookups) => byText(lookups.deckName(a), lookups.deckName(b)),
  tournament: (a, b, lookups) => byText(lookups.tournamentText(a), lookups.tournamentText(b)),
  venue: (a, b, lookups) => byText(lookups.venueName(a) ?? "", lookups.venueName(b) ?? ""),
  result: (a, b) =>
    (a.me.victoryPoints ?? -1) - (b.me.victoryPoints ?? -1) ||
    Number(a.me.gameWin === true) - Number(b.me.gameWin === true),
};

function compareGames(column: SortColumn, lookups: Lookups) {
  const compare = COMPARATORS[column];
  return (a: LocalGame, b: LocalGame): number => compare(a, b, lookups);
}

/** Ligne mobile : lien vers le détail. */
function GameItem({ game, lookups }: { game: LocalGame; lookups: Lookups }) {
  const meta = [timeOfDay(game.playedAt), lookups.venueName(game), t("games.playerCount", { count: game.playerCount })]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="play-card" data-testid="game-item" data-game-key={game.key} data-pending={game.pending}>
      <Link to={{ name: "game", key: game.key }} className="play-card__link" data-testid="game-link">
        <span className="play-card__main">
          <span className="play-card__name">
            {lookups.deckName(game)}
            <VersionMark game={game} />
          </span>
          <span className="play-card__meta">{lookups.tournamentText(game)}</span>
          <span className="play-card__meta">{meta}</span>
          {game.pending && (
            <span className="row__pending" data-testid="pending-badge">
              <ClockCountdownIcon size={14} />
              {t("games.pendingSync")}
            </span>
          )}
        </span>
        <ResultMark victoryPoints={game.me.victoryPoints} gameWin={game.me.gameWin} data-testid="game-result" />
      </Link>
    </li>
  );
}

/** Feuille « Deck, lieu » du mobile (écran 12) : deux listes simples, appliquées aussitôt. */
function GameFilterSheet({
  decks,
  venues,
  deckKey,
  venueKey,
  onDeckChange,
  onVenueChange,
  onClose,
}: {
  decks: LocalDeck[];
  venues: LocalVenue[];
  deckKey: DeckKey | null;
  venueKey: ResourceKey | null;
  onDeckChange: (key: DeckKey | null) => void;
  onVenueChange: (key: ResourceKey | null) => void;
  onClose: () => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={`${id}-title`} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="game-filters-sheet">
      <BackRow label={t("games.gamesTitle")} onClick={onClose} />
      <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="sheet__title">
        {t("games.filterGames")}
      </h2>
      <div className="field">
        <label htmlFor={`${id}-deck`}>{t("games.deck")}</label>
        <select
          id={`${id}-deck`}
          className="underline-field"
          value={deckKey ?? ""}
          onChange={(event) => onDeckChange(event.target.value === "" ? null : (event.target.value as DeckKey))}
          data-testid="game-filter-deck"
        >
          <option value="">{t("games.allDecks")}</option>
          {decks.map((deck) => (
            <option key={deck.key} value={deck.key}>
              {deck.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-venue`}>{t("games.venue")}</label>
        <select
          id={`${id}-venue`}
          className="underline-field"
          value={venueKey ?? ""}
          onChange={(event) =>
            onVenueChange(event.target.value === "" ? null : (event.target.value as ResourceKey))
          }
          data-testid="game-filter-venue"
        >
          <option value="">{t("games.allVenues")}</option>
          {venues.map((venue) => (
            <option key={venue.key} value={venue.key}>
              {venue.name}
            </option>
          ))}
        </select>
      </div>
      <div className="sheet-form__footer">
        <Pill onClick={onClose} data-testid="game-filters-done">
          {t("games.done")}
        </Pill>
      </div>
    </Sheet>
  );
}

/** Liste des parties groupées par jour (mobile). */
function DayGroups({ games, lookups }: { games: LocalGame[]; lookups: Lookups }) {
  const groups: Array<{ day: string; heading: string; games: LocalGame[] }> = [];
  for (const game of games) {
    const day = dayKey(game.playedAt);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.games.push(game);
    else groups.push({ day, heading: dayHeading(game.playedAt), games: [game] });
  }
  return (
    <div data-testid="game-list">
      {groups.map((group) => (
        <section key={group.day} className="play-day-group" data-testid="game-day">
          <h3 className="play-day">{group.heading}</h3>
          <ul className="play-cards">
            {group.games.map((game) => (
              <GameItem key={game.key} game={game} lookups={lookups} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Tableau triable du bureau : une ligne sélectionne la partie du panneau de droite. */
function GamesTable({
  games,
  lookups,
  selectedKey,
  sort,
  onSort,
  onSelect,
}: {
  games: LocalGame[];
  lookups: Lookups;
  selectedKey: ResourceKey | null;
  sort: { column: SortColumn; dir: SortDir };
  onSort: (column: SortColumn) => void;
  onSelect: (key: ResourceKey) => void;
}) {
  return (
    <div className="games-table" data-testid="game-table-desktop">
      <div className="games-table__row games-table__row--head">
        {COLUMNS.map((column) => (
          <span
            key={column.key}
            className={`games-table__cell games-table__cell--head${column.key === "result" ? " games-table__cell--end" : ""}`}
            aria-sort={sort.column === column.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
          >
            <button
              type="button"
              className="stock-table__sort"
              onClick={() => onSort(column.key)}
              data-testid={`game-sort-${column.key}`}
            >
              {column.label}
              {sort.column === column.key &&
                (sort.dir === "asc" ? <CaretUpIcon size={12} /> : <CaretDownIcon size={12} />)}
            </button>
          </span>
        ))}
      </div>
      <ul className="list" data-testid="game-list">
        {games.map((game) => (
          <li
            key={game.key}
            data-testid="game-item"
            data-game-key={game.key}
            data-pending={game.pending}
            data-selected={selectedKey === game.key}
          >
            <button
              type="button"
              className="games-table__row games-table__row--body"
              aria-current={selectedKey === game.key ? "true" : undefined}
              onClick={() => onSelect(game.key)}
              data-testid="game-select"
            >
              <span className="games-table__cell">
                {shortDateTime(game.playedAt)}
                {game.pending && (
                  <ClockCountdownIcon size={13} className="games-table__pending" data-testid="pending-badge" aria-label={t("games.pendingSync")} />
                )}
              </span>
              <span className="games-table__cell games-table__cell--strong">
                {lookups.deckName(game)}
                <VersionMark game={game} />
              </span>
              <span className={game.tournamentName ? "games-table__cell" : "games-table__cell games-table__cell--muted"}>
                {lookups.tournamentText(game)}
              </span>
              <span className="games-table__cell">{lookups.venueName(game) ?? "—"}</span>
              <span className="games-table__cell games-table__cell--end">
                <ResultMark victoryPoints={game.me.victoryPoints} gameWin={game.me.gameWin} data-testid="game-result" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Parties : liste locale groupée par jour (mobile, écran 12) ou tableau triable avec détail
 * à droite (bureau, d10). Le sélecteur « Parties | Tournois » est une route à part.
 *
 * Filtres : onglets Toutes / Tournoi / Amicale et feuille « Deck, lieu » au mobile ; trois
 * sélecteurs texte au bureau, sur le même état. La saisie (`GameForm`) s'ouvre par la
 * pilule « Nouvelle partie », par `N`, ou par l'intention de route
 * `#/parties?action=nouvelle`, consommée une seule fois.
 */
export function GamesPage({ intent }: { intent?: GamesIntent } = {}) {
  const tabsName = useId();
  const isDesktop = useIsDesktop();
  const [type, setType] = useState<GameType>("all");
  const [deckFilter, setDeckFilter] = useState<DeckKey | null>(null);
  const [venueFilter, setVenueFilter] = useState<ResourceKey | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [detailEditing, setDetailEditing] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ResourceKey | null>(null);
  const [sort, setSort] = useState<{ column: SortColumn; dir: SortDir }>({ column: "date", dir: "desc" });

  const games = useLocalGames(gamesQuery(type, deckFilter, venueFilter));
  const allGames = useLocalGames();
  const tournaments = useLocalTournaments();
  const decks = useLocalDecks({ state: "all" });
  const venues = useLocalVenues();
  const lookups = useMemo(() => makeLookups(decks, venues), [decks, venues]);

  // Intention portée par l'adresse (`#/parties?action=nouvelle`) : ouvre la saisie puis la
  // retire de l'adresse (`consumeIntent`), comme `DecksPage`.
  const [seenIntent, setSeenIntent] = useState<GamesIntent | undefined>(undefined);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "new") setCreating(true);
  }
  useEffect(() => {
    if (intent) consumeIntent({ name: "games", intent });
  }, [intent]);

  // Lot 20 : la partie reçue en tête de file s'ouvre quand aucune autre feuille n'est ouverte.
  const received = useReceivedHead(creating || filtersOpen || detailEditing);
  const entering = creating || received !== undefined;

  const sorted = useMemo(() => {
    if (!games) return undefined;
    const ordered = [...games].sort(compareGames(sort.column, lookups));
    return sort.dir === "desc" ? ordered.reverse() : ordered;
  }, [games, sort, lookups]);

  const selectedGame = useMemo(
    () => (sorted ? ((selectedKey && findByKey(sorted, selectedKey)) || sorted[0] || null) : null),
    [sorted, selectedKey],
  );

  const toggleSort = (column: SortColumn) =>
    setSort((current) =>
      column === current.column
        ? { column, dir: current.dir === "asc" ? "desc" : "asc" }
        : { column, dir: column === "date" || column === "result" ? "desc" : "asc" },
    );

  // `N` ouvre la saisie ; inactif pendant qu'une feuille est ouverte (elle a ses propres raccourcis).
  useKeyboardShortcuts([{ keys: ["n"], onTrigger: () => setCreating(true), legend: t("games.newGame") }], {
    enabled: !entering && !filtersOpen && !detailEditing,
  });

  const filtered = isGameFiltered(type, deckFilter, venueFilter);
  const total = allGames?.length;

  const typeTabs: ReactNode = (
    <fieldset className="tabs tabs--fieldset" aria-label={t("games.gameType")} data-testid="game-type-tabs">
      {TYPES.map((option) => (
        <label key={option.value} className="tab-option">
          <input
            type="radio"
            name={tabsName}
            value={option.value}
            checked={type === option.value}
            onChange={() => setType(option.value)}
          />
          <span className="tab-option__label">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );

  const desktopFilters = (
    <GameFilters
      type={type}
      setType={setType}
      deckFilter={deckFilter}
      setDeckFilter={setDeckFilter}
      venueFilter={venueFilter}
      setVenueFilter={setVenueFilter}
      decks={decks}
      venues={venues}
    />
  );

  const emptyAll = games !== undefined && games.length === 0 && !filtered;

  return (
    <div className="page page--with-floating page--games" data-testid="games-page">
      <div className="decks-header play-header">
        <div>
          <h2 className="page-title">{t("games.gamesTitle")}</h2>
          <p className="page-meta" data-testid="games-count">
            {games ? t("games.gameCount", { count: games.length }) : "…"}
            {isDesktop && tournaments ? ` · ${t("games.tournamentCount", { count: tournaments.length })}` : ""}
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
              data-testid="games-new-desktop"
              aria-keyshortcuts="n"
              onClick={() => setCreating(true)}
            >
              <PlusIcon size={16} />
              {t("games.newGame")}
              {/* i18n-ignore: keyboard key */}
              <Kbd>N</Kbd>
            </button>
          )}
        </div>
      </div>

      {!isDesktop && <PasteGameLink />}

      <div className="games-toolbar">
        <PlaySwitcher active="games" gameCount={total} tournaments={tournaments} />
      </div>

      <div className="play-grid">
        <div className="play-list">
          {isDesktop && (
            <div className="play-listbar">
              {desktopFilters}
              <PasteGameLink />
            </div>
          )}
          {!isDesktop && (
            <div className="filter-row">
              {typeTabs}
              <button
                type="button"
                className="btn-text games-filter-button"
                onClick={() => setFiltersOpen(true)}
                data-testid="game-filters-open"
              >
                <FunnelIcon size={16} />
                {t("games.deckVenueFilter")}
              </button>
            </div>
          )}

          {sorted === undefined ? (
            <LoadingState variant={isDesktop ? "table" : "list"} caption={t("games.readingGames")} />
          ) : emptyAll ? (
            <div className="empty-state" data-testid="games-empty">
              <h3 className="empty-state__title">{t("games.noGamesTitle")}</h3>
              <p className="empty-state__body">{t("games.noGamesBody")}</p>
              <div className="empty-state__actions">
                <button
                  type="button"
                  className="btn btn-primary btn--pill"
                  data-testid="games-empty-create"
                  onClick={() => setCreating(true)}
                >
                  <PlusIcon size={18} />
                  {t("games.newGame")}
                </button>
              </div>
            </div>
          ) : sorted.length === 0 ? (
            <p className="empty-state__body" data-testid="games-no-match">
              {t("games.noGameMatches")}
            </p>
          ) : isDesktop ? (
            <GamesTable
              games={sorted}
              lookups={lookups}
              selectedKey={selectedGame?.key ?? null}
              sort={sort}
              onSort={toggleSort}
              onSelect={setSelectedKey}
            />
          ) : (
            <DayGroups games={sorted} lookups={lookups} />
          )}
        </div>

        {isDesktop && (
          <div className="play-panel" data-testid="games-detail">
            {selectedGame ? (
              <GameDetail
                key={selectedGame.key}
                game={selectedGame}
                dense
                shortcuts={!entering}
                onEditingChange={setDetailEditing}
              />
            ) : (
              <p className="empty-state__body" data-testid="games-detail-empty">
                {t("games.noGameToShow")}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="floating-actions">
        <Pill onClick={() => setCreating(true)} data-testid="game-add">
          <PlusIcon size={20} />
          {t("games.newGame")}
        </Pill>
      </div>

      {filtersOpen && !isDesktop && (
        <GameFilterSheet
          decks={decks ?? []}
          venues={venues ?? []}
          deckKey={deckFilter}
          venueKey={venueFilter}
          onDeckChange={setDeckFilter}
          onVenueChange={setVenueFilter}
          onClose={() => setFiltersOpen(false)}
        />
      )}
      {creating && <GameForm onClose={() => setCreating(false)} onSaved={setSelectedKey} />}
      <ReceivedSlot head={received} onSaved={setSelectedKey} />
    </div>
  );
}

/** Lecture locale des parties selon les filtres de la page. */
function gamesQuery(type: GameType, deckFilter: DeckKey | null, venueFilter: ResourceKey | null) {
  return {
    casual: type === "all" ? undefined : type === "casual",
    deckKey: deckFilter ?? undefined,
    venueKey: venueFilter ?? undefined,
  };
}

function isGameFiltered(type: GameType, deckFilter: DeckKey | null, venueFilter: ResourceKey | null): boolean {
  return type !== "all" || deckFilter !== null || venueFilter !== null;
}

/** Filtres du bureau : type, deck et lieu, sur le même état que les onglets mobiles. */
function GameFilters({
  type,
  setType,
  deckFilter,
  setDeckFilter,
  venueFilter,
  setVenueFilter,
  decks,
  venues,
}: {
  type: GameType;
  setType: (type: GameType) => void;
  deckFilter: DeckKey | null;
  setDeckFilter: (key: DeckKey | null) => void;
  venueFilter: ResourceKey | null;
  setVenueFilter: (key: ResourceKey | null) => void;
  decks: LocalDeck[] | undefined;
  venues: LocalVenue[] | undefined;
}) {
  return (
    <div className="games-filters" data-testid="game-filters">
      <label className="filter-select">
        <span>{t("games.filterTypeLabel")}</span>
        <select
          value={type}
          onChange={(event) => setType(event.target.value as GameType)}
          aria-label={t("games.type")}
          data-testid="game-filter-type"
        >
          {TYPES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.inline}
            </option>
          ))}
        </select>
      </label>
      <label className="filter-select">
        <span>{t("games.filterDeckLabel")}</span>
        <select
          value={deckFilter ?? ""}
          onChange={(event) => setDeckFilter(event.target.value === "" ? null : (event.target.value as DeckKey))}
          aria-label={t("games.deck")}
          data-testid="game-filter-deck"
        >
          <option value="">{t("games.filterAllInline")}</option>
          {(decks ?? []).map((deck) => (
            <option key={deck.key} value={deck.key}>
              {deck.name}
            </option>
          ))}
        </select>
      </label>
      <label className="filter-select">
        <span>{t("games.filterVenueLabel")}</span>
        <select
          value={venueFilter ?? ""}
          onChange={(event) =>
            setVenueFilter(event.target.value === "" ? null : (event.target.value as ResourceKey))
          }
          aria-label={t("games.venue")}
          data-testid="game-filter-venue"
        >
          <option value="">{t("games.filterAllInline")}</option>
          {(venues ?? []).map((venue) => (
            <option key={venue.key} value={venue.key}>
              {venue.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** « v2 » à côté du nom du deck (d28) : la version jouée, quand la liste est figée (Lot 8). */
function VersionMark({ game }: { game: LocalGame }) {
  const number = game.me.deckVersionNumber;
  // i18n-ignore: version mark
  return number === null ? null : <span className="version-mark"> v{number}</span>;
}
