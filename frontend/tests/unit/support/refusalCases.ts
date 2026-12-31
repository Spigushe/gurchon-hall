import { translateRefusal } from "../../../src/i18n/refusal";

/** A refusal as the case tables shared with the server state it: a code and its values. */
export interface CodedRefusal {
  code: string;
  params: Record<string, string | number | null>;
}

const QUANTITIES: Record<string, [one: string, other: string]> = {
  deck_has_lent_cards: ["carte prêtée", "cartes prêtées"],
  deck_has_proxies: ["carte proxy", "cartes proxy"],
};

/** The sentence the interface shows for it (the suite runs in French). */
export const sentenceOf = (refusal: CodedRefusal): string => translateRefusal(refusal);

/** The quantity in bold in that sentence. */
export function quantityOf({ code, params }: CodedRefusal): string {
  const count = Number(params.cards_count);
  return `${count} ${QUANTITIES[code]![count > 1 ? 1 : 0]}`;
}
