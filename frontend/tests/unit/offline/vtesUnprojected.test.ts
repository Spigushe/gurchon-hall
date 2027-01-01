import { describe, expect, it } from "vitest";
import { project, type Snapshot } from "../../../src/offline/vtes/overlay";
import type { VtesOperation } from "../../../src/offline/vtes/types";
import { UNSORTED_ROW } from "./helpers";

const envelope = { operation_id: "op", recorded_at: "2027-01-01T20:00:00.000+01:00" };
const scan = { ...envelope, scan_id: "3f1c2a54-9c1b-4e2a-8f3d-0a1b2c3d4e5f" };

const operations: VtesOperation[] = [
  { ...envelope, type: "bundle.deposit", bundle_id: 1, data: { language_code: "EN", count: 1 } },
  { ...envelope, type: "account.set_locale", data: { locale: "fr" } },
  { ...envelope, type: "account.set_card_language", data: { language_code: "FR" } },
  { ...envelope, type: "account.set_scan_sharing", data: { enabled: false } },
  { ...scan, type: "scan.confirm", data: { card_id: 1, card_set_id: 9, language_code: "FR" } },
  { ...scan, type: "scan.delete" },
];

describe("operations without effect on the local reading", () => {
  const snapshot: Snapshot = { stock: [], decks: [], deckCards: [], cards: [], refs: [], inventories: [UNSORTED_ROW] };

  it.each(operations.map((operation) => [operation.type, operation] as const))("%s changes nothing", (_, operation) => {
    const untouched = project(snapshot, []);
    expect(project(snapshot, [operation])).toEqual(untouched);
    expect(project(snapshot, [], [operation])).toEqual(untouched);
  });
});
