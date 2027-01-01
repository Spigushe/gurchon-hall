import { useId, type CSSProperties, type ReactNode } from "react";
import { ClockCountdownIcon } from "@phosphor-icons/react";
import "./deckTablesAdvanced.css";
import { BorrowedMark, LentMark } from "../loans/LentMark";
import { borrowedQuantityOf, lentQuantityOf } from "../loans/loansModel";
import { GlyphIcon } from "../../components/glyphs/Glyph";
import {
  ADVANCED_GLYPH,
  clanGlyph,
  costGlyph,
  costLabel,
  disciplineGlyph,
  disciplineLabel,
  typeGlyph,
} from "../../components/glyphs/glyphs";
import { ALIGNED_DISCIPLINE_COLUMNS, disciplineSlots, packedDisciplineSlots, sectInitial } from "./deckTablesModel";
import type { CardDisciplineDetail } from "../../offline/vtes";
import type { CostTotal, CryptSection, DeckTableRow, DeckTables as Tables, LibraryGroup, LibrarySection } from "./deckTablesModel";
import { formatNumber } from "../../i18n/format";
import { t } from "../../i18n/translate";

/**
 * Tableaux crypte / bibliothèque d'un deck (lot Affichage des decks, handoff
 * `docs/lots/07c-affichage-decks/handoff/DECKS.md`). Sans état : le calcul vient de
 * `buildDeckTables`, et la version éditable du deckbuilder (D4) se branche
 * par les fonctions de rendu (quantité, nom, détail sous la ligne) sans que
 * la mise en page change.
 *
 * Des `div` à rôles ARIA (`table`, `row`, `columnheader`, `cell`) plutôt
 * qu'un `<table>` : chaque ligne est une grille CSS, ce qui ôterait sa
 * sémantique de tableau à un `<tr>` dans certains navigateurs. Une icône seule
 * dans sa cellule garde un nom accessible ; une icône inconnue laisse la
 * cellule vide, jamais une lettre brute (A4 du plan).
 */
export interface DeckTablesRenderers {
  /** Cellule de quantité ; par défaut « 2× ». */
  renderQuantity?: (row: DeckTableRow) => ReactNode;
  /** Contenu de la cellule de nom ; par défaut le nom en texte. */
  renderName?: (row: DeckTableRow) => ReactNode;
  /** Bloc rendu sous la ligne, sur toute la largeur (détail, D4). */
  renderDetail?: (row: DeckTableRow) => ReactNode;
  /**
   * Contrôle tout au bout à droite de la rangée (la poubelle de la ligne, D23), hors des colonnes : posé en
   * absolu dans la marge que la rangée réserve alors, il ne décale ni les icônes ni le clic sur le nom.
   */
  renderRowEnd?: (row: DeckTableRow) => ReactNode;
  /** Classe de plus sur une ligne (teinte « +N à l'instant »). */
  rowClassName?: (row: DeckTableRow) => string | undefined;
}

const formatDecimal = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });

function Disciplines({ disciplines }: { disciplines: readonly CardDisciplineDetail[] }) {
  return (
    <span className="deck-table__glyphs">
      {disciplines.map((discipline) => {
        const glyph = disciplineGlyph(discipline.code, discipline.superior);
        return glyph ? (
          <GlyphIcon
            key={discipline.code}
            glyph={glyph}
            label={disciplineLabel(discipline.name, discipline.superior, discipline.code)}
          />
        ) : null;
      })}
    </span>
  );
}

/**
 * Au téléphone, quand les disciplines passent sous le nom, elles ne sont plus
 * alignées : chaque vampire montre ses six premières, puis « … », qui porte
 * le nom des suivantes (Lot 13, retour sur D3).
 */
const MAX_STACKED_DISCIPLINES = 6;

const slotClass = (owned: boolean, overflow: boolean) =>
  ["deck-table__disc-slot", owned ? null : "deck-table__disc-slot--empty", overflow ? "deck-table__disc-slot--overflow" : null]
    .filter(Boolean)
    .join(" ");

/**
 * Disciplines d'un vampire rangées dans les colonnes de la crypte (P5, d'après
 * VDB) : une case par colonne, vide quand le vampire n'a pas la discipline.
 * Les cases au-delà de sa sixième discipline et le « … » sont toujours rendus ;
 * c'est la feuille de style qui choisit, selon la largeur de la section.
 */
