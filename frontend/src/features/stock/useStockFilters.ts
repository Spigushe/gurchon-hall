import { useDeferredValue, useState } from "react";
import { replaceStockInventory, type StockInventoryParam } from "../../app/routes";
import type { OwnedFilter, StockTab, WhereFilter } from "./stockLinesModel";
import { DEFAULT_STOCK_SORT, type StockSortColumn, type StockSortDir } from "./stockSort";

/** Les filtres et le tri de la Collection, avec leurs réglages. Tenus ensemble pour passer d'un bloc aux lectures. */
export interface StockFilterState {
  term: string;
  setTerm: (term: string) => void;
  /** Recherche différée : celle que la lecture locale reçoit. */
  deferredTerm: string;
  tab: StockTab;
  setTab: (tab: StockTab) => void;
  languageCode: string;
  setLanguageCode: (code: string) => void;
  cardSetId: number | null;
  setCardSetId: (id: number | null) => void;
  ownedFilter: OwnedFilter;
  setOwnedFilter: (owned: OwnedFilter) => void;
  typeFilter: string;
  setTypeFilter: (type: string) => void;
  /** Rangement filtré tel que l'adresse ou l'utilisateur l'a posé, avant de savoir s'il existe encore. */
  whereRaw: WhereFilter;
  /** Change le rangement filtré et réécrit l'adresse. */
  changeWhere: (where: WhereFilter) => void;
  sort: { column: StockSortColumn; dir: StockSortDir };
  setSort: (sort: { column: StockSortColumn; dir: StockSortDir }) => void;
  /** Clic sur un en-tête : même colonne, inverse le sens ; autre colonne, croissant. */
  toggleSort: (column: StockSortColumn) => void;
}

/**
 * États de filtre de la Collection. Le rangement filtré est porté par l'adresse
 * (`#/collection?rangement=<id>`) : l'état local suit la prop quand l'adresse
 * change (état dérivé, comme l'intention d'ouverture) et réécrit l'adresse quand
 * on change de filtre sans passer par un lien.
 */
export function useStockFilters(inventory: StockInventoryParam | undefined): StockFilterState {
  const [term, setTerm] = useState("");
  const [tab, setTab] = useState<StockTab>("all");
  const [languageCode, setLanguageCode] = useState("");
  const [cardSetId, setCardSetId] = useState<number | null>(null);
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [whereRaw, setWhereRaw] = useState<WhereFilter>(inventory ?? "all");
  const [seenInventory, setSeenInventory] = useState(inventory);
  if (inventory !== seenInventory) {
    setSeenInventory(inventory);
    setWhereRaw(inventory ?? "all");
  }
  const changeWhere = (next: WhereFilter) => {
    setWhereRaw(next);
    replaceStockInventory(next === "all" ? undefined : next);
  };
  // Tri : un seul état pour les en-têtes du tableau bureau et la feuille de filtres.
  const [sort, setSort] = useState(DEFAULT_STOCK_SORT);
  const toggleSort = (column: StockSortColumn) =>
    setSort((current) =>
      column === current.column
        ? { column, dir: current.dir === "asc" ? "desc" : "asc" }
        : { column, dir: "asc" },
    );
  const deferredTerm = useDeferredValue(term.trim());
  return {
    term,
    setTerm,
    deferredTerm,
    tab,
    setTab,
    languageCode,
    setLanguageCode,
    cardSetId,
    setCardSetId,
    ownedFilter,
    setOwnedFilter,
    typeFilter,
    setTypeFilter,
    whereRaw,
    changeWhere,
    sort,
    setSort,
    toggleSort,
  };
}
