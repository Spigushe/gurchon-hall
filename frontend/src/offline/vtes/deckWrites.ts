import type { EnqueueItem } from "../core/outbox";
import {
  deckCardDelete,
  deckCardUpsert,
  deckCreate,
  deckUpdate,
  stockTransfer,
  type DeckCardInput,
  type DeckCardKey,
  type DeckInput,
  type DeckPatch,
  type OperationClock,
  type StockTransferLine,
} from "./operations";
import type { DeckKey, DeckSelector, ResourceTarget, VtesOperation } from "./types";

type DeckTarget = DeckSelector | DeckKey;

/**
 * Ordonnancement des écritures d'un deck qui puise dans la collection (lot
 * Import VDB, A2). Fonction pure : elle ne lit rien, ne range rien, et rend les
 * éléments à passer en une fois à `Outbox.enqueueAll`.
 *
 * Ordre fixe, et c'est lui qui rend la prise sûre (le serveur applique le lot
 * dans l'ordre et un refus n'arrête pas la suite) :
 *
 * 1. `deck.create` (import) ou `deck.update` (patch non vide, par exemple
 *    l'autorisation de proxy rendue) ;
 * 2. les `deck_card.delete` ;
 * 3. les lignes écrites (`saved`) puis les lignes d'origine supprimées (`dropped`) ;
 *    ce sont des lignes **calculées par l'appelant** : une ligne qui tient déjà
 *    des exemplaires réels s'écrit en ajoutant seulement la part en proxy
 *    (q+n, proxies p+n), jamais toute en proxy, ce qui rendrait ses réels au
 *    stock ; la baisse d'une ligne d'origine retire des proxies (q-n, p-n), pas
 *    par `lowerLine` ; une ligne remplacée en entier se retire par `dropped`
 *    (un upsert à 0 fait refuser tout le lot en 422) ;
 * 4. les `stock.transfer` vers « Non rangé » ;
 * 5. les prises : un second `deck_card.upsert` sur la même clé qu'à l'étape 3,
 *    `proxyQuantity` baissé ;
 * 6. un `deck.update` qui retire `proxyAllowed`, s'il est demandé ; depuis le
 *    Lot 17 (P12), le runtime le demande de lui-même (`needsProxyDrop`) dès que la
 *    transaction laisse le deck sans aucun proxy et qu'il l'autorise encore ;
 *
 * Depuis le Lot 17 (P11), aucune étape ne pose de statut : le serveur le calcule à
 * la lecture (complet si légal et sans proxy, sinon en préparation).
 *
 * Un refus à l'étape 4 ou 5 laisse donc la ligne en proxy, jamais un deck amputé.
 */
export interface DeckWriteParts {
  /** Import : le deck à créer sous sa référence client. Exclut `patch`. */
  create?: { clientRef: string; deck: DeckInput };
  /** Mise à jour : patch du deck rangé en tête (ignoré s'il est vide). */
  patch?: DeckPatch;
  removed?: readonly DeckCardKey[];
  /** Lignes d'origine retirées en entier, à l'étape 3 (après `saved`), pas à l'étape 2. */
  dropped?: readonly DeckCardKey[];
  saved?: readonly DeckCardInput[];
  transfers?: readonly StockTransferLine[];
  takes?: readonly DeckCardInput[];
  dropProxyAllowed?: boolean;
}

const hasFields = (patch: DeckPatch | undefined): patch is DeckPatch =>
  patch !== undefined && Object.values(patch).some((value) => value !== undefined);

const item = (operation: VtesOperation): EnqueueItem<VtesOperation> => ({ operation });

/** La transaction écrit un proxy : l'autorisation part avec elle, même si le miroir la dit donnée (autre appareil en avance). */
const writesProxy = (parts: DeckWriteParts) =>
  (parts.saved ?? []).some((line) => (line.proxyQuantity ?? 0) > 0);

