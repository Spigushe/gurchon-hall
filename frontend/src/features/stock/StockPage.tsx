import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { DatabaseIcon, DotsThreeIcon, FunnelIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { consumeIntent, type StockIntent } from "../../app/routes";
import { Kbd } from "../../components/Kbd";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet } from "../../components/Sheet";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import { plural } from "../../labels";
import { useLocalStock, type LocalStockEntry } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { CatalogPanel } from "../catalog/CatalogPanel";
import { BundleDeposit } from "./BundleDeposit";
import { StockForm } from "./StockForm";
import { StockList } from "./StockList";
import {
  DEFAULT_STOCK_SORT,
  STOCK_SORT_COLUMNS,
  type StockSortColumn,
  type StockSortDir,
} from "./stockSort";
import { useCardSetOptions } from "./useCardSetOptions";
import { useLanguageOptions, type LanguageOption } from "./useLanguageOptions";

type Filter = "all" | "crypt" | "library" | "proxy";
type OwnedFilter = "all" | "owned" | "zero";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "crypt", label: "Crypte" },
  { value: "library", label: "Bibliothèque" },
  { value: "proxy", label: "Proxy" },
];

const SORT_DIRECTIONS: Array<{ value: StockSortDir; label: string }> = [
  { value: "asc", label: "Croissant" },
  { value: "desc", label: "Décroissant" },
];

const OWNED_FILTERS: Array<{ value: OwnedFilter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "owned", label: "Possédées" },
  { value: "zero", label: "À 0" },
];

/**
 * Feuille de filtres (handoff : la langue quitte la page et passe dans un menu
 * débordant). Étendue au Lot 5 avec l'extension (Lot 4) et un tri-état de
 * possession, en plus de la langue : le handoff ne dessine que la langue,
 * les deux autres sont un ajout de ce lot (`docs/lots/05-design-mobile/decisions.md`). Le Lot 5c
 * (étape 3) y ajoute le tri (critère + sens) : même état que les en-têtes du
 * tableau bureau, donc le même ordre aux deux largeurs.
 */