function AlignedDisciplines({
  columns,
  packedSlots,
  disciplines,
}: {
  columns: readonly string[];
  packedSlots: number;
  disciplines: readonly CardDisciplineDetail[];
}) {
  const byCode = new Map(disciplines.map((discipline) => [discipline.code, discipline]));
  const label = (discipline: CardDisciplineDetail) =>
    disciplineLabel(discipline.name, discipline.superior, discipline.code);
  const slots = disciplineSlots(columns, new Set(byCode.keys()), packedSlots);
  const ownedCodes = slots.filter((code): code is string => code !== null);
  const hidden = ownedCodes.slice(MAX_STACKED_DISCIPLINES).flatMap((code) => {
    const discipline = byCode.get(code);
    return discipline ? [label(discipline)] : [];
  });
  return (
    <span className="deck-table__disc-grid" style={{ "--disc-cols": slots.length } as CSSProperties}>
      {slots.map((code, index) => {
        const discipline = code === null ? undefined : byCode.get(code);
        const glyph = discipline ? disciplineGlyph(discipline.code, discipline.superior) : null;
        const overflow = code !== null && ownedCodes.indexOf(code) >= MAX_STACKED_DISCIPLINES;
        return (
          <span key={index} className={slotClass(discipline !== undefined, overflow)}>
            {discipline && glyph && <GlyphIcon glyph={glyph} label={label(discipline)} />}
          </span>
        );
      })}
      {hidden.length > 0 && (
        <span
          className="deck-table__disc-more"
          role="img"
          aria-label={t("decks.otherDisciplines", { names: hidden.join(", ") })}
          title={hidden.join(", ")}
          data-testid="deck-table-disc-more"
        >
          …
        </span>
      )}
    </span>
  );
}

function Clans({ names }: { names: readonly string[] }) {
  return (
    <span className="deck-table__glyphs">
      {names.map((name) => {
        const glyph = clanGlyph(name);
        return glyph ? <GlyphIcon key={name} glyph={glyph} label={name} /> : null;
      })}
    </span>
  );
}

function Cost({ costType, value }: { costType: string | null; value: string | null }) {
  const glyph = costType && value ? costGlyph(costType, value) : null;
  return glyph ? <GlyphIcon glyph={glyph} label={t("decks.costLabelled", { cost: costLabel(costType, value) })} /> : null;
}

function NameCell({ row, renderName }: { row: DeckTableRow; renderName?: DeckTablesRenderers["renderName"] }) {
  return (
    <span className="deck-table__cell deck-table__name" role="cell">
      {renderName ? renderName(row) : <span className="deck-table__name-text">{row.name}</span>}
      <LentMark count={lentQuantityOf(row.lines)} />
      <BorrowedMark count={borrowedQuantityOf(row.lines)} />
      {row.facts?.card.advanced && (
        <span className="deck-table__advanced" data-testid="deck-card-advanced">
          <GlyphIcon glyph={ADVANCED_GLYPH} label={t("common.glyphAdvanced")} />
        </span>
      )}
      {row.pending && (
        <ClockCountdownIcon
          size={14}
          className="deck-table__pending"
          role="img"
          aria-label={t("decks.pendingSync")}
          data-testid="pending-badge"
        />
      )}
    </span>
  );
}

function QuantityCell({ row, renderQuantity }: { row: DeckTableRow; renderQuantity?: DeckTablesRenderers["renderQuantity"] }) {
  return (
    <span className="deck-table__cell deck-table__qty" role="cell">
      {renderQuantity ? renderQuantity(row) : `${row.quantity}×`}
    </span>
  );
}

/** Attributs communs d'une ligne : ce que les tests et les e2e lisent. */
const rowData = (row: DeckTableRow) => ({
  "data-testid": "deck-card",
  "data-card-id": row.cardId,
  "data-quantity": row.quantity,
  "data-proxy-quantity": row.proxyQuantity,
  "data-lines": row.lines.length,
  "data-pending": row.pending,
  // Une carte à une seule ligne se désigne aussi par sa langue et son
  // extension, comme avant le lot (assistant e2e `deckCardLine`).
  ...(row.lines.length === 1
    ? { "data-language": row.lines[0].languageCode, "data-card-set-id": row.lines[0].cardSetId }
    : {}),
});

function rowClass(base: string, index: number, row: DeckTableRow, renderers: DeckTablesRenderers) {
  const hasEnd = renderers.renderRowEnd ? "deck-table__row--has-end" : null;
  return [base, index % 2 === 0 ? `${base}--odd` : null, hasEnd, renderers.rowClassName?.(row)].filter(Boolean).join(" ");
}

function RowEnd({ row, renderRowEnd }: { row: DeckTableRow; renderRowEnd?: DeckTablesRenderers["renderRowEnd"] }) {
  const end = renderRowEnd?.(row);
  return end ? (
    <span className="deck-table__cell deck-table__row-end" role="cell">
      {end}
    </span>
  ) : null;
}

