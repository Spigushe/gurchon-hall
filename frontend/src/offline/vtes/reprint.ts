import type { VtesOfflineDb } from "./db";
import { INVENTORY_KIND_ORDER } from "./inventories";
import type { Projection } from "./overlay";
import { availableStock } from "./stockLines";
import { resourceKeyOf, type DeckKey, type InventoryKey, type ResourceTarget } from "./types";
import type { DeckCardKey } from "./operations";

/**
 * Changer l'impression d'une part d'une ligne de deck (Lot 18, C1) : les
 * contrôles locaux de l'action du runtime et les choix que l'écran propose.
 * Fonctions pures sur la projection (file comprise), hors la lecture des
 * extensions et des langues.
 */

/** Une impression : langue × extension. */
export interface Printing {
  languageCode: string;
  cardSetId: number;
}

/** La part qui change d'impression : les proxies de la ligne, ou ses exemplaires possédés. */
export type ReprintPart = "proxy" | "real";

/** Un rangement d'où l'utilisateur choisit de faire venir `quantity` exemplaires de la nouvelle impression. */
export interface ReprintTransfer {
  source: ResourceTarget;
  quantity: number;
}

/** Ce que le changement demande, tel que l'écran le transmet à `reprintDeckCard`. */
export interface DeckReprintInput {
  /** La ligne d'origine (carte × langue × extension). */
  line: DeckCardKey;
  /** La nouvelle impression. */
  target: Printing;
  part: ReprintPart;
  /** De 1 au nombre de la part dans la ligne. */
  count: number;
  /**
   * Pour la part possédée : les rangements d'où viennent les exemplaires qui
   * manquent à celui d'où le deck puise, choisis par l'utilisateur (D10). Le
   * runtime n'en choisit jamais lui-même. Vide ou omis pour une part en proxy.
   */
  transfers?: readonly ReprintTransfer[];
}

/** Changement refusé localement (D4) : rien n'a été mis en file. */
export class DeckReprintError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeckReprintError";
  }
}

const same = (a: Printing, b: Printing) => a.languageCode === b.languageCode && a.cardSetId === b.cardSetId;

const isCount = (value: number) => Number.isInteger(value) && value >= 1;

/** La clé canonique d'un rangement désigné par clé, sélecteur ou alias, `undefined` s'il est inconnu. */
export function canonicalInventory(
  inventories: Projection["inventories"],
  target: ResourceTarget,
): InventoryKey | undefined {
  const key = typeof target === "string" ? target : resourceKeyOf(target);
  return inventories.find((inventory) => inventory.key === key || inventory.aliases.includes(key))?.key;
}

/** Ce que la ligne de la nouvelle impression compterait de libres dans un rangement (decks de la file compris). */
export function freeCopies(
  projection: Pick<Projection, "stock" | "decks" | "deckCards" | "unsortedKey" | "loans">,
  cardId: number,
  printing: Printing,
  inventory: InventoryKey,
): number {
  return availableStock(projection, { cardId, ...printing }, undefined, inventory);
}

/** Les transferts regroupés par rangement canonique, chacun contrôlé contre ses libres. */
function checkTransfers(
  projection: Projection,
  deckInventory: InventoryKey,
  cardId: number,
  target: Printing,
  transfers: readonly ReprintTransfer[],
): number {
  const byInventory = new Map<InventoryKey, number>();
  for (const transfer of transfers) {
    const key = canonicalInventory(projection.inventories, transfer.source);
    if (key === undefined) throw new DeckReprintError("Ce rangement n'existe pas sur cet appareil.");
    if (key === deckInventory) throw new DeckReprintError("Les exemplaires du rangement du deck ne se transfèrent pas.");
    if (!isCount(transfer.quantity)) throw new DeckReprintError("Un transfert porte un nombre entier d'exemplaires, au moins un.");
    byInventory.set(key, (byInventory.get(key) ?? 0) + transfer.quantity);
  }
  let total = 0;
  for (const [key, quantity] of byInventory) {
    if (quantity > freeCopies(projection, cardId, target, key)) {
      throw new DeckReprintError("Ce rangement n'a pas assez d'exemplaires libres de cette impression.");
    }
    total += quantity;
  }
  return total;
}

/**
 * Les contrôles locaux d'un changement d'impression, sans rien écrire : le deck
 * est connu et pas archivé, la ligne tient la part, la nouvelle impression est
 * une autre, et pour une part possédée les libres du rangement du deck, plus les
 * transferts choisis, couvrent le nombre demandé. Rend les transferts regroupés
 * (le nombre total d'exemplaires qu'ils déplacent) pour l'action qui les range.
 * Lève `DeckReprintError`.
 */
export function checkReprint(projection: Projection, deckKey: DeckKey, input: DeckReprintInput): number {
  const { line, target, part, count } = input;
  const transfers = input.transfers ?? [];
  const deck = projection.decks.find((item) => item.key === deckKey);
  if (!deck) throw new DeckReprintError("Ce deck n'est pas sur cet appareil.");
  if (deck.archivedAt !== null) throw new DeckReprintError("Désarchivez le deck pour changer l'impression d'une carte.");
  const source = (projection.deckCards.get(deckKey) ?? []).find(
    (item) => item.cardId === line.cardId && same(item, line),
  );
  if (!source) throw new DeckReprintError("Cette carte n'est pas dans le deck sous cette impression.");
  if (same(line, target)) throw new DeckReprintError("La nouvelle impression est celle de la ligne.");
  const held = part === "proxy" ? source.proxyQuantity : source.quantity - source.proxyQuantity;
  if (!isCount(count) || count > held) {
    throw new DeckReprintError(`Impossible de changer ${count} exemplaire(s) : la ligne en compte ${held} de cette part.`);
  }
  if (part === "proxy") {
    if (transfers.length > 0) throw new DeckReprintError("Une part en proxy ne demande aucun transfert.");
    return 0;
  }
  const moved = checkTransfers(projection, deck.inventoryKey, line.cardId, target, transfers);
  if (freeCopies(projection, line.cardId, target, deck.inventoryKey) + moved < count) {
    throw new DeckReprintError("Pas assez d'exemplaires libres de cette impression.");
  }
  return moved;
}

