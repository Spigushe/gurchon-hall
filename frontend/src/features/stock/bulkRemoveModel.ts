import type { InventoryKey, LocalInventory, LocalStockLine, StockWrite } from "../../offline/vtes";
import { findInventory, inventoryArg } from "./stockLinesModel";

/**
 * Suppression groupée de la Collection (hors lot, après la v2.0.1) : retirer
 * d'un coup des lignes, celles qu'affichent les filtres ou celles qu'on a
 * sélectionnées, par exemple un précon versé dans la mauvaise langue.
 * Fonctions pures sur la projection par ligne.
 *
 * Retirer tous les exemplaires d'une ligne supprime ses entrées (`stock.delete`,
 * comme la corbeille d'une ligne). En retirer une partie baisse ses entrées
 * (`stock.upsert`, notes gardées), dans l'ordre de ses rangements ; une entrée
 * vidée en chemin est supprimée.
 *
 * Une entrée dont un deck joue des exemplaires réels reste : le serveur
 * refuserait sa suppression (409), et la retirer ici ferait croire à une
 * suppression qui reviendrait au rafraîchissement suivant.
 */

/** Une entrée de la ligne, dans un rangement. */
export interface BulkEntry {
  inventoryKey: InventoryKey;
  /** Exemplaires possédés dans cette entrée. */
  owned: number;
  notes: string | null;
}

/** Ce que la suppression peut faire d'une ligne. */
export interface BulkLine {
  line: LocalStockLine;
  /** Entrées que la suppression peut toucher. */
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
 * filtré (`focus`), réparties entre touchables et gardées.
 */
export function planLine(line: LocalStockLine, focus: InventoryKey | undefined): BulkLine {
  const claimed = claimedInventories(line);
  const removed: BulkEntry[] = [];
  const kept: BulkEntry[] = [];
  for (const zone of line.zones) {
    if (zone.kind !== "inventory") continue;
    if (focus !== undefined && zone.inventoryKey !== focus) continue;
    const entry = { inventoryKey: zone.inventoryKey, owned: zone.owned, notes: zone.notes };
    const retained = claimed.has(zone.inventoryKey) || zone.count < zone.owned;
    (retained ? kept : removed).push(entry);
  }
  return { line, removed, kept };
}

/** Le plan de toutes les lignes données, dans leur ordre. */
export function planBulkRemoval(
  lines: readonly LocalStockLine[],
  focus: InventoryKey | undefined,
): BulkLine[] {
  return lines.map((line) => planLine(line, focus));
}

/** La ligne peut être cochée : au moins une de ses entrées peut partir. */
export const isRemovable = (plan: BulkLine): boolean => plan.removed.length > 0;

/** Exemplaires que la suppression peut retirer d'une ligne (tous ceux de ses entrées touchables). */
export const removedCopies = (plan: BulkLine): number =>
  plan.removed.reduce((sum, entry) => sum + entry.owned, 0);

/** Nombre d'exemplaires à retirer d'une ligne, ramené entre 1 et son maximum ; tous si rien n'est dit. */
export function copiesToRemove(plan: BulkLine, counts: ReadonlyMap<string, number>): number {
  const max = removedCopies(plan);
  const asked = counts.get(plan.line.key);
  if (asked === undefined || !Number.isFinite(asked)) return max;
  return Math.min(max, Math.max(Math.min(1, max), Math.trunc(asked)));
}

/**
 * Rangement à passer à l'écriture : comme ailleurs dans la Collection,
 * « Non rangé » s'omet ; un rangement introuvable se désigne par sa clé.
 */
function entryInventory(
  inventories: readonly LocalInventory[],
  key: InventoryKey,
): InventoryKey | undefined {
  const inventory = findInventory(inventories, key);
  return inventory ? inventoryArg(inventory) : key;
}

/** Les écritures d'une ligne pour en retirer `count` exemplaires. */
function lineWrites(plan: BulkLine, count: number, inventories: readonly LocalInventory[]): StockWrite[] {
  const { line } = plan;
  const ref = (entry: BulkEntry) => ({
    cardId: line.cardId,
    languageCode: line.languageCode,
    cardSetId: line.cardSetId,
    inventory: entryInventory(inventories, entry.inventoryKey),
  });
  if (count >= removedCopies(plan)) {
    return plan.removed.map((entry) => ({ kind: "delete", ...ref(entry) }));
  }
  const writes: StockWrite[] = [];
  let left = count;
  for (const entry of plan.removed) {
    if (left <= 0) break;
    const taken = Math.min(left, entry.owned);
    if (taken === 0) continue;
    left -= taken;
    writes.push(
      taken === entry.owned
        ? { kind: "delete", ...ref(entry) }
        : { kind: "save", ...ref(entry), quantityOwned: entry.owned - taken, notes: entry.notes },
    );
  }
  return writes;
}

/** Les écritures de la suppression, pour les lignes cochées, dans l'ordre des lignes. */
export function removalWrites(
  plans: readonly BulkLine[],
  selected: ReadonlySet<string>,
  inventories: readonly LocalInventory[],
  counts: ReadonlyMap<string, number> = new Map(),
): StockWrite[] {
  return plans
    .filter((plan) => selected.has(plan.line.key) && isRemovable(plan))
    .flatMap((plan) => lineWrites(plan, copiesToRemove(plan, counts), inventories));
}

/** Totaux de la sélection : lignes cochées et exemplaires retirés. */
export function selectionTotals(
  plans: readonly BulkLine[],
  selected: ReadonlySet<string>,
  counts: ReadonlyMap<string, number> = new Map(),
): { lines: number; copies: number } {
  let lines = 0;
  let copies = 0;
  for (const plan of plans) {
    if (!selected.has(plan.line.key) || !isRemovable(plan)) continue;
    lines += 1;
    copies += copiesToRemove(plan, counts);
  }
  return { lines, copies };
}
