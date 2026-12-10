import { cardLabel } from "../../labels";
import { compareFolded } from "../../offline/core";
import { INVENTORY_KIND_ORDER } from "../../offline/vtes/inventories";
import type { CardCategory, DeckKey, InventoryKey } from "../../offline/vtes/types";

/**
 * Les manques (Lot 17, P1 à P5) : ce que les decks jouent en proxy, moins ce qui
 * dort libre dans les rangements. Fonction pure sur la projection hors ligne
 * (instantané du serveur plus file en attente, donc une saisie encore en file
 * compte) et sur le miroir du catalogue ; ni route, ni contrat. Les règles sont
 * dans `docs/reference/regles-vtes.md`, sections « Manques » et « Impression à la
 * demande » ; la table de cas est `frontend/tests/fixtures/missing-cards-cases.json`.
 *
 * On raisonne par carte, impressions et langues confondues, comme « Prendre au
 * stock ». Un exemplaire libre ne sert qu'une fois, même si plusieurs decks
 * jouent la carte : c'est pourquoi le calcul part du total par carte, et la
 * répartition entre decks n'est qu'un affichage.
 */

/** Extension du miroir (`cardSets`). */
export interface MissingCardSet {
  id: number;
  abbrev: string;
  releaseDate: string | null;
  isPlaceholder: boolean;
}

/** Carte du miroir (`cards`), ce que les manques en lisent. */
export interface MissingCatalogCard {
  id: number;
  name: string;
  category: CardCategory;
  groupCode: string | null;
  advanced: boolean;
  cardSetIds: readonly number[];
}

export interface MissingDeck {
  key: DeckKey;
  name: string;
  status: "active" | "draft";
  archivedAt: string | null;
  /** Rangement où le deck puise ; « Non rangé » s'il est absent (tous les decks, jusqu'au Lot 15). */
  inventoryKey?: InventoryKey | null;
}

export interface MissingDeckLine {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantity: number;
  proxyQuantity: number;
  cardName: string | null;
}

export interface MissingStockEntry {
  inventoryKey: InventoryKey;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  quantityOwned: number;
}

export interface MissingInventory {
  key: InventoryKey;
  name: string;
  kind: keyof typeof INVENTORY_KIND_ORDER;
}

export interface MissingInput {
  decks: readonly MissingDeck[];
  deckCards: ReadonlyMap<DeckKey, readonly MissingDeckLine[]>;
  stock: readonly MissingStockEntry[];
  inventories: readonly MissingInventory[];
  unsortedKey: InventoryKey;
  cards: ReadonlyMap<number, MissingCatalogCard>;
  cardSets: readonly MissingCardSet[];
}

export interface MissingOptions {
  /** Decks décochés par l'utilisateur. */
  excluded?: ReadonlySet<DeckKey>;
  /** Vue « Ce qui manque » d'un deck : ce seul deck est retenu. */
  only?: DeckKey;
}

export interface TakeLine {
  cardId: number;
  /** « Theo Bell (G2) », le nom seul en bibliothèque. */
  label: string;
  quantity: number;
  /** Rangements où prendre, « Non rangé » d'abord ; seul ce qui est pris est cité. */
  from: Array<{ inventory: InventoryKey; count: number }>;
}

export interface OrderLine {
  cardId: number;
  label: string;
  quantity: number;
}

export interface NotPodLine extends OrderLine {
  /** Abréviations des extensions où la carte existe, par date de sortie, tampon exclu. */
  sets: string[];
}

export interface DeckMissing {
  deck: DeckKey;
  cards: Array<{ cardId: number; take: number; order: number }>;
}

export interface MissingResult {
  /** Decks retenus, montés d'abord, puis en préparation, chacun par nom. */
  decks: MissingDeck[];
  toTake: TakeLine[];
  toOrder: { pod: OrderLine[]; notPod: NotPodLine[]; unknown: OrderLine[] };
  perDeck: DeckMissing[];
  exports: { search: string; pod: string };
}

/** L'abréviation de l'extension « Print on Demand » de krcg : la seule façon de la reconnaître (jamais son identifiant). */
export const POD_ABBREVIATION = "POD";

const compareKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const proxiesOf = (lines: readonly MissingDeckLine[] | undefined) =>
  (lines ?? []).reduce((sum, line) => sum + line.proxyQuantity, 0);

/** Decks retenus : non archivés, avec un proxy au moins, ni décochés ni écartés par `only`. */
export function retainedDecks(input: MissingInput, options: MissingOptions = {}): MissingDeck[] {
  return input.decks
    .filter(
      (deck) =>
        deck.archivedAt === null &&
        !options.excluded?.has(deck.key) &&
        (options.only === undefined || deck.key === options.only) &&
        proxiesOf(input.deckCards.get(deck.key)) > 0,
    )
    .sort(
      (a, b) =>
        Number(a.status !== "active") - Number(b.status !== "active") ||
        compareFolded(a.name, b.name) ||
        compareKey(a.key, b.key),
    );
}

