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
  /** « Non rangé » sans entrée pour la ligne, montré en vue « Tout » pour pouvoir y ajouter des exemplaires. */
  placeholder?: boolean;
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
  if (!Number.isInteger(quantity) || quantity < 1) return "La quantité à ranger est un entier, 1 ou plus.";
  if (quantity > source.block.free) {
    return source.block.free === 0
      ? "Aucun exemplaire libre à ranger : les decks jouent tout ce rangement."
      : `Au plus ${plural(source.block.free, "exemplaire")} à ranger (le reste est joué par des decks).`;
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

/*
 * Vue « Tout » (recette du Lot 14, R5, décisions de l'utilisateur du 2026-12-07
 * et du 2026-12-08) : la feuille ne crée pas d'exemplaires en douce. Le bloc du
 * haut est le total de la ligne, « Exemplaires possédés » : le changer est le seul
 * moyen d'en ajouter ou d'en retirer, et ce qu'aucun rangement ne prend reste dans
 * « Non rangé », la réserve de la ligne. Monter un autre rangement, ou en ajouter
 * un, y prend des exemplaires libres, et le baisser les y rend, sans enregistrer
 * entre deux : on monte le total, puis on range. Ces mouvements partent en
 * `stock.transfer`, une opération chacun, comme « Ranger… ». En vue filtrée sur
 * un rangement, la feuille garde l'écriture directe de chaque bloc.
 */

/** Les blocs de la vue « Tout » : « Non rangé » toujours en tête, sans entrée s'il le faut. */
export function pooledBlocks(blocks: readonly LineBlock[], inventories: readonly LocalInventory[]): LineBlock[] {
  const unsorted = inventories.find((inventory) => inventory.kind === "unsorted");
  if (!unsorted || blocks.some((block) => block.key === unsorted.key)) return [...blocks];
  const placeholder: LineBlock = {
    key: unsorted.key,
    inventory: unsorted,
    name: unsorted.name,
    owned: 0,
    free: 0,
    allocated: 0,
    notes: null,
    placeholder: true,
  };
  return [placeholder, ...blocks];
}

/** Un rangement ajouté à la ligne depuis la feuille, et ce qu'il prend dans « Non rangé ». */
export interface PoolExtra {
  key: InventoryKey | "";
  quantity: number;
  notes: string | null;
}

/** Ce que la feuille demande en vue « Tout ». */
export interface PoolDraft {
  /** Exemplaires ajoutés (ou retirés, négatif) par le total de la ligne, donc dans « Non rangé ». */
  added: number;
  /** Quantité voulue pour chaque autre rangement modifié. */
  quantities: ReadonlyMap<InventoryKey, number>;
  /** « Ajouter dans un autre rangement », autant de fois qu'on veut : exemplaires pris dans « Non rangé ». */
  extras: readonly PoolExtra[];
  /** Notes modifiées, par rangement (« Non rangé » compris). */
  notes: ReadonlyMap<InventoryKey, string | null>;
}

const quantityOf = (block: LineBlock, draft: PoolDraft): number => draft.quantities.get(block.key) ?? block.owned;

/** Exemplaires que prennent les rangements ajoutés. */
const extrasQuantity = (draft: PoolDraft): number => draft.extras.reduce((sum, extra) => sum + extra.quantity, 0);

/** Exemplaires que les autres rangements prennent (positif) ou rendent (négatif) à « Non rangé ». */
export function takenFromPool(others: readonly LineBlock[], draft: PoolDraft): number {
  const moved = others.reduce((sum, block) => sum + quantityOf(block, draft) - block.owned, 0);
  return moved + extrasQuantity(draft);
}

/** La quantité que « Non rangé » affiche et aura : ce qu'il a, plus l'ajout, moins ce que les autres y prennent. */
export function poolQuantity(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): number {
  return pool.owned + draft.added - takenFromPool(others, draft);
}

/**
 * Ce que les autres rangements peuvent encore prendre dans « Non rangé » sans
 * dépasser le total ; négatif quand la feuille en demande déjà trop.
 */
export function poolRoom(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): number {
  return poolQuantity(pool, others, draft) - pool.allocated;
}

/** Le total que la feuille affiche et donnera, tous rangements réunis : seul l'ajout le change, pas les transferts. */
export function pooledTotal(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): number {
  return others.reduce((sum, block) => sum + block.owned, pool.owned) + draft.added;
}

/** Le plus bas où le total descend : ce que gardent les autres rangements, plus ce que les decks jouent dans « Non rangé ». */
export function pooledTotalFloor(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): number {
  return pooledTotal(pool, others, draft) - poolRoom(pool, others, draft);
}

/** Exemplaires qui sortent de « Non rangé » vers les autres rangements (sans compter ce qui y revient). */
function takenOut(others: readonly LineBlock[], draft: PoolDraft): number {
  const up = others.reduce((sum, block) => sum + Math.max(0, quantityOf(block, draft) - block.owned), 0);
  return up + extrasQuantity(draft);
}

/** Total trop bas : ce qui l'empêche de descendre. */
function floorProblem(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): string {
  const floor = pooledTotalFloor(pool, others, draft);
  const placed = floor - pool.allocated;
  const parts = [
    placed > 0 ? `${plural(placed, "exemplaire")} dans d'autres rangements` : null,
    pool.allocated > 0 ? `${plural(pool.allocated, "exemplaire joué", "exemplaires joués")} par des decks dans « ${pool.name} »` : null,
  ].filter((part) => part !== null);
  return `Le total ne descend pas sous ${floor} : ${parts.join(", ")}. Baissez d'abord un autre rangement.`;
}

/** Une écriture de la feuille en vue « Tout », dans l'ordre où elle part. */
export type PooledStep =
  | { kind: "save"; key: InventoryKey; quantity: number; notes: string | null }
  | { kind: "transfer"; source: InventoryKey; destination: InventoryKey; quantity: number };

const PROVISIONAL_HINT = "Les rangements sont en cours de lecture : réessayez dans un instant.";

/** Une note n'existe que sur une entrée : sans exemplaire, « Non rangé » n'a pas où écrire la sienne (recette T1). */
function poolNoteProblem(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): string | null {
  const note = draft.notes.get(pool.key);
  if (note === undefined || note === null || poolQuantity(pool, others, draft) > 0) return null;
  return `« ${pool.name} » ne garde aucun exemplaire : écrivez la note dans le rangement qui les reçoit.`;
}

function pooledProblem(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): string | null {
  for (const block of others) {
    const problem = quantityProblem(quantityOf(block, draft), block);
    if (problem) return problem;
  }
  if (draft.extras.some((extra) => extra.key === "")) return "Choisissez le rangement où ranger la carte.";
  if (draft.extras.some((extra) => !Number.isInteger(extra.quantity) || extra.quantity < 1)) return "Rangez au moins un exemplaire.";
  const totalProblem = quantityProblem(pooledTotal(pool, others, draft), undefined);
  if (totalProblem) return totalProblem;
  const room = poolRoom(pool, others, draft);
  if (room >= 0) return poolNoteProblem(pool, others, draft);
  // Le total a baissé sous ce qui est rangé ailleurs ou joué : c'est lui qu'il faut remonter.
  if (draft.added < 0) return floorProblem(pool, others, draft);
  // Les rangements demandent plus que « Non rangé » n'a de libre, ce qui y revient compris.
  const free = room + takenOut(others, draft);
  return `« ${pool.name} » n'a que ${plural(free, "exemplaire libre", "exemplaires libres")} : montez les exemplaires possédés pour en ranger davantage, ou baissez un autre rangement.`;
}

function transfersOf(pool: LineBlock, others: readonly LineBlock[], draft: PoolDraft): PooledStep[] {
  const back: PooledStep[] = [];
  const out: PooledStep[] = [];
  for (const block of others) {
    const delta = quantityOf(block, draft) - block.owned;
    if (delta < 0) back.push({ kind: "transfer", source: block.key, destination: pool.key, quantity: -delta });
    if (delta > 0) out.push({ kind: "transfer", source: pool.key, destination: block.key, quantity: delta });
  }
  for (const extra of draft.extras) {
    if (extra.key !== "") out.push({ kind: "transfer", source: pool.key, destination: extra.key, quantity: extra.quantity });
  }
  // Ce qui revient à « Non rangé » d'abord : ce qui en part y trouve alors ses exemplaires libres.
  return [...back, ...out];
}

/** Les notes à écrire après les mouvements, sur la quantité finale de chaque rangement. */
function notesOf(others: readonly LineBlock[], draft: PoolDraft): PooledStep[] {
  const steps: PooledStep[] = [];
  for (const block of others) {
    const quantity = quantityOf(block, draft);
    if (draft.notes.has(block.key) && quantity > 0) {
      steps.push({ kind: "save", key: block.key, quantity, notes: draft.notes.get(block.key) ?? null });
    }
  }
  for (const extra of draft.extras) {
    if (extra.key !== "" && extra.notes !== null) steps.push({ kind: "save", key: extra.key, quantity: extra.quantity, notes: extra.notes });
  }
  return steps;
}

/**
 * Les écritures de la vue « Tout », ou le motif qui les empêche. Un ajout à
 * « Non rangé » part avant les transferts qui en ont besoin, un retrait après
 * ceux qui lui rendent des exemplaires ; les notes s'écrivent en dernier, sur la
 * quantité finale.
 */
export function pooledPlan(
  pool: LineBlock,
  others: readonly LineBlock[],
  draft: PoolDraft,
): { problem: string } | { steps: PooledStep[] } {
  const problem = pooledProblem(pool, others, draft);
  if (problem) return { problem };
  const transfers = transfersOf(pool, others, draft);
  if (transfers.length > 0 && isProvisionalUnsorted(pool.inventory)) return { problem: PROVISIONAL_HINT };
  const poolNotes = draft.notes.has(pool.key) ? (draft.notes.get(pool.key) ?? null) : pool.notes;
  const left = poolQuantity(pool, others, draft);
  const before: PooledStep[] =
    draft.added > 0 ? [{ kind: "save", key: pool.key, quantity: pool.owned + draft.added, notes: poolNotes }] : [];
  const poolNotesOnly = draft.added === 0 && draft.notes.has(pool.key) && left > 0;
  const after: PooledStep[] =
    draft.added < 0 || poolNotesOnly ? [{ kind: "save", key: pool.key, quantity: left, notes: poolNotes }] : [];
  return { steps: [...before, ...transfers, ...after, ...notesOf(others, draft)] };
}
