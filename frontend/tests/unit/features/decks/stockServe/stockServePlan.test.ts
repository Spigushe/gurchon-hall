import { describe, expect, it } from "vitest";
import { planStockServe } from "../../../../../src/features/decks/stockServe/stockServePlan";
import {
  choiceKey,
  hasFreeCopies,
  indexSources,
  sourcesOf,
  takeAllUnsorted,
} from "../../../../../src/features/decks/stockServe/stockServeSources";
import type {
  NeedLine,
  StockChoices,
  StockNeed,
  StockServePlan,
  StockSnapshot,
  StockSource,
} from "../../../../../src/features/decks/stockServe/stockServeTypes";

/**
 * Lot Import VDB, A3 : le planificateur du service des cartes, sur une table de
 * cas, puis une propriété : pour chaque plan, quel que soit le refus d'un
 * transfert ou d'une prise au rejeu, le deck garde le bon nombre de cartes et
 * ne perd aucun exemplaire réel qu'il tenait.
 */

const UNSORTED = "id:1" as const;
const BINDER = "id:2" as const;
const BOX = "id:3" as const;

const src = (
  cardId: number,
  languageCode: string,
  cardSetId: number,
  inventoryKey: typeof UNSORTED | typeof BINDER | typeof BOX,
  available: number,
): StockSource => ({
  cardId,
  languageCode,
  cardSetId,
  inventoryKey,
  inventoryName: { [UNSORTED]: "Non rangé", [BINDER]: "Classeur Toreador", [BOX]: "Boîte rouge" }[inventoryKey],
  inventoryRank: { [UNSORTED]: 0, [BINDER]: 1, [BOX]: 2 }[inventoryKey],
  available,
});

const snapshot = (list: StockSource[]): StockSnapshot => ({
  unsorted: { key: UNSORTED, name: "Non rangé" },
  sources: list,
  releasedOn: new Map<number, string | null>([
    [9, "2018-01-01"],
    [31, "2024-01-01"],
    [40, null],
  ]),
});

const line = (
  languageCode: string,
  cardSetId: number,
  quantity: number,
  proxyQuantity: number,
  convertible: number,
  before: NeedLine["before"] = null,
): NeedLine => ({ languageCode, cardSetId, quantity, proxyQuantity, convertible, before });

const need = (cardId: number, lines: NeedLine[], languageCode = "EN", released: StockNeed["released"] = []): StockNeed => ({
  cardId,
  label: `Carte ${cardId}`,
  languageCode,
  lines,
  released,
});

const choose = (...picks: Array<[StockSource, number]>): StockChoices =>
  Object.fromEntries(picks.map(([source, count]) => [choiceKey(source), count]));

const plan = (needs: StockNeed[], list: StockSource[], choices: StockChoices, otherProxies = 0) =>
  planStockServe({ needs, snapshot: snapshot(list), choices, otherProxies });

const K = (cardId: number, languageCode: string, cardSetId: number) => ({ cardId, languageCode, cardSetId });
const L = (cardId: number, languageCode: string, cardSetId: number, quantity: number, proxyQuantity: number) => ({
  ...K(cardId, languageCode, cardSetId),
  quantity,
  proxyQuantity,
});

