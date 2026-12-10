import type { InventoryKey, LocalDeckCard } from "../../../offline/vtes";
import { needsFromDeck, scopeToCard } from "./stockServeNeeds";
import { planStockServe } from "./stockServePlan";
import { choiceKey } from "./stockServeSources";
import type { StockImpression, StockServePlan, StockSnapshot } from "./stockServeTypes";

/**
 * Un exemplaire du stock à la place d'un proxy (lot Import VDB, 2026-12-10) :
 * le bouton « + EN · NB · 4 disponibles » du détail d'une carte qui joue des
 * proxies remplace un proxy au lieu d'ajouter une carte au deck. C'est
 * « Prendre au stock » limité à la carte, avec un seul exemplaire choisi dans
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

/** La carte joue des proxies : le bouton d'un exemplaire du stock en remplace un au lieu d'ajouter. */
export const replacesProxy = (lines: readonly LocalDeckCard[]) => lines.some((line) => line.proxyQuantity > 0);
