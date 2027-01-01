import { symbolOf } from "../symbols/setSymbol.ts";
import type { SetSymbolMatch } from "../symbols/setSymbol.ts";
import type { PrintingProposal } from "../types.ts";

/** Below this, the symbol read has no weight. */
const SURE = 0.55;
/** Lead required over the next symbol. */
const LEAD = 0.06;

/**
 * Puts first the sets whose symbol is clearly recognised, in the order they had: the copyright
 * decides between them. Pure.
 */
export function preferSymbol(proposals: PrintingProposal[], matches: SetSymbolMatch[]): PrintingProposal[] {
  const [first] = matches;
  if (!first || first.score < SURE) return proposals;
  const symbol = symbolOf(first.setCode);
  const second = matches.find((match) => symbolOf(match.setCode) !== symbol);
  if (first.score - (second?.score ?? 0) < LEAD) return proposals;
  const seen = (proposal: PrintingProposal) => symbolOf(proposal.printing.setCode) === symbol;
  return [
    ...proposals.filter(seen).map((proposal) => ({ ...proposal, reason: "set-symbol" as const })),
    ...proposals.filter((proposal) => !seen(proposal)),
  ];
}
