import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LENT_DECK_FORBIDDEN_TIERS,
  isLoanOverdue,
  lentCopiesDuring,
  lentDeckIssues,
  loanLineClosedOn,
  loanRunsDuring,
  todayLocal,
  tournamentLentCount,
  type LentCopies,
} from "../../../src/offline/vtes/loanRules";
import { refusalLines } from "../../../src/offline/vtes/refusalLines";
import { quantityOf, sentenceOf, type CodedRefusal } from "../support/refusalCases";
import type { EventTier } from "../../../src/offline/vtes/types";

/**
 * Lot 14b, C1 : la jumelle TypeScript de la règle D12, sur la table de cas
 * commune au serveur (`backend/tests/fixtures/lent_deck_cases.json`, lue aussi
 * par `backend/tests/test_vtes_rules_loans.py`). Une évolution de la règle se
 * fait dans la table et dans les deux implémentations. v2.5.1 (C47, C48, C50) :
 * les sections « count » et « messages ».
 */

interface ClosedCase {
  name: string;
  quantity: number;
  returns: Array<[string, number]>;
  expected: string | null;
}
interface BlockedCase {
  name: string;
  tier: EventTier;
  start: string;
  end: string | null;
  spans: Array<{ lent_on: string; closed_on: string | null }>;
  expected: boolean;
}

interface RawCopies {
  lent_on: string;
  quantity: number;
  returns: Array<[string, number]>;
}
interface CountCase {
  name: string;
  start: string;
  end: string | null;
  lines: RawCopies[];
  expected: number;
}
interface MessageCase {
  name: string;
  tier: EventTier;
  start: string;
  end: string | null;
  label: string;
  lines: RawCopies[];
  expected: CodedRefusal;
}

const copiesOf = (raw: RawCopies): LentCopies => ({ lentOn: raw.lent_on, quantity: raw.quantity, returns: raw.returns });

const CASES = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../backend/tests/fixtures/lent_deck_cases.json"), "utf-8"),
) as { closed_on: ClosedCase[]; blocked: BlockedCase[]; count: CountCase[]; messages: MessageCase[] };

describe("loanLineClosedOn sur la table de cas du serveur", () => {
  it.each(CASES.closed_on)("$name", (item) => {
    expect(loanLineClosedOn(item.quantity, item.returns)).toBe(item.expected);
  });

  it("refuse une ligne sans exemplaire", () => {
    expect(() => loanLineClosedOn(0, [])).toThrow();
  });
});

describe("lentDeckIssues sur la table de cas du serveur", () => {
  it.each(CASES.blocked)("$name", (item) => {
    // Chaque durée se lit comme une ligne d'un exemplaire, rendue le jour de `closed_on`.
    const lines: LentCopies[] = item.spans.map((span) => ({
      lentOn: span.lent_on,
      quantity: 1,
      returns: span.closed_on === null ? [] : [[span.closed_on, 1]],
    }));
    expect(lentDeckIssues(item.tier, item.start, item.end, lines).length > 0).toBe(item.expected);
  });

  it("la table couvre chaque niveau d'événement", () => {
    expect(new Set(CASES.blocked.map((item) => item.tier))).toEqual(
      new Set<EventTier>(["standard", "national_championship", "grand_prix", "continental_championship"]),
    );
  });
});

describe("tournamentLentCount sur la table de cas du serveur", () => {
  it.each(CASES.count)("$name", (item) => {
    expect(tournamentLentCount(item.lines.map(copiesOf), item.start, item.end)).toBe(item.expected);
  });

  it("compte au moins un exemplaire exactement quand la ligne court pendant le tournoi", () => {
    const days = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
    for (const lentOn of days) {
      for (const closedOn of [null, ...days.filter((day) => day >= lentOn)]) {
        for (const start of days) {
          for (const end of [null, ...days]) {
            const copies: LentCopies = { lentOn, quantity: 1, returns: closedOn === null ? [] : [[closedOn, 1]] };
            expect(lentCopiesDuring(copies, start, end) > 0).toBe(loanRunsDuring({ lentOn, closedOn }, start, end));
          }
        }
      }
    }
  });
});

describe("le texte du refus D12 et sa quantité en gras (C48, C50)", () => {
  it.each(CASES.messages)("$name", (item) => {
    const messages = lentDeckIssues(item.tier, item.start, item.end, item.lines.map(copiesOf), item.label);
    const sentence = sentenceOf(item.expected);
    expect(messages).toEqual([sentence]);
    const [line, ...others] = refusalLines(messages[0]);
    expect(others).toEqual([]);
    expect(line.filter((segment) => segment.strong).map((segment) => segment.text)).toEqual([quantityOf(item.expected)]);
    expect(line.map((segment) => segment.text).join("")).toBe(sentence);
  });
});

describe("les niveaux refusés et le message", () => {
  it("sont les trois championnats", () => {
    expect([...LENT_DECK_FORBIDDEN_TIERS].sort()).toEqual([
      "continental_championship",
      "grand_prix",
      "national_championship",
    ]);
  });

  it("le message nomme le deck et les trois niveaux", () => {
    const [message] = lentDeckIssues("grand_prix", "2026-12-10", null, [{ lentOn: "2026-12-01", quantity: 1, returns: [] }], "Grinder#0002");
    expect(message.startsWith("Grinder#0002 a 1 carte prêtée pendant le tournoi")).toBe(true);
    for (const tier of ["championnat national", "Grand Prix", "championnat continental"]) {
      expect(message).toContain(tier);
    }
  });

  it("une ligne qui court rencontre tout tournoi postérieur", () => {
    expect(loanRunsDuring({ lentOn: "2026-01-01", closedOn: null }, "2030-06-01", "2030-06-02")).toBe(true);
  });
});

describe("retard (D9) et date locale", () => {
  it("un prêt est en retard quand sa date prévue est strictement passée et qu'il reste des exemplaires", () => {
    expect(isLoanOverdue({ dueOn: "2026-12-10", outstanding: 1 }, "2026-12-11")).toBe(true);
    expect(isLoanOverdue({ dueOn: "2026-12-10", outstanding: 1 }, "2026-12-10")).toBe(false);
    expect(isLoanOverdue({ dueOn: "2026-12-10", outstanding: 0 }, "2026-12-11")).toBe(false);
    expect(isLoanOverdue({ dueOn: null, outstanding: 3 }, "2030-01-01")).toBe(false);
  });

  it("todayLocal donne le jour de calendrier de l'appareil, sans passer par l'UTC", () => {
    expect(todayLocal(new Date(2026, 11, 20, 23, 59, 59))).toBe("2026-12-20");
    expect(todayLocal(new Date(2026, 0, 5, 0, 0, 0))).toBe("2026-01-05");
  });
});
