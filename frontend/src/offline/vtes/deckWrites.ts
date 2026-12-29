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
 * 1. `deck.create` (import, avec `proxyAllowed: true` s'il écrit un proxy) ou
 *    `deck.update` (patch non vide, sans autorisation ajoutée) ;
 * 2. les `deck_card.delete` ;
 * 3. d'abord, si la transaction écrit un proxy, un `deck.update { proxyAllowed: true }`
 *    (sauf à l'import) : juste avant la première ligne en proxy, pas en tête, car le
 *    serveur retire l'autorisation à la fin d'un lot `/sync` et les lots ignorent les
 *    transactions ; puis les lignes écrites (`saved`) puis les lignes d'origine supprimées (`dropped`) ;
 *    ce sont des lignes **calculées par l'appelant** : une ligne qui tient déjà
 *    des exemplaires réels s'écrit en ajoutant seulement la part en proxy
 *    (q+n, proxies p+n), jamais toute en proxy, ce qui rendrait ses réels au
 *    stock ; la baisse d'une ligne d'origine retire des proxies (q-n, p-n), pas
 *    par `lowerLine` ; une ligne remplacée en entier se retire par `dropped`
 *    (un upsert à 0 fait refuser tout le lot en 422) ;
 * 4. les `stock.transfer` vers « Non rangé » ;
 * 5. les prises : un second `deck_card.upsert` sur la même clé qu'à l'étape 3,
 *    `proxyQuantity` baissé ;
 *
 * Depuis le Lot 17 (P11), aucune étape ne pose de statut : le serveur le calcule à
 * la lecture (complet si légal et sans proxy, sinon en préparation). Depuis la
 * révision de P12 (2026-12-12), aucune étape ne retire non plus l'autorisation de
 * proxy : le serveur la retire quand une écriture de cartes fait passer le deck
 * d'« En préparation » à « Complet ». Seule l'étape 3 la pose, quand la transaction
 * écrit un proxy.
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
  if (parts.create) {
    // Un deck neuf n'a pas de retrait à craindre : l'autorisation part avec lui.
    const { clientRef, deck } = parts.create;
    const data = writesProxy(parts) ? { ...deck, proxyAllowed: true } : deck;
    return [{ operation: deckCreate(clock, clientRef, data), createsRef: clientRef }];
  }
  // L'autorisation demandée par le patch part à l'étape 3 si la transaction écrit un proxy.
  const patch =
    writesProxy(parts) && parts.patch?.proxyAllowed === true ? { ...parts.patch, proxyAllowed: undefined } : parts.patch;
  return hasFields(patch) ? [item(deckUpdate(clock, target, patch))] : [];
}

/**
 * Étape 3, en tête : l'autorisation de proxy juste avant la première ligne en proxy.
 * Le serveur peut retirer l'autorisation à la fin d'un lot `/sync`, et les lots sont
 * coupés sans égard aux transactions : posée en tête de transaction, elle pourrait
 * tomber avant les proxies. Pour une création, elle est déjà dans `deck.create`.
 */
const allowItems = (
  clock: OperationClock,
  target: DeckTarget,
  parts: DeckWriteParts,
): EnqueueItem<VtesOperation>[] =>
  !parts.create && writesProxy(parts) ? [item(deckUpdate(clock, target, { proxyAllowed: true }))] : [];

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

/** La ligne écrite est celle d'avant, sans acquisition : rien à écrire. */
const sameLine = (before: DeckLineState | undefined, line: DeckCardInput) =>
  before?.quantity === line.quantity &&
  before.proxyQuantity === (line.proxyQuantity ?? 0) &&
  !line.acquiredQuantity;

/**
 * Les écritures d'une ligne par `saveDeckCard` (P11) : la ligne en proxy puis la
 * prise, l'autorisation devant quand la ligne ajoute des proxies. Avec
 * `borrowing` (D24), le deck se traite comme autorisant les proxies (C42), et une
 * ligne inchangée (un proxy remplacé par une carte empruntée) n'écrit rien.
 */
export function deckCardWrites(
  clock: OperationClock,
  deck: DeckTarget,
  before: DeckLineState | undefined,
  line: DeckCardInput,
  { proxyAllowed, borrowing }: { proxyAllowed: boolean; borrowing: boolean },
): EnqueueItem<VtesOperation>[] {
  if (borrowing && sameLine(before, line)) return [];
  const steps = stockTakeWrites(before, line, proxyAllowed || borrowing) ?? [line];
  const items = steps.map((step) => item(deckCardUpsert(clock, deck, step)));
  // L'écriture ajoute des proxies : l'autorisation passe juste avant la ligne, même si
  // le miroir la dit donnée (le serveur peut la retirer à la fin d'un lot `/sync`).
  return (steps[0].proxyQuantity ?? 0) > (before?.proxyQuantity ?? 0)
    ? [item(deckUpdate(clock, deck, { proxyAllowed: true })), ...items]
    : items;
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
    ...allowItems(clock, deck, parts),
    ...(parts.saved ?? []).map((line) => item(deckCardUpsert(clock, deck, line))),
    ...(parts.dropped ?? []).map((line) =>
      item(deckCardDelete(clock, deck, line.cardId, line.languageCode, line.cardSetId)),
    ),
    ...(parts.transfers ?? []).map((line) =>
      item(stockTransfer(clock, { ...line, destination: unsorted })),
    ),
    ...(parts.takes ?? []).map((line) => item(deckCardUpsert(clock, deck, line))),
  ];
}
