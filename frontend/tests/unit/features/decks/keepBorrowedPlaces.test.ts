import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { keepBorrowedPlaces, lowerLine, partWrite } from "../../../../src/features/decks/deckTablesModel";

/**
 * Lot 14b, D23 (C30, Q5, Q6) : ce que le client écrit quand un geste de baisse ferait sortir des
 * cartes empruntées d'une ligne qui reste dans le deck. Table de cas commune avec le serveur
 * (`backend/tests/fixtures/borrowed_swap_cases.json`) : du geste à l'écriture envoyée.
 */

type Write = { quantity: number; proxy_quantity: number } | null;

interface SwapCase {
  id: string;
  label: string;
  line: { quantity: number; proxy_quantity: number; borrowed: number };
  gesture: { kind: "minus" | "minus-owned-part" | "remove-owned-part" | "remove-line"; write: Write };
  sent: Write;
  leaving: number;
}

const table = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../../backend/tests/fixtures/borrowed_swap_cases.json"), "utf-8"),
) as { cases: SwapCase[] };

/** Le geste de la composition, tel que le client le calcule avant D23. */
function gestureOf(kind: SwapCase["gesture"]["kind"], line: { quantity: number; proxyQuantity: number }) {
  if (kind === "minus") return lowerLine(line, line.quantity - 1);
  if (kind === "minus-owned-part") return partWrite(line, "owned", -1);
  return partWrite(line, "owned", "remove");
}

const cases = table.cases.filter((c) => c.gesture.kind !== "remove-line");

describe("keepBorrowedPlaces, table commune avec le serveur (D23)", () => {
  it("la table garde le retrait de la ligne à part, il n'échange pas (C23)", () => {
    expect(table.cases.some((c) => c.gesture.kind === "remove-line")).toBe(true);
    expect(cases.length).toBeGreaterThanOrEqual(10);
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s", (_, c) => {
    const line = { quantity: c.line.quantity, proxyQuantity: c.line.proxy_quantity, borrowedQuantity: c.line.borrowed };
    const next = gestureOf(c.gesture.kind, line);
    // Le geste est bien celui que la table dit avoir été calculé avant D23.
    expect(next === null ? null : { quantity: next.quantity, proxy_quantity: next.proxyQuantity }).toEqual(c.gesture.write);
    const kept = keepBorrowedPlaces(line, next);
    expect(kept === null ? null : { quantity: kept.quantity, proxy_quantity: kept.proxyQuantity }).toEqual(c.sent);
    expect(kept?.leaving ?? 0).toBe(c.leaving);
  });

  it("une écriture qui ne fait sortir aucune carte empruntée est rendue telle quelle", () => {
    expect(keepBorrowedPlaces({ borrowedQuantity: 1 }, { quantity: 2, proxyQuantity: 1 })).toEqual({
      quantity: 2,
      proxyQuantity: 1,
      leaving: 0,
    });
    expect(keepBorrowedPlaces({}, { quantity: 1, proxyQuantity: 0 })).toEqual({ quantity: 1, proxyQuantity: 0, leaving: 0 });
  });

  it("une ligne vidée sans carte empruntée n'a plus d'exemplaire : null", () => {
    expect(keepBorrowedPlaces({ borrowedQuantity: 0 }, null)).toBeNull();
    expect(keepBorrowedPlaces({}, null)).toBeNull();
  });
});
