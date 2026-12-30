import { symbolOf } from "../symbols/setSymbol.ts";
import type { SetSymbolMatch } from "../symbols/setSymbol.ts";
import type { PrintingProposal } from "../types.ts";

/** En dessous, le symbole lu ne pèse pas. */
const SURE = 0.55;
/** Avance à prendre sur le symbole suivant. */
const LEAD = 0.06;

/**
 * Met en tête les extensions dont le symbole se reconnaît nettement, dans
 * l'ordre qu'elles avaient : le copyright les départage entre elles. Pure.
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
