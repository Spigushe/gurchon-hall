import type { CardRow, StockRow } from "./db";
import { mergeNotes } from "./inventories";
import type { InventoryProjector, InventoryRefLike, StockMover } from "./overlayInventory";
import type { CardCategory, InventoryKey, OperationOf } from "./types";

/**
 * Projection des entrées de la collection : une entrée par rangement × carte ×
 * langue × extension (Lot 14, A2). Le miroir de `GET /stock`, plus les
 * opérations tranchées dont le miroir n'est pas à jour, plus la file.
 *
 * Une opération qui ne désigne aucun rangement vise « Non rangé », dans la
 * surcouche comme sur le serveur : c'est ce qui laisse se rejouer une file saisie
 * avant le Lot 14. Une opération qui désigne un rangement qu'aucune création ne
 * lie (création refusée) est ignorée, comme le serveur la refuserait.
 */

/** Entrée de collection telle que l'UI la lit : instantané + opérations en file. */
export interface LocalStockEntry {
  /** Rangement de l'entrée ; « Non rangé » pour toute opération sans rangement. */
  inventoryKey: InventoryKey;
  cardId: number;
  languageCode: string;
  /** Extension de l'impression possédée (Lot 4). */
  cardSetId: number;
  /** Exemplaires possédés **dans ce rangement** (les decks n'en retirent rien, cf. `stockLines.ts`). */
  quantityOwned: number;
  notes: string | null;
  cardName: string | null;
  category: CardCategory | null;
  /** Une opération en file touche cette entrée : elle n'est pas encore au serveur. */
  pending: boolean;
}

/** Clé d'une entrée carte × langue × extension (Lot 4), sans rangement. */
export const pairKey = (cardId: number, languageCode: string, cardSetId: number) =>
  `${cardId}|${languageCode}|${cardSetId}`;

const entryKey = (inventory: InventoryKey, cardId: number, languageCode: string, cardSetId: number) =>
  `${inventory}|${pairKey(cardId, languageCode, cardSetId)}`;

export interface StockProjector extends StockMover {
  upsert(operation: OperationOf<"stock.upsert">, pending: boolean): void;
  remove(operation: OperationOf<"stock.delete">): void;
  /** Acquisition d'un `deck_card.upsert` : l'entrée du rangement du deck est créée ou incrémentée. */
  acquire(
    data: OperationOf<"deck_card.upsert">["data"],
    acquired: number,
    inventory: InventoryKey,
    pending: boolean,
  ): void;
  transfer(operation: OperationOf<"stock.transfer">, pending: boolean): void;
  /** A validated scan (Lot 22): one more copy. */
  confirmScan(operation: OperationOf<"scan.confirm">, pending: boolean): void;
  entries(): LocalStockEntry[];
}

interface Catalog {
  get(id: number): Pick<CardRow, "name" | "category"> | undefined;
}

