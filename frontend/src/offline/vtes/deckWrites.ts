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
 * 6. un `deck.update` qui retire `proxyAllowed`, s'il est demandé.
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

const tailItems = (
  clock: OperationClock,
  target: DeckTarget,
  parts: DeckWriteParts,
): EnqueueItem<VtesOperation>[] =>
  parts.dropProxyAllowed ? [item(deckUpdate(clock, target, { proxyAllowed: false }))] : [];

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
