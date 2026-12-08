import { useState } from "react";
import { useLocalInventories, type InventoryKey, type LocalInventory } from "../../offline/vtes";
import { findInventory, inventoryArg, unsortedOf } from "./stockLinesModel";

/**
 * Rangement visé par une saisie qui crée des exemplaires (Lot 14, D2) : création
 * d'une entrée, versement d'un produit, ajout depuis Chercher. « Non rangé » par
 * défaut, ou le rangement que la Collection filtre (`preferred`) ; un rangement
 * supprimé depuis (ou jamais lu) retombe sur « Non rangé ».
 */
export interface InventoryChoice {
  /** Tous les rangements, « Non rangé » en tête ; vide tant qu'ils ne sont pas lus. */
  inventories: readonly LocalInventory[];
  /** Le rangement visé ; `undefined` tant que les rangements ne sont pas lus. */
  chosen: LocalInventory | undefined;
  choose: (key: InventoryKey) => void;
  /** À passer à l'écriture : « Non rangé » s'omet, l'opération garde alors la forme d'avant le lot. */
  arg: InventoryKey | undefined;
  /** Le compte a au moins un rangement autre que « Non rangé » : le choix a un sens. */
  hasChoice: boolean;
}

export function useInventoryChoice(preferred?: InventoryKey): InventoryChoice {
  const inventories = useLocalInventories();
  const [picked, setPicked] = useState<InventoryKey | null>(null);
  const list = inventories ?? [];
  const wanted = picked ?? preferred;
  const chosen = (wanted ? findInventory(list, wanted) : undefined) ?? unsortedOf(list);
  return {
    inventories: list,
    chosen,
    choose: setPicked,
    arg: inventoryArg(chosen),
    hasChoice: list.some((inventory) => inventory.kind !== "unsorted"),
  };
}
