import { useId, useState } from "react";
import { DatabaseIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import type { StockInventoryParam, StockIntent } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { Pill } from "../../components/Pill";
import { useIsDesktop } from "../../components/useIsDesktop";
import { plural } from "../../labels";
import type { LocalInventory } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { ActiveFilterChips } from "./ActiveFilterChips";
import { BundleDeposit } from "./BundleDeposit";
import { InventoriesSheet } from "./InventoriesSheet";
import { StockFilterRow } from "./StockFilterRow";
import { StockBulkRemove } from "./StockBulkRemove";
import { StockFilterSheet } from "./StockFilterSheet";
import { StockForm } from "./StockForm";
import { StockLineSheet } from "./StockLineSheet";
import { StockList } from "./StockList";
import { activeChips } from "./stockChips";
import type { WhereFilter } from "./stockLinesModel";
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
  const [bulkOpen, setBulkOpen] = useState(false);
  const editedLine = sheets.editing
    ? (rows?.find((row) => row.line.key === sheets.editing?.key)?.line ?? sheets.editing)
    : null;
  const moveTarget = collection.zoneContext.inventories.find((inventory) => inventory.key === sheets.moveTarget);
  // Collection vide sans filtre : les deux actions passent dans l'état vide (une seule paire de boutons).
  // Un rangement sans carte porte aussi ses actions dans l'état vide : pas de pilule en double.
  const showActions =
    rows !== undefined && !(rows.length === 0 && (!collection.isFiltered || collection.focus !== undefined));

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

      {moveTarget && (
        <div className="notice-block" data-testid="stock-move-hint">
          <p className="notice-block__title">Ranger des cartes dans « {moveTarget.name} »</p>
          <p>Ouvrez une carte de la liste, puis choisissez « Ranger… ».</p>
          <button type="button" className="btn-text" data-testid="stock-move-cancel" onClick={() => sheets.setMoveTarget(null)}>
            Annuler
          </button>
        </div>
      )}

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

      {rows !== undefined && rows.length > 0 && (
        <div className="stock-bulk__open">
          <button
            type="button"
            className="btn-danger-text"
            data-testid="stock-bulk-open"
            onClick={() => setBulkOpen(true)}
          >
            <TrashIcon size={16} aria-hidden="true" />
            {rows.length === 1 ? "Supprimer la ligne affichée…" : `Supprimer les ${rows.length} lignes affichées…`}
          </button>
        </div>
      )}

      <StockList
        rows={rows}
        filtered={collection.isFiltered}
        contentFiltered={collection.isContentFiltered}
        scope={scope}
        zoneContext={{ ...collection.zoneContext, onShowInventory: filters.changeWhere }}
        sortColumn={filters.sort.column}
        sortDir={filters.sort.dir}
        onToggleSort={filters.toggleSort}
        onEdit={sheets.openEdit}
        onAdd={sheets.openCreate}
        onDeposit={() => sheets.setBundleOpen(true)}
        onClearInventory={() => filters.changeWhere("all")}
        onMoveHere={(key) => {
          sheets.setMoveTarget(key);
          filters.changeWhere("all");
        }}
      />

      {sheets.mode === "create" && <StockForm inventory={collection.focus?.key} onDone={sheets.closeForm} />}

      {sheets.mode === "edit" && editedLine && (
        <StockLineSheet
          key={editedLine.key}
          line={editedLine}
          context={collection.zoneContext}
          pooled={collection.focus === undefined}
          moveTarget={moveTarget?.key}
          onTransferred={() => sheets.setMoveTarget(null)}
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

      {bulkOpen && rows !== undefined && (
        <StockBulkRemove
          lines={rows.map((row) => row.line)}
          focus={collection.focus}
          inventories={collection.zoneContext.inventories}
          onClose={() => setBulkOpen(false)}
        />
      )}

      {sheets.bundleOpen && (
        <BundleDeposit inventory={collection.focus?.key} onClose={() => sheets.setBundleOpen(false)} />
      )}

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
