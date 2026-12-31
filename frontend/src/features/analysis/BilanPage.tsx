import { useMemo, useState } from "react";
import { AddressBookIcon, PlusIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { LoadingState } from "../../components/Loading";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useLocalTournaments, type DeckKey, type ResourceKey } from "../../offline/vtes";
import "../games/gamePage.css";
import { PlaySwitcher } from "../games/PlaySwitcher";
import {
  bilanSummary,
  deckAxis,
  DEFAULT_BILAN_FILTERS,
  filterFacts,
  monthAxis,
  opponentAxis,
  pointsLine,
  positionAxis,
  tournamentsLine,
  venueAxis,
  type BilanFilters,
  type GameFact,
  type Group,
} from "./bilanModel";
import { AxisChips, PositionBody, PositionControls } from "./BilanAxes";
import { GroupCards, SelectionPanel, type Selection } from "./BilanCards";
import { BilanFilterBar, BilanFilterLine, BilanFilterSheet } from "./BilanFilters";
import {
  DEFAULT_POSITION_STATE,
  filtersSummary,
  noDecoration,
  positionDecoration,
  type Decorate,
  type PositionState,
} from "./bilanView";
import { BarsLegend } from "./BilanParts";
import { useBilanData, type BilanData } from "./useBilanData";
import { t } from "../../i18n/translate";

type AxisKey = "deck" | "position" | "opponents" | "venue" | "month";
const AXES: readonly AxisKey[] = ["deck", "position", "opponents", "venue", "month"];
const AXIS_LABELS: Record<AxisKey, string> = {
  deck: t("analysis.axisDecks"),
  position: t("analysis.axisPosition"),
  opponents: t("analysis.axisOpponents"),
  venue: t("analysis.axisVenues"),
  month: t("analysis.axisMonths"),
};
/** Le nom d'un seul élément de l'axe, en tête du panneau, et l'identifiant de sa liste. */
const LISTS: Record<Exclude<AxisKey, "position">, { title: string; testId: string }> = {
  deck: { title: t("analysis.deck"), testId: "bilan-axis-deck" },
  opponents: { title: t("analysis.opponent"), testId: "bilan-axis-opponents" },
  venue: { title: t("analysis.venue"), testId: "bilan-axis-venue" },
  month: { title: t("analysis.month"), testId: "bilan-axis-month" },
};
const POSITION_TITLES: Record<PositionState["near"] | PositionState["far"], string> = {
  prey: t("analysis.myPrey"),
  predator: t("analysis.myPredator"),
  grandPrey: t("analysis.grandPreyTitle"),
  grandPredator: t("analysis.grandPredatorTitle"),
};

/** Les axes calculés sur les parties filtrées, et la décoration de leurs lignes. */
function useAxes(data: BilanData, facts: readonly GameFact[]) {
  return useMemo(() => {
    const deckDecoration: Decorate = (group) =>
      group.unknown
        ? {}
        : {
            clan: data.deckClan(group.key as DeckKey),
            archetype: data.deckOf(group.key as DeckKey)?.archetype ?? null,
          };
    const venueDecoration: Decorate = (group) =>
      group.unknown ? {} : { sub: data.venueOf(group.key as ResourceKey)?.city ?? null };
    return {
      deck: deckAxis(facts, data.deckName),
      venue: venueAxis(facts, data.venueName),
      month: monthAxis(facts),
      opponents: opponentAxis(facts, data.playerName),
      deckDecoration,
      venueDecoration,
    };
  }, [data, facts]);
}

/** Les Game Wins en grand, puis les VP et les tournois ; jamais de pourcentage (P8). */
function Summary({ facts }: { facts: readonly GameFact[] }) {
  const summary = bilanSummary(facts);
  return (
    <div data-testid="bilan-summary">
      <h3 className="game-hero__result" data-testid="bilan-summary-games">
        <span className="game-hero__vp">
          {summary.gameWins}
          <small> {t("analysis.gwOutOf", { count: summary.games })}</small>
        </span>
      </h3>
      <p className="game-hero__meta">
        <span data-testid="bilan-summary-points">{pointsLine(summary)}</span>
        {" · "}
        <span data-testid="bilan-summary-tournaments">{tournamentsLine(summary)}</span>
      </p>
    </div>
  );
}

