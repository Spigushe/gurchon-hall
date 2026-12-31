import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROXY_FORBIDDEN_TIERS,
  borrowedOutstanding,
  borrowedThroughout,
  proxyDeckIssues,
  tournamentIsOver,
  tournamentProxyCount,
  type BorrowedCopies,
  type DeckProxyLine,
} from "../../../src/offline/vtes/proxyRules";
import { refusalLines } from "../../../src/offline/vtes/refusalLines";
import { quantityOf, sentenceOf, type CodedRefusal } from "../support/refusalCases";
import type { EventTier } from "../../../src/offline/vtes/types";

/**
 * Lot 14b, C2 : la jumelle TypeScript de la règle D20 (VEKN 4.5), sur la table de
 * cas commune au serveur (`backend/tests/fixtures/proxy_deck_cases.json`, lue aussi
 * par `backend/tests/test_vtes_rules_proxies.py`). Une évolution de la règle se
 * fait dans la table et dans les deux implémentations.
 */

interface RawCopies {
  lent_on: string;
  quantity: number;
  returns: Array<[string, number]>;
}
interface ThroughoutCase {
  name: string;
  start: string;
  end: string | null;
  copies: RawCopies;
  expected: number;
}
interface CountCase {
  name: string;
  tier: EventTier;
  start: string;
  end: string | null;
  lines: Array<{ proxy_quantity: number; borrowed: RawCopies[] }>;
  expected: number;
}
interface MessageCase extends Omit<CountCase, "expected"> {
  label: string;
  expected: CodedRefusal;
}

const CASES = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../backend/tests/fixtures/proxy_deck_cases.json"), "utf-8"),
) as { throughout: ThroughoutCase[]; count: CountCase[]; messages: MessageCase[] };

const copiesOf = (raw: RawCopies): BorrowedCopies => ({ lentOn: raw.lent_on, quantity: raw.quantity, returns: raw.returns });
const linesOf = (raw: CountCase["lines"]): DeckProxyLine[] =>
  raw.map((line) => ({ proxyQuantity: line.proxy_quantity, borrowed: line.borrowed.map(copiesOf) }));

describe("borrowedThroughout sur la table de cas du serveur", () => {
  it.each(CASES.throughout)("$name", (item) => {
    expect(borrowedThroughout(copiesOf(item.copies), item.start, item.end)).toBe(item.expected);
  });
});

describe("tournamentProxyCount et proxyDeckIssues sur la table de cas du serveur", () => {
  it.each(CASES.count)("$name", (item) => {
    const lines = linesOf(item.lines);
    expect(tournamentProxyCount(lines, item.start, item.end)).toBe(item.expected);
    const refused = item.expected > 0 && PROXY_FORBIDDEN_TIERS.has(item.tier);
    expect(proxyDeckIssues(item.tier, item.start, item.end, lines).length > 0).toBe(refused);
  });

  it("la table couvre chaque niveau d'événement", () => {
    expect(new Set(CASES.count.map((item) => item.tier))).toEqual(
      new Set<EventTier>(["standard", "national_championship", "grand_prix", "continental_championship"]),
    );
  });
});

describe("les niveaux refusés, le message et les bornes", () => {
  it("les niveaux sont les trois championnats", () => {
    expect([...PROXY_FORBIDDEN_TIERS].sort()).toEqual(["continental_championship", "grand_prix", "national_championship"]);
  });

  it("le message nomme le deck, le nombre de proxies et la règle, comme le serveur", () => {
    const [message] = proxyDeckIssues("grand_prix", "2026-12-10", null, [{ proxyQuantity: 2 }], "Grinder#0002");
    expect(message).toBe(
      "Grinder#0002 joue 2 cartes proxy pendant le tournoi : les proxies ne sont pas admis en championnat " +
        "national, en Grand Prix ni en championnat continental (VEKN 4.5). Une carte empruntée ne compte " +
        "comme réelle que si elle est dans le deck du premier au dernier jour du tournoi.",
    );
  });

  it("un deck sans ligne ne joue aucun proxy", () => {
    expect(proxyDeckIssues("grand_prix", "2026-12-10", null, [])).toEqual([]);
  });

  it("les retours comptent quelle que soit leur date pour les exemplaires encore tenus, jamais sous zéro", () => {
    expect(borrowedOutstanding({ lentOn: "2026-12-01", quantity: 3, returns: [["2026-12-20", 1], ["2026-12-05", 1]] })).toBe(1);
    expect(borrowedOutstanding({ lentOn: "2026-12-01", quantity: 1, returns: [["2026-12-02", 2]] })).toBe(0);
  });

  it("D22 : terminé quand le dernier jour est strictement avant le jour de l'appareil", () => {
    expect(tournamentIsOver({ startDate: "2026-12-10", endDate: null }, "2026-12-10")).toBe(false);
    expect(tournamentIsOver({ startDate: "2026-12-10", endDate: null }, "2026-12-11")).toBe(true);
    expect(tournamentIsOver({ startDate: "2026-12-10", endDate: "2026-12-12" }, "2026-12-12")).toBe(false);
    expect(tournamentIsOver({ startDate: "2026-12-10", endDate: "2026-12-12" }, "2026-12-13")).toBe(true);
  });
});

describe("le texte du refus D20 et sa quantité en gras (C48, C50)", () => {
  it.each(CASES.messages)("$name", (item) => {
    const messages = proxyDeckIssues(item.tier, item.start, item.end, linesOf(item.lines), item.label);
    const sentence = sentenceOf(item.expected);
    expect(messages).toEqual([sentence]);
    const [line, ...others] = refusalLines(messages[0]);
    expect(others).toEqual([]);
    expect(line.filter((segment) => segment.strong).map((segment) => segment.text)).toEqual([quantityOf(item.expected)]);
    expect(line.map((segment) => segment.text).join("")).toBe(sentence);
  });
});
