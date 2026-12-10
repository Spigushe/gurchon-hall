import type { DeckCardKey, DeckRefreshInput, LocalDeck, LocalDeckCard } from "../../../offline/vtes";

/**
 * Statut d'un deck après « Mettre à jour depuis VDB » (Lot 17, P9, tranché le
 * 2026-12-10 : le serveur tranche la légalité). Le client ne décide que de deux
 * choses, et jamais de la légalité :
 *
 * - le patch de tête (étape 1 de `docs/reference/sync.md`) : un deck monté
 *   repasse en préparation dès qu'il y a quelque chose à écrire ;
 * - le passage final en `active` (étape 7), rangé en toute dernière opération
 *   quand l'import est **complet** : aucune carte n'a plus de proxies après la
 *   mise à jour qu'avant, carte par carte, impressions et langues confondues.
 *   Le total du deck ne suffit pas : les proxies d'une carte retirée ne
 *   remplacent pas ceux d'une carte qui entre. Le serveur accepte le passage si
 *   la liste qui sort est légale, sinon il le refuse en `conflict` et le deck
 *   reste en préparation.
 *
 * Fonctions pures. La table de cas est
 * `frontend/tests/fixtures/deck-refresh-status-cases.json`.
 */

/** Proxies par carte (somme de ses lignes) ; une carte absente en vaut 0. */
export type ProxiesByCard = ReadonlyMap<number, number>;

export interface RefreshStatusInput {
  /** Statut du deck avant la mise à jour. */
  status: LocalDeck["status"];
  /** Les deux listes sont identiques : rien n'est écrit. */
  empty: boolean;
  proxiesBefore: ProxiesByCard;
  proxiesAfter: ProxiesByCard;
}

export interface RefreshStatusDecision {
  /** `"draft"` dans le patch de tête, ou `null` : le champ est omis. */
  headStatus: "draft" | null;
  /** Une `deck.update` `{status: "active"}` en toute dernière opération. */
  finalActivation: boolean;
}

/** Le patch de tête : un deck monté repasse en préparation si la mise à jour écrit quelque chose. */
export const headStatusOf = (status: LocalDeck["status"], empty: boolean): "draft" | null =>
  !empty && status !== "draft" ? "draft" : null;

/** Aucune carte n'a plus de proxies après qu'avant. */
export function isImportComplete(before: ProxiesByCard, after: ProxiesByCard): boolean {
  for (const [cardId, count] of after) if (count > (before.get(cardId) ?? 0)) return false;
  return true;
}

export function decideRefreshStatus(input: RefreshStatusInput): RefreshStatusDecision {
  const headStatus = headStatusOf(input.status, input.empty);
  const finalActivation =
    headStatus === "draft" && isImportComplete(input.proxiesBefore, input.proxiesAfter);
  return { headStatus, finalActivation };
}

/** Proxies de chaque carte, lignes confondues. */
export function proxiesByCard(lines: Iterable<Pick<LocalDeckCard, "cardId" | "proxyQuantity">>): Map<number, number> {
  const totals = new Map<number, number>();
  for (const line of lines) totals.set(line.cardId, (totals.get(line.cardId) ?? 0) + line.proxyQuantity);
  return totals;
}

const idOf = (line: DeckCardKey) => `${line.cardId}|${line.languageCode}|${line.cardSetId}`;

/**
 * Proxies par carte que la liste du deck portera si toutes les écritures de la
 * transaction passent, dans l'ordre où le runtime les range : retraits, lignes
 * écrites en proxy d'abord, lignes d'origine supprimées, prises.
 */
export function proxiesAfterRefresh(
  deckLines: readonly LocalDeckCard[],
  input: Pick<DeckRefreshInput, "removed" | "saved" | "dropped" | "takes">,
): Map<number, number> {
  const lines = new Map<string, { cardId: number; proxyQuantity: number }>(
    deckLines.map((line) => [idOf(line), { cardId: line.cardId, proxyQuantity: line.proxyQuantity }]),
  );
  for (const line of input.removed ?? []) lines.delete(idOf(line));
  for (const line of input.saved ?? []) lines.set(idOf(line), { cardId: line.cardId, proxyQuantity: line.proxyQuantity ?? 0 });
  for (const line of input.dropped ?? []) lines.delete(idOf(line));
  for (const line of input.takes ?? []) lines.set(idOf(line), { cardId: line.cardId, proxyQuantity: line.proxyQuantity ?? 0 });
  return proxiesByCard(lines.values());
}
