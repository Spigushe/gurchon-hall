import type { DeckCardInput, DeckImportInput, DeckRefreshInput, LocalDeckCard } from "../../../offline/vtes";
import type { NeedLine, StockNeed, StockServePlan } from "./stockServeTypes";
import { t } from "../../../i18n/translate";

/**
 * Les besoins du formulaire de service, un par carte, pour chacune des trois
 * entrées (lot Import VDB, A3) : l'aperçu de l'import, la mise à jour depuis VDB
 * (`deckRefreshPlan.ts` les construit pour ses cas), « Prendre dans la collection ».
 */

const labelFallback = (cardId: number) => t("decks.unknownCard", { id: cardId });

/** Import : chaque ligne du plan est une carte toute en proxy, à servir en entier. */
export function needsFromImport(
  lines: readonly DeckCardInput[],
  labelOf: (cardId: number) => string | undefined,
): StockNeed[] {
  return lines.map((line) => ({
    cardId: line.cardId,
    label: labelOf(line.cardId) ?? labelFallback(line.cardId),
    languageCode: line.languageCode,
    lines: [
      {
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantity: line.quantity,
        proxyQuantity: line.proxyQuantity ?? line.quantity,
        convertible: line.proxyQuantity ?? line.quantity,
        before: null,
      },
    ],
    released: [],
  }));
}

/** Le deck a au moins un proxy : « Prendre dans la collection » a quelque chose à faire. */
export const hasProxies = (lines: readonly LocalDeckCard[] | undefined) =>
  (lines ?? []).some((line) => line.proxyQuantity > 0);

const needLineOf = (line: LocalDeckCard): NeedLine => ({
  languageCode: line.languageCode,
  cardSetId: line.cardSetId,
  quantity: line.quantity,
  proxyQuantity: line.proxyQuantity,
  convertible: line.proxyQuantity,
  before: { quantity: line.quantity, proxyQuantity: line.proxyQuantity },
});

/** « Prendre dans la collection » : chaque carte du deck qui joue des proxies, avec toutes ses lignes. */
export function needsFromDeck(
  lines: readonly LocalDeckCard[],
  labelOf: (cardId: number) => string | undefined,
): StockNeed[] {
  const byCard = new Map<number, LocalDeckCard[]>();
  for (const line of lines) byCard.set(line.cardId, [...(byCard.get(line.cardId) ?? []), line]);
  return [...byCard]
    .filter(([, own]) => own.some((line) => line.proxyQuantity > 0))
    .map(([cardId, own]) => ({
      cardId,
      label: labelOf(cardId) ?? own[0].cardName ?? labelFallback(cardId),
      languageCode: (own.find((line) => line.proxyQuantity > 0) as LocalDeckCard).languageCode,
      lines: own.map(needLineOf),
      released: [],
    }));
}

/**
 * « Prendre dans la collection » limité à une carte (P10) : ses lignes, et les proxies des
 * autres cartes, qui gardent l'autorisation de proxy du deck. Sans `cardId`, le
 * deck entier, sans autre proxy à compter.
 */
export function scopeToCard(
  lines: readonly LocalDeckCard[],
  cardId?: number,
): { lines: LocalDeckCard[]; otherProxies: number } {
  if (cardId === undefined) return { lines: [...lines], otherProxies: 0 };
  return {
    lines: lines.filter((line) => line.cardId === cardId),
    otherProxies: lines.filter((line) => line.cardId !== cardId).reduce((sum, line) => sum + line.proxyQuantity, 0),
  };
}

const sameCard = (cardIds: ReadonlySet<number>) => (line: { cardId: number }) => cardIds.has(line.cardId);

/** Un plan de mise à jour qui sait quelles cartes le formulaire peut servir. */
export type RefreshWithNeeds = DeckRefreshInput & { needs: readonly StockNeed[] };

/**
 * Plan de mise à jour avec le service des cartes : les lignes des cartes servies
 * viennent du planificateur (proxy d'abord), les autres restent celles du plan.
 */
export function withStockServe(plan: RefreshWithNeeds, serve: StockServePlan): DeckRefreshInput {
  const served = sameCard(new Set(plan.needs.map((need) => need.cardId)));
  return {
    deck: plan.deck,
    removed: plan.removed,
    saved: [...(plan.saved ?? []).filter((line) => !served(line)), ...serve.saved],
    dropped: serve.dropped,
    transfers: serve.transfers,
    takes: serve.takes,
    ...(serve.borrows ? { borrows: serve.borrows } : {}),
  };
}

/**
 * Import avec le service des cartes : chaque carte du plan est un besoin, donc
 * les lignes du planificateur remplacent toutes celles du plan.
 */
export function importWithStockServe(
  serve: StockServePlan,
): Required<Pick<DeckImportInput, "lines" | "transfers" | "takes">> & Pick<DeckImportInput, "borrows"> {
  return {
    lines: serve.saved,
    transfers: serve.transfers,
    takes: serve.takes,
    ...(serve.borrows ? { borrows: serve.borrows } : {}),
  };
}
