import { compareFolded } from "../core/foldText";
import { INVENTORY_KIND_ORDER } from "./inventories";
import type { LocalDeck, LocalDeckCard, LocalInventory, LocalStockEntry, Projection } from "./overlay";
import { pairKey } from "./overlayStock";
import type { CardCategory, DeckKey, InventoryKey } from "./types";

/**
 * Projection unique de la collection par ligne carte × langue × extension
 * (Lot 14, A10, P3 et P4).
 *
 * Une ligne réunit les entrées de tous les rangements qui contiennent la carte
 * et répartit son **total possédé** en zones, de sorte que **la somme des
 * nombres des zones égale le total** (jamais plus, jamais moins) :
 *
 * - une zone par rangement qui a une entrée : son **disponible**, possédé moins
 *   ce que les zones calculées y prélèvent ;
 * - une zone calculée par deck qui joue des exemplaires réels de la ligne : son
 *   **alloué réel** (`quantity - proxy_quantity`). Rien ne bouge en base : le deck
 *   prélève dans le rangement d'où il puise (« Non rangé » au Lot 14) ; les
 *   proxies ne sont pas des exemplaires possédés et n'y figurent pas.
 *
 * **Autres zones calculées.** Le deck n'est qu'une source de prélèvements parmi
 * d'autres (`ComputedZoneSource`) : le prêt du Lot 14b s'ajoutera en déclarant
 * une source de plus et une variante de `ComputedZoneId`, sans toucher à la
 * répartition ni aux consommateurs qui ne regardent que `kind`. Une source dit,
 * par ligne, combien d'exemplaires sa zone prélève dans quel rangement.
 *
 * Une zone qui prélèverait plus que ce que le rangement contient (une saisie en
 * file que le serveur refusera) est ramenée à ce qui reste : l'invariant tient
 * toujours, et le refus fera disparaître l'excédent au rafraîchissement suivant.
 */

/** Une zone calculée : le deck aujourd'hui, le prêt au Lot 14b. */
export type ComputedZoneId = { kind: "deck"; deckKey: DeckKey };

/** Ce qu'une zone calculée prélève, pour une ligne, dans un rangement. */
export interface ZoneClaim {
  zone: ComputedZoneId;
  from: InventoryKey;
  count: number;
}

/** Ce que la projection par ligne lit : les mêmes tables que la surcouche, rien de plus. */
export type StockLinesInput = Pick<Projection, "stock" | "inventories" | "decks" | "deckCards" | "unsortedKey">;

/** Prélèvements d'une famille de zones calculées, par ligne (`pairKey`), dans l'ordre d'affichage. */
export type ComputedZoneSource = (
  input: Pick<StockLinesInput, "decks" | "deckCards" | "unsortedKey">,
) => Map<string, ZoneClaim[]>;

/** Zone d'un rangement : son disponible. */
export interface InventoryZone {
  kind: "inventory";
  inventoryKey: InventoryKey;
  /** Exemplaires libres : possédés dans ce rangement moins ce que les zones calculées y prélèvent. */
  count: number;
  /** Exemplaires possédés dans l'entrée de ce rangement. */
  owned: number;
  notes: string | null;
  pending: boolean;
}

/** Zone calculée : l'alloué réel d'un deck, avec le rangement où il prélève. */
export type ComputedZone = ComputedZoneId & {
  takesFrom: InventoryKey;
  count: number;
};

export type LocalStockZone = InventoryZone | ComputedZone;

export interface LocalStockLine {
  /** `carte|langue|extension` : l'identité d'une ligne de la Collection. */
  key: string;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  cardName: string | null;
  category: CardCategory | null;
  /** Total possédé, tous rangements confondus. Égal à la somme des `count` des zones. */
  owned: number;
  /** Rangements (dans l'ordre d'affichage), puis zones calculées (decks par nom). */
  zones: LocalStockZone[];
  /** Une opération en file touche une entrée de la ligne. */
  pending: boolean;
}

const realQuantity = (line: LocalDeckCard) => line.quantity - line.proxyQuantity;

