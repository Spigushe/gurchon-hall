import type {
  BorrowedStockSource,
  StockChoices,
  StockImpression,
  StockNeed,
  StockSnapshot,
  StockSource,
} from "./stockServeTypes";

/**
 * Les exemplaires libres proposés pour une carte, dans l'ordre où le formulaire
 * les montre et où le raccourci « Tout prendre dans Non rangé » les prend :
 * langue de la ligne d'abord, puis langue la plus fournie, puis extension la
 * plus récente (P1 de « Prendre dans la collection », repris par le plan du lot Import
 * VDB). Fonctions pures.
 */

export const impressionKey = (impression: StockImpression) => `${impression.languageCode}|${impression.cardSetId}`;

/** Clé du compteur d'une impression dans un rangement, pour une carte. */
export const choiceKey = (source: Pick<StockSource, "cardId" | "languageCode" | "cardSetId" | "inventoryKey">) =>
  `${source.cardId}|${impressionKey(source)}|${source.inventoryKey}`;

/** Clé du compteur d'une carte empruntée : un emprunt et une impression. */
export const borrowedChoiceKey = (source: Pick<BorrowedStockSource, "cardId" | "languageCode" | "cardSetId" | "loan">) =>
  `${source.cardId}|${impressionKey(source)}|emprunt:${source.loan}`;

/** Proxies qu'une carte peut faire remplacer par des exemplaires. */
export const needCount = (need: StockNeed) => need.lines.reduce((sum, line) => sum + line.convertible, 0);

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Date de sortie décroissante, extension sans date en dernier. */
function compareRelease(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compareText(b, a);
}

type Offered = StockImpression & { available: number };

function languageTotals(sources: readonly Offered[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const source of sources) totals.set(source.languageCode, (totals.get(source.languageCode) ?? 0) + source.available);
  return totals;
}

/** L'ordre des impressions : langue de la ligne, langue la plus fournie, extension la plus récente. */
function byImpression(need: StockNeed, sources: readonly Offered[], releasedOn: StockSnapshot["releasedOn"]) {
  const totals = languageTotals(sources);
  const own = (source: Offered) => (source.languageCode === need.languageCode ? 0 : 1);
  return (a: Offered, b: Offered) =>
    own(a) - own(b) ||
    (totals.get(b.languageCode) ?? 0) - (totals.get(a.languageCode) ?? 0) ||
    compareText(a.languageCode, b.languageCode) ||
    compareRelease(releasedOn.get(a.cardSetId) ?? null, releasedOn.get(b.cardSetId) ?? null) ||
    b.cardSetId - a.cardSetId;
}

function orderSources(need: StockNeed, sources: StockSource[], releasedOn: StockSnapshot["releasedOn"]): StockSource[] {
  const compare = byImpression(need, sources, releasedOn);
  return sources.sort((a, b) => compare(a, b) || a.inventoryRank - b.inventoryRank);
}

/** Les sources de la carte avec les réels que ses retraits rendent à « Non rangé » (carte refaite). */
function withReleased(need: StockNeed, own: readonly StockSource[], snapshot: StockSnapshot): StockSource[] {
  const merged = new Map(own.map((source) => [choiceKey(source), { ...source }]));
  for (const copies of need.released) {
    const base = { cardId: need.cardId, ...copies, inventoryKey: snapshot.unsorted.key };
    const known = merged.get(choiceKey(base));
    if (known) known.available += copies.count;
    else {
      merged.set(choiceKey(base), {
        cardId: need.cardId,
        languageCode: copies.languageCode,
        cardSetId: copies.cardSetId,
        inventoryKey: snapshot.unsorted.key,
        inventoryName: snapshot.unsorted.name,
        inventoryRank: 0,
        available: copies.count,
      });
    }
  }
  return [...merged.values()].filter((source) => source.available > 0);
}

/** Sources de la collection rangées par carte. */
export function indexSources(snapshot: StockSnapshot): Map<number, StockSource[]> {
  const byCard = new Map<number, StockSource[]>();
  for (const source of snapshot.sources) byCard.set(source.cardId, [...(byCard.get(source.cardId) ?? []), source]);
  return byCard;
}

/** Les exemplaires libres d'une carte à servir, dans l'ordre d'affichage. */
export function sourcesOf(need: StockNeed, index: ReadonlyMap<number, StockSource[]>, snapshot: StockSnapshot): StockSource[] {
  return orderSources(need, withReleased(need, index.get(need.cardId) ?? [], snapshot), snapshot.releasedOn);
}

/**
 * Les cartes empruntées proposées à une carte à servir, après tous les rangements (C37) :
 * même ordre des impressions, puis l'emprunt le plus ancien (l'ordre reçu, le tri étant stable).
 */
export function borrowedSourcesOf(need: StockNeed, snapshot: StockSnapshot): BorrowedStockSource[] {
  const own = (snapshot.borrowed ?? []).filter((source) => source.cardId === need.cardId);
  return own.sort(byImpression(need, own, snapshot.releasedOn));
}

/** Compteurs que le raccourci « Tout prendre dans Non rangé » remplit : tout l'effectif servable de « Non rangé », rien ailleurs. */
export function takeAllUnsorted(needs: readonly StockNeed[], snapshot: StockSnapshot): StockChoices {
  const index = indexSources(snapshot);
  const choices: Record<string, number> = {};
  for (const need of needs) {
    let left = needCount(need);
    for (const source of sourcesOf(need, index, snapshot)) {
      if (source.inventoryKey !== snapshot.unsorted.key) continue;
      const count = Math.min(source.available, left);
      if (count > 0) choices[choiceKey(source)] = count;
      left -= count;
    }
  }
  return choices;
}

/** Au moins une carte a des exemplaires libres, ou empruntés sans deck, à proposer. */
export function hasFreeCopies(needs: readonly StockNeed[], snapshot: StockSnapshot): boolean {
  const index = indexSources(snapshot);
  return needs.some(
    (need) => sourcesOf(need, index, snapshot).length > 0 || borrowedSourcesOf(need, snapshot).length > 0,
  );
}
