import { useMemo } from "react";
import { useLocalDecks, useLocalInventories, useLocalStockLines, type LocalInventory } from "../../offline/vtes";
import { useCatalog } from "../catalog/catalogContext";
import { useDeckCardFacts } from "../decks/useDeckCardFacts";
import {
  filterLines,
  focusedInventory,
  libraryTypes,
  resolveWhere,
  tabCounts as computeTabCounts,
  toRows,
  unsortedOf,
  type StockLineRow,
  type StockTab,
  type TypesByCard,
  type WhereFilter,
  type WriteScope,
  type ZoneContext,
} from "./stockLinesModel";
import type { StockFilterState } from "./useStockFilters";

/** Ce que la Collection affiche : les lignes filtrées et tout ce qui en dépend. */
export interface StockCollection {
  /** Lignes filtrées ; `undefined` tant que les lectures locales n'ont pas abouti. */
  rows: StockLineRow[] | undefined;
  tabCounts: Record<StockTab, number> | undefined;
  typeOptions: string[];
  /** Les types de carte sont connus (catalogue local complet) : le sélecteur est actif. */
  typesKnown: boolean;
  zoneContext: ZoneContext;
  totalCopies: number;
  /** Rangement filtré, résolu (une clé disparue retombe sur `"all"`). */
  where: WhereFilter;
  focus: LocalInventory | undefined;
  scope: WriteScope;
  /** Type pris en compte : vide quand le catalogue local ne sait pas les types. */
  type: string;
  isFiltered: boolean;
  /** Comme `isFiltered`, sans compter le rangement filtré. */
  isContentFiltered: boolean;
}

/** Types de chaque carte, lus dans les détails du catalogue local ; `undefined` tant qu'il n'est pas complet. */
function useTypesByCard(cardIds: readonly number[]): TypesByCard {
  const catalog = useCatalog();
  const facts = useDeckCardFacts(cardIds);
  return useMemo(() => {
    if (catalog.detailsComplete !== true || facts === undefined) return undefined;
    return new Map([...facts].map(([cardId, fact]) => [cardId, fact.details?.types ?? []] as const));
  }, [catalog.detailsComplete, facts]);
}

/**
 * Lectures de la Collection : une seule lecture locale (langue, extension,
 * recherche) nourrit à la fois la liste et les compteurs d'onglets, car deux
 * requêtes Dexie indépendantes pouvaient se montrer l'une avant l'autre (liste
 * affichée, compteurs absents ou en retard). Les autres filtres (catégorie,
 * possession, rangement, type) sont des prédicats de `stockLinesModel.ts`,
 * appliqués sur la même lecture.
 */
export function useStockCollection(f: StockFilterState): StockCollection {
  const lines = useLocalStockLines({
    q: f.deferredTerm || undefined,
    languageCode: f.languageCode || undefined,
    cardSetId: f.cardSetId ?? undefined,
  });
  const inventories = useLocalInventories();
  const decks = useLocalDecks({ state: "all" });
  const cardIds = useMemo(() => (lines ?? []).map((line) => line.cardId), [lines]);
  const types = useTypesByCard(cardIds);

  const where = inventories ? resolveWhere(inventories, f.whereRaw) : f.whereRaw;
  const focus = inventories ? focusedInventory(inventories, where) : undefined;
  const unsorted = inventories ? unsortedOf(inventories) : undefined;
  // Le type n'est pris en compte que si le catalogue local sait les types (sinon le sélecteur est désactivé).
  const type = types ? f.typeFilter : "";
  const ready = lines !== undefined && inventories !== undefined;
  const rows = useMemo(
    () =>
      ready
        ? toRows(filterLines(lines, { tab: f.tab, owned: f.ownedFilter, where, type }, types), focus?.key, unsorted?.key)
        : undefined,
    [ready, lines, f.tab, f.ownedFilter, where, type, types, focus?.key, unsorted?.key],
  );
  const tabCounts = useMemo(
    () => (ready ? computeTabCounts(lines, { owned: f.ownedFilter, where, type }, types) : undefined),
    [ready, lines, f.ownedFilter, where, type, types],
  );
  const typeOptions = useMemo(() => libraryTypes(lines ?? [], types), [lines, types]);
  const zoneContext: ZoneContext = useMemo(
    () => ({
      inventories: inventories ?? [],
      deckNames: new Map((decks ?? []).map((deck) => [deck.key, deck.name] as const)),
    }),
    [inventories, decks],
  );
  const totalCopies = useMemo(() => rows?.reduce((sum, row) => sum + row.quantityOwned, 0) ?? 0, [rows]);
  const isContentFiltered =
    f.deferredTerm !== "" ||
    f.languageCode !== "" ||
    f.cardSetId !== null ||
    f.ownedFilter !== "all" ||
    f.tab !== "all" ||
    type !== "";
  const isFiltered = isContentFiltered || where !== "all";
  return {
    rows,
    tabCounts,
    typeOptions,
    typesKnown: types !== undefined,
    zoneContext,
    totalCopies,
    where,
    focus,
    scope: { inventory: focus ?? unsorted, focused: focus !== undefined },
    type,
    isFiltered,
    isContentFiltered,
  };
}