function headItems(
  clock: OperationClock,
  target: DeckTarget,
  parts: DeckWriteParts,
): EnqueueItem<VtesOperation>[] {
  const allow = writesProxy(parts);
  if (parts.create) {
    const { clientRef, deck } = parts.create;
    const data = allow ? { ...deck, proxyAllowed: true } : deck;
    return [{ operation: deckCreate(clock, clientRef, data), createsRef: clientRef }];
  }
  const patch = allow ? { ...parts.patch, proxyAllowed: true } : parts.patch;
  return hasFields(patch) ? [item(deckUpdate(clock, target, patch))] : [];
}

/** Ce que le retrait automatique lit d'une ligne : sa clé et ses proxies. */
export interface ProxyLine extends DeckCardKey {
  proxyQuantity: number;
}

const lineKey = (line: DeckCardKey) => `${line.cardId}|${line.languageCode}|${line.cardSetId}`;

/**
 * Lot 17 (P12) : le deck n'a plus aucun proxy une fois la transaction appliquée, les
 * lignes de `current` (la projection d'avant, file comprise) passées à travers les
 * étapes 2, 3 et 5 dans l'ordre. Les langues de `parts` sont celles du miroir
 * (déjà résolues).
 */
export function leavesNoProxy(
  current: readonly ProxyLine[],
  parts: Pick<DeckWriteParts, "removed" | "saved" | "dropped" | "takes">,
): boolean {
  const lines = new Map(current.map((line) => [lineKey(line), line.proxyQuantity]));
  for (const line of parts.removed ?? []) lines.delete(lineKey(line));
  for (const line of parts.saved ?? []) lines.set(lineKey(line), line.proxyQuantity ?? 0);
  for (const line of parts.dropped ?? []) lines.delete(lineKey(line));
  for (const line of parts.takes ?? []) lines.set(lineKey(line), line.proxyQuantity ?? 0);
  return [...lines.values()].every((proxies) => proxies <= 0);
}

/** Une ligne au moins porte un proxy (projection d'avant, file comprise). */
export const playsProxy = (current: readonly ProxyLine[]) => current.some((line) => line.proxyQuantity > 0);

/**
 * Lot 17 (P12) : faut-il ranger en dernier le retrait de l'autorisation de proxy
 * (étape 6) ? Oui quand la transaction fait disparaître le dernier proxy d'un deck
 * qui en jouait (ou écrit des proxies puis les reprend tous, import et mise à jour
 * en deux temps) et que le deck l'autorise encore à ce moment-là : par le miroir (`allowed`), par un patch
 * ou une création qui la pose, ou par l'écriture d'un proxy (l'autorisation part
 * alors en tête). Jamais si le patch la retire déjà, ni si le deck ne l'autorise pas.
 * Le `dropProxyAllowed` demandé par l'appelant (prise au stock, import) reste servi.
 */
export function needsProxyDrop(
  current: readonly ProxyLine[],
  allowed: boolean,
  parts: DeckWriteParts,
): boolean {
  if (parts.dropProxyAllowed) return true;
  if (!leavesNoProxy(current, parts)) return false;
  // Seulement au dernier proxy : un deck qui n'en a jamais joué garde son autorisation.
  if (!playsProxy(current) && !writesProxy(parts)) return false;
  const afterHead = parts.create ? (parts.create.deck.proxyAllowed ?? false) : (parts.patch?.proxyAllowed ?? allowed);
  return afterHead || writesProxy(parts);
}

/** L'étape 6 pour une écriture hors `orderDeckWrites` (ligne seule, retrait de ligne). */
export const proxyDropItem = (clock: OperationClock, target: DeckTarget): EnqueueItem<VtesOperation> =>
  item(deckUpdate(clock, target, { proxyAllowed: false }));

const tailItems = (
  clock: OperationClock,
  target: DeckTarget,
  parts: DeckWriteParts,
): EnqueueItem<VtesOperation>[] => [
  ...(parts.dropProxyAllowed ? [proxyDropItem(clock, target)] : []),
];

