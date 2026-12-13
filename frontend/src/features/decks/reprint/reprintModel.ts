import type { InventoryKey, Printing, ReprintOwned, ReprintPart, ReprintTransfer } from "../../../offline/vtes";

/** Le calcul du contrôle « Changer l'impression » (Lot 18), sans React : bornes, transferts, regroupements. */

export type Picks = Readonly<Record<string, number>>;

export const samePrinting = (a: Printing, b: Printing) => a.languageCode === b.languageCode && a.cardSetId === b.cardSetId;

/** Le nombre d'exemplaires d'une part dans la ligne. */
export const partHeld = (line: { quantity: number; proxyQuantity: number }, part: ReprintPart): number =>
  part === "proxy" ? line.proxyQuantity : line.quantity - line.proxyQuantity;

/** Les parts que la ligne tient, dans l'ordre d'affichage : proxies, puis possédés. */
export function heldParts(line: { quantity: number; proxyQuantity: number }): ReprintPart[] {
  const parts: ReprintPart[] = [];
  if (line.proxyQuantity > 0) parts.push("proxy");
  if (line.quantity - line.proxyQuantity > 0) parts.push("real");
  return parts;
}

/** Borne haute du stepper : la part, et pour des possédés les libres de l'impression choisie (D2, D11). */
export function countBound(held: number, part: ReprintPart, target: ReprintOwned | undefined): number {
  if (part === "proxy") return held;
  return Math.min(held, target?.free ?? 0);
}

export const clampCount = (count: number, bound: number) => Math.max(1, Math.min(count, Math.max(bound, 1)));

/** Ce que le rangement du deck ne couvre pas : le juste nécessaire à transférer (D10). */
export function transferNeed(count: number, part: ReprintPart, target: ReprintOwned | undefined): number {
  return part === "real" && target ? Math.max(0, count - target.freeInDeck) : 0;
}

export const pickedTotal = (picks: Picks): number => Object.values(picks).reduce((sum, quantity) => sum + quantity, 0);

/** Retire des choix ce qui dépasse `need`, par les derniers rangements choisis d'abord. */
export function trimPicks(picks: Picks, need: number): Picks {
  let excess = pickedTotal(picks) - need;
  if (excess <= 0) return picks;
  const next: Record<string, number> = { ...picks };
  for (const key of Object.keys(picks).reverse()) {
    const cut = Math.min(excess, next[key]);
    next[key] -= cut;
    excess -= cut;
    if (next[key] === 0) delete next[key];
  }
  return next;
}

/** Un exemplaire de plus (`+1`) ou de moins (`-1`) pris dans un rangement, borné à ses libres et au besoin. */
export function adjustPick(picks: Picks, key: string, delta: 1 | -1, available: number, need: number): Picks {
  const current = picks[key] ?? 0;
  const value = current + delta;
  if (value < 0 || value > available || pickedTotal(picks) + delta > need) return picks;
  const next: Record<string, number> = { ...picks, [key]: value };
  if (value === 0) delete next[key];
  return next;
}

export function toTransfers(picks: Picks): ReprintTransfer[] {
  return Object.entries(picks)
    .filter(([, quantity]) => quantity > 0)
    .map(([key, quantity]) => ({ source: key as InventoryKey, quantity }));
}

export interface ExtensionGroup {
  cardSetId: number;
  languages: string[];
}

/** Les autres impressions regroupées par extension, dans l'ordre reçu (récentes d'abord). */
export function groupByExtension(others: readonly Printing[]): ExtensionGroup[] {
  const groups = new Map<number, string[]>();
  for (const { cardSetId, languageCode } of others) {
    groups.set(cardSetId, [...(groups.get(cardSetId) ?? []), languageCode]);
  }
  return [...groups].map(([cardSetId, languages]) => ({ cardSetId, languages }));
}
