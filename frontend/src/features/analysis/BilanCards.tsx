import { useState, type ReactNode } from "react";
import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import type { DeckKey } from "../../offline/vtes";
import {
  averageVp,
  formatAverage,
  formatPoints,
  gamesCount,
  gameWinsLine,
  nextSort,
  pointsLine,
  sortGroups,
  type DeckGroup,
  type GameFact,
  type Group,
  type GroupColumn,
  type GroupSort,
} from "./bilanModel";
import { ArchetypeTag, ClanMark, FactLine, StatBars } from "./BilanParts";
import type { Decorate } from "./bilanView";
import { VersionLine } from "./VersionLine";
import "../games/playModule.css";
import "../games/tournamentPage.css";
import "./bilan.css";
import { rich } from "../../i18n/rich";
import { t } from "../../i18n/translate";

const SORTS: ReadonlyArray<{ column: GroupColumn; label: string }> = [
  { column: "games", label: t("analysis.sortGames") },
  { column: "gameWins", label: "GW" },
  { column: "victoryPoints", label: "VP" },
  { column: "average", label: t("analysis.sortAverage") },
  { column: "label", label: t("analysis.sortName") },
];

/** « Trier par » du bureau : second clic, ordre inverse. */
function SortRow({ sort, onSort }: { sort: GroupSort | null; onSort: (column: GroupColumn) => void }) {
  return (
    <div className="bilan-sort" role="group" aria-label={t("analysis.sortBy")}>
      <span aria-hidden="true">{t("analysis.sortBy")}</span>
      {SORTS.map(({ column, label }) => {
        const active = sort?.column === column;
        return (
          <button key={column} type="button" aria-pressed={active} onClick={() => onSort(column)} data-testid={`bilan-sort-${column}`}>
            {label}
            {active && (
              <>
                <span aria-hidden="true"> {sort.descending ? "↓" : "↑"}</span>
                <span className="sr-only">
                  {t(sort.descending ? "analysis.orderDescending" : "analysis.orderAscending")}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Une ligne d'un axe : nom et parties à gauche, GW et VP à droite, les deux barres dessous. */
function GroupCard({
  group,
  decorate,
  compact,
  selected,
  onSelect,
  toggle,
  children,
}: {
  group: Group;
  decorate: Decorate;
  compact: boolean;
  selected: boolean;
  /** Au bureau, la carte choisit ce que montre le panneau. */
  onSelect: (() => void) | null;
  toggle?: ReactNode;
  children?: ReactNode;
}) {
  const { stats } = group;
  const decoration = decorate(group);
  const classes = ["play-card", "bilan-card", compact && "bilan-card--compact", onSelect && "bilan-card--selectable"];
  return (
    <li
      className={classes.filter(Boolean).join(" ")}
      {...(onSelect
        ? { "data-testid": "bilan-table-row", "data-selected": selected, onClick: onSelect }
        : { "data-testid": "bilan-row" })}
      data-group={group.key}
      data-games={stats.games}
      data-game-wins={stats.gameWins}
    >
      {onSelect && (
        <button
          type="button"
          className="bilan-card__select"
          aria-label={t("analysis.viewGamesOf", { label: group.label })}
          aria-current={selected ? "true" : undefined}
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
          data-testid="bilan-table-select"
        />
      )}
      <div className="bilan-card__line">
        {toggle}
        <span className="bilan-card__main">
          <span className="bilan-card__head">
            {decoration.clan && <ClanMark clan={decoration.clan} />}
            <span className={group.unknown ? "play-card__name bilan-row__name--unknown" : "play-card__name"}>{group.label}</span>
            {decoration.archetype && <ArchetypeTag archetype={decoration.archetype} />}
            {decoration.sub && <span className="play-card__meta">{decoration.sub}</span>}
          </span>
          <span className="play-card__meta" data-testid="bilan-row-meta">
            {rich("analysis.rowMeta", {
              games: gamesCount(stats.games),
              average: <span data-testid="bilan-row-average">{formatAverage(averageVp(stats))}</span>,
            })}
          </span>
        </span>
        <span className="bilan-card__figures">
          <span className="result-mark__value">
            {stats.gameWins}
            {/* i18n-ignore: GW is the same in every language */}
            <small> GW</small>
          </span>
          {/* i18n-ignore: VP is the same in every language */}
          <span className="play-card__meta">{formatPoints(stats.victoryPoints)} VP</span>
        </span>
      </div>
      {!compact && <StatBars stats={stats} />}
      {children && <div onClick={(event) => event.stopPropagation()}>{children}</div>}
    </li>
  );
}

/** La ligne choisie au bureau : son axe et sa clé, relues dans les groupes à chaque rendu. */
export interface Selection {
  axis: string;
  key: string;
}

export interface CardSelection {
  current: Selection | null;
  onSelect: (selection: Selection) => void;
}

/**
 * Les groupes d'un axe, en cartes. Avec `selection` (bureau), une carte choisit
 * le panneau et la liste se trie ; sans, elle ne fait que se lire. Un deck
 * déplie ses versions (« inconnu » reste en dernier).
 */
export function GroupCards({
  axis,
  groups,
  decorate,
  compact = false,
  selection,
  now,
  testId,
}: {
  axis: string;
  groups: readonly Group[];
  decorate: Decorate;
  compact?: boolean;
  selection: CardSelection | null;
  now: Date;
  testId: string;
}) {
  const [sort, setSort] = useState<GroupSort | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <div className="play-list" data-testid={testId}>
      {selection && !compact && groups.length > 1 && (
        <SortRow sort={sort} onSort={(column) => setSort(nextSort(sort, column))} />
      )}
      <ul className="play-cards">
        {sortGroups(groups, sort).map((group) => {
          const versions = group.unknown ? undefined : (group as DeckGroup).versions;
          const expanded = versions !== undefined && open.has(group.key);
          return (
            <GroupCard
              key={group.key}
              group={group}
              decorate={decorate}
              compact={compact}
              selected={selection?.current?.axis === axis && selection.current.key === group.key}
              onSelect={selection ? () => selection.onSelect({ axis, key: group.key }) : null}
              toggle={
                versions && (
                  <button
                    type="button"
                    className="bilan-row__toggle bilan-card__toggle"
                    aria-expanded={expanded}
                    aria-label={t("analysis.versionsOf", { label: group.label })}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle(group.key);
                    }}
                    data-testid="bilan-deck-toggle"
                  >
                    {expanded ? <CaretDownIcon size={16} /> : <CaretRightIcon size={16} />}
                  </button>
                )
              }
            >
              {expanded && (
                <ul className="bilan-versions">
                  {versions.map((version) => (
                    <VersionLine key={version.key} deckKey={group.key as DeckKey} version={version} now={now} />
                  ))}
                </ul>
              )}
            </GroupCard>
          );
        })}
      </ul>
    </div>
  );
}

/** Parties montrées d'emblée : le panneau est toujours ouvert, il ne doit pas allonger la page. */
const FIRST_FACTS = 8;

/** Panneau de droite : le groupe choisi, son bilan et ses parties, la plus récente d'abord. */
export function SelectionPanel({
  axis,
  title,
  group,
  deckName,
}: {
  axis: string;
  title: string;
  group: Group;
  deckName: (fact: GameFact) => string | null;
}) {
  const [all, setAll] = useState(false);
  const facts = [...group.facts].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  const shown = all ? facts : facts.slice(0, FIRST_FACTS);
  return (
    <aside className="play-panel bilan-panel" aria-label={t("analysis.panelAria", { label: group.label })} data-testid="bilan-panel">
      <div>
        <p className="kicker">{title}</p>
        <h3 className="bilan-panel__title" data-testid="bilan-panel-title">
          {group.label}
        </h3>
        <p className="game-hero__meta">
          {gameWinsLine(group.stats)} · {pointsLine(group.stats)}
        </p>
      </div>
      <ul className="round-cards">
        {shown.map((fact) => (
          <FactLine key={fact.key} fact={fact} deckName={deckName(fact)} ownDeck={axis === "deck"} />
        ))}
      </ul>
      {shown.length < facts.length && (
        <button type="button" className="btn btn-secondary" onClick={() => setAll(true)} data-testid="bilan-panel-all">
          {t("analysis.viewAllGames", { count: facts.length })}
        </button>
      )}
      {axis === "deck" && !group.unknown && (
        <Link to={{ name: "deck", key: group.key as DeckKey }} className="btn btn-secondary" data-testid="bilan-panel-deck">
          {t("analysis.openDeck")}
        </Link>
      )}
    </aside>
  );
}
