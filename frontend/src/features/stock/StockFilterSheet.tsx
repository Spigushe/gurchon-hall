import { useId, useRef } from "react";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet } from "../../components/Sheet";
import type { LocalInventory } from "../../offline/vtes";
import { STOCK_SORT_COLUMNS, type StockSortColumn, type StockSortDir } from "./stockSort";
import { OWNED_FILTERS, type OwnedFilter, type WhereFilter } from "./stockLinesModel";
import type { useCardSetOptions } from "./useCardSetOptions";
import type { LanguageOption } from "./useLanguageOptions";
import { t } from "../../i18n";

const SORT_DIRECTIONS: Array<{ value: StockSortDir; label: string }> = [
  { value: "asc", label: t("stock.sortAsc") },
  { value: "desc", label: t("stock.sortDesc") },
];

/** Valeur du `<select>` du rangement : « Dans un deck » et « Tous » ont leur mot, un rangement sa clé. */
const WHERE_ALL = "all";
const WHERE_DECKS = "decks";
const WHERE_LOANS = "loans";
const WHERE_SCANS = "scans";

/** Les rangements du filtre : « Non rangé » en tête, puis les autres dans l'ordre de la feuille Rangements. */
export function InventoryFilterSelect({
  id,
  value,
  inventories,
  onChange,
  testId,
}: {
  id: string;
  value: WhereFilter;
  inventories: readonly LocalInventory[];
  onChange: (where: WhereFilter) => void;
  testId: string;
}) {
  return (
    <select
      id={id}
      className="underline-field"
      value={value}
      onChange={(event) => onChange(event.target.value as WhereFilter)}
      data-testid={testId}
    >
      <option value={WHERE_ALL}>{t("stock.allStorages")}</option>
      {inventories.map((inventory) => (
        <option key={inventory.key} value={inventory.key}>
          {inventory.name}
        </option>
      ))}
      <option value={WHERE_DECKS}>{t("stock.inDeck")}</option>
      <option value={WHERE_LOANS}>{t("stock.myLoans")}</option>
      <option value={WHERE_SCANS}>{t("scan.title")}</option>
    </select>
  );
}

/**
 * Feuille de filtres (handoff : la langue quitte la page et passe dans un menu
 * débordant). Étendue au Lot 5 avec l'extension (Lot 4) et un tri-état de
 * possession, en plus de la langue : le handoff ne dessine que la langue,
 * les deux autres sont un ajout de ce lot (`docs/lots/05-design-mobile/decisions.md`). Le Lot 5c
 * (étape 3) y ajoute le tri (critère + sens) : même état que les en-têtes du
 * tableau bureau, donc le même ordre aux deux largeurs. Le Lot 14 (D1) y ajoute
 * le rangement (« Non rangé », chaque rangement, « Dans un deck ») et le chemin
 * vers la feuille « Rangements ».
 */
export function StockFilterSheet({
  languageCode,
  languages,
  onLanguageChange,
  cardSetId,
  cardSets,
  onCardSetChange,
  ownedFilter,
  onOwnedFilterChange,
  where,
  inventories,
  onWhereChange,
  onManageInventories,
  sortColumn,
  sortDir,
  onSortChange,
  onClose,
}: {
  languageCode: string;
  languages: LanguageOption[];
  onLanguageChange: (code: string) => void;
  cardSetId: number | null;
  cardSets: ReturnType<typeof useCardSetOptions>;
  onCardSetChange: (id: number | null) => void;
  ownedFilter: OwnedFilter;
  onOwnedFilterChange: (value: OwnedFilter) => void;
  where: WhereFilter;
  inventories: readonly LocalInventory[];
  onWhereChange: (where: WhereFilter) => void;
  /** Ouvre la feuille « Rangements » (referme celle-ci). */
  onManageInventories: () => void;
  sortColumn: StockSortColumn;
  sortDir: StockSortDir;
  onSortChange: (column: StockSortColumn, dir: StockSortDir) => void;
  onClose: () => void;
}) {
  const id = useId();
  const ownedName = useId();
  const sortDirName = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet titleId={`${id}-title`} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="stock-filters-sheet">
      <BackRow label={t("stock.collection")} onClick={onClose} />
      <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="sheet__title">
        {t("stock.filterCollection")}
      </h2>
      <div className="field">
        <label htmlFor={`${id}-inventory`}>{t("stock.storage")}</label>
        <InventoryFilterSelect
          id={`${id}-inventory`}
          value={where}
          inventories={inventories}
          onChange={onWhereChange}
          testId="stock-inventory-filter"
        />
        <button
          type="button"
          className="btn-text"
          onClick={onManageInventories}
          data-testid="stock-filters-manage-inventories"
        >
          {t("stock.manageStorages")}
        </button>
      </div>
      <div className="field">
        <label htmlFor={`${id}-language`}>{t("stock.language")}</label>
        <select
          id={`${id}-language`}
          className="underline-field"
          value={languageCode}
          onChange={(event) => onLanguageChange(event.target.value)}
          data-testid="stock-language-filter"
        >
          <option value="">{t("stock.allLanguages")}</option>
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.label} ({language.code})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-cardset`}>{t("stock.set")}</label>
        <select
          id={`${id}-cardset`}
          className="underline-field"
          value={cardSetId ?? ""}
          onChange={(event) => onCardSetChange(event.target.value === "" ? null : Number(event.target.value))}
          data-testid="stock-cardset-filter"
        >
          <option value="">{t("stock.allSets")}</option>
          {(cardSets.list ?? []).map((set) => (
            <option key={set.id} value={set.id}>
              {set.fullName ? `${set.abbrev} — ${set.fullName}` : set.abbrev}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="tabs tabs--fieldset" aria-label={t("stock.stockFilterLabel")} data-testid="stock-owned-filter">
        {OWNED_FILTERS.map((option) => (
          <label key={option.value} className="tab-option">
            <input
              type="radio"
              name={ownedName}
              value={option.value}
              checked={ownedFilter === option.value}
              onChange={() => onOwnedFilterChange(option.value)}
            />
            <span className="tab-option__label">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-sort`}>{t("stock.sortBy")}</label>
        <select
          id={`${id}-sort`}
          className="underline-field"
          value={sortColumn}
          onChange={(event) => onSortChange(event.target.value as StockSortColumn, sortDir)}
          data-testid="stock-sort-column"
        >
          {STOCK_SORT_COLUMNS.map((column) => (
            <option key={column.key} value={column.key}>
              {column.label}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="tabs tabs--fieldset" aria-label={t("stock.sortDirection")} data-testid="stock-sort-dir">
        {SORT_DIRECTIONS.map((option) => (
          <label key={option.value} className="tab-option">
            <input
              type="radio"
              name={sortDirName}
              value={option.value}
              checked={sortDir === option.value}
              onChange={() => onSortChange(sortColumn, option.value)}
            />
            <span className="tab-option__label">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <div className="sheet-form__footer">
        <Pill onClick={onClose} data-testid="stock-filters-done">
          {t("stock.done")}
        </Pill>
      </div>
    </Sheet>
  );
}
