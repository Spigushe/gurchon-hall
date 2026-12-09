import type { InventoryKey, LocalInventory, LocalStockLine, StockEntryRef } from "../../offline/vtes";
import { findInventory, inventoryArg } from "./stockLinesModel";

/**
 * Suppression groupée de la Collection (hors lot, après la v2.0.1) : retirer
 * d'un coup les lignes affichées, par exemple un précon versé dans la mauvaise
 * langue. Fonctions pures sur la projection par ligne : chaque entrée part par
 * un `stock.delete`, exactement comme la corbeille d'une ligne.
 *
 * Une entrée dont un deck joue des exemplaires réels reste : le serveur la
 * refuserait (409), et la retirer ici ferait croire à une suppression qui
 * reviendrait au rafraîchissement suivant.
 */

/** Une entrée de la ligne, dans un rangement. */
export interface BulkEntry {
  inventoryKey: InventoryKey;
  /** Exemplaires possédés dans cette entrée. */
  owned: number;
}

/** Ce que la suppression ferait d'une ligne affichée. */
export interface BulkLine {
  line: LocalStockLine;
  /** Entrées retirées. */
  removed: BulkEntry[];
  /** Entrées gardées : un deck y prélève des exemplaires réels. */
  kept: BulkEntry[];
}

/** Rangements où un deck de la ligne prélève des exemplaires réels. */
function claimedInventories(line: LocalStockLine): Set<InventoryKey> {
  const claimed = new Set<InventoryKey>();
  for (const zone of line.zones) {
    if (zone.kind === "deck" && zone.count > 0) claimed.add(zone.takesFrom);
  }
  return claimed;
}

/**
 * Le plan d'une ligne : ses entrées, toutes ou seulement celle du rangement
 * filtré (`focus`), réparties entre retirées et gardées.
 */
export function planLine(line: LocalStockLine, focus: InventoryKey | undefined): BulkLine {
  const claimed = claimedInventories(line);
  const removed: BulkEntry[] = [];
  const kept: BulkEntry[] = [];
  for (const zone of line.zones) {
    if (zone.kind !== "inventory") continue;
    if (focus !== undefined && zone.inventoryKey !== focus) continue;
    const entry = { inventoryKey: zone.inventoryKey, owned: zone.owned };
    const retained = claimed.has(zone.inventoryKey) || zone.count < zone.owned;
    (retained ? kept : removed).push(entry);
  }
  return { line, removed, kept };
}

/** Le plan de toutes les lignes affichées, dans l'ordre de la liste. */
export function planBulkRemoval(
  lines: readonly LocalStockLine[],
  focus: InventoryKey | undefined,
): BulkLine[] {
  return lines.map((line) => planLine(line, focus));
}

/** La ligne peut être cochée : au moins une de ses entrées partirait. */
export const isRemovable = (plan: BulkLine): boolean => plan.removed.length > 0;

/** Exemplaires que la suppression retire pour une ligne. */
export const removedCopies = (plan: BulkLine): number =>
  plan.removed.reduce((sum, entry) => sum + entry.owned, 0);

/**
 * Rangement à passer à `stock.delete` : comme ailleurs dans la Collection,
 * « Non rangé » s'omet ; un rangement introuvable se désigne par sa clé.
 */
function entryInventory(
  inventories: readonly LocalInventory[],
  key: InventoryKey,
): InventoryKey | undefined {
  const inventory = findInventory(inventories, key);
  return inventory ? inventoryArg(inventory) : key;
}

/** Les écritures de la suppression : une par entrée retirée des lignes cochées. */
export function removalWrites(
  plans: readonly BulkLine[],
  selected: ReadonlySet<string>,
  inventories: readonly LocalInventory[],
): StockEntryRef[] {
  return plans
    .filter((plan) => selected.has(plan.line.key))
    .flatMap((plan) =>
      plan.removed.map((entry) => ({
        cardId: plan.line.cardId,
        languageCode: plan.line.languageCode,
        cardSetId: plan.line.cardSetId,
        inventory: entryInventory(inventories, entry.inventoryKey),
      })),
    );
}

/** Totaux de la sélection : lignes cochées et exemplaires retirés. */
export function selectionTotals(
  plans: readonly BulkLine[],
  selected: ReadonlySet<string>,
): { lines: number; copies: number } {
  let lines = 0;
  let copies = 0;
  for (const plan of plans) {
    if (!selected.has(plan.line.key) || !isRemovable(plan)) continue;
    lines += 1;
    copies += removedCopies(plan);
  }
  return { lines, copies };
}
