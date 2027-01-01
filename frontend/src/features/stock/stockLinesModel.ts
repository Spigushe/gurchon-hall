import { compareFolded } from "../../offline/core/foldText";
import type {
  InventoryColor,
  InventoryIcon,
  InventoryKey,
  LocalInventory,
  LocalStockLine,
  LocalStockZone,
} from "../../offline/vtes";
import type { StockSortable } from "./stockSort";
import { t } from "../../i18n";

/**
 * Collection en vue « Tout » (Lot 14, D1, P3 et P4) : filtres, compteurs, nombre
 * mis en avant, cible des écritures d'une ligne et détail des zones. Fonctions
 * pures sur la projection par ligne (`projectStockLines`) : aucune logique de
 * stock n'est réécrite ici, on lit les zones telles que la couche hors ligne les
 * donne.
 */

export type StockTab = "all" | "crypt" | "library" | "proxy";
export type OwnedFilter = "all" | "owned" | "zero";

export const OWNED_FILTERS: Array<{ value: OwnedFilter; label: string }> = [
  { value: "all", label: t("stock.all") },
  { value: "owned", label: t("stock.ownedOwned") },
  { value: "zero", label: t("stock.ownedZero") },
];

/**
 * Filtre par rangement : tout, « Dans un deck », « Mes prêts » (Lot 14b, D8 : la vue
 * des prêts, pas une liste de lignes), ou un rangement (« Non rangé » compris) par sa clé.
 */
export type WhereFilter = "all" | "decks" | "loans" | "scans" | InventoryKey;

/** The filters that do not name a storage of the account; “scans” shows scans, not copies (Lot 22). */
const isFictitious = (where: WhereFilter): where is Exclude<WhereFilter, InventoryKey> =>
  where === "all" || where === "decks" || where === "loans" || where === "scans";

export interface StockFilters {
  tab: StockTab;
  owned: OwnedFilter;
  where: WhereFilter;
  /** Type de carte de bibliothèque (« Action », « Master »…) ; vide : tous. */
  type: string;
}

/** Types de chaque carte, lus dans `cardDetails` ; `undefined` tant que le catalogue local n'est pas complet. */
export type TypesByCard = ReadonlyMap<number, readonly string[]> | undefined;

const inventoryZones = (line: LocalStockLine) =>
  line.zones.flatMap((zone) => (zone.kind === "inventory" ? [zone] : []));

const hasDeckZone = (line: LocalStockLine) => line.zones.some((zone) => zone.kind === "deck");

const hasLoansZone = (line: LocalStockLine) => line.zones.some((zone) => zone.kind === "loans");

/** La ligne a des exemplaires **possédés** dans ce rangement (même s'ils sont tous joués). */
export const inInventory = (line: LocalStockLine, key: InventoryKey): boolean =>
  inventoryZones(line).some((zone) => zone.inventoryKey === key && zone.owned > 0);

function passesWhere(line: LocalStockLine, where: WhereFilter): boolean {
  if (where === "all") return true;
  if (where === "decks") return hasDeckZone(line);
  if (where === "scans") return false;
  return where === "loans" ? hasLoansZone(line) : inInventory(line, where);
}

function passesOwned(line: LocalStockLine, owned: OwnedFilter): boolean {
  return (owned !== "owned" || line.owned !== 0) && (owned !== "zero" || line.owned === 0);
}

function passesTab(line: LocalStockLine, tab: StockTab): boolean {
  // Lot 14b : une ligne seulement empruntée (sa seule zone est « Mes prêts ») n'est pas un proxy.
  if (tab === "proxy") return line.owned === 0 && line.zones.some((zone) => zone.kind !== "loans");
  return tab === "all" || line.category === tab;
}

function passesType(line: LocalStockLine, type: string, types: TypesByCard): boolean {
  return type === "" || (types?.get(line.cardId)?.includes(type) ?? false);
}