function StockFilterSheet({
  languageCode,
  languages,
  onLanguageChange,
  cardSetId,
  cardSets,
  onCardSetChange,
  ownedFilter,
  onOwnedFilterChange,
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
      <BackRow label="Collection" onClick={onClose} />
      <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="sheet__title">
        Filtrer la collection
      </h2>
      <div className="field">
        <label htmlFor={`${id}-language`}>Langue</label>
        <select
          id={`${id}-language`}
          className="underline-field"
          value={languageCode}
          onChange={(event) => onLanguageChange(event.target.value)}
          data-testid="stock-language-filter"
        >
          <option value="">Toutes langues</option>
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.label} ({language.code})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-cardset`}>Extension</label>
        <select
          id={`${id}-cardset`}
          className="underline-field"
          value={cardSetId ?? ""}
          onChange={(event) => onCardSetChange(event.target.value === "" ? null : Number(event.target.value))}
          data-testid="stock-cardset-filter"
        >
          <option value="">Toutes extensions</option>
          {(cardSets.list ?? []).map((set) => (
            <option key={set.id} value={set.id}>
              {set.fullName ? `${set.abbrev} — ${set.fullName}` : set.abbrev}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="tabs tabs--fieldset" aria-label="Stock" data-testid="stock-owned-filter">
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
        <label htmlFor={`${id}-sort`}>Trier par</label>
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
      <fieldset className="tabs tabs--fieldset" aria-label="Sens du tri" data-testid="stock-sort-dir">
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
          Terminé
        </Pill>
      </div>
    </Sheet>
  );
}

/** Collection : une ligne par carte, langue et extension ; saisie et lecture locales. */
export function StockPage({ intent }: { intent?: StockIntent } = {}) {
  const searchId = useId();
  const filterName = useId();
  const desktopLanguageId = useId();
  const catalog = useCatalog();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const isDesktop = useIsDesktop();
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [languageCode, setLanguageCode] = useState("");
  const [cardSetId, setCardSetId] = useState<number | null>(null);
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>("all");
  // Tri : un seul état pour les en-têtes du tableau bureau et la feuille de filtres.
  const [sort, setSort] = useState(DEFAULT_STOCK_SORT);
  const toggleSort = (column: StockSortColumn) =>
    setSort((current) =>
      column === current.column
        ? { column, dir: current.dir === "asc" ? "desc" : "asc" }
        : { column, dir: "asc" },
    );
  const deferred = useDeferredValue(term.trim());
  const category = filter === "crypt" || filter === "library" ? filter : undefined;
  // Une seule lecture locale (langue, extension, recherche) nourrit à la fois la
  // liste et les compteurs d'onglets : deux requêtes Dexie indépendantes pouvaient
  // se montrer l'une avant l'autre (liste affichée, compteurs absents ou en retard).
  // La catégorie, un simple prédicat, s'applique ici sur la même lecture.
  const countBase = useLocalStock({
    q: deferred || undefined,
    languageCode: languageCode || undefined,
    cardSetId: cardSetId ?? undefined,
  });
  const entries = useMemo(
    () =>
      countBase?.filter((entry) => {
        if (category && entry.category !== category) return false;
        if (filter === "proxy" && entry.quantityOwned !== 0) return false;
        if (ownedFilter === "owned" && entry.quantityOwned === 0) return false;
        if (ownedFilter === "zero" && entry.quantityOwned !== 0) return false;
        return true;
      }),
    [countBase, category, filter, ownedFilter],
  );
  const tabCounts = useMemo(() => {
    if (!countBase) return undefined;
    const passesOwned = (entry: LocalStockEntry) =>
      (ownedFilter !== "owned" || entry.quantityOwned !== 0) &&
      (ownedFilter !== "zero" || entry.quantityOwned === 0);
    const passesTab = (entry: LocalStockEntry, tab: Filter) =>
      (tab !== "crypt" || entry.category === "crypt") &&
      (tab !== "library" || entry.category === "library") &&
      (tab !== "proxy" || entry.quantityOwned === 0);
    const counts: Record<Filter, number> = { all: 0, crypt: 0, library: 0, proxy: 0 };
    for (const entry of countBase) {
      if (!passesOwned(entry)) continue;
      for (const option of FILTERS) {
        if (passesTab(entry, option.value)) counts[option.value] += 1;
      }
    }
    return counts;
  }, [countBase, ownedFilter]);
  const totalCopies = useMemo(
    () => entries?.reduce((sum, entry) => sum + entry.quantityOwned, 0) ?? 0,
    [entries],
  );

  const [mode, setMode] = useState<"closed" | "create" | "edit">("closed");
  const [editing, setEditing] = useState<LocalStockEntry | null>(null);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const isFiltered = isStockFiltered(deferred, languageCode, cardSetId, ownedFilter, filter);
  // Collection vide sans filtre : les deux actions passent dans l'état vide (une seule paire de boutons).
  const showActions = entries !== undefined && !(entries.length === 0 && !isFiltered);

  const openCreate = () => {
    setEditing(null);
    setMode("create");
  };
  const openEdit = (entry: LocalStockEntry) => {
    setEditing(entry);
    setMode("edit");
  };
  const closeForm = () => setMode("closed");

  // Intention portée par l'adresse (`#/collection?action=ajouter|verser`, raccourcis
  // de l'Atelier) : ouvre la feuille annoncée, puis retire l'intention de
  // l'adresse (`consumeIntent`) pour qu'un rechargement ou un retour arrière ne la
  // rouvre pas. L'ouverture est décidée au rendu, quand la valeur de `intent`
  // change (état dérivé, pas d'`setState` dans un effet) : un nouveau rendu avec
  // la même valeur ne la rejoue pas. L'effet, lui, ne touche que l'adresse.
  const [seenIntent, setSeenIntent] = useState<StockIntent | undefined>(undefined);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "add") {
      setEditing(null);
      setMode("create");
    } else if (intent === "bundle") {
      setBundleOpen(true);
    }
  }
  useEffect(() => {
    if (intent) consumeIntent({ name: "stock", intent });
  }, [intent]);

  // `N` ouvre la même feuille que le bouton d'en-tête bureau (ou la pilule
  // flottante mobile), `V` verse un produit, `F` ouvre la feuille de filtres
  // (même bouton que « Plus de filtres » mobile, cf. `stock-filters-open`
  // ci-dessous). Désactivés tant qu'une feuille de cet écran est déjà ouverte
  // — même garde que `DecksPage.tsx` (`enabled: !creating`) : une frappe
  // derrière une feuille ouverte ne doit pas en ouvrir une seconde.
  useKeyboardShortcuts(
    [
      { keys: ["n"], onTrigger: openCreate, legend: "Ajouter une carte" },
      { keys: ["v"], onTrigger: () => setBundleOpen(true), legend: "Verser un produit" },
      { keys: ["f"], onTrigger: () => setFiltersOpen(true), legend: "Filtres" },
    ],
    { enabled: mode === "closed" && !bundleOpen && !filtersOpen },
  );

  return (
    <div
      className={showActions ? "page page--with-floating page--stock" : "page page--stock"}
      data-testid="stock-page"
    >
      <StockHeader entries={entries} totalCopies={totalCopies} isDesktop={isDesktop} onDeposit={() => setBundleOpen(true)} onCreate={openCreate} />

      {catalog.count === 0 && <CatalogPanel compact />}

      <div className="search-field">
        <MagnifyingGlassIcon size={18} className="search-field__icon" />
        <label htmlFor={searchId} className="sr-only">
          Chercher dans ma collection
        </label>
        <input
          id={searchId}
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          autoComplete="off"
          placeholder="Chercher dans ma collection"
          data-testid="stock-search"
        />
      </div>

      <div className="filter-row">
        <fieldset className="tabs tabs--fieldset" aria-label="Filtrer par catégorie">
          {FILTERS.map((option) => (
            <label key={option.value} className="tab-option">
              <input
                type="radio"
                name={filterName}
                value={option.value}
                checked={filter === option.value}
                onChange={() => setFilter(option.value)}
              />
              <span className="tab-option__label">
                {option.label}
                {/* Compteurs (handoff « d02 », étendus au mobile au Lot 5c étape 3) :
                    même prédicat que le filtrage de `entries` ci-dessus, appliqué à
                    `countBase` (sans restriction de catégorie) pour afficher combien
                    chaque onglet ramènerait — présentation seule, ni état ni requête
                    nouveaux. */}
                {tabCounts && (
                  <span className="tab-option__count" data-testid={`stock-tab-count-${option.value}`}>
                    {" "}
                    · {tabCounts[option.value]}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        {isDesktop && (
          <div className="stock-header__language">
            <label className="sr-only" htmlFor={desktopLanguageId}>
              Langue
            </label>
            <select
              id={desktopLanguageId}
              className="underline-field"
              value={languageCode}
              onChange={(event) => setLanguageCode(event.target.value)}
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
        )}
        {/*
         * Même bouton aux deux largeurs (un seul composant, cf. `docs/lots/05bis-design-bureau/plan.md`
         * § Risques) : ouvre la même `StockFilterSheet` (extension, tri-état
         * possédé/à 0). Sur mobile, rond et muet (« Plus de filtres ») ; sur
         * bureau, libellé « Filtrer le tableau » avec kbd `F` (handoff « d02 »,
         * le sélecteur de langue en sort pour rejoindre l'en-tête ci-dessus).
         */}
        <FiltersButton isDesktop={isDesktop} onOpen={() => setFiltersOpen(true)} />
      </div>
      <ActiveFiltersHint
        languageCode={languageCode}
        cardSetId={cardSetId}
        ownedFilter={ownedFilter}
        languages={languages}
        cardSets={cardSets}
      />

      <StockList
        entries={entries}
        filtered={isFiltered}
        sortColumn={sort.column}
        sortDir={sort.dir}
        onToggleSort={toggleSort}
        onEdit={openEdit}
        onAdd={openCreate}
        onDeposit={() => setBundleOpen(true)}
      />

      {mode !== "closed" && (
        <StockForm key={editing ? `${editing.cardId}|${editing.languageCode}|${editing.cardSetId}` : "new"} editing={editing} onDone={closeForm} />
      )}

      {filtersOpen && (
        <StockFilterSheet
          languageCode={languageCode}
          languages={languages}
          onLanguageChange={setLanguageCode}
          cardSetId={cardSetId}
          cardSets={cardSets}
          onCardSetChange={setCardSetId}
          ownedFilter={ownedFilter}
          onOwnedFilterChange={setOwnedFilter}
          sortColumn={sort.column}
          sortDir={sort.dir}
          onSortChange={(column, dir) => setSort({ column, dir })}
          onClose={() => setFiltersOpen(false)}
        />
      )}

      {bundleOpen && <BundleDeposit onClose={() => setBundleOpen(false)} />}

      {showActions && (
        <div className="floating-actions">
          <Pill onClick={openCreate} data-testid="stock-add">
            <PlusIcon size={20} />
            Ajouter une carte
          </Pill>
          <button
            type="button"
            className="round-btn"
            aria-label="Verser un produit"
            data-testid="bundle-open"
            onClick={() => setBundleOpen(true)}
          >
            <DatabaseIcon size={20} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Un filtre au moins est posé (recherche, langue, extension, possédé, onglet). */
function isStockFiltered(
  term: string,
  languageCode: string,
  cardSetId: number | null,
  ownedFilter: OwnedFilter,
  filter: Filter,
): boolean {
  return term !== "" || languageCode !== "" || cardSetId !== null || ownedFilter !== "all" || filter !== "all";
}

/** Rappel des filtres posés hors des onglets : langue, extension, possédé ou à 0. */
function ActiveFiltersHint({
  languageCode,
  cardSetId,
  ownedFilter,
  languages,
  cardSets,
}: {
  languageCode: string;
  cardSetId: number | null;
  ownedFilter: OwnedFilter;
  languages: ReturnType<typeof useLanguageOptions>;
  cardSets: ReturnType<typeof useCardSetOptions>;
}) {
  if (languageCode === "" && cardSetId === null && ownedFilter === "all") return null;
  return (
    <p className="hint" data-testid="stock-language-active">
      {languageCode !== "" &&
        `Langue : ${languages.find((language) => language.code === languageCode)?.label ?? languageCode} (${languageCode})`}
      {languageCode !== "" && (cardSetId !== null || ownedFilter !== "all") && " · "}
      {cardSetId !== null &&
        `Extension : ${cardSets.byId.has(cardSetId) ? cardSets.byId.get(cardSetId)!.abbrev : cardSetId}`}
      {cardSetId !== null && ownedFilter !== "all" && " · "}
      {ownedFilter !== "all" && OWNED_FILTERS.find((option) => option.value === ownedFilter)?.label}
    </p>
  );
}

/** Titre, décompte, et sur bureau les boutons « Verser un produit » et « Ajouter une carte ». */
function StockHeader({
  entries,
  totalCopies,
  isDesktop,
  onDeposit,
  onCreate,
}: {
  entries: LocalStockEntry[] | undefined;
  totalCopies: number;
  isDesktop: boolean;
  onDeposit: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="stock-header">
      <div>
        <h2 className="page-title">Collection</h2>
        <p className="page-meta">
          {entries ? plural(entries.length, "entrée") : "…"} · une ligne par carte, langue et extension
          {entries && (
            <>
              {" · "}
              <span data-testid="stock-total-copies">{plural(totalCopies, "exemplaire")}</span>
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
