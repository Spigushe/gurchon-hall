import { PROVISIONAL_UNSORTED_KEY, type InventoryKey, type LocalInventory, type VtesOperation } from "../../offline/vtes";
import type { CollectionFields } from "./collectionCorrection";
import { t } from "../../i18n";

/**
 * Choix du rangement dans la correction d'une opération de collection refusée
 * (Lot 14, D2, A7) : garder celui de la saisie, « Non rangé », ou un autre
 * rangement. Un rangement supprimé entre-temps (`not_found`) ou dont la création a
 * été refusée (`unresolved_client_ref`) se corrige en visant un rangement qui
 * existe. Fonctions pures, testées sans rendu.
 */

/** Le choix d'une liste : `"keep"` (la saisie telle quelle), `"unsorted"` (« Non rangé », désignation retirée), ou la clé d'un rangement. */
export type InventoryPick = "keep" | "unsorted" | InventoryKey;

export const KEEP: InventoryPick = "keep";
export const UNSORTED: InventoryPick = "unsorted";

/** Les opérations dont on peut corriger le rangement visé (le transfert en a deux). */
export const isInventoryTargeted = (operation: VtesOperation): boolean =>
  operation.type === "stock.upsert" ||
  operation.type === "stock.delete" ||
  operation.type === "bundle.deposit" ||
  operation.type === "stock.transfer";

/**
 * Ce que `CollectionFields` reçoit d'un choix. Pour un transfert, « Non rangé » se
 * désigne par sa clé (le serveur n'a pas d'omission à lui donner) ; pour les
 * autres opérations, il se désigne en retirant la désignation (la forme d'avant le
 * lot).
 */
export function inventoryFields(
  operation: VtesOperation,
  origin: InventoryPick,
  destination: InventoryPick,
): Pick<CollectionFields, "inventory" | "destination"> {
  if (operation.type === "stock.transfer") {
    return {
      inventory: origin === KEEP ? undefined : (origin as InventoryKey),
      destination: destination === KEEP ? undefined : (destination as InventoryKey),
    };
  }
  if (origin === KEEP) return { inventory: undefined };
  return { inventory: origin === UNSORTED ? null : (origin as InventoryKey) };
}

/** Un choix de la liste : sa valeur, son libellé, et s'il est désactivé (« Non rangé » provisoire d'un transfert). */
export interface InventoryOption {
  value: InventoryPick;
  label: string;
  disabled: boolean;
}

/**
 * Les choix d'un rangement : « Garder celui de la saisie », puis « Non rangé »
 * (par omission, ou par sa clé pour un transfert), puis les autres rangements.
 */
export function inventoryOptions(
  operation: VtesOperation,
  inventories: readonly LocalInventory[],
): InventoryOption[] {
  const transfer = operation.type === "stock.transfer";
  const options: InventoryOption[] = [{ value: KEEP, label: t("sync.keepInventory"), disabled: false }];
  for (const inventory of inventories) {
    const unsorted = inventory.kind === "unsorted";
    // Provisoire : sa clé n'est pas une désignation sûre, tant que le miroir n'a pas rendu « Non rangé ».
    const provisional = unsorted && inventory.key === PROVISIONAL_UNSORTED_KEY;
    if (unsorted && !transfer) {
      options.push({ value: UNSORTED, label: inventory.name, disabled: false });
    } else {
      options.push({
        value: inventory.key,
        label: provisional ? t("sync.inventoryProvisional", { name: inventory.name }) : inventory.name,
        disabled: transfer && provisional,
      });
    }
  }
  return options;
}
