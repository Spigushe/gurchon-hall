import type { DeckKey, InventoryKey, LocalInventory, LocalStockLine, StockWrite } from "../../offline/vtes";
import { plural } from "../../labels";
import { findInventory, inventoryArg, type ZoneContext } from "./stockLinesModel";

/**
 * Suppression groupée de la Collection (v2.1.0, hors lot) : retirer d'un coup
 * des lignes, celles qu'affichent les filtres ou celles qu'on a sélectionnées,
 * par exemple un précon versé dans la mauvaise langue. Fonctions pures sur la
 * projection par ligne.
 *
 * Seuls les exemplaires **libres** partent : ceux qu'un deck joue restent, le
 * serveur refusant de descendre une entrée sous ce que les decks en prélèvent
 * (409). Une entrée dont aucun exemplaire n'est joué part entièrement
 * (`stock.delete`, comme la corbeille d'une ligne) quand on retire tous ses
 * exemplaires ; sinon elle baisse (`stock.upsert`, notes gardées), au plus
 * jusqu'au nombre joué. Les entrées d'une ligne se vident dans l'ordre de ses
 * rangements.
 */

/** Une entrée de la ligne, dans un rangement. */
export interface BulkEntry {
  inventoryKey: InventoryKey;
  /** Exemplaires possédés dans cette entrée. */
  owned: number;
  /** Exemplaires libres : possédés moins ce que les decks y jouent. */
  free: number;
  notes: string | null;
}

/** Ce que la suppression peut faire d'une ligne. */
export interface BulkLine {
  line: LocalStockLine;
  /** Entrées que la suppression peut toucher : un exemplaire libre au moins, ou aucun exemplaire joué. */
  removed: BulkEntry[];
  /** Entrées gardées telles quelles : tous leurs exemplaires sont joués par des decks. */
  kept: BulkEntry[];
  /** Exemplaires joués par des decks dans les entrées visées : ils restent. */
  played: number;
  /** Decks qui jouent ces exemplaires. */
  decks: DeckKey[];
}

const playedOf = (entry: BulkEntry) => entry.owned - entry.free;

/**
 * Le plan d'une ligne : ses entrées, toutes ou seulement celle du rangement
 * filtré (`focus`), réparties entre touchables et gardées.
 */
export function planLine(line: LocalStockLine, focus: InventoryKey | undefined): BulkLine {
  const removed: BulkEntry[] = [];
  const kept: BulkEntry[] = [];
  const inventories = new Set<InventoryKey>();
  for (const zone of line.zones) {
    if (zone.kind !== "inventory") continue;
    if (focus !== undefined && zone.inventoryKey !== focus) continue;
    inventories.add(zone.inventoryKey);
    const entry = {
      inventoryKey: zone.inventoryKey,
      owned: zone.owned,
      free: Math.max(0, Math.min(zone.count, zone.owned)),
      notes: zone.notes,
    };
    (entry.free > 0 || playedOf(entry) === 0 ? removed : kept).push(entry);
  }
  const decks = line.zones.flatMap((zone) =>
    zone.kind === "deck" && zone.count > 0 && inventories.has(zone.takesFrom) ? [zone.deckKey] : [],
  );
  const played = [...removed, ...kept].reduce((sum, entry) => sum + playedOf(entry), 0);
  return { line, removed, kept, played, decks: [...new Set(decks)] };
}

/** Le plan de toutes les lignes données, dans leur ordre. */
export function planBulkRemoval(
  lines: readonly LocalStockLine[],
  focus: InventoryKey | undefined,
): BulkLine[] {
  return lines.map((line) => planLine(line, focus));
}

/** La ligne peut être cochée : au moins une de ses entrées peut partir ou baisser. */
export const isRemovable = (plan: BulkLine): boolean => plan.removed.length > 0;

/** Exemplaires que la suppression peut retirer d'une ligne : tous ses libres. */
export const removedCopies = (plan: BulkLine): number =>
  plan.removed.reduce((sum, entry) => sum + entry.free, 0);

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

/**
 * Les écritures d'une ligne pour en retirer `count` exemplaires libres. Retirer
 * tout ce qu'il y a de libre supprime aussi une entrée sans exemplaire (proxy).
 */
function lineWrites(plan: BulkLine, count: number, inventories: readonly LocalInventory[]): StockWrite[] {
  const { line } = plan;
  const all = count >= removedCopies(plan);
  const writes: StockWrite[] = [];
  let left = count;
  for (const entry of plan.removed) {
    const taken = Math.min(left, entry.free);
    left -= taken;
    if (taken === 0 && !(all && entry.owned === 0)) continue;
    const ref = {
      cardId: line.cardId,
      languageCode: line.languageCode,
      cardSetId: line.cardSetId,
      inventory: entryInventory(inventories, entry.inventoryKey),
    };
    const quantityOwned = entry.owned - taken;
    writes.push(
      quantityOwned === 0
        ? { kind: "delete", ...ref }
        : { kind: "save", ...ref, quantityOwned, notes: entry.notes },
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

/** Noms des decks par clé, comme la Collection les lit (`ZoneContext.deckNames`). */
export type DeckNames = ZoneContext["deckNames"];

/** « « Recette R20 » », « « A » et « B » », ou « un deck » quand les noms ne sont pas lus. */
function decksLabel(plan: BulkLine, deckNames: DeckNames): string {
  const names = plan.decks.flatMap((key) => {
    const name = deckNames.get(key);
    return name ? [`« ${name} »`] : [];
  });
  if (names.length === 0) return plan.decks.length > 1 ? "des decks" : "un deck";
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;
}

/**
 * Ce qui reste d'une ligne : les exemplaires joués par des decks. « 1 exemplaire
 * joué dans « Recette R20 » reste en collection », ou, quand rien n'est libre,
 * « Gardée : 1 exemplaire, joué dans « Recette R20 ». »
 */
export function keptHint(plan: BulkLine, deckNames: DeckNames): string | null {
  if (plan.played === 0) return null;
  const decks = decksLabel(plan, deckNames);
  const many = plan.played > 1;
  if (!isRemovable(plan)) {
    return `Gardée : ${plural(plan.played, "exemplaire")}, ${many ? "tous joués" : "joué"} dans ${decks}.`;
  }
  return `${plural(plan.played, "exemplaire")} joué${many ? "s" : ""} dans ${decks} ${many ? "restent" : "reste"} en collection.`;
}

/** Ce que la ligne perd : « 2 exemplaires à supprimer », ou « 1/3 à supprimer » pour une partie. */
export const removedLabel = (count: number, max: number) =>
  count < max ? `${count}/${max} à supprimer` : `${plural(max, "exemplaire")} à supprimer`;
