import type { DeckCardInput, DeckCardKey, StockTransferLine } from "../../../offline/vtes";
import {
  borrowedChoiceKey,
  borrowedSourcesOf,
  choiceKey,
  impressionKey,
  indexSources,
  needCount,
  sourcesOf,
} from "./stockServeSources";
import type {
  BorrowedStockSource,
  ImpressionCount,
  ServedCard,
  StockImpression,
  StockNeed,
  StockServeInput,
  StockServePlan,
  StockServeSummary,
  StockSource,
  NeedLine,
} from "./stockServeTypes";

/**
 * Plan pur du service des cartes par la collection (lot Import VDB, A3). Il
 * rend les champs de `DeckStockServe` (lignes écrites en proxy d'abord,
 * transferts, prises, lignes retirées) et le résumé
 * à montrer avant d'écrire. Aucune règle de statut ni de légalité ici.
 *
 * Les garanties de l'ordre « le proxy d'abord, la prise ensuite »
 * (`docs/lots/14c-import-vdb/plan.md`, amendement de A1), toutes tenues ici :
 *
 * - une ligne neuve s'écrit toute en proxy, la prise ensuite sur la même clé ;
 * - une ligne qui tient déjà des réels ne reçoit que la part qui entre, en
 *   proxy (`q+n`, `p+n`) ;
 * - la ligne d'origine qui perd des proxies parce qu'on prend une autre
 *   impression baisse par ses proxies (`q-n`, `p-n`) ;
 * - une ligne d'origine vidée est retirée (`dropped`), jamais écrite à 0.
 *
 * Le nombre d'exemplaires d'une carte à la fin est celui des lignes écrites à
 * l'étape 3, quoi que le serveur fasse des transferts et des prises : un refus
 * laisse la ligne en proxy.
 *
 * Une carte empruntée (D24) se consomme comme une prise, après les libres, mais
 * s'exécute en emprunt : la ligne la garde en proxy, `borrows` la nomme.
 */

interface Taking<Source = StockSource> {
  source: Source;
  count: number;
}

/** Les compteurs de l'utilisateur ramenés à ce qui est libre et à ce que la carte peut encore recevoir. */
function clampedPicks<Source extends { available: number }>(
  room: number,
  sources: readonly Source[],
  keyOfSource: (source: Source) => string,
  choices: StockServeInput["choices"],
): Taking<Source>[] {
  let left = room;
  const picks: Taking<Source>[] = [];
  for (const source of sources) {
    const count = Math.min(Math.max(Math.trunc(choices[keyOfSource(source)] ?? 0), 0), source.available, left);
    if (count <= 0) continue;
    picks.push({ source, count });
    left -= count;
  }
  return picks;
}

const keyOf = (cardId: number, impression: StockImpression): DeckCardKey => ({
  cardId,
  languageCode: impression.languageCode,
  cardSetId: impression.cardSetId,
});

/** Exemplaires voulus par impression, tous rangements confondus, dans l'ordre des compteurs. */
function wantedByImpression(picks: readonly Taking<StockImpression>[]): Map<string, ImpressionCount> {
  const wanted = new Map<string, ImpressionCount>();
  for (const { source, count } of picks) {
    const key = impressionKey(source);
    const known = wanted.get(key);
    if (known) known.count += count;
    else wanted.set(key, { languageCode: source.languageCode, cardSetId: source.cardSetId, count });
  }
  return wanted;
}

type Lines = Map<string, NeedLine>;

/** Étape 1 : la ligne qui porte déjà l'impression prise donne d'abord ses proxies. */
function takeOnOwnLine(lines: Lines, wanted: ReadonlyMap<string, ImpressionCount>) {
  const takes = new Map<string, number>();
  const rest = new Map<string, number>();
  for (const [key, { count }] of wanted) {
    const line = lines.get(key);
    const direct = Math.min(count, line?.convertible ?? 0);
    if (line) line.convertible -= direct;
    takes.set(key, direct);
    rest.set(key, count - direct);
  }
  return { takes, rest };
}

/** Une ligne de l'impression prise, qui reçoit des proxies avant d'en être allégée par la prise. */
function hostLine(lines: Lines, key: string, impression: StockImpression): NeedLine {
  const known = lines.get(key);
  if (known) return known;
  const created: NeedLine = { ...impression, quantity: 0, proxyQuantity: 0, convertible: 0, before: null };
  lines.set(key, created);
  return created;
}

/** Étape 2 : une autre impression se prend en retirant des proxies aux autres lignes (`q-n`, `p-n`), qui passent à la ligne prise. */
function takeOnOtherLines(
  lines: Lines,
  wanted: ReadonlyMap<string, ImpressionCount>,
  takes: Map<string, number>,
  rest: ReadonlyMap<string, number>,
) {
  for (const [key, count] of rest) {
    let left = count;
    for (const donor of [...lines.values()]) {
      const moved = Math.min(left, donor.convertible);
      if (moved <= 0) continue;
      donor.quantity -= moved;
      donor.proxyQuantity -= moved;
      donor.convertible -= moved;
      left -= moved;
      const host = hostLine(lines, key, wanted.get(key) as ImpressionCount);
      host.quantity += moved;
      host.proxyQuantity += moved;
      takes.set(key, (takes.get(key) ?? 0) + moved);
    }
  }
}

const changed = (line: NeedLine) =>
  line.before === null ||
  line.before.quantity !== line.quantity ||
  line.before.proxyQuantity !== line.proxyQuantity;

interface CardWrites {
  saved: DeckCardInput[];
  dropped: DeckCardKey[];
  takes: DeckCardInput[];
}

