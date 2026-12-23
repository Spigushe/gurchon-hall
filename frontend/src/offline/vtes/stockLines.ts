import { compareFolded } from "../core/foldText";
import { INVENTORY_KIND_ORDER } from "./inventories";
import type { LocalDeck, LocalDeckCard, LocalInventory, LocalLoan, LocalStockEntry, Projection } from "./overlay";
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
 * d'autres (`ComputedZoneSource`) : le prêt du Lot 14b est la seconde, avec une
 * variante de `ComputedZoneId` (`loans`, « Mes prêts »), sans toucher à la
 * répartition ni aux consommateurs qui ne regardent que `kind`. Une source dit,
 * par ligne, combien d'exemplaires sa zone prélève dans quel rangement.
 *
 * **« Mes prêts » (Lot 14b, C5, C6, C8).** Une zone unique par ligne, qui réunit
 * les exemplaires non rendus de toutes les lignes de prêt en cours :
 *
 * - un prêt **sortant tiré d'un rangement** prélève dans ce rangement : le libre
 *   baisse d'autant (D2), la carte reste possédée mais n'est plus libre ;
 * - un prêt **sortant tiré d'un deck** prélève dans le rangement du deck, et la
 *   zone du deck baisse d'autant : le deck les garde comptés (D12), c'est la
 *   ligne du deck qui les marque « prêtés » (`LocalDeckCard.lentQuantity`) ;
 * - un **emprunt** ne prélève dans aucun rangement (la carte n'est pas
 *   possédée) : il s'ajoute à la zone, sans rien retirer au libre ni aux decks
 *   (D5, D13), y compris quand il sert un deck (D19) : la zone du deck ne compte
 *   que ses réels possédés. Une carte seulement empruntée a une ligne de zéro
 *   possédé.
 *
 * La somme des nombres des zones vaut donc le total possédé plus les emprunts
 * (`LocalStockLine.borrowed`).
 *
 * Une zone qui prélèverait plus que ce que le rangement contient (une saisie en
 * file que le serveur refusera) est ramenée à ce qui reste : l'invariant tient
 * toujours, et le refus fera disparaître l'excédent au rafraîchissement suivant.
 */

/** Une zone calculée : le deck, ou « Mes prêts » (Lot 14b). */
export type ComputedZoneId = { kind: "deck"; deckKey: DeckKey } | { kind: "loans" };

/** La carte d'une ligne que seuls des emprunts font exister (aucune entrée de collection). */
export interface ClaimCard {
  cardId: number;
  languageCode: string;
  cardSetId: number;
  cardName: string | null;
  category: CardCategory | null;
}

/**
 * Ce qu'une zone calculée prélève, pour une ligne, dans un rangement. `from`
 * nul : la zone ne prélève nulle part (exemplaires empruntés, qui ne sont pas
 * possédés) ; `card` dit alors quelle carte la ligne montre si aucune entrée de
 * collection ne l'a déjà ouverte.
 */
export interface ZoneClaim {
  zone: ComputedZoneId;
  from: InventoryKey | null;
  count: number;
  /** Une opération en file touche ce prélèvement : la ligne est marquée en attente. */
  pending?: boolean;
  card?: ClaimCard;
}

/**
 * Ce que la projection par ligne lit : les mêmes tables que la surcouche, rien
 * de plus. `loans` est facultatif : un instantané d'avant le Lot 14b n'en a pas.
 */
export type StockLinesInput = Pick<Projection, "stock" | "inventories" | "decks" | "deckCards" | "unsortedKey"> & {
  loans?: readonly LocalLoan[];
};

