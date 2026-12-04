import type { DeckStatus } from "../../labels";
import {
  sameInventoryName,
  toInventoryRef,
  UNSORTED_INVENTORY_NAME,
  type ResourceTarget,
  type VtesOperation,
} from "../../offline/vtes";

/**
 * Corrections des opérations de collection et de deck refusées : pendant de
 * `playCorrection.ts` pour les types du Lot 3. Logique pure, sans React :
 * `collectionCorrection` valide les champs du formulaire et rend la
 * transformation que `Outbox.reissue` appliquera à l'opération d'origine, qui
 * n'est jamais modifiée.
 */

const MAX_INT = 2_147_483_647;
/** Longueur maximale du nom d'un rangement (`INVENTORY_NAME_MAX_LENGTH` côté serveur). */
const INVENTORY_NAME_MAX = 80;

export interface CollectionFields {
  quantity: number;
  proxyQuantity: number;
  proxyAllowed: boolean;
  name: string;
  status: DeckStatus;
  /**
   * Lot 14 : rangement visé par une opération de collection (`stock.upsert`,
   * `stock.delete`, `bundle.deposit`), ou **rangement d'origine** d'un
   * `stock.transfer`. `undefined` garde celui de l'opération ; `null` la remet
   * sur « Non rangé » (la désignation est retirée), ce qui corrige un refus
   * `not_found` quand le rangement visé a été supprimé depuis. Pour un
   * transfert, `null` est refusé : « Non rangé » s'y désigne par son identifiant.
   */
  inventory?: ResourceTarget | null;
  /** Lot 14 : destination d'un `stock.transfer` (`undefined` : celle de l'opération). */
  destination?: ResourceTarget;
}

export type Transform = (operation: VtesOperation) => VtesOperation;
export type CorrectionResult = { transform: Transform } | { error: string };

const isInt = (value: number, min: number, max = MAX_INT) => value >= min && value <= max;

/**
 * Le même objet, avec le rangement voulu : `undefined` garde la désignation,
 * `null` la retire (« Non rangé » par défaut, comme avant le lot), sinon la
 * remplace.
 */
function retargeted<T extends { inventory?: unknown }>(holder: T, inventory: CollectionFields["inventory"]): T {
  if (inventory === undefined) return holder;
  const next = { ...holder };
  delete next.inventory;
  return inventory === null ? next : { ...next, inventory: toInventoryRef(inventory) };
}

function stockCorrection(fields: CollectionFields): CorrectionResult {
  const owned = fields.quantity;
  if (!isInt(owned, 0)) return { error: "Indiquez un nombre d'exemplaires entier, 0 ou plus." };
  return {
    transform: (op) =>
      op.type === "stock.upsert"
        ? { ...op, data: retargeted({ ...op.data, quantity_owned: owned }, fields.inventory) }
        : op,
  };
}

/** Un retrait visait un rangement supprimé : on peut le renvoyer sur un autre rangement. */
function stockDeleteCorrection(fields: CollectionFields): CorrectionResult {
  return { transform: (op) => (op.type === "stock.delete" ? retargeted(op, fields.inventory) : op) };
}

/** Un transfert refusé : quantité, rangement d'origine ou destination corrigés. */
function transferCorrection(fields: CollectionFields): CorrectionResult {
  if (!isInt(fields.quantity, 1)) return { error: "La quantité à transférer est un entier, 1 ou plus." };
  if (fields.inventory === null) return { error: "Indiquez le rangement d'origine du transfert." };
  const { inventory, destination } = fields;
  return {
    transform: (op) =>
      op.type === "stock.transfer"
        ? {
            ...op,
            data: {
              ...op.data,
              quantity: fields.quantity,
              ...(inventory === undefined ? {} : { source: toInventoryRef(inventory) }),
              ...(destination === undefined ? {} : { destination: toInventoryRef(destination) }),
            },
          }
        : op,
  };
}

