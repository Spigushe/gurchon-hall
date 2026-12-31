import { useId } from "react";
import { DotsThreeIcon, FoldersIcon, FunnelIcon } from "@phosphor-icons/react";
import { Kbd } from "../../components/Kbd";
import { useIsDesktop } from "../../components/useIsDesktop";
import type { StockTab } from "./stockLinesModel";
import type { StockCollection } from "./useStockCollection";
import type { StockFilterState } from "./useStockFilters";
import type { LanguageOption } from "./useLanguageOptions";
import { t } from "../../i18n";

const TABS: Array<{ value: StockTab; label: string }> = [
  { value: "all", label: t("stock.all") },
  { value: "crypt", label: t("stock.crypt") },
  { value: "library", label: t("stock.library") },
  { value: "proxy", label: t("stock.proxy") },
];

/** Type de carte de bibliothèque, à côté de l'onglet de catégorie ; attend le catalogue local complet. */
function TypeFilter({
  id,
  value,
  options,
  enabled,
  onChange,
}: {
  id: string;
  value: string;
  options: string[];
  enabled: boolean;
  onChange: (type: string) => void;
}) {
  return (
    <div className="stock-header__language stock-type-filter">
      <label className="sr-only" htmlFor={id}>
        {t("stock.cardType")}
      </label>
      <select
        id={id}
        className="filter-pill"
        data-active={value !== "" || undefined}
        value={value}
        disabled={!enabled}
        title={enabled ? undefined : t("stock.typesNeedCatalog")}
        onChange={(event) => onChange(event.target.value)}
        data-testid="stock-type-filter"
      >
        <option value="">{t("stock.typeAll")}</option>
        {options.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Langue en pilule, dans la rangée des filtres (au mobile, aussi dans la feuille des filtres). */
function LanguageFilter({
  value,
  languages,
  onChange,
  desktop,
}: {
  value: string;
  languages: LanguageOption[];
  onChange: (code: string) => void;
  /** Au bureau dans la rangée des onglets, au mobile sur la ligne des pilules. */
  desktop: boolean;
}) {
  const id = useId();
  // Littéraux en objet : le recensement des `data-testid` les voit (scripts/testid-census.mjs).
  const testIdProps = desktop
    ? { "data-testid": "stock-language-select-desktop" }
    : { "data-testid": "stock-language-pill" };
  return (
    <div className="stock-header__language">
      <label className="sr-only" htmlFor={id}>
        {t("stock.language")}
      </label>
      <select
        id={id}
        className="filter-pill"
        data-active={value !== "" || undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...testIdProps}
      >
        <option value="">{t("stock.languageAll")}</option>
        {languages.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label} ({language.code})
          </option>
        ))}
      </select>
    </div>
  );
}

/** « Rangements » : ouvre la feuille de gestion (rond et muet au mobile, libellé au bureau). */
function InventoriesButton({ isDesktop, onOpen }: { isDesktop: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={isDesktop ? "btn btn-secondary" : "round-btn round-btn--flat"}
      aria-label={t("stock.storages")}
      data-testid="stock-inventories-open"
      data-tour="stock-inventories"
      onClick={onOpen}
    >
      {isDesktop ? (
        <>
          <FoldersIcon size={16} />
          {t("stock.storages")}
        </>
      ) : (
        <FoldersIcon size={22} />
      )}
    </button>
  );
}

/** « Plus de filtres » (rond, mobile) ou « Filtrer le tableau » (bureau) : la même feuille. */
function FiltersButton({ isDesktop, onOpen }: { isDesktop: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      className={isDesktop ? "btn btn-secondary" : "round-btn round-btn--flat"}
      aria-label={t(isDesktop ? "stock.filterTable" : "stock.moreFilters")}
      aria-keyshortcuts={isDesktop ? "f" : undefined}
      data-testid="stock-filters-open"
      onClick={onOpen}
    >
      {isDesktop ? (
        <>
          <FunnelIcon size={16} />
          {t("stock.filterTable")}
          {/* i18n-ignore: keyboard key */}
          <Kbd>F</Kbd>
        </>
      ) : (
        <DotsThreeIcon size={22} />
      )}
    </button>
  );
}

/**
 * Rangée des filtres de la Collection : onglets de catégorie avec leurs
 * compteurs, type de carte et langue en pilules (à côté des onglets au bureau, sur
 * leur propre ligne au mobile ; le type est masqué sur l'onglet Crypte), et les deux boutons
 * « Rangements » et « Filtrer ». Les compteurs reprennent les prédicats de la
 * liste (handoff « d02 », étendus au mobile au Lot 5c étape 3) : présentation
 * seule, ni état ni requête nouveaux.
 */
export function StockFilterRow({
  filters,
  collection,
  languages,
  onOpenFilters,
  onOpenInventories,
}: {
  filters: StockFilterState;
  collection: StockCollection;
  languages: LanguageOption[];
  onOpenFilters: () => void;
  onOpenInventories: () => void;
}) {
  const isDesktop = useIsDesktop();
  const groupName = useId();
  const typeId = useId();
  const { tabCounts } = collection;
  const typeFilter = filters.tab !== "crypt" && (
    <TypeFilter
      id={typeId}
      value={filters.typeFilter}
      options={collection.typeOptions}
      enabled={collection.typesKnown}
      onChange={filters.setTypeFilter}
    />
  );
  const languageFilter = (desktop: boolean) => (
    <LanguageFilter value={filters.languageCode} languages={languages} onChange={filters.setLanguageCode} desktop={desktop} />
  );
  return (
    <>
      <div className="filter-row">
        <fieldset className="tabs tabs--fieldset" aria-label={t("stock.filterByCategory")}>
          {TABS.map((option) => (
            <label key={option.value} className="tab-option">
              <input
                type="radio"
                name={groupName}
                value={option.value}
                checked={filters.tab === option.value}
                onChange={() => filters.setTab(option.value)}
              />
              <span className="tab-option__label">
                {option.label}
                {tabCounts && (
                  <span className="tab-option__count" data-testid={`stock-tab-count-${option.value}`}>
                    {/* Espace insécable : en tête d'un élément flex, une espace simple tombe (« Toutes· 6 »). */}
                    {"\u00a0· "}
                    {tabCounts[option.value]}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        {isDesktop && typeFilter}
        {isDesktop && languageFilter(true)}
        <InventoriesButton isDesktop={isDesktop} onOpen={onOpenInventories} />
        <FiltersButton isDesktop={isDesktop} onOpen={onOpenFilters} />
      </div>
      {!isDesktop && (
        <div className="filter-pills" role="group" aria-label={t("stock.typeAndLanguage")}>
          {typeFilter}
          {languageFilter(false)}
        </div>
      )}
    </>
  );
}
