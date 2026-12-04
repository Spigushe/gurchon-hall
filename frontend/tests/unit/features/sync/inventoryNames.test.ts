import { describe, expect, it } from "vitest";
import { inventoryNameFromQueue } from "../../../../src/features/sync/inventoryNames";
import type { OutboxEntry, RefBinding } from "../../../../src/offline/core";
import * as ops from "../../../../src/offline/vtes/operations";
import type { VtesOperation } from "../../../../src/offline/vtes/types";

/**
 * Lot 14, étape E : le nom d'un rangement supprimé, quand la file le garde
 * (création ou renommage encore en attente), sinon `undefined` pour un libellé sans numéro.
 */

let counter = 0;
const clock: ops.OperationClock = {
  newId: () => `cccccccc-1400-4000-8000-${String(++counter).padStart(12, "0")}`,
  now: () => "2026-12-04T10:00:00.000+01:00",
};
const entry = (operation: VtesOperation) => ({ operation }) as OutboxEntry<VtesOperation>;
const binding = (ref: string, id: number): RefBinding => ({ ref, id, boundAt: "2026-12-04T10:00:00Z", kind: "inventory" });

describe("inventoryNameFromQueue", () => {
  it("retrouve la création par la référence client", () => {
    const queue = [entry(ops.inventoryCreate(clock, "ref-1", { name: " Classeur Échanges ", kind: "binder" }))];
    expect(inventoryNameFromQueue(queue, { id: null, clientRef: "ref-1" }, [])).toBe("Classeur Échanges");
  });

  it("rattache un identifiant serveur à la création par la correspondance rangée au verdict", () => {
    const queue = [entry(ops.inventoryCreate(clock, "ref-1", { name: "Boîte rouge", kind: "box" }))];
    expect(inventoryNameFromQueue(queue, { id: 4, clientRef: null }, [binding("ref-1", 4)])).toBe("Boîte rouge");
    expect(inventoryNameFromQueue(queue, { id: 4, clientRef: null }, [binding("autre", 4)])).toBeUndefined();
  });

  it("le dernier renommage l'emporte, par identifiant comme par référence", () => {
    const queue = [
      entry(ops.inventoryCreate(clock, "ref-1", { name: "Boîte", kind: "box" })),
      entry(ops.inventoryUpdate(clock, "ref:ref-1", { name: "Boîte rouge" })),
      entry(ops.inventoryUpdate(clock, "id:4", { name: "Boîte bleue" })),
      entry(ops.inventoryUpdate(clock, "id:9", { name: "Ailleurs" })),
    ];
    expect(inventoryNameFromQueue(queue, { id: 4, clientRef: null }, [binding("ref-1", 4)])).toBe("Boîte bleue");
  });

  it("un renommage seul, sans création en file, donne son nom à l'identifiant", () => {
    const queue = [entry(ops.inventoryUpdate(clock, "id:4", { name: "Doubles" }))];
    expect(inventoryNameFromQueue(queue, { id: 4, clientRef: null }, [])).toBe("Doubles");
  });

  it("rien ne dit le nom : undefined", () => {
    const queue = [entry(ops.inventoryUpdate(clock, "id:4", { notes: "n" }))];
    expect(inventoryNameFromQueue(queue, { id: 4, clientRef: null }, [])).toBeUndefined();
    expect(inventoryNameFromQueue([], { id: 7, clientRef: null }, [])).toBeUndefined();
  });
});