/** Les decks, par nom puis clé : l'ordre où leurs zones s'affichent. */
const decksByName = (decks: readonly LocalDeck[]) =>
  [...decks].sort((a, b) => compareFolded(a.name, b.name) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/**
 * Source des decks : chaque ligne de deck qui joue des exemplaires réels
 * prélève, dans le rangement du deck, `quantity - proxy_quantity`.
 */
export const deckZoneSource: ComputedZoneSource = ({ decks, deckCards, unsortedKey }) => {
  const claims = new Map<string, ZoneClaim[]>();
  for (const deck of decksByName(decks)) {
    for (const line of deckCards.get(deck.key) ?? []) {
      const count = realQuantity(line);
      if (count <= 0) continue;
      const key = pairKey(line.cardId, line.languageCode, line.cardSetId);
      const list = claims.get(key) ?? [];
      list.push({ zone: { kind: "deck", deckKey: deck.key }, from: deck.inventoryKey ?? unsortedKey, count });
      claims.set(key, list);
    }
  }
  return claims;
};

/** Les sources de zones calculées de l'application : les decks (le prêt du Lot 14b s'y ajoutera). */
export const COMPUTED_ZONE_SOURCES: readonly ComputedZoneSource[] = [deckZoneSource];

/** Rangement d'où un deck puise ; « Non rangé » pour un deck inconnu ou sans rangement. */
const inventoryOfDeck = (input: Pick<StockLinesInput, "decks" | "unsortedKey">, deckKey?: DeckKey): InventoryKey =>
  (deckKey && input.decks.find((deck) => deck.key === deckKey)?.inventoryKey) || input.unsortedKey;

/**
 * Exemplaires réels encore disponibles pour une entrée (carte × langue ×
 * extension) **dans un rangement**, compte tenu de ce qui est déjà alloué par
 * les decks vivants qui y puisent (Lot 5, picker fusionné du deck, puis A4) :
 * même comptabilité que le serveur (CLAUDE.md §6, `quantity_owned` moins la
 * somme des `quantity - proxy_quantity` déjà allouée), lue sur la même
 * projection que l'UI affiche.
 *
 * Le rangement est, dans l'ordre : `inventory` s'il est donné, celui du deck
 * `excludeDeckKey`, « Non rangé ». `excludeDeckKey` retire l'allocation du deck en
 * cours d'édition, pour ne pas compter deux fois la ligne qu'on s'apprête à
 * réécrire. Lecture dérivée pure, indicative : la borne qui compte est celle
 * que `saveDeckCard` fait respecter (`AcquisitionBoundError`).
 */
export function availableStock(
  projection: Pick<StockLinesInput, "stock" | "decks" | "deckCards" | "unsortedKey">,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeDeckKey?: DeckKey,
  inventory?: InventoryKey,
): number {
  const where = inventory ?? inventoryOfDeck(projection, excludeDeckKey);
  const same = (line: { cardId: number; languageCode: string; cardSetId: number }) =>
    line.cardId === selector.cardId &&
    line.languageCode === selector.languageCode &&
    line.cardSetId === selector.cardSetId;
  const owned =
    projection.stock.find((entry) => same(entry) && entry.inventoryKey === where)?.quantityOwned ?? 0;
  let allocated = 0;
  for (const deck of projection.decks) {
    if (deck.key === excludeDeckKey || deck.inventoryKey !== where) continue;
    for (const line of projection.deckCards.get(deck.key) ?? []) {
      if (same(line)) allocated += realQuantity(line);
    }
  }
  return Math.max(0, owned - allocated);
}

/** Rang d'un rangement à l'affichage : « Non rangé » en tête, les genres dans l'ordre, puis le nom. */
function inventoryOrder(inventories: readonly LocalInventory[]) {
  const sorted = [...inventories].sort(
    (a, b) =>
      INVENTORY_KIND_ORDER[a.kind] - INVENTORY_KIND_ORDER[b.kind] ||
      compareFolded(a.name, b.name) ||
      (a.key < b.key ? -1 : 1),
  );
  const rank = new Map(sorted.map((inventory, index) => [inventory.key, index]));
  return (key: InventoryKey) => rank.get(key) ?? Number.MAX_SAFE_INTEGER;
}

/** Répartit une ligne : zones de rangements (disponible) puis zones calculées, somme égale au total. */
function zonesOf(
  entries: readonly LocalStockEntry[],
  claims: readonly ZoneClaim[],
  rankOf: (key: InventoryKey) => number,
): LocalStockZone[] {
  const free = new Map(entries.map((entry) => [entry.inventoryKey, entry.quantityOwned]));
  const computed: ComputedZone[] = [];
  for (const claim of claims) {
    const left = free.get(claim.from);
    if (left === undefined) continue;
    const taken = Math.min(claim.count, left);
    free.set(claim.from, left - taken);
    if (taken > 0) computed.push({ ...claim.zone, takesFrom: claim.from, count: taken });
  }
  const inventories: InventoryZone[] = [...entries]
    .sort((a, b) => rankOf(a.inventoryKey) - rankOf(b.inventoryKey))
    .map((entry) => ({
      kind: "inventory",
      inventoryKey: entry.inventoryKey,
      count: free.get(entry.inventoryKey) ?? 0,
      owned: entry.quantityOwned,
      notes: entry.notes,
      pending: entry.pending,
    }));
  return [...inventories, ...computed];
}

/** Ligne de la Collection : la carte × langue × extension et ses zones. */
function lineOf(
  key: string,
  entries: readonly LocalStockEntry[],
  claims: readonly ZoneClaim[],
  rankOf: (key: InventoryKey) => number,
): LocalStockLine {
  const first = entries[0];
  return {
    key,
    cardId: first.cardId,
    languageCode: first.languageCode,
    cardSetId: first.cardSetId,
    cardName: first.cardName,
    category: first.category,
    owned: entries.reduce((total, entry) => total + entry.quantityOwned, 0),
    zones: zonesOf(entries, claims, rankOf),
    pending: entries.some((entry) => entry.pending),
  };
}

/**
 * Les lignes de la Collection, triées par nom de carte (casse et accents
 * ignorés), langue, carte, extension : l'ordre de `GET /stock`.
 */
export function projectStockLines(
  input: StockLinesInput,
  sources: readonly ComputedZoneSource[] = COMPUTED_ZONE_SOURCES,
): LocalStockLine[] {
  const entriesByLine = new Map<string, LocalStockEntry[]>();
  for (const entry of input.stock) {
    const key = pairKey(entry.cardId, entry.languageCode, entry.cardSetId);
    entriesByLine.set(key, [...(entriesByLine.get(key) ?? []), entry]);
  }
  const claims = new Map<string, ZoneClaim[]>();
  for (const source of sources) {
    for (const [key, list] of source(input)) claims.set(key, [...(claims.get(key) ?? []), ...list]);
  }
  const rankOf = inventoryOrder(input.inventories);
  return [...entriesByLine]
    .map(([key, entries]) => lineOf(key, entries, claims.get(key) ?? [], rankOf))
    .sort(
      (a, b) =>
        compareFolded(a.cardName ?? "", b.cardName ?? "") ||
        (a.languageCode < b.languageCode ? -1 : a.languageCode > b.languageCode ? 1 : 0) ||
        a.cardId - b.cardId ||
        a.cardSetId - b.cardSetId,
    );
}