/** Besoin par carte : somme des proxies de ses lignes dans les decks retenus. */
function needByCard(input: MissingInput, decks: readonly MissingDeck[]): Map<number, number> {
  const need = new Map<number, number>();
  for (const deck of decks) {
    for (const line of input.deckCards.get(deck.key) ?? []) {
      if (line.proxyQuantity > 0) need.set(line.cardId, (need.get(line.cardId) ?? 0) + line.proxyQuantity);
    }
  }
  return need;
}

const entryKey = (inventory: InventoryKey, line: { cardId: number; languageCode: string; cardSetId: number }) =>
  `${inventory}|${line.cardId}|${line.languageCode}|${line.cardSetId}`;

/** Exemplaires réels que tous les decks vivants réservent, par entrée (rangement × carte × langue × extension). */
function reservedByEntry(input: MissingInput): Map<string, number> {
  const reserved = new Map<string, number>();
  for (const deck of input.decks) {
    const inventory = deck.inventoryKey ?? input.unsortedKey;
    for (const line of input.deckCards.get(deck.key) ?? []) {
      const real = line.quantity - line.proxyQuantity;
      if (real > 0) reserved.set(entryKey(inventory, line), (reserved.get(entryKey(inventory, line)) ?? 0) + real);
    }
  }
  return reserved;
}

/** Libres par carte, par rangement : le plancher à zéro se prend entrée par entrée. */
function freeByCard(input: MissingInput, wanted: ReadonlySet<number>): Map<number, Map<InventoryKey, number>> {
  const reserved = reservedByEntry(input);
  const free = new Map<number, Map<InventoryKey, number>>();
  for (const entry of input.stock) {
    if (!wanted.has(entry.cardId)) continue;
    const count = Math.max(0, entry.quantityOwned - (reserved.get(entryKey(entry.inventoryKey, entry)) ?? 0));
    if (count === 0) continue;
    const byInventory = free.get(entry.cardId) ?? new Map<InventoryKey, number>();
    byInventory.set(entry.inventoryKey, (byInventory.get(entry.inventoryKey) ?? 0) + count);
    free.set(entry.cardId, byInventory);
  }
  return free;
}

/** Rang d'un rangement : « Non rangé », puis genre, puis nom, puis clé. */
function inventoryRank(inventories: readonly MissingInventory[]): (key: InventoryKey) => number {
  const sorted = [...inventories].sort(
    (a, b) =>
      INVENTORY_KIND_ORDER[a.kind] - INVENTORY_KIND_ORDER[b.kind] ||
      compareFolded(a.name, b.name) ||
      compareKey(a.key, b.key),
  );
  const rank = new Map(sorted.map((inventory, index) => [inventory.key, index]));
  return (key) => rank.get(key) ?? Number.MAX_SAFE_INTEGER;
}

/** Prend `quantity` exemplaires dans les rangements, dans l'ordre ; ne cite que ce qui est pris. */
function drawFrom(
  free: ReadonlyMap<InventoryKey, number> | undefined,
  quantity: number,
  rankOf: (key: InventoryKey) => number,
): TakeLine["from"] {
  const from: TakeLine["from"] = [];
  let left = quantity;
  const ordered = [...(free ?? [])].sort(([a], [b]) => rankOf(a) - rankOf(b) || compareKey(a, b));
  for (const [inventory, available] of ordered) {
    if (left <= 0) break;
    const count = Math.min(left, available);
    from.push({ inventory, count });
    left -= count;
  }
  return from;
}

const FALLBACK_LABEL = (cardId: number) => `Carte n° ${cardId}`;

/** Libellé d'une carte ; à défaut de carte dans le miroir, le nom de la ligne de deck. */
function labelOfCard(card: MissingCatalogCard | undefined, fallback: string | undefined, cardId: number): string {
  return card ? cardLabel(card) : (fallback ?? FALLBACK_LABEL(cardId));
}

/** Crypte, puis bibliothèque, puis carte inconnue du miroir. */
const categoryRank = (card: MissingCatalogCard | undefined) => (!card ? 2 : card.category === "crypt" ? 0 : 1);

interface Named {
  cardId: number;
  label: string;
  rank: number;
}

const compareNamed = (a: Named, b: Named) =>
  a.rank - b.rank || compareFolded(a.label, b.label) || a.cardId - b.cardId;

/** POD reconnu par l'abréviation de l'extension ; `null` sans extension POD dans le miroir (statut inconnu). */
function podSetIds(cardSets: readonly MissingCardSet[]): ReadonlySet<number> | null {
  const ids = cardSets.filter((set) => set.abbrev === POD_ABBREVIATION).map((set) => set.id);
  return ids.length === 0 ? null : new Set(ids);
}