/** Les lignes que passent tous les filtres. */
export function filterLines(
  lines: readonly LocalStockLine[],
  filters: StockFilters,
  types: TypesByCard,
): LocalStockLine[] {
  return lines.filter(
    (line) =>
      passesTab(line, filters.tab) &&
      passesOwned(line, filters.owned) &&
      passesWhere(line, filters.where) &&
      passesType(line, filters.type, types),
  );
}

export const STOCK_TABS: readonly StockTab[] = ["all", "crypt", "library", "proxy"];

/**
 * Ce que chaque onglet ramènerait : les mêmes filtres que la liste, sauf
 * l'onglet lui-même (présentation seule, sur la même lecture).
 */
export function tabCounts(
  lines: readonly LocalStockLine[],
  filters: Omit<StockFilters, "tab">,
  types: TypesByCard,
): Record<StockTab, number> {
  const counts: Record<StockTab, number> = { all: 0, crypt: 0, library: 0, proxy: 0 };
  for (const tab of STOCK_TABS) {
    counts[tab] = filterLines(lines, { ...filters, tab }, types).length;
  }
  return counts;
}

/** Types de bibliothèque présents dans la collection, triés comme les noms (casse et accents ignorés). */
export function libraryTypes(lines: readonly LocalStockLine[], types: TypesByCard): string[] {
  const found = new Set<string>();
  for (const line of lines) {
    if (line.category !== "library") continue;
    for (const type of types?.get(line.cardId) ?? []) found.add(type);
  }
  return [...found].sort(compareFolded);
}

/** Rangement dont la clé (canonique ou alias) est celle donnée ; `undefined` s'il a disparu. */
export function findInventory(
  inventories: readonly LocalInventory[],
  key: InventoryKey,
): LocalInventory | undefined {
  return inventories.find((inventory) => inventory.key === key || inventory.aliases.includes(key));
}

/** Filtre sur un rangement : sa clé canonique, ou `"all"` s'il n'existe plus (supprimé depuis, adresse périmée). */
export function resolveWhere(inventories: readonly LocalInventory[], where: WhereFilter): WhereFilter {
  if (isFictitious(where)) return where;
  return findInventory(inventories, where)?.key ?? "all";
}

/** Le rangement filtré, quand le filtre en désigne un. */
export function focusedInventory(
  inventories: readonly LocalInventory[],
  where: WhereFilter,
): LocalInventory | undefined {
  return isFictitious(where) ? undefined : findInventory(inventories, where);
}

/** « Non rangé » : toute écriture sans rangement choisi y va. */
export const unsortedOf = (inventories: readonly LocalInventory[]): LocalInventory | undefined =>
  inventories.find((inventory) => inventory.kind === "unsorted");

/** Ce qu'une écriture sur une ligne vise : un rangement, ce qu'il contient pour la ligne. */
export interface LineTarget {
  inventoryKey: InventoryKey;
  /** Exemplaires possédés dans l'entrée visée (0 si la ligne n'en a pas). */
  owned: number;
  /** Exemplaires libres de cette entrée (possédés moins ce que les decks y prélèvent). */
  free: number;
  notes: string | null;
  /** L'entrée existe dans ce rangement. */
  exists: boolean;
}

/**
 * Où écrit le `+` / `−` d'une ligne : le rangement filtré s'il y en a un, sinon
 * « Non rangé ». D1 : la feuille d'une ligne complète, le transfert et le choix
 * du rangement sont à D2, d'ici là une ligne regroupée ne s'écrit que dans un
 * rangement à la fois, jamais sur son total.
 */
export function targetOf(line: LocalStockLine, inventoryKey: InventoryKey): LineTarget {
  const zone = inventoryZones(line).find((candidate) => candidate.inventoryKey === inventoryKey);
  return {
    inventoryKey,
    owned: zone?.owned ?? 0,
    free: zone?.count ?? 0,
    notes: zone?.notes ?? null,
    exists: zone !== undefined,
  };
}