describe("planStockServe : table de cas", () => {
  it("même impression : une ligne neuve s'écrit toute en proxy, la prise baisse ses proxies", () => {
    const free = src(1, "EN", 31, UNSORTED, 2);
    const result = plan([need(1, [line("EN", 31, 3, 3, 3)])], [free], choose([free, 2]));
    expect(result.saved).toEqual([L(1, "EN", 31, 3, 3)]);
    expect(result.takes).toEqual([L(1, "EN", 31, 3, 1)]);
    expect(result.transfers).toEqual([]);
    expect(result.dropped).toEqual([]);
    expect(result.dropProxyAllowed).toBe(false);
    expect(result.summary).toMatchObject({ taken: 2, remaining: 1, moved: [] });
  });

  it("autre impression : la ligne d'origine baisse par ses proxies, la nouvelle entre en proxy puis se prend", () => {
    const free = src(1, "FR", 9, UNSORTED, 2);
    const result = plan([need(1, [line("EN", 31, 3, 3, 3)])], [free], choose([free, 2]));
    expect(result.saved).toEqual([L(1, "EN", 31, 1, 1), L(1, "FR", 9, 2, 2)]);
    expect(result.takes).toEqual([L(1, "FR", 9, 2, 0)]);
    expect(result.summary.remaining).toBe(1);
  });

  it("une ligne neuve entièrement servie par une autre impression n'est pas écrite, et l'autorisation tombe", () => {
    const free = src(1, "FR", 9, UNSORTED, 2);
    const result = plan([need(1, [line("EN", 31, 2, 2, 2)])], [free], choose([free, 2]));
    expect(result.saved).toEqual([L(1, "FR", 9, 2, 2)]);
    expect(result.takes).toEqual([L(1, "FR", 9, 2, 0)]);
    expect(result.dropped).toEqual([]);
    expect(result.dropProxyAllowed).toBe(true);
    expect(result.summary).toMatchObject({ taken: 2, remaining: 0, dropsProxyAllowed: true });
  });

  it("autre rangement : un transfert vers « Non rangé » précède la prise, et le résumé dit d'où", () => {
    const binder = src(1, "EN", 31, BINDER, 2);
    const result = plan([need(1, [line("EN", 31, 2, 2, 2)])], [binder], choose([binder, 2]));
    expect(result.transfers).toEqual([{ source: BINDER, cardId: 1, languageCode: "EN", cardSetId: 31, quantity: 2 }]);
    expect(result.takes).toEqual([L(1, "EN", 31, 2, 0)]);
    expect(result.summary.moved).toEqual([{ inventoryName: "Classeur Toreador", count: 2 }]);
  });

  it("« Non rangé » et un classeur pour la même impression : une prise, un transfert de la part du classeur", () => {
    const unsorted = src(1, "EN", 31, UNSORTED, 1);
    const binder = src(1, "EN", 31, BINDER, 2);
    const result = plan([need(1, [line("EN", 31, 3, 3, 3)])], [unsorted, binder], choose([unsorted, 1], [binder, 2]));
    expect(result.transfers).toEqual([{ source: BINDER, cardId: 1, languageCode: "EN", cardSetId: 31, quantity: 2 }]);
    expect(result.takes).toEqual([L(1, "EN", 31, 3, 0)]);
  });

  it("ligne qui tient déjà des réels : seule la part qui entre est écrite en proxy (q+n, p+n)", () => {
    const free = src(1, "EN", 31, UNSORTED, 1);
    // 2 réels aujourd'hui, la mise à jour en ajoute 1 : 3 cartes dont 1 proxy d'abord.
    const result = plan([need(1, [line("EN", 31, 3, 1, 1, { quantity: 2, proxyQuantity: 0 })])], [free], choose([free, 1]));
    expect(result.saved).toEqual([L(1, "EN", 31, 3, 1)]);
    expect(result.takes).toEqual([L(1, "EN", 31, 3, 0)]);
    expect(result.dropProxyAllowed).toBe(true);
  });

  it("ligne qui tient des réels, copie entrante prise sous une autre impression : la ligne d'origine ne bouge pas", () => {
    const free = src(1, "FR", 9, UNSORTED, 1);
    const result = plan([need(1, [line("EN", 31, 3, 1, 1, { quantity: 2, proxyQuantity: 0 })])], [free], choose([free, 1]));
    expect(result.saved).toEqual([L(1, "FR", 9, 1, 1)]);
    expect(result.takes).toEqual([L(1, "FR", 9, 1, 0)]);
  });

  it("ligne d'origine remplacée en entier : retirée par `dropped`, jamais écrite à 0", () => {
    const free = src(1, "FR", 9, UNSORTED, 2);
    const result = plan(
      [need(1, [line("EN", 31, 2, 2, 2, { quantity: 2, proxyQuantity: 2 })])],
      [free],
      choose([free, 2]),
    );
    expect(result.dropped).toEqual([K(1, "EN", 31)]);
    expect(result.saved).toEqual([L(1, "FR", 9, 2, 2)]);
    expect(result.saved.every((saved) => saved.quantity > 0)).toBe(true);
  });

  it("une carte sur plusieurs lignes : la prise sur l'impression d'une ligne la sert d'abord, le reste vient des autres", () => {
    const free = src(1, "FR", 9, UNSORTED, 3);
    const lines = [
      line("EN", 31, 2, 2, 2, { quantity: 2, proxyQuantity: 2 }),
      line("FR", 9, 2, 1, 1, { quantity: 2, proxyQuantity: 1 }),
    ];
    const result = plan([need(1, lines, "FR")], [free], choose([free, 3]));
    // 1 proxy de la ligne FR/9 devient réel sur place, 2 viennent de la ligne EN/31 qui disparaît.
    expect(result.dropped).toEqual([K(1, "EN", 31)]);
    expect(result.saved).toEqual([L(1, "FR", 9, 4, 3)]);
    expect(result.takes).toEqual([L(1, "FR", 9, 4, 0)]);
  });

  it("plusieurs impressions pour une carte : prises dans l'ordre langue de la ligne, langue la plus fournie, extension récente", () => {
    const enBinder = src(1, "EN", 9, BINDER, 1);
    const es = src(1, "ES", 31, UNSORTED, 1);
    const fr = src(1, "FR", 31, UNSORTED, 2);
    const result = plan(
      [need(1, [line("EN", 31, 4, 4, 4)])],
      [fr, es, enBinder],
      choose([enBinder, 1], [es, 1], [fr, 2]),
    );
    expect(result.cards[0].taken.map((item) => `${item.languageCode}/${item.cardSetId}:${item.count}`)).toEqual([
      "EN/9:1",
      "FR/31:2",
      "ES/31:1",
    ]);
    expect(result.summary).toMatchObject({ taken: 4, remaining: 0, dropsProxyAllowed: true });
    expect(result.dropped).toEqual([]);
    expect(result.transfers).toHaveLength(1);
  });

  it("rien de libre ou rien de choisi : aucune opération, les lignes restent celles d'aujourd'hui", () => {
    const needs = [need(1, [line("EN", 31, 3, 3, 3)])];
    for (const result of [plan(needs, [], {}), plan(needs, [src(1, "EN", 31, UNSORTED, 2)], {})]) {
      expect(result.saved).toEqual([L(1, "EN", 31, 3, 3)]);
      expect(result.takes).toEqual([]);
      expect(result.transfers).toEqual([]);
      expect(result.dropProxyAllowed).toBe(false);
      expect(result.summary.taken).toBe(0);
    }
  });

  it("des compteurs au-delà du libre ou du besoin sont ramenés, et ceux d'une carte inconnue ignorés", () => {
    const free = src(1, "EN", 31, UNSORTED, 2);
    const other = src(1, "FR", 9, UNSORTED, 5);
    const stray = src(2, "EN", 31, UNSORTED, 5);
    const result = plan(
      [need(1, [line("EN", 31, 3, 3, 3)])],
      [free, other],
      { ...choose([free, 9], [other, 9], [stray, 4]), [choiceKey(free)]: 9, "x|y": -3 },
    );
    expect(result.summary.taken).toBe(3);
    expect(result.cards[0].taken).toEqual([
      { languageCode: "EN", cardSetId: 31, count: 2 },
      { languageCode: "FR", cardSetId: 9, count: 1 },
    ]);
  });

  it("l'autorisation de proxy ne tombe que s'il ne reste aucun proxy dans tout le deck", () => {
    const free = src(1, "EN", 31, UNSORTED, 2);
    const needs = [need(1, [line("EN", 31, 2, 2, 2)])];
    expect(plan(needs, [free], choose([free, 2]), 0).dropProxyAllowed).toBe(true);
    expect(plan(needs, [free], choose([free, 2]), 1).dropProxyAllowed).toBe(false);
    expect(plan(needs, [free], choose([free, 1]), 0).dropProxyAllowed).toBe(false);
    expect(plan(needs, [free], {}, 0).dropProxyAllowed).toBe(false);
  });

  it("une carte refaite : ses réels rendus par le retrait sont proposés dans « Non rangé »", () => {
    const released = [{ languageCode: "EN", cardSetId: 9, count: 1 }];
    const refaite = need(1, [line("EN", 31, 3, 3, 3)], "EN", released);
    const snap = snapshot([]);
    expect(hasFreeCopies([refaite], snap)).toBe(true);
    const [offered] = sourcesOf(refaite, indexSources(snap), snap);
    expect(offered).toMatchObject({ languageCode: "EN", cardSetId: 9, inventoryKey: UNSORTED, available: 1 });
    const result = plan([refaite], [], choose([offered, 1]));
    expect(result.saved).toEqual([L(1, "EN", 31, 2, 2), L(1, "EN", 9, 1, 1)]);
    expect(result.takes).toEqual([L(1, "EN", 9, 1, 0)]);
  });
});