/**
 * Au téléphone, la crypte suit VDB (disciplines avant le nom, sur une ligne)
 * tant qu'elle a au plus ce nombre de colonnes de disciplines ; au-delà, les
 * disciplines passent sous le nom, qui garderait sinon moins de 60px (P5).
 */
const MAX_INLINE_DISCIPLINE_COLUMNS = 5;

function CryptTable({ section, renderers, editable }: { section: CryptSection; renderers: DeckTablesRenderers; editable: boolean }) {
  const titleId = useId();
  const stats = [
    section.groupsLabel,
    section.averageCapacity !== null ? t("decks.averageCapacity", { value: formatDecimal(section.averageCapacity) }) : null,
  ].filter(Boolean);
  const packedSlots = packedDisciplineSlots(section.disciplineColumns, section.rows);
  const slotCount = Math.min(section.disciplineColumns.length, ALIGNED_DISCIPLINE_COLUMNS) + packedSlots;
  return (
    <section className="deck-table" aria-labelledby={titleId} data-testid="deck-tables-crypt">
      <header className="deck-table__head">
        <h3 className="deck-table__title" id={titleId}>
          {t("decks.crypt")}{" "}
          <span className="deck-table__total" data-testid="deck-tables-crypt-total">
            {section.total}
          </span>
        </h3>
        {stats.length > 0 && <p className="deck-table__stats">{stats.join(" · ")}</p>}
      </header>
      {section.rows.length === 0 ? (
        <p className="deck-table__empty">{t("decks.noVampire")}</p>
      ) : (
        <div
          role="table"
          aria-labelledby={titleId}
          className={[
            "deck-table__body",
            editable ? "deck-table__body--editable" : null,
            slotCount > MAX_INLINE_DISCIPLINE_COLUMNS ? "deck-table__body--many-disc" : null,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <div role="row" className="deck-table__row deck-table__row--crypt deck-table__labels">
            <span role="columnheader">{t("decks.columnQuantityShort")}</span>
            <span role="columnheader">{t("decks.columnCapacityShort")}</span>
            <span role="columnheader">{t("decks.columnName")}</span>
            <span role="columnheader" className="deck-table__end deck-table__disc">
              {t("decks.columnDisciplinesShort")}
            </span>
            <span role="columnheader" className="deck-table__center">
              {t("decks.columnClan")}
            </span>
            <span role="columnheader" className="deck-table__end">
              {t("decks.columnGroupShort")}
            </span>
          </div>
          {section.rows.map((row, index) => (
            <div key={row.cardId} className="deck-table__entry">
              <div role="row" className={rowClass("deck-table__row deck-table__row--crypt", index, row, renderers)} {...rowData(row)}>
                <QuantityCell row={row} renderQuantity={renderers.renderQuantity} />
                <span className="deck-table__cell" role="cell">
                  {row.facts?.card.capacity != null && (
                    <span className="deck-table__capacity" aria-label={t("decks.capacityLabel", { value: row.facts.card.capacity })}>
                      {row.facts.card.capacity}
                    </span>
                  )}
                </span>
                <NameCell row={row} renderName={renderers.renderName} />
                <span className="deck-table__cell deck-table__end deck-table__disc" role="cell">
                  <AlignedDisciplines
                    columns={section.disciplineColumns}
                    packedSlots={packedSlots}
                    disciplines={row.facts?.details?.disciplines ?? []}
                  />
                </span>
                <span className="deck-table__cell deck-table__center deck-table__clan" role="cell">
                  <Clans names={row.facts?.card.clanName ? [row.facts.card.clanName] : []} />
                </span>
                <span className="deck-table__cell deck-table__end deck-table__grp" role="cell">
                  {sectInitial(row.facts?.details?.sect) && (
                    <abbr className="deck-table__sect" title={row.facts?.details?.sect ?? undefined}>
                      {sectInitial(row.facts?.details?.sect)}
                    </abbr>
                  )}
                  {row.facts?.card.groupCode ?? ""}
                </span>
                <RowEnd row={row} renderRowEnd={renderers.renderRowEnd} />
              </div>
              {renderers.renderDetail?.(row)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const costTotalText = (total: CostTotal, unit: "decks.bloodTotal" | "decks.poolTotal") =>
  total.amount === 0 && !total.hasX ? null : t(unit, { amount: total.hasX ? `${total.amount} + X` : total.amount });

function LibraryGroupBlock({
  group,
  renderers,
  showProxies,
}: {
  group: LibraryGroup;
  renderers: DeckTablesRenderers;
  showProxies: boolean;
}) {
  const titleId = useId();
  return (
    <div className="deck-table__group" data-testid="deck-tables-library-group" data-group={group.label}>
      <div role="row" className="deck-table__group-head">
        <span role="rowheader" id={titleId} className="deck-table__group-title">
          {group.types.map((type) => {
            const glyph = typeGlyph(type);
            return glyph ? <GlyphIcon key={type} glyph={glyph} label={type} decorative /> : null;
          })}
          <span className="deck-table__group-label">{group.label}</span>
          <span className="deck-table__group-total">{group.total}</span>
          {group.trifles > 0 && <span className="deck-table__group-note">{t("decks.trifleCount", { count: group.trifles })}</span>}
        </span>
      </div>
      {group.rows.map((row, index) => {
        const details = row.facts?.details ?? null;
        return (
          <div key={row.cardId} className="deck-table__entry">
            <div
              role="row"
              aria-describedby={titleId}
              className={rowClass(`deck-table__row deck-table__row--library${showProxies ? " deck-table__row--proxies" : ""}`, index, row, renderers)}
              {...rowData(row)}
            >
              <QuantityCell row={row} renderQuantity={renderers.renderQuantity} />
              <NameCell row={row} renderName={renderers.renderName} />
              <span className="deck-table__cell deck-table__end" role="cell">
                <Disciplines disciplines={details?.disciplines ?? []} />
              </span>
              <span className="deck-table__cell deck-table__center deck-table__clan" role="cell">
                <Clans names={details?.clanRequirements ?? []} />
              </span>
              <span className="deck-table__cell deck-table__center" role="cell">
                <Cost costType={details?.costType ?? null} value={details?.costValue ?? null} />
              </span>
              {showProxies && (
                <span className="deck-table__cell deck-table__end deck-table__proxies" role="cell">
                  {row.proxyQuantity > 0 && <span aria-label={t("decks.proxyCount", { count: row.proxyQuantity })}>
                    {`P${row.proxyQuantity}`}
                  </span>}
                </span>
              )}
              <RowEnd row={row} renderRowEnd={renderers.renderRowEnd} />
            </div>
            {renderers.renderDetail?.(row)}
          </div>
        );
      })}
    </div>
  );
}

function LibraryTable({
  section,
  renderers,
  editable,
  showProxies,
}: {
  section: LibrarySection;
  renderers: DeckTablesRenderers;
  editable: boolean;
  showProxies: boolean;
}) {
  const titleId = useId();
  const stats = [
    costTotalText(section.blood, "decks.bloodTotal"),
    costTotalText(section.pool, "decks.poolTotal"),
    showProxies ? t("decks.proxyCount", { count: section.proxies }) : null,
  ].filter(Boolean);
  return (
    <section className="deck-table" aria-labelledby={titleId} data-testid="deck-tables-library">
      <header className="deck-table__head">
        <h3 className="deck-table__title" id={titleId}>
          {t("decks.library")}{" "}
          <span className="deck-table__total" data-testid="deck-tables-library-total">
            {section.total}
          </span>
        </h3>
        {stats.length > 0 && <p className="deck-table__stats">{stats.join(" · ")}</p>}
      </header>
      {section.groups.length === 0 ? (
        <p className="deck-table__empty">{t("decks.noLibraryCard")}</p>
      ) : (
        <div role="table" aria-labelledby={titleId} className={editable ? "deck-table__body deck-table__body--editable" : "deck-table__body"}>
          <div role="row" className="sr-only">
            <span role="columnheader">{t("decks.columnQuantity")}</span>
            <span role="columnheader">{t("decks.columnName")}</span>
            <span role="columnheader">{t("decks.columnDisciplines")}</span>
            <span role="columnheader">{t("decks.columnRequiredClan")}</span>
            <span role="columnheader">{t("decks.columnCost")}</span>
            {showProxies && <span role="columnheader">{t("decks.columnProxies")}</span>}
          </div>
          {section.groups.map((group) => (
            <LibraryGroupBlock key={group.key} group={group} renderers={renderers} showProxies={showProxies} />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Les deux tableaux, côte à côte à partir de 2 × 440px, empilés en dessous.
 * `showProxies` (P8) : colonne et total des proxies.
 */
export function DeckTables({
  tables,
  editable = false,
  showProxies,
  ...renderers
}: {
  tables: Tables;
  editable?: boolean;
  showProxies: boolean;
} & DeckTablesRenderers) {
  return (
    <div className="deck-tables" data-testid="deck-tables" data-editable={editable}>
      <CryptTable section={tables.crypt} renderers={renderers} editable={editable} />
      <LibraryTable section={tables.library} renderers={renderers} editable={editable} showProxies={showProxies} />
    </div>
  );
}
