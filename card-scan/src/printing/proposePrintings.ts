import type { CopyrightInfo, PrintingProposal, PrintingReason, ScanCard, ScanPrinting } from "../types.ts";

export interface ProposeOptions {
  /**
   * Tolerated gap, in years, between the copyright year and the release of the printing: a card
   * printed late in the year may come out the following year.
   */
  toleranceYears?: number;
}

const DEFAULT_TOLERANCE = 1;
const RANK: Record<PrintingReason, number> = {
  "only-printing": 0,
  "copyright-year": 1,
  "copyright-holder": 2,
  fallback: 3,
  // Set afterwards by `preferSymbol`, never sorted here.
  "set-symbol": 0,
};

function years(printing: ScanPrinting): number[] {
  return printing.dates.map((date) => Number(date.slice(0, 4))).filter((year) => year > 0);
}

function latestDate(printing: ScanPrinting): string {
  return [...printing.dates].sort().at(-1) ?? "";
}

/**
 * A holder unknown on either side contradicts nothing. “White Wolf” alone may be the line “White
 * Wolf Entertainment AB” misread: it does not contradict that holder either.
 */
function holderCompatible(printing: ScanPrinting, holder: string | null): boolean {
  if (!holder || !printing.company) return true;
  return printing.company === holder || printing.company.startsWith(`${holder} `);
}

/** True if the printing came out in the very year of the copyright. */
function sameYear(printing: ScanPrinting, copyright: CopyrightInfo | null): boolean {
  return copyright !== null && years(printing).includes(copyright.year);
}

function reasonFor(printing: ScanPrinting, copyright: CopyrightInfo, tolerance: number): PrintingReason {
  if (!holderCompatible(printing, copyright.holder)) return "fallback";
  const inRange = years(printing).some((year) => year >= copyright.year && year <= copyright.year + tolerance);
  if (inRange) return "copyright-year";
  if (copyright.holder && printing.company === copyright.holder) return "copyright-holder";
  return "fallback";
}

/**
 * Orders the printings of a card, most likely first: for the same reason, the one from the
 * copyright year, a set before an added promo, then the most recent. All printings stay in the
 * list: the scan proposes, the user chooses.
 */
export function proposePrintings(
  card: ScanCard,
  copyright: CopyrightInfo | null,
  options: ProposeOptions = {},
): PrintingProposal[] {
  if (card.printings.length === 1 && card.printings[0]) {
    return [{ printing: card.printings[0], reason: "only-printing" }];
  }
  const tolerance = options.toleranceYears ?? DEFAULT_TOLERANCE;
  return card.printings
    .map((printing) => ({
      printing,
      reason: copyright ? reasonFor(printing, copyright, tolerance) : ("fallback" as const),
    }))
    .sort(
      (a, b) =>
        RANK[a.reason] - RANK[b.reason] ||
        Number(sameYear(b.printing, copyright)) - Number(sameYear(a.printing, copyright)) ||
        Number(a.printing.promo ?? false) - Number(b.printing.promo ?? false) ||
        latestDate(b.printing).localeCompare(latestDate(a.printing)),
    );
}