describe("raccourci « Tout prendre dans Non rangé »", () => {
  it("remplit « Non rangé » jusqu'au besoin, impressions dans l'ordre d'affichage, rien dans les classeurs", () => {
    const enRecent = src(1, "EN", 31, UNSORTED, 1);
    const enOld = src(1, "EN", 9, UNSORTED, 1);
    const fr = src(1, "FR", 31, UNSORTED, 5);
    const binder = src(1, "EN", 31, BINDER, 4);
    const other = src(2, "EN", 31, UNSORTED, 3);
    const needs = [need(1, [line("EN", 31, 3, 3, 3)]), need(2, [line("EN", 31, 2, 2, 2)])];
    const choices = takeAllUnsorted(needs, snapshot([fr, binder, enOld, enRecent, other]));
    expect(choices).toEqual({
      [choiceKey(enRecent)]: 1,
      [choiceKey(enOld)]: 1,
      [choiceKey(fr)]: 1,
      [choiceKey(other)]: 2,
    });
  });

  it("ne remplit rien quand « Non rangé » n'a rien de libre", () => {
    const binder = src(1, "EN", 31, BINDER, 4);
    expect(takeAllUnsorted([need(1, [line("EN", 31, 3, 3, 3)])], snapshot([binder]))).toEqual({});
  });
});

