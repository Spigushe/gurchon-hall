import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { foldText } from "../../../src/offline/core/foldText";
import type { CardDetailRow, CardRow, DeckCardRow, DeckRow } from "../../../src/offline/vtes/db";
import { VtesOfflineDb } from "../../../src/offline/vtes/db";
import {
  cryptGroupNumber,
  deckCardLabel,
  deckIssues,
  deckLegality,
  type DeckLegalityCatalog,
  type DeckLegalityResult,
} from "../../../src/offline/vtes/deckLegality";
import { readDeckLegalities } from "../../../src/offline/vtes/useDeckLegality";
import type { CardCategory } from "../../../src/offline/vtes/types";
import { sentenceOf, type CodedRefusal } from "../support/refusalCases";
import { freshDbName, UNSORTED_ROW } from "./helpers";

/**
 * Lot 15, D2 : jumelle TypeScript de la légalité d'un deck (`_legality_fields`
 * et `deck_issues`), sur la table de cas commune avec pytest
 * (`backend/tests/fixtures/deck_legality_cases.json`), puis sa lecture dans le
 * miroir local (`readDeckLegalities`).
 */

interface CaseCard {
  id: number;
  name: string;
  category: CardCategory;
  group_code: string | null;
  advanced: boolean;
  banned_on: string | null;
  legal_from: string | null;
  details_missing?: boolean;
}

interface CaseLine {
  card_id: number;
  language_code: string;
  quantity: number;
}

type Expected =
  | {
      available: true;
      crypt_count: number;
      library_count: number;
      crypt_groups: string[];
      banned_cards: number[];
      not_yet_legal_cards: number[];
      is_legal: boolean;
      issues: CodedRefusal[];
    }
  | { available: false; missing_card_ids: number[] };

interface LegalityCase {
  description: string;
  on: string;
  cards: CaseCard[];
  lines: CaseLine[];
  expected: Expected;
}

const table = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../backend/tests/fixtures/deck_legality_cases.json"), "utf-8"),
) as { cases: LegalityCase[] };

const cardRow = (raw: CaseCard): CardRow => ({
  id: raw.id,
  veknId: 100000 + raw.id,
  name: raw.name,
  foldedName: foldText(raw.name),
  category: raw.category,
  clanName: null,
  capacity: null,
  groupCode: raw.group_code,
  advanced: raw.advanced,
  imageUrl: null,
  cardSetIds: [1],
  latestCardSetId: 1,
});

const detailRow = (raw: CaseCard): CardDetailRow => ({
  id: raw.id,
  clanId: null,
  sect: null,
  title: null,
  path: null,
  costType: null,
  costValue: null,
  clanRequirements: [],
  pathRequirements: [],
  disciplineRequirement: null,
  disciplines: [],
  types: [],
  libraryRequirement: null,
  requiredSects: [],
  requiredTitles: [],
  requiresTitled: false,
  requiresNonTitled: false,
  otherRequirements: [],
  cardText: null,
  foldedText: "",
  bannedOn: raw.banned_on,
  legalFrom: raw.legal_from,
  translatedNames: [],
  foldedTranslatedNames: [],
});

function catalogOf(c: LegalityCase): DeckLegalityCatalog {
  return new Map(
    c.cards.map((raw) => [raw.id, { card: cardRow(raw), details: raw.details_missing ? null : detailRow(raw) }]),
  );
}

/** Le résultat de la jumelle dans la forme de la table (identifiants des cartes en faute). */
function asTableShape(result: DeckLegalityResult) {
  if (!result.available) return { available: false as const, missing_card_ids: result.missingCardIds };
  return {
    available: true as const,
    crypt_count: result.cryptCount,
    library_count: result.libraryCount,
    crypt_groups: result.cryptGroups,
    banned_cards: result.bannedCards.map((card) => card.id),
    not_yet_legal_cards: result.notYetLegalCards.map((card) => card.id),
    is_legal: result.isLegal,
    issues: result.issues,
  };
}

