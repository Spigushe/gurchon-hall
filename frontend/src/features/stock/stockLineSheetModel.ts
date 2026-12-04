import { plural } from "../../labels";
import {
  PROVISIONAL_UNSORTED_KEY,
  type DeckKey,
  type InventoryKey,
  type LocalInventory,
  type LocalStockLine,
} from "../../offline/vtes";
import { findInventory, type ZoneContext } from "./stockLinesModel";

/**
 * Feuille d'une ligne de la Collection (Lot 14, D2, A10) : un bloc par rangement
 * qui contient la carte, un rappel de ce que les decks jouent, le transfert et
 * le choix d'un rangement d'ajout. Fonctions pures sur la projection par ligne :
 * aucune comptabilité de stock n'est réécrite ici, on lit les zones telles que la
 * couche hors ligne les donne.
 */

const MAX_INT = 2_147_483_647;

/** Un rangement qui contient la carte, tel que la feuille le détaille. */
export interface LineBlock {
  key: InventoryKey;
  inventory: LocalInventory | undefined;
  name: string;
  /** Exemplaires possédés dans l'entrée de ce rangement. */
  owned: number;
  /** Exemplaires libres : possédés moins ce que les decks y prélèvent. */
  free: number;
  /** Exemplaires joués par des decks : le plancher d'une baisse de quantité. */
  allocated: number;
  notes: string | null;
}

/** Un deck qui joue des exemplaires réels de la ligne (lecture seule dans la feuille). */
export interface LineDeck {
  deckKey: DeckKey;
  name: string;
  count: number;
  /** Rangement d'où le deck puise, et son nom. */
  takesFrom: InventoryKey;
  from: string;
}

/** Les rangements de la ligne, dans l'ordre de la projection (« Non rangé » d'abord). */
export function lineBlocks(line: LocalStockLine, inventories: readonly LocalInventory[]): LineBlock[] {
  return line.zones.flatMap((zone) => {
    if (zone.kind !== "inventory") return [];
    const inventory = findInventory(inventories, zone.inventoryKey);
    return [
      {
        key: zone.inventoryKey,
        inventory,
        name: inventory?.name ?? "Rangement",
        owned: zone.owned,
        free: zone.count,
        allocated: zone.owned - zone.count,
        notes: zone.notes,
      },
    ];
  });
}

/** Les decks qui jouent la ligne, par nom (l'ordre de la projection). */
export function lineDecks(line: LocalStockLine, context: ZoneContext): LineDeck[] {
  return line.zones.flatMap((zone) => {
    if (zone.kind !== "deck") return [];
    return [
      {
        deckKey: zone.deckKey,
        name: context.deckNames.get(zone.deckKey) ?? "Deck",
        count: zone.count,
        takesFrom: zone.takesFrom,
        from: findInventory(context.inventories, zone.takesFrom)?.name ?? "Rangement",
      },
    ];
  });
}

/** « Non rangé » dont le miroir n'a pas encore rendu la clé : le transfert n'a pas de désignation sûre. */
export const isProvisionalUnsorted = (inventory: LocalInventory | undefined): boolean =>
  inventory !== undefined && inventory.kind === "unsorted" && inventory.key === PROVISIONAL_UNSORTED_KEY;

/** Rangements où la carte n'est pas encore : ce que « Ajouter dans un autre rangement » propose. */
export function unplacedInventories(
  line: LocalStockLine,
  inventories: readonly LocalInventory[],
): LocalInventory[] {
  const placed = new Set(line.zones.flatMap((zone) => (zone.kind === "inventory" ? [zone.inventoryKey] : [])));
  return inventories.filter((inventory) => !placed.has(inventory.key));
}

/** Destinations d'un transfert : tout rangement autre que la source, « Non rangé » compris. */
export function transferDestinations(
  inventories: readonly LocalInventory[],
  source: InventoryKey,
): LocalInventory[] {
  return inventories.filter((inventory) => inventory.key !== source);
}

/** Pourquoi une quantité ne peut pas s'écrire dans un bloc, ou `null`. */
export function quantityProblem(quantity: number, block: LineBlock | undefined): string | null {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_INT) {
    return "Le nombre d'exemplaires est un entier, 0 ou plus.";
  }
  if (block && quantity < block.allocated) {
    return `Dans « ${block.name} », ${plural(block.allocated, "exemplaire")} ${block.allocated > 1 ? "sont joués" : "est joué"} par des decks : la quantité ne descend pas sous ${block.allocated}.`;
  }
  return null;
}

/** Ce que la feuille de transfert lit pour une source : la carte, le rangement, ce qui est libre et ce que les decks y prennent. */
export interface TransferSource {
  block: LineBlock;
  /** Decks qui puisent dans le rangement source. */
  decks: LineDeck[];
}

export function transferSource(
  line: LocalStockLine,
  context: ZoneContext,
  source: InventoryKey,
): TransferSource | undefined {
  const block = lineBlocks(line, context.inventories).find((candidate) => candidate.key === source);
  if (!block) return undefined;
  const decks = lineDecks(line, context).filter((deck) => deck.takesFrom === block.key);
  return { block, decks };
}

/** Phrase de rappel : ce que les decks jouent dans le rangement source et qui ne bouge pas. */
export function decksReminder(source: TransferSource): string | null {
  if (source.block.allocated === 0) return null;
  const names = source.decks.map((deck) => deck.name).join(", ");
  const played = source.block.allocated;
  return `${plural(played, "exemplaire")} ${played > 1 ? "restent joués" : "reste joué"} par ${names || "des decks"} et ${played > 1 ? "ne bougent" : "ne bouge"} pas : ${source.block.free > 0 ? `${source.block.free} au plus peuvent partir` : "aucun ne peut partir"}.`;
}

/** Pourquoi le transfert ne peut pas partir, ou `null`. */
export function transferProblem(
  source: TransferSource,
  destination: LocalInventory | undefined,
  quantity: number,
): string | null {
  if (!destination) return "Choisissez le rangement de destination.";
  if (!Number.isInteger(quantity) || quantity < 1) return "La quantité à déplacer est un entier, 1 ou plus.";
  if (quantity > source.block.free) {
    return source.block.free === 0
      ? "Aucun exemplaire libre à déplacer : les decks jouent tout ce rangement."
      : `Au plus ${plural(source.block.free, "exemplaire")} à déplacer (le reste est joué par des decks).`;
  }
  return null;
}

/**
 * Exemplaires qui restent dans « Non rangé » une fois un mouvement fait, lus sur
 * la ligne **avant** l'opération (la surcouche l'applique après coup) : la feuille
 * d'une ligne reste ouverte tant qu'il en reste à ranger.
 */
export function unsortedAfter(
  blocks: readonly LineBlock[],
  inventories: readonly LocalInventory[],
  move: { source?: InventoryKey; destination?: InventoryKey; quantity: number },
): number {
  const unsorted = inventories.find((inventory) => inventory.kind === "unsorted");
  if (!unsorted) return 0;
  const owned = blocks.find((block) => block.key === unsorted.key)?.owned ?? 0;
  const out = move.source === unsorted.key ? move.quantity : 0;
  const into = move.destination === unsorted.key ? move.quantity : 0;
  return owned - out + into;
}
