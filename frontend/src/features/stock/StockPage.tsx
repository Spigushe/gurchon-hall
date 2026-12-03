import { useId } from "react";
import { DatabaseIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import type { StockInventoryParam, StockIntent } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { Pill } from "../../components/Pill";
import { useIsDesktop } from "../../components/useIsDesktop";
import { plural } from "../../labels";
import type { LocalInventory, LocalStockEntry, LocalStockLine } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { ActiveFilterChips } from "./ActiveFilterChips";
import { BundleDeposit } from "./BundleDeposit";
import { InventoriesSheet } from "./InventoriesSheet";
import { StockFilterRow } from "./StockFilterRow";
import { StockFilterSheet } from "./StockFilterSheet";
import { StockForm, type StockFormScope } from "./StockForm";
import { StockList } from "./StockList";
import { activeChips } from "./stockChips";
import { inventoryArg, targetFor, type WhereFilter, type WriteScope } from "./stockLinesModel";
import { useCardSetOptions } from "./useCardSetOptions";
import { useLanguageOptions } from "./useLanguageOptions";
import { useStockCollection } from "./useStockCollection";
import { useStockFilters } from "./useStockFilters";
import { useStockSheets } from "./useStockSheets";

/** Collection : une ligne par carte, langue et extension, tous rangements réunis (« Tout ») ; saisie et lecture locales. */
export function StockPage({
  intent,
  inventory,
}: {
  intent?: StockIntent;
  /** Rangement filtré par l'adresse (`#/collection?rangement=<id>`, `decks` pour « Dans un deck »). */
  inventory?: StockInventoryParam;
} = {}) {
  const searchId = useId();
  const catalog = useCatalog();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const isDesktop = useIsDesktop();
  const filters = useStockFilters(inventory);
  const collection = useStockCollection(filters);
  const sheets = useStockSheets(intent, inventory);
  const { rows, scope } = collection;
  // Collection vide sans filtre : les deux actions passent dans l'état vide (une seule paire de boutons).
  const showActions = rows !== undefined && !(rows.length === 0 && !collection.isFiltered);

  const chips = activeChips({
    focus: collection.focus,
    where: collection.where,
    type: collection.type,
    languageCode: filters.languageCode,
    languageLabel: languages.find((language) => language.code === filters.languageCode)?.label,
    cardSetId: filters.cardSetId,
    cardSetAbbrev: filters.cardSetId !== null ? cardSets.byId.get(filters.cardSetId)?.abbrev : undefined,
    ownedFilter: filters.ownedFilter,
    clear: {
      where: () => filters.changeWhere("all"),
      type: () => filters.setTypeFilter(""),
      language: () => filters.setLanguageCode(""),
      cardSet: () => filters.setCardSetId(null),
      owned: () => filters.setOwnedFilter("all"),
    },
  });

  return (
    <div
      className={showActions ? "page page--with-floating page--stock" : "page page--stock"}
      data-testid="stock-page"
    >
      <StockHeader
        rowCount={rows?.length}
        totalCopies={collection.totalCopies}
        focus={collection.focus}
        where={collection.where}
        isDesktop={isDesktop}
        onDeposit={() => sheets.setBundleOpen(true)}
        onCreate={sheets.openCreate}
      />

      {catalog.count === 0 && <CatalogPanel compact />}

      <ActiveFilterChips chips={chips} />

      <div className="search-field">
        <MagnifyingGlassIcon size={18} className="search-field__icon" />
        <label htmlFor={searchId} className="sr-only">
          Chercher dans ma collection
        </label>
        <input
          id={searchId}
          type="search"
          value={filters.term}
          onChange={(event) => filters.setTerm(event.target.value)}
          autoComplete="off"
          placeholder="Chercher dans ma collection"
          data-testid="stock-search"
        />
      </div>

      <StockFilterRow
        filters={filters}
        collection={collection}
        languages={languages}
        onOpenFilters={() => sheets.setFiltersOpen(true)}
        onOpenInventories={() => sheets.setInventoriesOpen(true)}
      />

      <StockList
        rows={rows}
        filtered={collection.isFiltered}
        scope={scope}
        zoneContext={collection.zoneContext}
        sortColumn={filters.sort.column}
        sortDir={filters.sort.dir}
        onToggleSort={filters.toggleSort}
        onEdit={sheets.openEdit}
        onAdd={sheets.openCreate}
        onDeposit={() => sheets.setBundleOpen(true)}
        onClearInventory={() => filters.changeWhere("all")}
      />

      {sheets.mode !== "closed" && (
        <StockForm
          key={sheets.editing ? sheets.editing.key : "new"}
          editing={sheets.editing ? formEntry(sheets.editing, scope) : null}
          scope={sheets.editing ? formScope(sheets.editing, scope) : undefined}
          onDone={sheets.closeForm}
        />
      )}

      {sheets.filtersOpen && (
        <StockFilterSheet
          languageCode={filters.languageCode}
          languages={languages}
          onLanguageChange={filters.setLanguageCode}
          cardSetId={filters.cardSetId}
          cardSets={cardSets}
          onCardSetChange={filters.setCardSetId}
          ownedFilter={filters.ownedFilter}
          onOwnedFilterChange={filters.setOwnedFilter}
          where={collection.where}
          inventories={collection.zoneContext.inventories}
          onWhereChange={filters.changeWhere}
          onManageInventories={() => {
            sheets.setFiltersOpen(false);
            sheets.setInventoriesOpen(true);
          }}
          sortColumn={filters.sort.column}
          sortDir={filters.sort.dir}
          onSortChange={(column, dir) => filters.setSort({ column, dir })}
          onClose={() => sheets.setFiltersOpen(false)}
        />
      )}

      {sheets.inventoriesOpen && (
        <InventoriesSheet
          onClose={() => sheets.setInventoriesOpen(false)}
          onShow={(key) => filters.changeWhere(key)}
        />
      )}

      {sheets.bundleOpen && <BundleDeposit onClose={() => sheets.setBundleOpen(false)} />}

      {showActions && (
        <div className="floating-actions">
          <Pill onClick={sheets.openCreate} data-testid="stock-add">
            <PlusIcon size={20} />
            Ajouter une carte
          </Pill>
          <button
            type="button"
            className="round-btn"
            aria-label="Verser un produit"
            data-testid="bundle-open"
            onClick={() => sheets.setBundleOpen(true)}
          >
            <DatabaseIcon size={20} />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * L'entrée que le formulaire modifie, pour une ligne regroupée (D1) : celle du
 * rangement visé (le filtré, sinon « Non rangé »), avec sa quantité et ses notes.
 * Une ligne qui n'a rien dans ce rangement s'ouvre à 0 exemplaire.
 */
function formEntry(line: LocalStockLine, scope: WriteScope): LocalStockEntry {
  const target = targetFor(line, scope);
  return {
    inventoryKey: target?.inventoryKey ?? "id:0",
    cardId: line.cardId,
    languageCode: line.languageCode,
    cardSetId: line.cardSetId,
    quantityOwned: target?.owned ?? 0,
    notes: target?.notes ?? null,
    cardName: line.cardName,
    category: line.category,
    pending: line.pending,
  };
}

function formScope(line: LocalStockLine, scope: WriteScope): StockFormScope {
  const target = targetFor(line, scope);
  return {
    inventory: inventoryArg(scope.inventory),
    name: scope.inventory?.name ?? "Non rangé",
    total: line.owned,
    exists: target?.exists ?? false,
  };
}

/** Phrase du décompte : tous rangements réunis, le rangement filtré, ou « Dans un deck ». */
function scopeLabel(focus: LocalInventory | undefined, where: WhereFilter): string {
  if (focus) return `dans ${focus.name}`;
  return where === "decks" ? "jouées dans un deck" : "tous rangements réunis";
}

/** Titre, décompte, et sur bureau les boutons « Verser un produit » et « Ajouter une carte ». */
function StockHeader({
  rowCount,
  totalCopies,
  focus,
  where,
  isDesktop,
  onDeposit,
  onCreate,
}: {
  rowCount: number | undefined;
  totalCopies: number;
  focus: LocalInventory | undefined;
  where: WhereFilter;
  isDesktop: boolean;
  onDeposit: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="stock-header">
      <div>
        <h2 className="page-title">Collection</h2>
        <p className="page-meta">
          {rowCount !== undefined ? plural(rowCount, "ligne") : "…"} · une ligne par carte, langue et extension
          {rowCount !== undefined && (
            <>
              {" · "}
              <span data-testid="stock-total-copies">{plural(totalCopies, "exemplaire")}</span> {scopeLabel(focus, where)}
            </>
          )}
        </p>
      </div>
      {/* Bureau (handoff « d02 ») : boutons d'en-tête, kbd V/N. Sur mobile, ces
          deux actions restent portées par la pilule flottante et le rond
          « Verser un produit » en pied d'écran (inchangés, cf. `.floating-actions`
          plus bas), masqués sur bureau par CSS (`index.css`, comme `.page--decks`). */}
      {isDesktop && (
        <div className="stock-header__actions">
          <button
            type="button"
            className="btn btn-secondary"
            data-testid="bundle-open-desktop"
            aria-keyshortcuts="v"
            onClick={onDeposit}
          >
            Verser un produit
            <Kbd>V</Kbd>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="stock-add-desktop"
            aria-keyshortcuts="n"
            onClick={onCreate}
          >
            <PlusIcon size={18} />
            Ajouter une carte
            <Kbd>N</Kbd>
          </button>
        </div>
      )}
    </div>
  );
}