/** Extensions où une carte existe, hors POD et tampon : par date de sortie, les sans date à la fin, puis abréviation. */
function otherSets(card: MissingCatalogCard, cardSets: readonly MissingCardSet[]): string[] {
  const owned = new Set(card.cardSetIds);
  return cardSets
    .filter((set) => owned.has(set.id) && set.abbrev !== POD_ABBREVIATION && !set.isPlaceholder)
    .sort((a, b) => {
      if (a.releaseDate !== b.releaseDate) {
        if (a.releaseDate === null) return 1;
        if (b.releaseDate === null) return -1;
        return compareKey(a.releaseDate, b.releaseDate);
      }
      return compareKey(a.abbrev, b.abbrev);
    })
    .map((set) => set.abbrev);
}

function splitOrder(
  input: MissingInput,
  rows: ReadonlyArray<Named & { quantity: number }>,
  card: (cardId: number) => MissingCatalogCard | undefined,
): MissingResult["toOrder"] {
  const pods = podSetIds(input.cardSets);
  const result: MissingResult["toOrder"] = { pod: [], notPod: [], unknown: [] };
  for (const row of [...rows].sort(compareNamed)) {
    const line: OrderLine = { cardId: row.cardId, label: row.label, quantity: row.quantity };
    const known = card(row.cardId);
    if (!known || pods === null) result.unknown.push(line);
    else if (known.cardSetIds.some((id) => pods.has(id))) result.pod.push(line);
    else result.notPod.push({ ...line, sets: otherSets(known, input.cardSets) });
  }
  return result;
}

const exportLines = (lines: readonly OrderLine[]) => lines.map((line) => `${line.quantity}x ${line.label}`);

/** Le couvert d'une carte va aux decks dans l'ordre retenu : `take` puis `order`. */
function splitPerDeck(
  input: MissingInput,
  decks: readonly MissingDeck[],
  covered: ReadonlyMap<number, number>,
  named: (cardId: number, fallback: string | undefined) => Named,
): DeckMissing[] {
  const left = new Map(covered);
  return decks.map((deck) => {
    const proxies = new Map<number, { proxies: number; name: string | undefined }>();
    for (const line of input.deckCards.get(deck.key) ?? []) {
      if (line.proxyQuantity <= 0) continue;
      const known = proxies.get(line.cardId);
      proxies.set(line.cardId, { proxies: (known?.proxies ?? 0) + line.proxyQuantity, name: known?.name ?? line.cardName ?? undefined });
    }
    const cards = [...proxies]
      .map(([cardId, entry]) => ({ cardId, entry, named: named(cardId, entry.name) }))
      .sort((a, b) => compareNamed(a.named, b.named))
      .map(({ cardId, entry }) => {
        const take = Math.min(entry.proxies, left.get(cardId) ?? 0);
        left.set(cardId, (left.get(cardId) ?? 0) - take);
        return { cardId, take, order: entry.proxies - take };
      });
    return { deck: deck.key, cards };
  });
}

/** Calcule les manques des decks retenus (voir le commentaire du module). */
export function computeMissing(input: MissingInput, options: MissingOptions = {}): MissingResult {
  const decks = retainedDecks(input, options);
  const need = needByCard(input, decks);
  const free = freeByCard(input, new Set(need.keys()));
  const rankOf = inventoryRank(input.inventories);
  const fallbackNames = new Map<number, string>();
  for (const deck of decks) {
    for (const line of input.deckCards.get(deck.key) ?? []) {
      if (line.cardName && !fallbackNames.has(line.cardId)) fallbackNames.set(line.cardId, line.cardName);
    }
  }
  const named = (cardId: number, fallback?: string): Named => {
    const card = input.cards.get(cardId);
    return { cardId, label: labelOfCard(card, fallback ?? fallbackNames.get(cardId), cardId), rank: categoryRank(card) };
  };

  const covered = new Map<number, number>();
  const rows: Array<Named & { quantity: number; ordered: number }> = [];
  for (const [cardId, wanted] of need) {
    const available = [...(free.get(cardId)?.values() ?? [])].reduce((sum, count) => sum + count, 0);
    const take = Math.min(wanted, available);
    covered.set(cardId, take);
    rows.push({ ...named(cardId), quantity: take, ordered: wanted - take });
  }

  const toTake = rows
    .filter((row) => row.quantity > 0)
    .sort(compareNamed)
    .map((row) => ({
      cardId: row.cardId,
      label: row.label,
      quantity: row.quantity,
      from: drawFrom(free.get(row.cardId), row.quantity, rankOf),
    }));
  const toOrder = splitOrder(
    input,
    rows.filter((row) => row.ordered > 0).map((row) => ({ ...row, quantity: row.ordered })),
    (cardId) => input.cards.get(cardId),
  );
  return {
    decks,
    toTake,
    toOrder,
    perDeck: splitPerDeck(input, decks, covered, named),
    exports: {
      search: exportLines([...toOrder.pod, ...toOrder.notPod, ...toOrder.unknown]).join("\n"),
      pod: exportLines(toOrder.pod).join("\n"),
    },
  };
}

/** Ce qu'il reste à commander dans la vue : quelque chose à commander, à prendre, ou rien. */
export const hasMissing = (result: MissingResult) =>
  result.toTake.length > 0 ||
  result.toOrder.pod.length + result.toOrder.notPod.length + result.toOrder.unknown.length > 0;