/** Les lignes à écrire en proxy d'abord, celles à retirer, et les prises (état final des lignes servies). */
function writesOf(
  cardId: number,
  lines: Lines,
  takes: ReadonlyMap<string, number>,
  owned: ReadonlyMap<string, ImpressionCount>,
): CardWrites {
  const writes: CardWrites = { saved: [], dropped: [], takes: [] };
  for (const line of lines.values()) {
    if (line.quantity === 0) {
      if (line.before) writes.dropped.push(keyOf(cardId, line));
    } else if (changed(line)) {
      writes.saved.push({ ...keyOf(cardId, line), quantity: line.quantity, proxyQuantity: line.proxyQuantity });
    }
  }
  for (const [key, placed] of takes) {
    // La part empruntée reste en proxy : c'est l'emprunt qui la remplace.
    const count = Math.min(placed, owned.get(key)?.count ?? 0);
    const line = lines.get(key);
    if (!line || count <= 0) continue;
    writes.takes.push({ ...keyOf(cardId, line), quantity: line.quantity, proxyQuantity: line.proxyQuantity - count });
  }
  return writes;
}

/** Déplacements vers « Non rangé » des prises faites ailleurs, une ligne par rangement, impression et carte. */
function transfersOf(cardId: number, picks: readonly Taking[], unsortedKey: string): StockTransferLine[] {
  return picks
    .filter(({ source }) => source.inventoryKey !== unsortedKey)
    .map(({ source, count }) => ({
      source: source.inventoryKey,
      cardId,
      languageCode: source.languageCode,
      cardSetId: source.cardSetId,
      quantity: count,
    }));
}

function movedOf(picks: readonly Taking[], unsortedKey: string): ServedCard["moved"] {
  return picks
    .filter(({ source }) => source.inventoryKey !== unsortedKey)
    .map(({ source, count }) => ({ inventoryName: source.inventoryName, count }));
}

interface NeedResult extends CardWrites {
  card: ServedCard;
  transfers: StockTransferLine[];
  borrows: NonNullable<StockServePlan["borrows"]>;
}

const lendersOf = (picks: readonly Taking<BorrowedStockSource>[]) =>
  picks.map(({ source, count }) => ({ lender: source.lender, count }));

const intentsOf = (picks: readonly Taking<BorrowedStockSource>[]): NeedResult["borrows"] =>
  picks.map(({ source: { loan, cardId, languageCode, cardSetId }, count }) => ({
    loan,
    cardId,
    languageCode,
    cardSetId,
    quantity: count,
  }));

function serveNeed(need: StockNeed, input: StockServeInput, index: ReturnType<typeof indexSources>): NeedResult {
  const picks = clampedPicks(needCount(need), sourcesOf(need, index, input.snapshot), choiceKey, input.choices);
  const room = needCount(need) - picks.reduce((sum, pick) => sum + pick.count, 0);
  const lent = clampedPicks(room, borrowedSourcesOf(need, input.snapshot), borrowedChoiceKey, input.choices);
  const wanted = wantedByImpression([...picks, ...lent]);
  const owned = wantedByImpression(picks);
  const lines: Lines = new Map(need.lines.map((line) => [impressionKey(line), { ...line }]));
  const { takes, rest } = takeOnOwnLine(lines, wanted);
  takeOnOtherLines(lines, wanted, takes, rest);
  const writes = writesOf(need.cardId, lines, takes, owned);
  const taken = [...owned.values()];
  const unsortedKey = input.snapshot.unsorted.key;
  return {
    ...writes,
    transfers: transfersOf(need.cardId, picks, unsortedKey),
    borrows: intentsOf(lent),
    card: {
      cardId: need.cardId,
      label: need.label,
      taken,
      moved: movedOf(picks, unsortedKey),
      ...(lent.length > 0 ? { borrowed: lendersOf(lent) } : {}),
      remaining: [...lines.values()].reduce((sum, line) => sum + line.convertible, 0),
    },
  };
}

function summaryOf(results: readonly NeedResult[]): StockServeSummary {
  const moved = new Map<string, number>();
  let taken = 0;
  let remaining = 0;
  for (const result of results) {
    taken += result.card.taken.reduce((sum, item) => sum + item.count, 0);
    remaining += result.card.remaining;
    for (const { inventoryName, count } of result.card.moved) moved.set(inventoryName, (moved.get(inventoryName) ?? 0) + count);
  }
  const borrowed = results.flatMap((result) => result.card.borrowed ?? []);
  return {
    taken,
    moved: [...moved].map(([inventoryName, count]) => ({ inventoryName, count })),
    ...(borrowed.length > 0 ? { borrowed } : {}),
    remaining,
  };
}

/**
 * Plan du service : les compteurs de l'utilisateur, bornés à ce qui est libre et
 * à ce que chaque carte peut encore recevoir, rendus en opérations à ranger
 * dans l'ordre de `orderDeckWrites`.
 */
export function planStockServe(input: StockServeInput): StockServePlan {
  const index = indexSources(input.snapshot);
  const results = input.needs.map((need) => serveNeed(need, input, index));
  const summary = summaryOf(results);
  const borrows = results.flatMap((result) => result.borrows);
  return {
    ...(borrows.length > 0 ? { borrows } : {}),
    saved: results.flatMap((result) => result.saved),
    dropped: results.flatMap((result) => result.dropped),
    transfers: results.flatMap((result) => result.transfers),
    takes: results.flatMap((result) => result.takes),
    cards: results.map((result) => result.card),
    summary,
  };
}