function NoGames() {
  return (
    <div className="empty-state" data-testid="bilan-empty">
      <h3 className="empty-state__title">{t("analysis.nothingYet")}</h3>
      <p className="empty-state__body">{t("analysis.nothingYetBody")}</p>
      <div className="empty-state__actions">
        <Link to={{ name: "games", intent: "new" }} className="btn btn-primary btn--pill" data-testid="bilan-empty-new">
          <PlusIcon size={18} />
          {t("analysis.newGame")}
        </Link>
      </div>
    </div>
  );
}

function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="empty-state" data-testid="bilan-no-match">
      <p className="empty-state__body">{t("analysis.noGameMatches")}</p>
      <div className="empty-state__actions">
        <button type="button" className="btn btn-secondary" onClick={onClear} data-testid="bilan-no-match-clear">
          {t("analysis.clearFilters")}
        </button>
      </div>
    </div>
  );
}

/** Les listes affichées par l'axe Position : la position proche, puis la lointaine si elle est dépliée. */
function positionLists(facts: readonly GameFact[], state: PositionState): AxisList[] {
  const list = (position: PositionState["near"] | PositionState["far"]): AxisList => ({
    axis: `${position}-${state.grouping}`,
    title: POSITION_TITLES[position],
    groups: positionAxis(facts, position, state.grouping).groups,
  });
  return state.farOpen ? [list(state.near), list(state.far)] : [list(state.near)];
}

interface AxisList {
  axis: string;
  title: string;
  groups: readonly Group[];
}

/** La ligne choisie si elle est encore affichée, sinon la première : le panneau n'est jamais vide. */
function selectedGroup(lists: readonly AxisList[], selection: Selection | null) {
  for (const list of lists) {
    const group = list.axis === selection?.axis && list.groups.find(({ key }) => key === selection.key);
    if (group) return { ...list, group };
  }
  const first = lists.find((list) => list.groups.length > 0);
  return first ? { ...first, group: first.groups[0] } : null;
}

/** Un axe à la fois, en cartes ; au bureau, la carte choisie ouvre ses parties à droite. */
function Axes({ data, facts, isDesktop, now }: { data: BilanData; facts: readonly GameFact[]; isDesktop: boolean; now: Date }) {
  const [axis, setAxis] = useState<AxisKey>("deck");
  const [position, setPosition] = useState<PositionState>(DEFAULT_POSITION_STATE);
  const [selection, setSelection] = useState<Selection | null>(null);
  const axes = useAxes(data, facts);
  const lists = axis === "position" ? positionLists(facts, position) : [{ axis, title: LISTS[axis].title, groups: axes[axis] }];
  const selected = isDesktop ? selectedGroup(lists, selection) : null;
  const cardSelection = isDesktop
    ? { current: selected && { axis: selected.axis, key: selected.group.key }, onSelect: setSelection }
    : null;
  const decorations: Record<Exclude<AxisKey, "position">, Decorate> = {
    deck: axes.deckDecoration,
    venue: axes.venueDecoration,
    opponents: noDecoration,
    month: noDecoration,
  };
  return (
    <>
      <AxisChips testId="bilan-axis-tab" options={AXES} labels={AXIS_LABELS} value={axis} onChange={setAxis} />
      <div className="play-grid">
        <div className="play-list">
          {axis === "opponents" && <p className="bilan-note">{t("analysis.opponentsNote")}</p>}
          {axis === "position" ? (
            <>
              <PositionControls state={position} onChange={setPosition} />
              <PositionBody
                facts={facts}
                state={position}
                onChange={setPosition}
                renderGroups={(result, far) => (
                  <GroupCards
                    axis={`${far ? position.far : position.near}-${position.grouping}`}
                    groups={result.groups}
                    decorate={positionDecoration(position.grouping)}
                    compact={far}
                    selection={cardSelection}
                    now={now}
                    testId={far ? "bilan-far-list" : "bilan-position-list"}
                  />
                )}
              />
            </>
          ) : (
            <GroupCards
              key={axis}
              axis={axis}
              groups={axes[axis]}
              decorate={decorations[axis]}
              selection={cardSelection}
              now={now}
              testId={LISTS[axis].testId}
            />
          )}
          <BarsLegend />
        </div>
        {selected && (
          <SelectionPanel
            key={`${selected.axis}:${selected.group.key}`}
            axis={selected.axis}
            title={selected.title}
            group={selected.group}
            deckName={(fact) => (fact.deckKey ? data.deckName(fact.deckKey) : null)}
          />
        )}
      </div>
    </>
  );
}