/**
 * Où une ligne regroupée écrit (Lot 14, D1) : le rangement filtré s'il y en a un,
 * sinon « Non rangé ». Une ligne réunit plusieurs rangements : le `+` / `−` et
 * l'édition en place ne touchent jamais son total, seulement l'entrée de ce
 * rangement-là. Le choix du rangement dans la feuille d'une ligne et le transfert
 * sont à D2.
 */
export interface WriteScope {
  /** Rangement visé : le filtré, sinon « Non rangé » ; `undefined` tant que les rangements ne sont pas lus. */
  inventory: LocalInventory | undefined;
  /** Le rangement est filtré (le nombre mis en avant est le sien). */
  focused: boolean;
}

/**
 * Rangement à passer à une écriture : « Non rangé » s'omet (l'opération porte
 * alors la même forme qu'avant le lot, et ne dépend pas de la clé provisoire
 * d'un miroir pas encore lu), tout autre rangement se désigne par sa clé.
 */
export const inventoryArg = (inventory: LocalInventory | undefined): InventoryKey | undefined =>
  inventory && inventory.kind !== "unsorted" ? inventory.key : undefined;

/** Ce que l'écriture d'une ligne vise ; `undefined` tant que les rangements ne sont pas lus. */
export function targetFor(line: LocalStockLine, scope: WriteScope): LineTarget | undefined {
  return scope.inventory ? targetOf(line, scope.inventory.key) : undefined;
}

/**
 * Corbeille d'une ligne vide : aucun exemplaire nulle part, aucun deck qui joue
 * la carte, et la seule entrée est celle que l'écriture viserait (supprimer
 * une entrée ne doit pas laisser une autre entrée vide dans la ligne).
 */
export function isLineRemovable(
  line: LocalStockLine,
  target: LineTarget,
  deckCount: number,
): boolean {
  return (
    line.owned === 0 &&
    deckCount === 0 &&
    target.exists &&
    inventoryZones(line).every((zone) => zone.inventoryKey === target.inventoryKey)
  );
}

/** Notes d'une ligne : celles du rangement filtré, sinon celles de tous ses rangements, sans doublon. */
export function lineNotes(line: LocalStockLine, focus: InventoryKey | undefined): string | null {
  const zones = inventoryZones(line).filter((zone) => focus === undefined || zone.inventoryKey === focus);
  const notes = [...new Set(zones.flatMap((zone) => (zone.notes ? [zone.notes] : [])))];
  return notes.length > 0 ? notes.join(" · ") : null;
}

/** Nombre de zones à symbole d'une ligne : rangements autres que « Non rangé », puis decks. */
export function symbolZoneCount(line: LocalStockLine, unsortedKey: InventoryKey | undefined): number {
  return line.zones.filter((zone) => zone.kind !== "inventory" || zone.inventoryKey !== unsortedKey).length;
}

/** Une ligne de la Collection prête à trier : le nombre mis en avant est lu sous `quantityOwned`. */
export interface StockLineRow extends StockSortable {
  line: LocalStockLine;
}

/**
 * Lignes affichées. Filtrée sur un rangement, la ligne met en avant son nombre
 * **dans ce rangement** (P3) ; sinon son total possédé.
 */
export function toRows(
  lines: readonly LocalStockLine[],
  focus: InventoryKey | undefined,
  unsortedKey: InventoryKey | undefined,
): StockLineRow[] {
  return lines.map((line) => ({
    line,
    cardId: line.cardId,
    cardName: line.cardName,
    category: line.category,
    languageCode: line.languageCode,
    quantityOwned: focus === undefined ? line.owned : targetOf(line, focus).owned,
    notes: lineNotes(line, focus),
    zones: symbolZoneCount(line, unsortedKey),
  }));
}

/** Symbole d'une zone : celui du rangement, celui du deck, ou aucun (« Non rangé »). */
export type ZoneSymbol =
  | { type: "inventory"; icon: InventoryIcon; color: InventoryColor }
  | { type: "deck" }
  | { type: "loans" }
  | null;

