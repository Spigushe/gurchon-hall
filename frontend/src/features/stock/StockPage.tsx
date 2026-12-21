import { useId, useMemo, useState } from "react";
import { CheckSquareIcon, DatabaseIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import type { StockInventoryParam, StockIntent } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { Pill } from "../../components/Pill";
import { useIsDesktop } from "../../components/useIsDesktop";
import { plural } from "../../labels";
import type { LocalInventory, LocalStockLine } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { LoansView } from "../loans/LoansView";
import { ActiveFilterChips } from "./ActiveFilterChips";
import { BundleDeposit } from "./BundleDeposit";
import { InventoriesSheet } from "./InventoriesSheet";
import { StockFilterRow } from "./StockFilterRow";
import { StockBulkRemove } from "./StockBulkRemove";
import { StockFilterSheet } from "./StockFilterSheet";
import { StockForm } from "./StockForm";
import { StockLineSheet } from "./StockLineSheet";
import { StockList, type StockSelection } from "./StockList";
import type { StockLineRow } from "./stockLinesModel";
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
  const sheets = useStockSheets(intent, inventory, collection.where !== "loans");
  const { rows, scope } = collection;
  const bulk = useBulkSelection(rows);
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

  // « Mes prêts » (Lot 14b, D8) : un rangement fictif, qui montre des prêts et non des lignes de stock.
  if (collection.where === "loans") {
    return (
      <div className="page page--stock" data-testid="stock-page" data-view="loans">
        <ActiveFilterChips chips={chips.filter((chip) => chip.key === "where")} />
        <LoansView onOpenInventories={() => sheets.setInventoriesOpen(true)} />
        {sheets.inventoriesOpen && (
          <InventoriesSheet
            onClose={() => sheets.setInventoriesOpen(false)}
            onShow={(key) => filters.changeWhere(key)}
            onShowLoans={() => filters.changeWhere("loans")}
          />
        )}
      </div>
    );
  }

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
          <button type="button" className="btn btn-secondary" data-testid="stock-move-cancel" onClick={() => sheets.setMoveTarget(null)}>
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

      <BulkBar bulk={bulk} rows={rows} filtered={collection.isFiltered} />

      <StockList
        rows={rows}
        filtered={collection.isFiltered}
        contentFiltered={collection.isContentFiltered}
        scope={scope}
        zoneContext={{
          ...collection.zoneContext,
          onShowInventory: filters.changeWhere,
          onShowLoans: () => filters.changeWhere("loans"),
        }}
        sortColumn={filters.sort.column}
        sortDir={filters.sort.dir}
        onToggleSort={filters.toggleSort}
        onEdit={sheets.openEdit}
        onAdd={sheets.openCreate}
        onDeposit={() => sheets.setBundleOpen(true)}
        onClearInventory={() => filters.changeWhere("all")}
        selection={bulk.selection}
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
          onShowLoans={() => filters.changeWhere("loans")}
        />
      )}

      {bulk.sheet && (
        <StockBulkRemove
          lines={bulk.sheet.lines}
          origin={bulk.sheet.origin}
          counts={bulk.sheet.counts}
          focus={collection.focus}
          inventories={collection.zoneContext.inventories}
          deckNames={collection.zoneContext.deckNames}
          onClose={bulk.closeSheet}
          onRemoved={bulk.sheet.origin === "selected" ? bulk.stop : undefined}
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

/** Ce que la suppression groupée tient : le mode « Sélectionner », les lignes choisies, la feuille ouverte. */
interface BulkSelection {
  selecting: boolean;
  count: number;
  /** Passée à la liste en mode « Sélectionner » seulement. */
  selection: StockSelection | undefined;
  start: () => void;
  stop: () => void;
  selectRows: (rows: readonly StockLineRow[]) => void;
  sheet: {
    lines: LocalStockLine[];
    origin: "displayed" | "selected";
    /** Exemplaires à retirer, choisis ligne par ligne dans la liste (sélection seulement). */
    counts: ReadonlyMap<string, number>;
  } | null;
  openDisplayed: () => void;
  openSelected: () => void;
  closeSheet: () => void;
}

/**
 * La sélection survit à un changement de recherche ou de filtre : on cherche
 * « theo », on coche, on cherche « elan », on coche encore. Une ligne choisie
 * se relit dans les lignes affichées quand elle y est encore, pour la feuille.
 */
function useBulkSelection(rows: StockLineRow[] | undefined): BulkSelection {
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<ReadonlyMap<string, LocalStockLine>>(() => new Map());
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [sheet, setSheet] = useState<BulkSelection["sheet"]>(null);
  const selection = useMemo<StockSelection | undefined>(
    () =>
      selecting
        ? {
            has: (key) => chosen.has(key),
            toggle: (line) => {
              const removing = chosen.has(line.key);
              setChosen((current) => {
                const next = new Map(current);
                if (removing) next.delete(line.key);
                else next.set(line.key, line);
                return next;
              });
              // Décochée puis recochée, la ligne repart sur « tous ».
              if (removing) {
                setCounts((current) => {
                  const next = new Map(current);
                  next.delete(line.key);
                  return next;
                });
              }
            },
            count: (key) => counts.get(key),
            setCount: (line, count) => setCounts((current) => new Map(current).set(line.key, count)),
          }
        : undefined,
    [selecting, chosen, counts],
  );
  const current = (line: LocalStockLine) => rows?.find((row) => row.line.key === line.key)?.line ?? line;
  return {
    selecting,
    count: chosen.size,
    selection,
    start: () => setSelecting(true),
    stop: () => {
      setSelecting(false);
      setChosen(new Map());
      setCounts(new Map());
    },
    selectRows: (list) =>
      setChosen((before) => {
        const next = new Map(before);
        for (const row of list) next.set(row.line.key, row.line);
        return next;
      }),
    sheet,
    openDisplayed: () =>
      setSheet({ lines: (rows ?? []).map((row) => row.line), origin: "displayed", counts: new Map() }),
    openSelected: () => setSheet({ lines: [...chosen.values()].map(current), origin: "selected", counts }),
    closeSheet: () => setSheet(null),
  };
}

/**
 * Au-dessus de la liste : « Sélectionner » pour choisir des lignes, et, sous un
 * filtre, une recherche ou un rangement, « Supprimer les N lignes affichées ».
 * Sans filtre, ce second bouton viderait la collection d'un geste : il n'est pas
 * proposé.
 */
function BulkBar({
  bulk,
  rows,
  filtered,
}: {
  bulk: BulkSelection;
  rows: StockLineRow[] | undefined;
  filtered: boolean;
}) {
  if (bulk.selecting) {
    return (
      <div className="stock-bulk__open stock-bulk__open--selecting" role="toolbar" aria-label="Sélection" data-testid="stock-select-bar">
        <span className="stock-bulk__count" data-testid="stock-select-count">
          {bulk.count === 0 ? "Aucune ligne sélectionnée" : `${plural(bulk.count, "ligne")} sélectionnée${bulk.count > 1 ? "s" : ""}`}
        </span>
        {rows !== undefined && rows.length > 0 && (
          <button type="button" className="btn-text" data-testid="stock-select-all" onClick={() => bulk.selectRows(rows)}>
            Tout sélectionner
          </button>
        )}
        <button type="button" className="btn btn-secondary" data-testid="stock-select-stop" onClick={bulk.stop}>
          Annuler
        </button>
        <button
          type="button"
          className="btn btn-primary stock-bulk__remove"
          data-testid="stock-select-remove"
          disabled={bulk.count === 0}
          onClick={bulk.openSelected}
        >
          <TrashIcon size={16} aria-hidden="true" />
          Supprimer la sélection…
        </button>
      </div>
    );
  }
  if (rows === undefined || rows.length === 0) return null;
  return (
    <div className="stock-bulk__open">
      <button type="button" className="btn-text" data-testid="stock-select-start" onClick={bulk.start}>
        <CheckSquareIcon size={16} aria-hidden="true" />
        Sélectionner
      </button>
      {filtered && (
        <button type="button" className="btn-danger-text" data-testid="stock-bulk-open" onClick={bulk.openDisplayed}>
          <TrashIcon size={16} aria-hidden="true" />
          {rows.length === 1 ? "Supprimer la ligne affichée…" : `Supprimer les ${rows.length} lignes affichées…`}
        </button>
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