// --- Propriété : un refus au rejeu ne retire jamais une carte au deck ---------

interface Wire {
  quantity: number;
  proxyQuantity: number;
}

const lineId = (item: { cardId: number; languageCode: string; cardSetId: number }) =>
  `${item.cardId}|${item.languageCode}|${item.cardSetId}`;

/** Rejoue le plan comme le serveur : dans l'ordre, un refus n'arrête pas la suite. */
function replay(
  needs: readonly StockNeed[],
  list: readonly StockSource[],
  result: StockServePlan,
  refused: ReadonlySet<string>,
) {
  const deck = new Map<string, Wire>();
  for (const item of needs) {
    for (const own of item.lines) {
      if (own.before) deck.set(lineId({ cardId: item.cardId, ...own }), { ...own.before });
    }
  }
  // Exemplaires possédés par impression dans chaque rangement : libres + réels déjà joués par le deck.
  const owned = new Map<string, number>();
  for (const source of list) owned.set(`${lineId(source)}|${source.inventoryKey}`, source.available);
  for (const item of needs) {
    for (const own of item.lines) {
      const key = `${lineId({ cardId: item.cardId, ...own })}|${UNSORTED}`;
      const real = own.before ? own.before.quantity - own.before.proxyQuantity : 0;
      owned.set(key, (owned.get(key) ?? 0) + real);
    }
  }
  const upsert = (item: { cardId: number; languageCode: string; cardSetId: number; quantity: number; proxyQuantity?: number }) =>
    deck.set(lineId(item), { quantity: item.quantity, proxyQuantity: item.proxyQuantity ?? item.quantity });
  for (const item of result.saved) upsert(item);
  for (const item of result.dropped) deck.delete(lineId(item));
  result.transfers.forEach((transfer, index) => {
    if (refused.has(`t${index}`)) return;
    const from = `${lineId(transfer)}|${transfer.source}`;
    const to = `${lineId(transfer)}|${UNSORTED}`;
    if ((owned.get(from) ?? 0) < transfer.quantity) return;
    owned.set(from, (owned.get(from) ?? 0) - transfer.quantity);
    owned.set(to, (owned.get(to) ?? 0) + transfer.quantity);
  });
  result.takes.forEach((take, index) => {
    if (refused.has(`p${index}`)) return;
    const real = take.quantity - (take.proxyQuantity ?? 0);
    // Le serveur compte les réels de toutes les lignes de la même impression : ici une seule ligne par clé.
    if (real > (owned.get(`${lineId(take)}|${UNSORTED}`) ?? 0)) return;
    upsert(take);
  });
  return deck;
}

