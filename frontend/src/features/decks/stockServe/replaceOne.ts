import type { InventoryKey, LocalDeckCard } from "../../../offline/vtes";
import { needsFromDeck, scopeToCard } from "./stockServeNeeds";
import { planStockServe } from "./stockServePlan";
import { borrowedChoiceKey, choiceKey } from "./stockServeSources";
import type { BorrowedStockSource, StockImpression, StockServePlan, StockSnapshot } from "./stockServeTypes";

/**
 * Un exemplaire du stock à la place d'un proxy (lot Import VDB, 2026-12-10) :
 * le bouton « + EN · NB · 4 disponibles » du détail d'une carte qui joue des
 * proxies remplace un proxy au lieu d'ajouter une carte au deck. C'est
 * « Prendre dans la collection » limité à la carte, avec un seul exemplaire choisi dans
 * le rangement du deck : mêmes écritures en deux temps (proxy d'abord, prise
 * ensuite), si bien qu'une prise refusée au rejeu laisse la ligne en proxy.
 *
 * Rend `null` quand rien ne peut être pris (plus de proxy, ou l'exemplaire n'est
 * plus libre) : l'appelant le dit, sans rien écrire.
 */
export function planReplaceOne(
  lines: readonly LocalDeckCard[],
  cardId: number,
  impression: StockImpression,
  inventoryKey: InventoryKey,
  snapshot: StockSnapshot,
): StockServePlan | null {
  const scope = scopeToCard(lines, cardId);
  const needs = needsFromDeck(scope.lines, () => undefined);
  if (needs.length === 0) return null;
  const key = choiceKey({ cardId, languageCode: impression.languageCode, cardSetId: impression.cardSetId, inventoryKey });
  const plan = planStockServe({ needs, snapshot, choices: { [key]: 1 }, otherProxies: scope.otherProxies });
  return plan.summary.taken > 0 ? plan : null;
}

/**
 * « Remplacer par une carte empruntée » (D19) d'un seul geste (D24) : le plan du service,
 * limité à la carte et à l'emprunt choisi. Les proxies d'une autre impression passent à
 * celle de l'emprunt (C38). `null` quand la carte ne joue plus de proxy.
 */
export function planBorrowOne(
  lines: readonly LocalDeckCard[],
  source: BorrowedStockSource,
  count: number,
): StockServePlan | null {
  const needs = needsFromDeck(scopeToCard(lines, source.cardId).lines, () => undefined);
  if (needs.length === 0) return null;
  // Aucun rangement n'est lu ni touché : la carte vient d'un emprunt.
  const unsorted = { key: "id:0" as const, name: "" };
  const snapshot: StockSnapshot = { unsorted, sources: [], borrowed: [source], releasedOn: new Map() };
  const plan = planStockServe({ needs, snapshot, choices: { [borrowedChoiceKey(source)]: count }, otherProxies: 0 });
  return plan.borrows ? plan : null;
}

/** La carte joue des proxies : le bouton d'un exemplaire du stock en remplace un au lieu d'ajouter. */
export const replacesProxy = (lines: readonly LocalDeckCard[]) => lines.some((line) => line.proxyQuantity > 0);
