import { t } from "../../i18n";
import type { RefBinding } from "../core/types";
import type { InventoryRow } from "./db";
import {
  DEFAULT_ICON_BY_KIND,
  DEFAULT_INVENTORY_COLOR,
  sameInventoryName,
  UNSORTED_INVENTORY_LABEL,
  UNSORTED_INVENTORY_NAME,
} from "./inventories";
import { Registry, type LocalResource } from "./overlayPlay";
import { bindingsOfKind } from "./references";
import type {
  InventoryColor,
  InventoryIcon,
  InventoryKey,
  InventoryKind,
  OperationOf,
} from "./types";

/**
 * Projection des rangements (Lot 14) : le miroir de `GET /inventaires`, plus les
 * opérations tranchées dont le miroir n'est pas à jour, plus la file. Même
 * patron que les lieux (`overlayPlay.ts`) : un rangement créé hors ligne porte
 * la clé `ref:<uuid>` jusqu'à sa synchronisation et après, et la création est un
 * upsert par nom.
 *
 * **« Non rangé » est toujours là.** Tant que le miroir ne l'a pas rendu (base
 * montée en version 10 et pas encore rafraîchie), un « Non rangé » provisoire
 * de clé `id:0` (jamais un identifiant du serveur, qui part de 1) tient sa place :
 * une opération sans rangement l'y trouve, comme le serveur la rangerait dans le
 * sien.
 */

/** Clé du « Non rangé » provisoire, avant que le miroir des rangements ait été lu. */
export const PROVISIONAL_UNSORTED_KEY: InventoryKey = "id:0";

/** Un rangement tel que l'UI le lit : miroir + file, compteurs recalculés localement. */
export interface LocalInventory extends LocalResource {
  name: string;
  kind: InventoryKind;
  /** Nuls pour « Non rangé », seul à n'avoir ni pictogramme ni couleur. */
  icon: InventoryIcon | null;
  color: InventoryColor | null;
  notes: string | null;
  /** Entrées de collection (carte × langue × extension) rangées ici, file comprise. */
  entryCount: number;
  /** Exemplaires possédés rangés ici, file comprise (les decks n'en retirent rien : cf. `stockLines.ts`). */
  copyCount: number;
  /** Decks qui puisent dans ce rangement (« Non rangé » pour tous au Lot 14). */
  deckCount: number;
}

/** Désignation d'un rangement dans une opération. */
export interface InventoryRefLike {
  inventory_id?: number | null;
  client_ref?: string | null;
}

/** Ce que la surcouche des rangements demande au stock quand un rangement disparaît. */
export interface StockMover {
  moveAll(from: InventoryKey, to: InventoryKey, pending: boolean): void;
}

export type InventoryOperation = OperationOf<
  "inventory.create" | "inventory.update" | "inventory.delete"
>;

/** Les opérations qui créent, modifient ou suppriment un rangement (famille `inventory.`). */
export const isInventoryOp = (operation: { type: string }): operation is InventoryOperation =>
  operation.type.startsWith("inventory.");

export interface InventoryCounts {
  entryCount: number;
  copyCount: number;
  deckCount: number;
}

export interface InventoryProjector {
  readonly unsortedKey: InventoryKey;
  /** Clé d'un rangement du serveur ; « Non rangé » pour un deck sans rangement (`null`). */
  keyOfId(id: number | null | undefined): InventoryKey;
  /**
   * Rangement visé par une opération : « Non rangé » si la désignation est omise,
   * `undefined` si elle ne mène à rien (référence client d'une création refusée).
   */
  target(ref: InventoryRefLike | null | undefined): InventoryKey | undefined;
  apply(operation: InventoryOperation, pending: boolean, stock: StockMover): void;
  /** Un rangement qu'aucune ligne du miroir ne décrit (supprimé, ou pas encore lu). */
  ensure(key: InventoryKey): void;
  /** Les rangements, compteurs posés par `counts`. */
  finish(counts: (key: InventoryKey) => InventoryCounts): LocalInventory[];
}

const NO_COUNTS: InventoryCounts = { entryCount: 0, copyCount: 0, deckCount: 0 };

const unsortedOf = (base: LocalResource): LocalInventory => ({
  ...base,
  name: UNSORTED_INVENTORY_LABEL,
  kind: "unsorted",
  icon: null,
  color: null,
  notes: null,
  ...NO_COUNTS,
});

/** Rangement que seules des entrées de stock désignent : il garde leurs exemplaires dans le total. */
function placeholderOf(key: InventoryKey): LocalInventory {
  const byId = key.startsWith("id:");
  const id = byId ? Number(key.slice(3)) : null;
  return {
    key,
    id,
    clientRef: byId ? null : key.slice(4),
    aliases: [],
    pending: false,
    name: byId ? t("offline.storageNumbered", { id: String(id) }) : t("offline.storageUnnamed"),
    kind: "other",
    icon: DEFAULT_ICON_BY_KIND.other,
    color: DEFAULT_INVENTORY_COLOR,
    notes: null,
    ...NO_COUNTS,
  };
}

