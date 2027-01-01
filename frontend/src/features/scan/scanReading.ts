import type { ScanResult } from "gurchon-card-scan";
import type { ScanReading } from "../../offline/vtes";
import type { AppScanPrinting } from "./scanCatalog";

/** What is kept of a reading: identifiers, or nothing if no card stands out. */
export function readingOf(
  result: Pick<ScanResult, "candidates" | "printings" | "languageHint">,
): ScanReading | null {
  if (result.candidates.length === 0) return null;
  const first = result.printings.at(0);
  return {
    cardIds: result.candidates.map(({ card }) => card.id),
    // The library hands back the printings of `scanCardsFrom` untouched.
    cardSetId: first ? (first.printing as AppScanPrinting).setId : null,
    setSure: first !== undefined && first.reason !== "fallback",
    languageCode: result.languageHint?.toUpperCase() ?? null,
  };
}