// --- Les choix de l'écran (D7, D11, D13) -----------------------------------

/** Un rangement qui a des exemplaires libres de l'impression, autre que celui d'où le deck puise. */
export interface ReprintSource {
  inventoryKey: InventoryKey;
  inventoryName: string;
  /** Exemplaires libres de l'impression dans ce rangement. */
  available: number;
}

/** Une impression de la collection, avec ses libres. */
export interface ReprintOwned extends Printing {
  /** Libres tous rangements confondus : la borne du stepper d'une part possédée (D11). */
  free: number;
  /** Libres dans le rangement d'où le deck puise : ce que la part prend sans transfert. */
  freeInDeck: number;
  /** Les autres rangements qui en ont, « Non rangé » d'abord : d'où l'utilisateur choisit de compléter (D10). */
  elsewhere: ReprintSource[];
}

export interface ReprintChoices {
  /**
   * Les impressions de la collection qui ont au moins un exemplaire libre
   * (D13), celle de la ligne exclue : la tête de liste, pour une part en proxy
   * comme pour une part possédée.
   */
  owned: ReprintOwned[];
  /**
   * Pour une part en proxy (D7) : toutes les extensions où la carte a été
   * imprimée croisées avec toutes les langues, hors celles de `owned` et celle de
   * la ligne. Récentes d'abord ; les langues dans l'ordre de la table `language`.
   */
  others: Printing[];
}

const NO_CHOICES: ReprintChoices = { owned: [], others: [] };

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function ownedPrintings(
  projection: Projection,
  deck: Projection["decks"][number],
  line: DeckCardKey,
): ReprintOwned[] {
  const inventories = new Map(projection.inventories.map((inventory) => [inventory.key, inventory]));
  const found = new Map<string, ReprintOwned>();
  for (const entry of projection.stock) {
    if (entry.cardId !== line.cardId || same(entry, line)) continue;
    const inventory = inventories.get(entry.inventoryKey);
    const available = freeCopies(projection, entry.cardId, entry, entry.inventoryKey);
    if (available <= 0 || !inventory) continue;
    const key = `${entry.languageCode}|${entry.cardSetId}`;
    const printing = found.get(key) ?? {
      languageCode: entry.languageCode,
      cardSetId: entry.cardSetId,
      free: 0,
      freeInDeck: 0,
      elsewhere: [],
    };
    printing.free += available;
    if (entry.inventoryKey === deck.inventoryKey) printing.freeInDeck = available;
    else printing.elsewhere.push({ inventoryKey: entry.inventoryKey, inventoryName: inventory.name, available });
    found.set(key, printing);
  }
  const rank = (key: InventoryKey) => {
    const kind = inventories.get(key)?.kind;
    return kind === undefined ? Number.MAX_SAFE_INTEGER : INVENTORY_KIND_ORDER[kind];
  };
  for (const printing of found.values()) {
    printing.elsewhere.sort((a, b) => rank(a.inventoryKey) - rank(b.inventoryKey) || byName(a.inventoryName, b.inventoryName));
  }
  return [...found.values()].sort(
    (a, b) => byName(a.languageCode, b.languageCode) || b.cardSetId - a.cardSetId,
  );
}

async function otherPrintings(
  db: VtesOfflineDb,
  line: DeckCardKey,
  owned: readonly ReprintOwned[],
): Promise<Printing[]> {
  const [card, sets, languages] = await Promise.all([
    db.cards.get(line.cardId),
    db.cardSets.toArray(),
    db.languages.toArray(),
  ]);
  if (!card) return [];
  const placeholders = new Set(sets.filter((set) => set.isPlaceholder).map((set) => set.id));
  const released = new Map(sets.map((set) => [set.id, set.releaseDate ?? ""]));
  const setIds = card.cardSetIds
    .filter((id) => !placeholders.has(id))
    .sort((a, b) => byName(released.get(b) ?? "", released.get(a) ?? "") || b - a);
  const codes =
    languages.length > 0
      ? [...languages].sort((a, b) => a.sortOrder - b.sortOrder || byName(a.code, b.code)).map((language) => language.code)
      : ["EN", "FR", "ES", "XX"];
  const taken = new Set([...owned.map((item) => `${item.languageCode}|${item.cardSetId}`), `${line.languageCode}|${line.cardSetId}`]);
  return setIds.flatMap((cardSetId) =>
    codes.filter((languageCode) => !taken.has(`${languageCode}|${cardSetId}`)).map((languageCode) => ({ languageCode, cardSetId })),
  );
}

/**
 * Les impressions que l'écran propose pour changer une ligne (D7, D11, D13), sur
 * la projection (file comprise) : les libres tiennent compte de ce qui est en
 * attente, y compris un changement d'impression pas encore rejoué. Aucune
 * impression n'est écartée pour avoir moins de libres que le nombre réglé (D11) :
 * c'est le stepper qui se borne à `free`.
 */
export async function readReprintChoices(
  db: VtesOfflineDb,
  projection: Projection,
  deckKey: DeckKey,
  line: DeckCardKey,
): Promise<ReprintChoices> {
  const deck = projection.decks.find((item) => item.key === deckKey);
  if (!deck) return NO_CHOICES;
  const owned = ownedPrintings(projection, deck, line);
  return { owned, others: await otherPrintings(db, line, owned) };
}
