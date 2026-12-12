import type { CopyrightInfo, PrintingProposal, PrintingReason, ScanCard, ScanPrinting } from "../types.ts";

export interface ProposeOptions {
  /**
   * Écart toléré, en années, entre l'année du copyright et la sortie de
   * l'impression : une carte imprimée en fin d'année peut sortir l'année suivante.
   */
  toleranceYears?: number;
}

const DEFAULT_TOLERANCE = 1;
const RANK: Record<PrintingReason, number> = {
  "only-printing": 0,
  "copyright-year": 1,
  "copyright-holder": 2,
  fallback: 3,
};

function years(printing: ScanPrinting): number[] {
  return printing.dates.map((date) => Number(date.slice(0, 4))).filter((year) => year > 0);
}

function latestDate(printing: ScanPrinting): string {
  return [...printing.dates].sort().at(-1) ?? "";
}

/** Un titulaire inconnu d'un côté ou de l'autre ne contredit rien. */
function holderCompatible(printing: ScanPrinting, holder: string | null): boolean {
  return !holder || !printing.company || printing.company === holder;
}

function reasonFor(printing: ScanPrinting, copyright: CopyrightInfo, tolerance: number): PrintingReason {
  if (!holderCompatible(printing, copyright.holder)) return "fallback";
  const inRange = years(printing).some((year) => year >= copyright.year && year <= copyright.year + tolerance);
  if (inRange) return "copyright-year";
  if (copyright.holder && printing.company === copyright.holder) return "copyright-holder";
  return "fallback";
}

/**
 * Ordonne les impressions d'une carte, la plus probable en tête. Toutes les
 * impressions restent dans la liste : l'utilisateur choisit, le scan propose.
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
        RANK[a.reason] - RANK[b.reason] || latestDate(b.printing).localeCompare(latestDate(a.printing)),
    );
}
