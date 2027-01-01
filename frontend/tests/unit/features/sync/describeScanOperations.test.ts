import { describe, expect, it } from "vitest";
import { describeOperation, type DescribeContext } from "../../../../src/features/sync/describeOperation";
import type { VtesOperation } from "../../../../src/offline/vtes";

const ctx: DescribeContext = {
  card: (id) => `carte ${id}`,
  set: (id) => `ext. ${id}`,
  deck: () => "deck",
  player: () => "personne",
  venue: () => "lieu",
  tournament: () => "tournoi",
  game: () => "partie",
  inventory: () => "classeur « Banu »",
  loan: () => "prêt",
};

const envelope = { operation_id: "op", recorded_at: "2027-01-01T20:00:00.000+01:00" };
const scan = { ...envelope, scan_id: "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e5f" };
const label = (operation: VtesOperation) => describeOperation(operation, ctx);

describe("labels of the scan operations", () => {
  it("names the card, its language, its set and its storage place", () => {
    const data = { card_id: 1, card_set_id: 9, language_code: "FR" };
    const plain = label({ ...scan, type: "scan.confirm", data });
    for (const text of ["carte 1", "FR", "ext. 9"]) expect(plain).toContain(text);
    expect(plain).not.toContain("classeur");
    const stored = label({ ...scan, type: "scan.confirm", data: { ...data, inventory: { inventory_id: 4 } } });
    expect(stored).toContain("classeur « Banu »");
  });

  it("tells a discarded scan and the two sharing choices apart", () => {
    const labels = [
      label({ ...scan, type: "scan.delete" }),
      label({ ...envelope, type: "account.set_scan_sharing", data: { enabled: true } }),
      label({ ...envelope, type: "account.set_scan_sharing", data: { enabled: false } }),
    ];
    expect(new Set(labels).size).toBe(3);
    for (const text of labels) expect(text).not.toContain("sync.");
  });
});