/** The expected result with the sentences the interface shows. */
const withSentences = (expected: Expected) =>
  expected.available ? { ...expected, issues: expected.issues.map(sentenceOf) } : expected;

const linesOf = (c: LegalityCase) => c.lines.map((line) => ({ cardId: line.card_id, quantity: line.quantity }));

describe("deckLegality, table commune avec le serveur", () => {
  it.each(table.cases.map((c) => [c.description, c] as const))("%s", (_, c) => {
    const result = deckLegality(linesOf(c), catalogOf(c), c.on);
    expect(asTableShape(result)).toEqual(withSentences(c.expected));
    expect(result.evaluatedOn).toBe(c.on);
  });

  it("couvre chaque règle, les bornes, deux langues et l'indisponibilité", () => {
    const issues = table.cases.flatMap((c) => (c.expected.available ? c.expected.issues.map(sentenceOf) : []));
    for (const start of [
      "Crypt trop petite : 11 ",
      "Library trop petite : 59 ",
      "Library trop grande : 91 ",
      "Groupes de crypt incompatibles",
      "Carte(s) bannie(s)",
      "Carte(s) pas encore légale(s)",
    ]) {
      expect(issues.some((issue) => issue.startsWith(start))).toBe(true);
    }
    expect(table.cases.some((c) => new Set(c.lines.map((l) => l.card_id)).size < c.lines.length)).toBe(true);
    expect(table.cases.some((c) => !c.expected.available)).toBe(true);
  });

  it("ne rend jamais légal un deck dont une carte manque, quel que soit le catalogue", () => {
    const result = deckLegality([{ cardId: 1, quantity: 12 }], new Map(), "2026-12-15");
    expect(result).toEqual({ available: false, evaluatedOn: "2026-12-15", missingCardIds: [1] });
  });

  it("accepte le catalogue de Chercher tel quel (même forme que SearchableCard)", () => {
    const c = table.cases[0];
    const searchable = new Map(
      c.cards.map((raw) => [raw.id, { card: cardRow(raw), details: detailRow(raw), index: {} }] as const),
    );
    expect(deckLegality(linesOf(c), searchable, c.on).available).toBe(true);
  });
});

describe("pièces de la jumelle", () => {
  it("lit le groupe comme crypt_group : G suivi de chiffres seulement", () => {
    expect(cryptGroupNumber("G3")).toBe(3);
    expect(cryptGroupNumber("G10")).toBe(10);
    expect(cryptGroupNumber("Any")).toBeNull();
    expect(cryptGroupNumber(null)).toBeNull();
    expect(cryptGroupNumber("G3\n")).toBeNull();
    expect(cryptGroupNumber("G٣")).toBeNull();
  });

  it("nomme une carte comme card_label", () => {
    expect(deckCardLabel({ name: "Theo Bell", groupCode: "G2", advanced: true })).toBe("Theo Bell (G2, Adv)");
    expect(deckCardLabel({ name: "Theo Bell", groupCode: "G2", advanced: false })).toBe("Theo Bell (G2)");
    expect(deckCardLabel({ name: "Ghost", groupCode: "Any", advanced: true })).toBe("Ghost (Adv)");
    expect(deckCardLabel({ name: "Ghost", groupCode: "Any", advanced: false })).toBe("Ghost");
    expect(deckCardLabel({ name: "Dominate", groupCode: null, advanced: false })).toBe("Dominate");
  });

  it("deckIssues ne nomme qu'une fois deux libellés identiques, comme l'ensemble du serveur", () => {
    expect(deckIssues(12, 60, { banned: ["B", "A", "B"] })).toEqual(["Carte(s) bannie(s) : A, B."]);
    expect(deckIssues(12, 60)).toEqual([]);
  });
});

// --- Lecture dans le miroir ------------------------------------------------