function deckCardCorrection(fields: CollectionFields): CorrectionResult {
  const total = fields.quantity;
  const proxies = fields.proxyQuantity;
  if (!isInt(total, 1)) return { error: "La quantité doit être un entier, 1 ou plus." };
  if (!isInt(proxies, 0, total)) return { error: "Les proxies sont un entier compris entre 0 et la quantité." };
  return {
    transform: (op) =>
      op.type === "deck_card.upsert" ? { ...op, data: { ...op.data, quantity: total, proxy_quantity: proxies } } : op,
  };
}

function bundleCorrection(fields: CollectionFields): CorrectionResult {
  const count = fields.quantity;
  if (!isInt(count, 1)) return { error: "Le nombre de produits est un entier, 1 ou plus." };
  return {
    transform: (op) =>
      op.type === "bundle.deposit"
        ? { ...op, data: retargeted({ ...op.data, count }, fields.inventory) }
        : op,
  };
}

/**
 * Une création de rangement refusée (nom réservé, `conflict`) : on la renomme.
 * Les opérations qui la désignent par sa référence, refusées en cascade
 * (`unresolved_client_ref`), se corrigent à part, vers un rangement existant.
 */
function inventoryCreateCorrection(fields: CollectionFields): CorrectionResult {
  const trimmed = fields.name.trim();
  if (!trimmed) return { error: "Le nom du rangement est obligatoire." };
  if (trimmed.length > INVENTORY_NAME_MAX) {
    return { error: `Le nom du rangement tient en ${INVENTORY_NAME_MAX} caractères au plus.` };
  }
  if (sameInventoryName(trimmed, UNSORTED_INVENTORY_NAME)) {
    return { error: "« Non rangé » est le rangement réservé : choisissez un autre nom." };
  }
  return {
    transform: (op) => (op.type === "inventory.create" ? { ...op, data: { ...op.data, name: trimmed } } : op),
  };
}

function deckCreateCorrection(fields: CollectionFields): CorrectionResult {
  const trimmed = fields.name.trim();
  if (!trimmed) return { error: "Le nom du deck est obligatoire." };
  return {
    transform: (op) =>
      op.type === "deck.create" ? { ...op, data: { ...op.data, name: trimmed, proxy_allowed: fields.proxyAllowed } } : op,
  };
}

/** Seuls les champs que l'opération portait sont réécrits. */
function deckUpdateCorrection(
  operation: Extract<VtesOperation, { type: "deck.update" }>,
  fields: CollectionFields,
): CorrectionResult {
  const trimmed = fields.name.trim();
  if (operation.data.name !== undefined && !trimmed) return { error: "Le nom du deck est obligatoire." };
  return {
    transform: (op) =>
      op.type === "deck.update"
        ? {
            ...op,
            data: {
              ...op.data,
              ...(op.data.name !== undefined ? { name: trimmed } : {}),
              ...(op.data.status !== undefined ? { status: fields.status } : {}),
              ...(op.data.proxy_allowed !== undefined ? { proxy_allowed: fields.proxyAllowed } : {}),
            },
          }
        : op,
  };
}

/** `null` pour une opération qui n'est pas de la collection (pratique de jeu, suppressions). */
export function collectionCorrection(operation: VtesOperation, fields: CollectionFields): CorrectionResult | null {
  switch (operation.type) {
    case "stock.upsert":
      return stockCorrection(fields);
    case "stock.delete":
      return stockDeleteCorrection(fields);
    case "stock.transfer":
      return transferCorrection(fields);
    case "inventory.create":
      return inventoryCreateCorrection(fields);
    case "deck_card.upsert":
      return deckCardCorrection(fields);
    case "bundle.deposit":
      return bundleCorrection(fields);
    case "deck.create":
      return deckCreateCorrection(fields);
    case "deck.update":
      return deckUpdateCorrection(operation, fields);
    default:
      return null;
  }
}