/** Ce que `inventory.update` change : sur « Non rangé », seules les notes. */
function updated(
  inventory: LocalInventory,
  data: OperationOf<"inventory.update">["data"],
  pending: boolean,
): LocalInventory {
  const notes = data.notes !== undefined ? data.notes : inventory.notes;
  const pendingNow = inventory.pending || pending;
  if (inventory.kind === "unsorted") return { ...inventory, notes, pending: pendingNow };
  return {
    ...inventory,
    name: data.name?.trim() ?? inventory.name,
    kind: data.kind ?? inventory.kind,
    icon: data.icon ?? inventory.icon,
    color: data.color ?? inventory.color,
    notes,
    pending: pendingNow,
  };
}

export function createInventoryProjector(
  rows: readonly InventoryRow[],
  refs: readonly RefBinding[],
): InventoryProjector {
  const inventories = new Registry<LocalInventory>(bindingsOfKind(refs, "inventory"));
  inventories.seed(rows, (row, base) => ({
    ...base,
    name: row.kind === "unsorted" ? UNSORTED_INVENTORY_LABEL : row.name,
    kind: row.kind,
    icon: row.icon,
    color: row.color,
    notes: row.notes,
    ...NO_COUNTS,
  }));
  const unsortedItem = () =>
    [...inventories.items.values()].find((item) => item.kind === "unsorted");
  if (!unsortedItem()) {
    inventories.add(
      unsortedOf({ key: PROVISIONAL_UNSORTED_KEY, id: null, clientRef: null, aliases: [], pending: false }),
    );
  }
  const unsortedKey = (unsortedItem() as LocalInventory).key;

  const keyOfId = (id: number | null | undefined): InventoryKey =>
    id == null ? unsortedKey : (inventories.keyOfId(id) ?? inventories.fallback(id, null));

  // Un rangement supprimé plus haut dans la file : le serveur refuserait (`not_found`)
  // toute opération qui le vise ensuite, la surcouche l'ignore.
  const deleted = new Set<InventoryKey>();

  const designated = (ref: InventoryRefLike | null | undefined): InventoryKey | undefined => {
    if (!ref || (ref.inventory_id == null && ref.client_ref == null)) return unsortedKey;
    if (ref.inventory_id != null) return keyOfId(ref.inventory_id);
    return inventories.resolve(null, ref.client_ref);
  };

  const target = (ref: InventoryRefLike | null | undefined): InventoryKey | undefined => {
    const key = designated(ref);
    return key !== undefined && deleted.has(key) ? undefined : key;
  };

  const create = (operation: OperationOf<"inventory.create">, pending: boolean) => {
    const ref = operation.client_ref;
    if (inventories.knows(ref)) return; // déjà représentée : le miroir fait foi
    const { name, kind, icon, color, notes } = operation.data;
    // The server refuses the reserved name: nothing to project.
    if (sameInventoryName(name, UNSORTED_INVENTORY_NAME)) return;
    const existing = [...inventories.items.values()].find(
      (item) => item.kind !== "unsorted" && sameInventoryName(item.name, name),
    );
    if (existing) {
      // Upsert by name: the existing storage place keeps its kind, symbols and notes.
      inventories.alias(ref, existing.key);
      return;
    }
    if (kind === "unsorted") return; // refusé (422) : jamais appliqué
    const id = inventories.boundId(ref);
    inventories.add({
      key: `ref:${ref}`,
      id,
      clientRef: ref,
      aliases: id === null ? [] : [`id:${id}`],
      pending,
      name: name.trim(),
      kind,
      // Le serveur pose le pictogramme du genre et `violet` quand la création les omet.
      icon: icon ?? DEFAULT_ICON_BY_KIND[kind],
      color: color ?? DEFAULT_INVENTORY_COLOR,
      notes: notes ?? null,
      ...NO_COUNTS,
    });
  };

  const update = (operation: OperationOf<"inventory.update">, pending: boolean) => {
    const key = target(operation.inventory);
    const inventory = key === undefined ? undefined : inventories.items.get(key);
    if (inventory) inventories.items.set(inventory.key, updated(inventory, operation.data, pending));
  };

  const remove = (operation: OperationOf<"inventory.delete">, pending: boolean, stock: StockMover) => {
    const key = target(operation.inventory);
    if (key === undefined || key === unsortedKey) return; // « Non rangé » ne se supprime pas
    stock.moveAll(key, unsortedKey, pending);
    inventories.items.delete(key);
    deleted.add(key);
  };

  return {
    unsortedKey,
    keyOfId,
    target,
    apply(operation, pending, stock) {
      switch (operation.type) {
        case "inventory.create":
          return create(operation, pending);
        case "inventory.update":
          return update(operation, pending);
        case "inventory.delete":
          return remove(operation, pending, stock);
      }
    },
    ensure(key) {
      if (!inventories.items.has(key)) inventories.items.set(key, placeholderOf(key));
    },
    finish(counts) {
      return [...inventories.items.values()].map((item) => ({ ...item, ...counts(item.key) }));
    },
  };
}
