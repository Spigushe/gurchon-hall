import type { OutboxEntry, RefBinding } from "../../offline/core";
import type { VtesOperation } from "../../offline/vtes";

/** Désignation d'un rangement : identifiant serveur, ou référence client de sa création. */
export interface InventoryDesignation {
  id: number | null | undefined;
  clientRef: string | null | undefined;
}

/**
 * Nom d'un rangement que le miroir ne connaît plus (supprimé), retrouvé dans les
 * opérations de la file : la `inventory.create` qui l'a créé et les
 * `inventory.update` qui l'ont renommé, la dernière l'emportant. Un identifiant
 * serveur se rattache à la création par la correspondance référence ↔ identifiant
 * rangée au verdict (`bindings`, déjà filtrée sur le genre « rangement »).
 * `undefined` quand rien ne le dit : l'appelant écrit alors un libellé sans nom.
 */
export function inventoryNameFromQueue(
  entries: readonly OutboxEntry<VtesOperation>[],
  { id, clientRef }: InventoryDesignation,
  bindings: readonly RefBinding[],
): string | undefined {
  const boundRef = id != null ? bindings.find((binding) => binding.id === id)?.ref : undefined;
  const refs = new Set([clientRef, boundRef].filter((ref): ref is string => ref != null));
  const designates = (target: { inventory_id?: number | null; client_ref?: string | null }) =>
    (id != null && target.inventory_id === id) || (target.client_ref != null && refs.has(target.client_ref));

  let name: string | undefined;
  for (const { operation } of entries) {
    if (operation.type === "inventory.create" && refs.has(operation.client_ref)) {
      name = operation.data.name.trim();
    } else if (operation.type === "inventory.update" && designates(operation.inventory) && operation.data.name) {
      name = operation.data.name.trim();
    }
  }
  return name || undefined;
}
