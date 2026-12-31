/**
 * Lien d'un deck vers Master of the Night (Lot 20, P8), en fonction pure :
 * quantités totales par identifiant VEKN, proxies compris, triées par numéro.
 */
import type { LocalDeck, LocalDeckCard } from "../../../offline/vtes";

export function gameDeckLink(
  origin: string,
  pathname: string,
  deck: Pick<LocalDeck, "id" | "name" | "vdbDeckId">,
  lines: ReadonlyArray<Pick<LocalDeckCard, "cardId" | "quantity">>,
  veknIdOf: (cardId: number) => number | undefined,
): string | null {
  if (deck.id === null) return null;
  const totals = new Map<number, number>();
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const veknId = veknIdOf(line.cardId);
    // Une carte sans identifiant tronquerait la liste : pas de lien.
    if (veknId === undefined) return null;
    totals.set(veknId, (totals.get(veknId) ?? 0) + line.quantity);
  }
  if (totals.size === 0) return null;
  const list = [...totals]
    .sort(([a], [b]) => a - b)
    .map(([veknId, quantity]) => `${veknId}=${quantity}`)
    .join(";");
  const vdb = deck.vdbDeckId ? `vdb=${encodeURIComponent(deck.vdbDeckId)}&` : "";
  // i18n-ignore: URL read by the game, not interface text
  return `${origin}${pathname}#/decks/id:${deck.id}?${vdb}nom=${encodeURIComponent(deck.name)}&deck=${list}`;
}
