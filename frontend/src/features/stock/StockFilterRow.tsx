import { useId } from "react";
import { DotsThreeIcon, FoldersIcon, FunnelIcon } from "@phosphor-icons/react";
import { Kbd } from "../../components/Kbd";
import { useIsDesktop } from "../../components/useIsDesktop";
import type { StockTab } from "./stockLinesModel";
import type { StockCollection } from "./useStockCollection";
import type { StockFilterState } from "./useStockFilters";
import type { LanguageOption } from "./useLanguageOptions";

const TABS: Array<{ value: StockTab; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "crypt", label: "Crypte" },
  { value: "library", label: "Bibliothèque" },
  { value: "proxy", label: "Proxy" },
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
        Type de carte
      </label>
      <select
        id={id}
        className="underline-field"
        value={value}
        disabled={!enabled}
        title={enabled ? undefined : "Types disponibles quand le catalogue est chargé"}
        onChange={(event) => onChange(event.target.value)}
        data-testid="stock-type-filter"
      >
        <option value="">Type : tous</option>
        {options.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Langue au bureau, dans la rangée des filtres (au mobile elle est dans la feuille). */
function DesktopLanguage({
  value,
  languages,
  onChange,
}: {
  value: string;
  languages: LanguageOption[];
  onChange: (code: string) => void;
}) {
  const id = useId();
  return (
    <div className="stock-header__language">
      <label className="sr-only" htmlFor={id}>
        Langue
      </label>
      <select
        id={id}
        className="underline-field"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid="stock-language-select-desktop"
      >
        <option value="">Langue : toutes</option>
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
      aria-label="Rangements"
      data-testid="stock-inventories-open"
      onClick={onOpen}
    >
      {isDesktop ? (
        <>
          <FoldersIcon size={16} />
          Rangements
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
      aria-label={isDesktop ? "Filtrer le tableau" : "Plus de filtres"}
      aria-keyshortcuts={isDesktop ? "f" : undefined}
      data-testid="stock-filters-open"
      onClick={onOpen}
    >
      {isDesktop ? (
        <>
          <FunnelIcon size={16} />
          Filtrer le tableau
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
 * compteurs, type de carte (à côté de l'onglet au bureau, sur sa propre ligne au
 * mobile, masqué sur l'onglet Crypte), langue au bureau, et les deux boutons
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
  return (
    <>
      <div className="filter-row">
        <fieldset className="tabs tabs--fieldset" aria-label="Filtrer par catégorie">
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
        {isDesktop && (
          <DesktopLanguage value={filters.languageCode} languages={languages} onChange={filters.setLanguageCode} />
        )}
        <InventoriesButton isDesktop={isDesktop} onOpen={onOpenInventories} />
        <FiltersButton isDesktop={isDesktop} onOpen={onOpenFilters} />
      </div>
      {!isDesktop && typeFilter && <div className="filter-row filter-row--type">{typeFilter}</div>}
    </>
  );
}