/** Une zone décrite pour l'affichage : son symbole et la phrase du détail. */
export interface ZoneDetail {
  key: string;
  symbol: ZoneSymbol;
  /** « Classeur Échanges : 2 libres » ou « Deck Banu Princes : 2 joués ». */
  text: string;
  /** Le rangement de la zone, pour filtrer la Collection dessus ; absent pour un deck. */
  inventoryKey?: InventoryKey;
  /** La zone est « Mes prêts » : son nom ouvre la vue des prêts (Lot 14b). */
  loans?: true;
}

/** Ce que le détail des zones lit hors de la ligne : les rangements et les noms des decks. */
export interface ZoneContext {
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<string, string>;
  /** Filtre la Collection sur un rangement, depuis son nom dans le détail (recette R2, 2026-12-07). */
  onShowInventory?: (key: InventoryKey) => void;
  /** Ouvre « Mes prêts », depuis la zone des prêts d'une ligne (Lot 14b). */
  onShowLoans?: () => void;
}

const freeLabel = (free: number, owned: number): string => {
  if (free < owned) return free === 0 ? t("stock.noneFreeOf", { owned }) : t("stock.freeOf", { count: free, owned });
  return free === 0 ? t("stock.noneFree") : t("stock.free", { count: free });
};

function describeZone(zone: LocalStockZone, context: ZoneContext): ZoneDetail {
  if (zone.kind === "deck") {
    const name = context.deckNames.get(zone.deckKey);
    return {
      key: `deck:${zone.deckKey}`,
      symbol: { type: "deck" },
      text: t("stock.zoneDetail", {
        name: name ? t("stock.zoneDeck", { name }) : t("stock.unnamedDeck"),
        detail: t("stock.played", { count: zone.count }),
      }),
    };
  }
  if (zone.kind === "loans") {
    // Lot 14b (C18) : « Mes prêts » porte `ArrowsLeftRight` ; le détail dit ce qu'il contient.
    const parts = [
      zone.lent > 0 ? t("stock.lent", { count: zone.lent }) : null,
      zone.borrowed > 0 ? t("stock.borrowed", { count: zone.borrowed }) : null,
    ].filter((part) => part !== null);
    return { key: "loans", symbol: { type: "loans" }, text: t("stock.zoneDetail", { name: t("stock.myLoans"), detail: parts.join(", ") }), loans: true };
  }
  const inventory = findInventory(context.inventories, zone.inventoryKey);
  const symbol: ZoneSymbol =
    inventory && inventory.kind !== "unsorted" && inventory.icon && inventory.color
      ? { type: "inventory", icon: inventory.icon, color: inventory.color }
      : null;
  return {
    key: `inventory:${zone.inventoryKey}`,
    symbol,
    text: t("stock.zoneDetail", {
      name: inventory?.name ?? t("stock.unnamedStorage"),
      detail: freeLabel(zone.count, zone.owned),
    }),
    inventoryKey: inventory?.key ?? zone.inventoryKey,
  };
}

/** Détail de toutes les zones d'une ligne, dans l'ordre de la projection (rangements, puis decks). */
export function describeZones(line: LocalStockLine, context: ZoneContext): ZoneDetail[] {
  return line.zones.map((zone) => describeZone(zone, context));
}

/** Ce qui reste libre dans le rangement filtré quand des decks en jouent (« 2 libres sur 3 »), sinon `null`. */
export function focusFreeLabel(line: LocalStockLine, inventory: LocalInventory): string | null {
  const target = targetOf(line, inventory.key);
  return target.free < target.owned ? freeLabel(target.free, target.owned) : null;
}

/**
 * Nombre mis en avant sous un rangement filtré, dit en mots : « 3 dans Classeur
 * Échanges », avec ce qui est libre quand des decks en jouent.
 */
export function focusLabel(line: LocalStockLine, inventory: LocalInventory): string {
  const target = targetOf(line, inventory.key);
  const params = { owned: target.owned, name: inventory.name };
  return target.free < target.owned
    ? t("stock.focusCountFree", { ...params, free: freeLabel(target.free, target.owned) })
    : t("stock.focusCount", params);
}