/** Toutes les parties de {0..n-1} : chaque transfert et chaque prise refusé ou non. */
function* refusals(transfers: number, takes: number): Generator<Set<string>> {
  const ids = [...Array(transfers).keys()].map((i) => `t${i}`).concat([...Array(takes).keys()].map((i) => `p${i}`));
  for (let mask = 0; mask < 2 ** ids.length; mask++) {
    yield new Set(ids.filter((_, bit) => (mask >> bit) & 1));
  }
}

const sumOf = (deck: Map<string, Wire>, cardId: number, pick: (wire: Wire) => number) =>
  [...deck].filter(([key]) => key.startsWith(`${cardId}|`)).reduce((sum, [, wire]) => sum + pick(wire), 0);

interface Case {
  name: string;
  needs: StockNeed[];
  list: StockSource[];
  picks: (list: StockSource[]) => Array<[StockSource, number]>;
}

const CASES: Case[] = [
  {
    name: "même impression",
    needs: [need(1, [line("EN", 31, 3, 3, 3)])],
    list: [src(1, "EN", 31, UNSORTED, 2)],
    picks: ([a]) => [[a, 2]],
  },
  {
    name: "autre impression et autre rangement",
    needs: [need(1, [line("EN", 31, 3, 3, 3)])],
    list: [src(1, "FR", 9, UNSORTED, 1), src(1, "ES", 31, BINDER, 2)],
    picks: ([a, b]) => [[a, 1], [b, 2]],
  },
  {
    name: "ligne qui tient des réels, hausse servie ailleurs",
    needs: [need(1, [line("EN", 31, 4, 2, 2, { quantity: 2, proxyQuantity: 0 })])],
    list: [src(1, "FR", 9, UNSORTED, 1), src(1, "EN", 31, BOX, 1)],
    picks: ([a, b]) => [[a, 1], [b, 1]],
  },
  {
    name: "ligne remplacée en entier, deux cartes",
    needs: [
      need(1, [line("EN", 31, 2, 2, 2, { quantity: 2, proxyQuantity: 2 })]),
      need(2, [line("EN", 31, 3, 3, 3), line("FR", 9, 1, 0, 0, { quantity: 1, proxyQuantity: 0 })]),
    ],
    list: [src(1, "FR", 9, UNSORTED, 2), src(2, "FR", 9, BINDER, 2), src(2, "EN", 31, UNSORTED, 1)],
    picks: ([a, b, c]) => [[a, 2], [b, 2], [c, 1]],
  },
];

describe("planStockServe : un refus au rejeu ne retire jamais une carte au deck", () => {
  for (const item of CASES) {
    it(item.name, () => {
      const result = plan(item.needs, item.list, choose(...item.picks(item.list)));
      expect(result.takes.length).toBeGreaterThan(0);
      for (const refused of refusals(result.transfers.length, result.takes.length)) {
        const deck = replay(item.needs, item.list, result, refused);
        for (const wanted of item.needs) {
          const total = wanted.lines.reduce((sum, own) => sum + own.quantity, 0);
          expect(sumOf(deck, wanted.cardId, (wire) => wire.quantity)).toBe(total);
          const before = wanted.lines.reduce((sum, own) => sum + (own.before ? own.before.quantity - own.before.proxyQuantity : 0), 0);
          const real = sumOf(deck, wanted.cardId, (wire) => wire.quantity - wire.proxyQuantity);
          expect(real).toBeGreaterThanOrEqual(before);
        }
        for (const wire of deck.values()) {
          expect(wire.quantity).toBeGreaterThan(0);
          expect(wire.proxyQuantity).toBeGreaterThanOrEqual(0);
          expect(wire.proxyQuantity).toBeLessThanOrEqual(wire.quantity);
        }
      }
    });

    it(`${item.name} : sans refus, le deck finit avec les prises annoncées`, () => {
      const result = plan(item.needs, item.list, choose(...item.picks(item.list)));
      const deck = replay(item.needs, item.list, result, new Set());
      const proxies = [...deck.values()].reduce((sum, wire) => sum + wire.proxyQuantity, 0);
      const started = item.needs.flatMap((wanted) => wanted.lines).reduce((sum, own) => sum + own.proxyQuantity, 0);
      expect(proxies).toBe(started - result.summary.taken);
    });
  }
});