export function createStockProjector(
  rows: readonly StockRow[],
  cards: Catalog,
  inventories: InventoryProjector,
): StockProjector {
  const entries = new Map<string, LocalStockEntry>();
  for (const row of rows) {
    const card = cards.get(row.cardId);
    const inventoryKey = inventories.keyOfId(row.inventoryId);
    entries.set(entryKey(inventoryKey, row.cardId, row.languageCode, row.cardSetId), {
      inventoryKey,
      cardId: row.cardId,
      languageCode: row.languageCode,
      cardSetId: row.cardSetId,
      quantityOwned: row.quantityOwned,
      notes: row.notes,
      cardName: row.cardName ?? card?.name ?? null,
      category: row.category ?? card?.category ?? null,
      pending: false,
    });
  }

  const at = (inventory: InventoryKey, cardId: number, languageCode: string, cardSetId: number) =>
    entries.get(entryKey(inventory, cardId, languageCode, cardSetId));

  /** Pose l'entrée de `inventory` ; nom et catégorie viennent du catalogue, à défaut de ce que l'entrée portait. */
  const put = (
    inventory: InventoryKey,
    line: { cardId: number; languageCode: string; cardSetId: number },
    fields: { quantityOwned: number; notes: string | null; pending: boolean },
    previous?: LocalStockEntry,
  ) => {
    const card = cards.get(line.cardId);
    entries.set(entryKey(inventory, line.cardId, line.languageCode, line.cardSetId), {
      inventoryKey: inventory,
      cardId: line.cardId,
      languageCode: line.languageCode,
      cardSetId: line.cardSetId,
      ...fields,
      cardName: card?.name ?? previous?.cardName ?? null,
      category: card?.category ?? previous?.category ?? null,
    });
  };

  /** Ajoute `quantity` exemplaires à l'entrée de `inventory`, la crée au besoin, et lui rapproche `notes`. */
  const add = (
    inventory: InventoryKey,
    line: { cardId: number; languageCode: string; cardSetId: number },
    quantity: number,
    notes: string | null,
    pending: boolean,
  ) => {
    const existing = at(inventory, line.cardId, line.languageCode, line.cardSetId);
    put(
      inventory,
      line,
      {
        quantityOwned: (existing?.quantityOwned ?? 0) + quantity,
        notes: mergeNotes(existing?.notes ?? null, notes),
        pending: pending || (existing?.pending ?? false),
      },
      existing,
    );
  };

  const designated = (ref: InventoryRefLike | null | undefined) => inventories.target(ref);

  return {
    upsert(operation, pending) {
      const { card_id: cardId, language_code: languageCode, card_set_id: cardSetId, inventory, ...rest } =
        operation.data;
      const key = designated(inventory);
      if (key === undefined) return;
      // État complet voulu : ce qui n'est pas fourni prend la valeur par défaut.
      put(
        key,
        { cardId, languageCode, cardSetId },
        { quantityOwned: rest.quantity_owned ?? 0, notes: rest.notes ?? null, pending },
        at(key, cardId, languageCode, cardSetId),
      );
    },

    remove(operation) {
      const key = designated(operation.inventory);
      if (key !== undefined) {
        entries.delete(entryKey(key, operation.card_id, operation.language_code, operation.card_set_id));
      }
    },

    // Lot 4b : l'acquisition entre en collection avec la ligne, comme le serveur
    // (entrée absente créée à `acquired`, présente incrémentée), dans le rangement
    // d'où le deck puise.
    acquire(data, acquired, inventory, pending) {
      const { card_id: cardId, language_code: languageCode, card_set_id: cardSetId } = data;
      add(inventory, { cardId, languageCode, cardSetId }, acquired, null, pending);
    },

    // Un delta (A5) : la quantité quitte la source, qui disparaît si elle est
    // vidée (sa note part vers la destination, P5), et arrive à la destination.
    transfer(operation, pending) {
      const data = operation.data;
      const source = designated(data.source);
      const destination = designated(data.destination);
      if (source === undefined || destination === undefined || source === destination) return;
      const line = { cardId: data.card_id, languageCode: data.language_code, cardSetId: data.card_set_id };
      const from = at(source, line.cardId, line.languageCode, line.cardSetId);
      if (!from) return;
      const moved = Math.min(Math.max(data.quantity, 0), from.quantityOwned);
      if (moved === 0) return;
      const emptied = moved === from.quantityOwned;
      if (emptied) entries.delete(entryKey(source, line.cardId, line.languageCode, line.cardSetId));
      else put(source, line, { quantityOwned: from.quantityOwned - moved, notes: from.notes, pending: pending || from.pending }, from);
      add(destination, line, moved, emptied ? from.notes : null, pending);
    },

    confirmScan(operation, pending) {
      const { card_id: cardId, language_code: languageCode, card_set_id: cardSetId, inventory } = operation.data;
      const key = designated(inventory);
      if (key !== undefined) add(key, { cardId, languageCode, cardSetId }, 1, null, pending);
    },

    // Suppression d'un rangement (P6) : chaque entrée est versée dans la
    // destination sous la même clé, quantités additionnées, notes rapprochées.
    moveAll(from, to, pending) {
      for (const [key, entry] of [...entries]) {
        if (entry.inventoryKey !== from) continue;
        entries.delete(key);
        add(to, entry, entry.quantityOwned, entry.notes, pending || entry.pending);
      }
    },

    entries: () => [...entries.values()],
  };
}
