import { useEffect, useState } from "react";
import { consumeIntent, navigate, type StockInventoryParam, type StockIntent } from "../../app/routes";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import type { InventoryKey, LocalStockLine } from "../../offline/vtes";
import { t } from "../../i18n";

/** Les feuilles de la Collection (saisie, versement, filtres, rangements) et ce qui les ouvre. */
export interface StockSheets {
  mode: "closed" | "create" | "edit";
  /** Ligne dont le formulaire est ouvert ; `null` pour une saisie neuve. */
  editing: LocalStockLine | null;
  bundleOpen: boolean;
  filtersOpen: boolean;
  inventoriesOpen: boolean;
  /** Rangement où l'on range des cartes (« Ranger des cartes ici ») ; proposé comme destination à la feuille d'une ligne. */
  moveTarget: InventoryKey | null;
  openCreate: () => void;
  openEdit: (line: LocalStockLine) => void;
  closeForm: () => void;
  setBundleOpen: (open: boolean) => void;
  setFiltersOpen: (open: boolean) => void;
  setInventoriesOpen: (open: boolean) => void;
  setMoveTarget: (key: InventoryKey | null) => void;
}

/**
 * Feuilles de la Collection et raccourcis clavier.
 *
 * Intention portée par l'adresse (`#/collection?action=ajouter|verser`,
 * raccourcis de l'Atelier) : ouvre la feuille annoncée, puis retire l'intention
 * de l'adresse (`consumeIntent`) pour qu'un rechargement ou un retour arrière ne
 * la rouvre pas. L'ouverture est décidée au rendu, quand la valeur de `intent`
 * change (état dérivé, pas d'`setState` dans un effet) : un nouveau rendu avec la
 * même valeur ne la rejoue pas. L'effet, lui, ne touche que l'adresse.
 *
 * `N` ouvre la même feuille que le bouton d'en-tête bureau (ou la pilule
 * flottante mobile), `V` verse un produit, `F` ouvre la feuille de filtres.
 * Désactivés tant qu'une feuille de cet écran est déjà ouverte — même garde que
 * `DecksPage.tsx` : une frappe derrière une feuille ouverte ne doit pas en ouvrir
 * une seconde.
 */
export function useStockSheets(
  intent: StockIntent | undefined,
  inventory: StockInventoryParam | undefined,
  /** Faux sous « Mes prêts » (Lot 14b) : N, V et F visent les lignes de la Collection, absentes de cette vue. */
  shortcuts = true,
): StockSheets {
  const [mode, setMode] = useState<StockSheets["mode"]>("closed");
  const [editing, setEditing] = useState<LocalStockLine | null>(null);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [inventoriesOpen, setInventoriesOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<InventoryKey | null>(null);

  const openCreate = () => {
    setEditing(null);
    setMode("create");
  };
  const openEdit = (line: LocalStockLine) => {
    setEditing(line);
    setMode("edit");
  };

  const [seenIntent, setSeenIntent] = useState<StockIntent | undefined>(undefined);
  if (intent !== seenIntent) {
    setSeenIntent(intent);
    if (intent === "add") openCreate();
    else if (intent === "bundle") setBundleOpen(true);
  }
  useEffect(() => {
    if (intent) consumeIntent({ name: "stock", intent, inventory });
  }, [intent, inventory]);

  useKeyboardShortcuts(
    [
      { keys: ["n"], onTrigger: openCreate, legend: t("stock.addCard") },
      { keys: ["v"], onTrigger: () => setBundleOpen(true), legend: t("stock.addProduct") },
      { keys: ["f"], onTrigger: () => setFiltersOpen(true), legend: t("stock.filters") },
      { keys: ["s"], onTrigger: () => navigate({ name: "stock", inventory: "scans" }), legend: t("scan.linkScan") },
      // `G S` opens Sync (`App.tsx`): its `S` must not open the scan as well.
      { keys: ["g", "s"], onTrigger: () => {} },
    ],
    { enabled: shortcuts && mode === "closed" && !bundleOpen && !filtersOpen && !inventoriesOpen },
  );

  return {
    mode,
    editing,
    bundleOpen,
    filtersOpen,
    inventoriesOpen,
    moveTarget,
    openCreate,
    openEdit,
    closeForm: () => setMode("closed"),
    setBundleOpen,
    setFiltersOpen,
    setInventoriesOpen,
    setMoveTarget,
  };
}