/** Une ligne de deck telle que le miroir la connaît, avant l'écriture. */
export interface DeckLineState {
  quantity: number;
  proxyQuantity: number;
}

/**
 * Une écriture de ligne qui ajoute des exemplaires réels pris à la collection
 * (P11 du lot Import VDB, 2026-12-10) : le formulaire d'ajout, le `+` du
 * tableau, les steppers et les boutons du détail. Les exemplaires pris entrent
 * d'abord en proxy (`saved`), puis la prise (`takes`) baisse `proxyQuantity` :
 * une prise refusée au rejeu laisse la ligne en proxy, comme à l'import.
 *
 * Rend `null` quand l'écriture ne prend rien au stock (retrait, proxy ajouté,
 * exemplaires acquis par `acquiredQuantity`, qui ne peuvent pas manquer) : elle
 * part alors seule, comme avant. Les exemplaires acquis restent sur la première
 * écriture, qui les ajoute ; la prise n'en porte pas.
 *
 * Seulement dans un deck qui autorise les proxies : ailleurs, l'écriture part
 * seule, comme avant (un ajout refusé au rejeu y retire la ligne, limite connue
 * du lot). L'autorisation n'est pas rendue en tête, à la différence de
 * `orderDeckWrites` : si un autre appareil l'a retirée, la ligne en proxy est
 * refusée et la prise s'applique seule quand le stock le permet, ce qui revient
 * à l'écriture d'avant P11, sans rouvrir les proxies d'un deck qui les a fermés.
 *
 * Rend les écritures dans l'ordre de la file : la ligne en proxy (omise si elle
 * ne change rien à la ligne d'avant, quand des proxies deviennent réels sans
 * changer le compte), puis la prise.
 */
export function stockTakeWrites(
  before: DeckLineState | undefined,
  line: DeckCardInput,
  proxyAllowed: boolean,
): DeckCardInput[] | null {
  const proxies = line.proxyQuantity ?? 0;
  const realBefore = before ? before.quantity - before.proxyQuantity : 0;
  const taken = line.quantity - proxies - realBefore - (line.acquiredQuantity ?? 0);
  if (!proxyAllowed || taken <= 0) return null;
  const first = { ...line, proxyQuantity: proxies + taken };
  const unchanged = before?.quantity === first.quantity && before.proxyQuantity === first.proxyQuantity;
  const take = { ...line, proxyQuantity: proxies, acquiredQuantity: undefined };
  return unchanged ? [take] : [first, take];
}

/**
 * @param target le deck visé par les opérations qui ne sont pas sa création (pour
 *   un import, `{ clientRef }` de `parts.create`).
 * @param unsorted « Non rangé », destination des transferts, par la clé lue dans
 *   le miroir des rangements (`Projection.unsortedKey`).
 */
export function orderDeckWrites(
  clock: OperationClock,
  target: DeckTarget,
  parts: DeckWriteParts,
  unsorted: ResourceTarget,
): EnqueueItem<VtesOperation>[] {
  const deck = target;
  return [
    ...headItems(clock, deck, parts),
    ...(parts.removed ?? []).map((line) =>
      item(deckCardDelete(clock, deck, line.cardId, line.languageCode, line.cardSetId)),
    ),
    ...(parts.saved ?? []).map((line) => item(deckCardUpsert(clock, deck, line))),
    ...(parts.dropped ?? []).map((line) =>
      item(deckCardDelete(clock, deck, line.cardId, line.languageCode, line.cardSetId)),
    ),
    ...(parts.transfers ?? []).map((line) =>
      item(stockTransfer(clock, { ...line, destination: unsorted })),
    ),
    ...(parts.takes ?? []).map((line) => item(deckCardUpsert(clock, deck, line))),
    ...tailItems(clock, deck, parts),
  ];
}
