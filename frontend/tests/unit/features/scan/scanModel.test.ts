import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it } from "vitest";
import type { CardReader } from "../../../../src/features/scan/scanClient";
import { scanCardsFrom, withTranslatedTexts } from "../../../../src/features/scan/scanCatalog";
import { allWrong, daysLeft, doubtsOf, draftFor } from "../../../../src/features/scan/scanDraft";
import { ScanQueue } from "../../../../src/features/scan/scanQueue";
import { readingOf } from "../../../../src/features/scan/scanReading";
import {
  VtesOfflineDb,
  addScan,
  listScans,
  scansDbOf,
  type CardRow,
  type ScanReading,
  type ScanRow,
} from "../../../../src/offline/vtes";
import { freshDbName } from "../../offline/helpers";

const card = (over: Partial<CardRow> = {}): CardRow =>
  ({
    id: 1,
    veknId: 100119,
    name: "Awe",
    category: "library",
    groupCode: null,
    advanced: false,
    cardSetIds: [5, 6],
    latestCardSetId: 6,
    ...over,
  }) as CardRow;

const READING: ScanReading = { cardIds: [1], cardSetId: 5, setSure: true, languageCode: "FR" };
const row = (reading: ScanReading | null): ScanRow => ({
  id: "a",
  takenAt: 0,
  photo: null,
  status: "read",
  reading,
  shot: { capture: "auto" },
  sentAt: null,
});

describe("allWrong", () => {
  const proposed = { card: card(), languageCode: "EN", cardSetId: 5 };
  const other = { card: card({ id: 2 }), languageCode: "FR", cardSetId: 6 };

  it("card, language and set must all differ", () => {
    expect(allWrong(proposed, other)).toBe(true);
    for (const same of [{ card: proposed.card }, { languageCode: "EN" }, { cardSetId: 5 }]) {
      expect(allWrong(proposed, { ...other, ...same })).toBe(false);
    }
  });

  it("a card not recognised proposed nothing right", () => {
    expect(allWrong(null, proposed)).toBe(true);
  });
});

describe("scanCardsFrom", () => {
  it("puts the mirror's catalogue in the library's format, sets under their krcg code", () => {
    const details = { cardText: "Only usable…", translatedNames: [{ languageCode: "FR", name: "Effroi" }] };
    const catalog = { cards: [{ card: card(), details }, { card: card({ id: 2, cardSetIds: [7] }) }] };
    const sets = new Map([
      [5, { id: 5, abbrev: "Sabbat", fullName: "Sabbat", company: "WotC", releaseDate: "1996-10-28" }],
      [7, { id: 7, abbrev: "PP1", fullName: "Promo Pack 1", company: null, releaseDate: null }],
    ]);
    const cards = scanCardsFrom(catalog as never, sets as never);
    expect(cards[0]).toEqual({
      id: 1,
      veknId: 100119,
      name: "Awe",
      kind: "library",
      group: null,
      advanced: false,
      translatedNames: { fr: "Effroi" },
      texts: { en: "Only usable…" },
      printings: [
        { setId: 5, setCode: "Sabbat", setName: "Sabbat", company: "WotC", dates: ["1996-10-28"], promo: false },
        { setId: 6, setCode: "6", setName: "", company: "", dates: [], promo: false },
      ],
    });
    expect(cards[1]).toMatchObject({ translatedNames: {}, texts: {}, printings: [{ setCode: "PP1", promo: true }] });
    expect(withTranslatedTexts(cards, { 100119: { fr: "Texte" } })[0].texts).toEqual({ en: "Only usable…", fr: "Texte" });
    expect(withTranslatedTexts(cards, {})[0].texts).toEqual({ en: "Only usable…" });
  });
});

describe("readingOf", () => {
  const candidates = [{ card: { id: 1 } }, { card: { id: 2 } }] as never;
  it("no card recognised, no reading", () => {
    expect(readingOf({ candidates: [], printings: [], languageHint: "fr" })).toBeNull();
  });
  it("keeps the cards in order, the set and the language", () => {
    const printings = [{ printing: { setCode: "V5", setId: 5 }, reason: "copyright-year" }] as never;
    expect(readingOf({ candidates, printings, languageHint: "fr" })).toEqual({
      cardIds: [1, 2],
      cardSetId: 5,
      setSure: true,
      languageCode: "FR",
    });
  });
  it("a default set is not sure, a card without a set has none", () => {
    const printings = [{ printing: { setCode: "V5", setId: 5 }, reason: "fallback" }] as never;
    expect(readingOf({ candidates, printings, languageHint: null })).toMatchObject({ setSure: false, languageCode: null });
    expect(readingOf({ candidates, printings: [], languageHint: null })).toMatchObject({ cardSetId: null, setSure: false });
  });
});