const opened: VtesOfflineDb[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});
function open(): VtesOfflineDb {
  const db = new VtesOfflineDb(freshDbName("deck-legality"));
  opened.push(db);
  return db;
}

const deckRow = (id: number, name: string): DeckRow => ({
  id,
  name,
  foldedName: foldText(name),
  discriminator: "0001",
  createdOn: null,
  status: "draft",
  archetype: null,
  notes: null,
  proxyAllowed: false,
  archivedAt: null,
  inventoryId: UNSORTED_ROW.id,
});

const deckCardRow = (deckId: number, cardId: number, languageCode: string, quantity: number): DeckCardRow => ({
  deckId,
  cardId,
  languageCode,
  cardSetId: 1,
  quantity,
  proxyQuantity: 0,
  cardName: null,
});

const VAMPIRE: CaseCard = {
  id: 1,
  name: "Vampire Alpha",
  category: "crypt",
  group_code: "G2",
  advanced: false,
  banned_on: null,
  legal_from: null,
};
const FILLER: CaseCard = { ...VAMPIRE, id: 10, name: "Library Filler", category: "library", group_code: null };
const BANNED: CaseCard = { ...FILLER, id: 20, name: "Banned Card", banned_on: "2026-12-15" };

describe("readDeckLegalities", () => {
  it("juge chaque deck du miroir, deux langues d'une carte comprises, et un deck vide", async () => {
    const db = open();
    await db.inventories.put(UNSORTED_ROW);
    await db.cards.bulkPut([VAMPIRE, FILLER, BANNED].map(cardRow));
    await db.cardDetails.bulkPut([VAMPIRE, FILLER, BANNED].map(detailRow));
    await db.decks.bulkPut([deckRow(1, "Légal"), deckRow(2, "Banni"), deckRow(3, "Vide")]);
    await db.deckCards.bulkPut([
      deckCardRow(1, 1, "EN", 6),
      deckCardRow(1, 1, "FR", 6),
      deckCardRow(1, 10, "EN", 60),
      deckCardRow(2, 1, "EN", 12),
      deckCardRow(2, 10, "EN", 59),
      deckCardRow(2, 20, "EN", 1),
    ]);

    const verdicts = await readDeckLegalities(db, "2026-12-15");

    expect([...verdicts.keys()].sort()).toEqual(["id:1", "id:2", "id:3"]);
    expect(verdicts.get("id:1")).toMatchObject({ available: true, cryptCount: 12, isLegal: true, issues: [] });
    expect(verdicts.get("id:2")).toMatchObject({ isLegal: false, issues: ["Carte(s) bannie(s) : Banned Card."] });
    expect(verdicts.get("id:3")).toMatchObject({ available: true, cryptCount: 0, libraryCount: 0, isLegal: false });

    // La veille du bannissement, le même deck est légal : la date est un paramètre.
    expect((await readDeckLegalities(db, "2026-12-14")).get("id:2")).toMatchObject({ isLegal: true });
  });

  it("rend « indisponible » tant que les détails d'une carte du deck ne sont pas au miroir", async () => {
    const db = open();
    await db.inventories.put(UNSORTED_ROW);
    await db.cards.bulkPut([VAMPIRE, FILLER].map(cardRow));
    await db.cardDetails.bulkPut([detailRow(VAMPIRE)]);
    await db.decks.bulkPut([deckRow(1, "Sans détails")]);
    await db.deckCards.bulkPut([deckCardRow(1, 1, "EN", 12), deckCardRow(1, 10, "EN", 60)]);

    expect((await readDeckLegalities(db, "2026-12-15")).get("id:1")).toEqual({
      available: false,
      evaluatedOn: "2026-12-15",
      missingCardIds: [10],
    });

    await db.cardDetails.put(detailRow(FILLER));
    expect((await readDeckLegalities(db, "2026-12-15")).get("id:1")).toMatchObject({ available: true, isLegal: true });
  });
});