/**
 * Bilan (Lot 8, D2 ; 1b-46 à 1b-58, d25, d34), troisième segment de l'onglet
 * Parties (`#/bilan`). Calculé sur l'appareil à partir du miroir (P9), hors
 * ligne comme le reste ; jamais de pourcentage (P8). `initialDeck` vient de
 * « Voir dans le bilan » (`#/bilan?deck=<clé>`).
 */
export function BilanPage({ initialDeck }: { initialDeck: DeckKey | null }) {
  const isDesktop = useIsDesktop();
  const data = useBilanData();
  const tournaments = useLocalTournaments();
  const [now] = useState(() => new Date());
  const [filters, setFilters] = useState<BilanFilters>({ ...DEFAULT_BILAN_FILTERS, deckKey: initialDeck });
  const [sheetOpen, setSheetOpen] = useState(false);
  const facts = useMemo(() => (data ? filterFacts(data.facts, filters, now) : []), [data, filters, now]);


  return (
    <div className="page page--games" data-testid="bilan-page">
      <div className="bilan-main">
        <div className="decks-header play-header">
          <div>
            <h2 className="page-title">{t("analysis.gamesTitle")}</h2>
            <p className="page-meta">{t("analysis.statsTitle")}</p>
          </div>
          <div className="play-header__actions">
            <Link to={{ name: "notebook" }} className="btn btn-secondary" data-testid="notebook-open">
              <AddressBookIcon size={16} />
              {t("analysis.addressBook")}
            </Link>
          </div>
        </div>
        <div className="games-toolbar">
          <PlaySwitcher active="bilan" gameCount={data?.games.length} tournaments={tournaments} />
        </div>

        {!data ? (
          <LoadingState variant={isDesktop ? "table" : "list"} caption={t("analysis.readingGames")} />
        ) : data.facts.length === 0 ? (
          <NoGames />
        ) : (
          <>
            {isDesktop ? (
              <BilanFilterBar
                filters={filters}
                onChange={setFilters}
                decks={data.playedDecks}
                deckClan={data.deckClan}
                now={now}
              />
            ) : (
              <BilanFilterLine summary={filtersSummary(filters, data.deckName)} onOpen={() => setSheetOpen(true)} />
            )}
            {facts.length === 0 ? (
              <NoMatch onClear={() => setFilters(DEFAULT_BILAN_FILTERS)} />
            ) : (
              <>
                <Summary facts={facts} />
                <Axes data={data} facts={facts} isDesktop={isDesktop} now={now} />
              </>
            )}
          </>
        )}
      </div>

      {sheetOpen && data && (
        <BilanFilterSheet
          filters={filters}
          onApply={(next) => {
            setFilters(next);
            setSheetOpen(false);
          }}
          onClose={() => setSheetOpen(false)}
          facts={data.facts}
          decks={data.playedDecks}
          deckClan={data.deckClan}
          now={now}
        />
      )}
    </div>
  );
}