describe("the draft of a card to review", () => {
  it("takes the set and the language that were read", () => {
    expect(draftFor(card(), row(READING), ["EN", "FR"])).toEqual({ card: card(), languageCode: "FR", cardSetId: 5 });
    expect(doubtsOf(row(READING), card(), ["EN", "FR"])).toBeNull();
  });
  it("falls back on the default set and on English", () => {
    const other = card({ id: 2, cardSetIds: [8], latestCardSetId: 8 });
    expect(draftFor(other, row({ ...READING, languageCode: "XX" }), ["EN"])).toMatchObject({ languageCode: "EN", cardSetId: 8 });
    expect(draftFor(card(), row({ ...READING, cardSetId: 99 }), ["EN"])).toMatchObject({ cardSetId: 6 });
    expect(draftFor(card(), row(null), ["EN"])).toMatchObject({ languageCode: "EN", cardSetId: 6 });
  });
  it("points out an uncertain set or language, except the set of a card that has only one", () => {
    const unsure = row({ ...READING, setSure: false, languageCode: null });
    expect(doubtsOf(unsure, card(), ["EN"])).toBe("both");
    expect(doubtsOf(unsure, card({ cardSetIds: [5] }), ["EN"])).toBe("language");
    expect(doubtsOf(row({ ...READING, setSure: false }), card(), ["FR"])).toBe("set");
  });
  it("counts the days left, the current one included", () => {
    const day = 86_400_000;
    expect([0, day - 1, day, 6.5 * day, 8 * day].map((now) => daysLeft(0, 7 * day, now))).toEqual([7, 7, 6, 1, 0]);
  });
});

describe("ScanQueue", () => {
  const photo = () => new NodeBlob(["x"]) as unknown as Blob;
  const setup = () => {
    const db = new VtesOfflineDb(freshDbName("queue"));
    const scans = scansDbOf(db.name);
    const states = async () => (await listScans(db, scans)).map(({ status, reading }) => (reading ? "recognised" : status));
    return { db, scans, states };
  };
  const reader = (read: CardReader["read"]) => {
    const state = { closed: 0 };
    return { state, read, close: () => void (state.closed += 1) };
  };

  it("reads the photos one by one with a single reader; an unreadable photo does not stop the others", async () => {
    const { db, scans, states } = setup();
    for (const at of [1, 2, 3]) await addScan(scans, photo(), undefined, at);
    let calls = 0;
    let opened = 0;
    const queue = new ScanQueue(db, scans, async () => {
      opened += 1;
      return reader(async () => {
        calls += 1;
        if (calls === 2) throw new Error("unreadable");
        return { reading: READING };
      });
    });
    const seen: string[] = [];
    const unsubscribe = queue.subscribe(() => seen.push(queue.snapshot()));
    await queue.wake(); // not open yet
    expect(calls).toBe(0);
    queue.start();
    await expect.poll(states).toEqual(["recognised", "read", "recognised"]);
    await expect.poll(() => seen.at(-1)).toBe("idle");
    expect([opened, seen[0]]).toEqual([1, "loading"]);
    unsubscribe();
    queue.close();
  });

  it("engine unreachable: the photos wait, without an attempt counted, and a new try reads them", async () => {
    const { db, scans, states } = setup();
    await addScan(scans, photo());
    let fail = true;
    const queue = new ScanQueue(db, scans, async () => {
      if (fail) throw new Error("offline");
      return reader(async () => ({ reading: READING }));
    });
    queue.start();
    await expect.poll(() => queue.snapshot()).toBe("unavailable");
    expect((await listScans(db, scans))[0]).toMatchObject({ status: "queued" });
    expect((await listScans(db, scans))[0].attempts).toBeUndefined();
    fail = false;
    await expect.poll(async () => (await queue.wake(), queue.snapshot())).toBe("idle");
    expect(await states()).toEqual(["recognised"]);
    queue.close();
  });

  it("without a photo for a while, releases the reader, and opens another for the next one", async () => {
    const { db, scans, states } = setup();
    await addScan(scans, photo());
    const readers: Array<ReturnType<typeof reader>> = [];
    const open = async () => {
      readers.push(reader(async () => ({ reading: READING })));
      return readers[readers.length - 1];
    };
    const queue = new ScanQueue(db, scans, open, 10);
    queue.start();
    await expect.poll(() => readers[0]?.state.closed).toBe(1);
    await addScan(scans, photo());
    await queue.wake();
    expect(readers).toHaveLength(2);
    expect(await states()).toEqual(["recognised", "recognised"]);
    queue.close();
  });

  it("closed during the reading, leaves the photo to read, without blaming it", async () => {
    const { db, scans } = setup();
    await addScan(scans, photo());
    let stop = () => {};
    const open = reader(() => new Promise((_resolve, reject) => (stop = () => reject(new Error("stopped")))));
    const queue = new ScanQueue(db, scans, async () => open);
    queue.start();
    await expect.poll(() => queue.snapshot()).toBe("reading");
    queue.close();
    stop();
    await expect.poll(async () => (await listScans(db, scans))[0]).toMatchObject({ status: "queued", attempts: 0 });
    expect(open.state.closed).toBe(1);
  });

  it("closed during the loading, closes the reader that arrives too late", async () => {
    const { db, scans, states } = setup();
    await addScan(scans, photo());
    let arrive: (value: CardReader) => void = () => {};
    const late = reader(async () => ({ reading: null }));
    const queue = new ScanQueue(db, scans, () => new Promise((resolve) => (arrive = resolve)));
    queue.start();
    await expect.poll(() => queue.snapshot()).toBe("loading");
    queue.close();
    arrive(late);
    await expect.poll(() => late.state.closed).toBe(1);
    expect(await states()).toEqual(["queued"]);
  });
});