/** Prélèvements d'une famille de zones calculées, par ligne (`pairKey`), dans l'ordre d'affichage. */
export type ComputedZoneSource = (
  input: Pick<StockLinesInput, "decks" | "deckCards" | "unsortedKey" | "loans">,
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

/** Zone d'un deck : son alloué réel, moins ses exemplaires prêtés, avec le rangement où il prélève. */
export interface DeckZone {
  kind: "deck";
  deckKey: DeckKey;
  takesFrom: InventoryKey;
  count: number;
}

/**
 * « Mes prêts » (Lot 14b) : les exemplaires non rendus de toutes les lignes de
 * prêt en cours, prêtés (`lent`, ils quittent le libre d'un rangement ou la zone
 * d'un deck) et empruntés (`borrowed`, qu'on ne possède pas). `count` est leur
 * somme.
 */
export interface LoansZone {
  kind: "loans";
  takesFrom: null;
  count: number;
  lent: number;
  borrowed: number;
}

export type ComputedZone = DeckZone | LoansZone;

export type LocalStockZone = InventoryZone | ComputedZone;

export interface LocalStockLine {
  /** `carte|langue|extension` : l'identité d'une ligne de la Collection. */
  key: string;
  cardId: number;
  languageCode: string;
  cardSetId: number;
  cardName: string | null;
  category: CardCategory | null;
  /** Total possédé, tous rangements confondus. Égal à la somme des `count` des zones, moins `borrowed`. */
  owned: number;
  /** Exemplaires empruntés et pas encore rendus (Lot 14b) : dans « Mes prêts », hors du possédé. */
  borrowed: number;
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
 * prélève, dans le rangement du deck, `quantity - proxy_quantity`, moins les
 * exemplaires qu'elle a prêtés (Lot 14b, D12) : ceux-là sont comptés dans
 * « Mes prêts », et la somme reste celle des réels de la ligne. Les cartes
 * empruntées qui servent la ligne (D19, C20) comptent parmi ses réels sans être
 * possédées : elles restent dans « Mes prêts » et ne prélèvent rien dans le
 * rangement du deck, comme `stock.allocated_real` du serveur.
 */
export const deckZoneSource: ComputedZoneSource = ({ decks, deckCards, unsortedKey }) => {
  const claims = new Map<string, ZoneClaim[]>();
  for (const deck of decksByName(decks)) {
    for (const line of deckCards.get(deck.key) ?? []) {
      const count = realQuantity(line) - (line.lentQuantity ?? 0) - (line.borrowedQuantity ?? 0);
      if (count <= 0) continue;
      const key = pairKey(line.cardId, line.languageCode, line.cardSetId);
      const list = claims.get(key) ?? [];
      list.push({ zone: { kind: "deck", deckKey: deck.key }, from: deck.inventoryKey ?? unsortedKey, count });
      claims.set(key, list);
    }
  }
  return claims;
};

/**
 * Source des prêts (Lot 14b) : « Mes prêts ». Chaque ligne de prêt en cours
 * prélève ses exemplaires non rendus dans le rangement d'où elle part (celui du
 * deck pour une ligne tirée d'un deck) ; un emprunt ne prélève nulle part.
 */
export const loanZoneSource: ComputedZoneSource = ({ loans, decks, unsortedKey }) => {
  const claims = new Map<string, ZoneClaim[]>();
  for (const loan of loans ?? []) {
    for (const line of loan.lines) {
      if (line.outstanding <= 0) continue;
      const key = pairKey(line.cardId, line.languageCode, line.cardSetId);
      const deck = line.deckKey === null ? undefined : decks.find((item) => item.key === line.deckKey);
      const from =
        loan.direction === "in" ? null : (line.inventoryKey ?? deck?.inventoryKey ?? unsortedKey);
      const list = claims.get(key) ?? [];
      list.push({
        zone: { kind: "loans" },
        from,
        count: line.outstanding,
        pending: loan.pending,
        ...(from === null
          ? {
              card: {
                cardId: line.cardId,
                languageCode: line.languageCode,
                cardSetId: line.cardSetId,
                cardName: line.cardName,
                category: line.category,
              },
            }
          : {}),
      });
      claims.set(key, list);
    }
  }
  return claims;
};

/** Les sources de zones calculées de l'application : les decks, puis les prêts (Lot 14b). */
export const COMPUTED_ZONE_SOURCES: readonly ComputedZoneSource[] = [deckZoneSource, loanZoneSource];

/** Rangement d'où un deck puise ; « Non rangé » pour un deck inconnu ou sans rangement. */
const inventoryOfDeck = (input: Pick<StockLinesInput, "decks" | "unsortedKey">, deckKey?: DeckKey): InventoryKey =>
  (deckKey && input.decks.find((deck) => deck.key === deckKey)?.inventoryKey) || input.unsortedKey;

/**
 * Exemplaires non rendus prêtés depuis un rangement (Lot 14b, C5) : ce que le
 * serveur ajoute au prélèvement des decks (`stock.allocated_real`). Les lignes
 * prêtées depuis un deck n'y entrent pas : le deck les compte déjà. `excludeLoanKey`
 * écarte un prêt, pour contrôler sa propre modification.
 */
export function lentFromInventory(
  loans: readonly LocalLoan[] | undefined,
  inventory: InventoryKey,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeLoanKey?: string,
): number {
  let lent = 0;
  for (const loan of loans ?? []) {
    if (loan.key === excludeLoanKey) continue;
    for (const line of loan.lines) {
      if (
        line.inventoryKey === inventory &&
        line.cardId === selector.cardId &&
        line.languageCode === selector.languageCode &&
        line.cardSetId === selector.cardSetId
      ) {
        lent += line.outstanding;
      }
    }
  }
  return lent;
}

/**
 * Exemplaires non rendus prêtés depuis la ligne d'un deck (Lot 14b, C6, D12) : le
 * deck les garde comptés. Seuls les prêts sortants en font partie : une ligne
 * d'emprunt qui sert le deck se compte à part (`borrowedInDeck`).
 */
export function lentFromDeck(
  loans: readonly LocalLoan[] | undefined,
  deckKey: DeckKey,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeLoanKey?: string,
): number {
  return outstandingOnDeck(loans, "out", deckKey, selector, excludeLoanKey);
}

/** Exemplaires non rendus empruntés qui servent la ligne d'un deck (Lot 14b, D19, C20). */
export function borrowedInDeck(
  loans: readonly LocalLoan[] | undefined,
  deckKey: DeckKey,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeLoanKey?: string,
): number {
  return outstandingOnDeck(loans, "in", deckKey, selector, excludeLoanKey);
}

function outstandingOnDeck(
  loans: readonly LocalLoan[] | undefined,
  direction: LocalLoan["direction"],
  deckKey: DeckKey,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeLoanKey?: string,
): number {
  let lent = 0;
  for (const loan of loans ?? []) {
    if (loan.key === excludeLoanKey || loan.direction !== direction) continue;
    for (const line of loan.lines) {
      if (
        line.deckKey === deckKey &&
        line.cardId === selector.cardId &&
        line.languageCode === selector.languageCode &&
        line.cardSetId === selector.cardSetId
      ) {
        lent += line.outstanding;
      }
    }
  }
  return lent;
}

/**
 * Exemplaires réels encore disponibles pour une entrée (carte × langue ×
 * extension) **dans un rangement**, compte tenu de ce qui est déjà alloué par
 * les decks vivants qui y puisent (Lot 5, picker fusionné du deck, puis A4) :
 * même comptabilité que le serveur (CLAUDE.md §6, `quantity_owned` moins la
 * somme des `quantity - proxy_quantity` déjà allouée, plus les exemplaires non
 * rendus prêtés depuis ce rangement), lue sur la même projection que l'UI affiche.
 *
 * Le rangement est, dans l'ordre : `inventory` s'il est donné, celui du deck
 * `excludeDeckKey`, « Non rangé ». `excludeDeckKey` retire l'allocation du deck en
 * cours d'édition, pour ne pas compter deux fois la ligne qu'on s'apprête à
 * réécrire. Lecture dérivée pure, indicative : la borne qui compte est celle
 * que `saveDeckCard` fait respecter (`AcquisitionBoundError`).
 */
export function availableStock(
  projection: Pick<StockLinesInput, "stock" | "decks" | "deckCards" | "unsortedKey" | "loans">,
  selector: { cardId: number; languageCode: string; cardSetId: number },
  excludeDeckKey?: DeckKey,
  inventory?: InventoryKey,
  excludeLoanKey?: string,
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
      // Une carte empruntée est dans les réels de la ligne sans prélever dans le rangement (C20).
      if (same(line)) allocated += realQuantity(line) - (line.borrowedQuantity ?? 0);
    }
  }
  // Lot 14b (C5, D13) : une carte prêtée depuis ce rangement n'est plus libre ; une carte empruntée n'est jamais là.
  allocated += lentFromInventory(projection.loans, where, selector, excludeLoanKey);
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
  const decks: DeckZone[] = [];
  let lent = 0;
  let borrowed = 0;
  for (const claim of claims) {
    if (claim.from === null) {
      // Un emprunt : aucun rangement ne le prête, il s'ajoute à « Mes prêts ».
      borrowed += claim.count;
      continue;
    }
    const left = free.get(claim.from);
    if (left === undefined) continue;
    const taken = Math.min(claim.count, left);
    free.set(claim.from, left - taken);
    if (taken === 0) continue;
    if (claim.zone.kind === "deck") {
      decks.push({ kind: "deck", deckKey: claim.zone.deckKey, takesFrom: claim.from, count: taken });
    } else {
      lent += taken;
    }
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
  const loans: LoansZone[] =
    lent + borrowed > 0 ? [{ kind: "loans", takesFrom: null, count: lent + borrowed, lent, borrowed }] : [];
  return [...inventories, ...decks, ...loans];
}

/** Ce qui identifie une ligne : une entrée de collection, ou à défaut la carte d'un emprunt. */
type LineIdentity = Pick<LocalStockEntry, "cardId" | "languageCode" | "cardSetId" | "cardName" | "category">;

/** Ligne de la Collection : la carte × langue × extension et ses zones. */
function lineOf(
  key: string,
  identity: LineIdentity,
  entries: readonly LocalStockEntry[],
  claims: readonly ZoneClaim[],
  rankOf: (key: InventoryKey) => number,
): LocalStockLine {
  return {
    key,
    cardId: identity.cardId,
    languageCode: identity.languageCode,
    cardSetId: identity.cardSetId,
    cardName: identity.cardName,
    category: identity.category,
    owned: entries.reduce((total, entry) => total + entry.quantityOwned, 0),
    borrowed: claims.reduce((total, claim) => total + (claim.from === null ? claim.count : 0), 0),
    zones: zonesOf(entries, claims, rankOf),
    pending: entries.some((entry) => entry.pending) || claims.some((claim) => claim.pending === true),
  };
}

/**
 * Les lignes de la Collection, triées par nom de carte (casse et accents
 * ignorés), langue, carte, extension : l'ordre de `GET /stock`. Une carte
 * seulement empruntée a sa ligne, de zéro possédé (Lot 14b).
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
  const identities = new Map<string, LineIdentity>();
  for (const [key, entries] of entriesByLine) identities.set(key, entries[0]);
  for (const [key, list] of claims) {
    const card = list.find((claim) => claim.from === null && claim.card)?.card;
    if (card && !identities.has(key)) identities.set(key, card);
  }
  const rankOf = inventoryOrder(input.inventories);
  return [...identities]
    .map(([key, identity]) => lineOf(key, identity, entriesByLine.get(key) ?? [], claims.get(key) ?? [], rankOf))
    .sort(
      (a, b) =>
        compareFolded(a.cardName ?? "", b.cardName ?? "") ||
        (a.languageCode < b.languageCode ? -1 : a.languageCode > b.languageCode ? 1 : 0) ||
        a.cardId - b.cardId ||
        a.cardSetId - b.cardSetId,
    );
}
