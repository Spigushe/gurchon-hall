import { describe, expect, it } from "vitest";
import { errorKey, translateRefusal, translateRejection } from "../../../src/i18n/refusal";
import { legalityReasons } from "../../../src/features/decks/useDeckLegality";
import { describeErrorBody, toVerdict } from "../../../src/offline/vtes/transport";

// The suite runs in French (`tests/setup.ts`).
const NAMED = "Un lieu nommé « Club » existe déjà.";

describe("translateRefusal", () => {
  it("builds the key from the code", () => {
    expect(errorKey("venue_name_taken")).toBe("errors.venueNameTaken");
  });

  it("translates a known code, from `reason` or `code`", () => {
    const params = { name: "Club" };
    expect(translateRefusal({ reason: "venue_name_taken", params, message: "en" })).toBe(NAMED);
    expect(translateRefusal({ code: "venue_name_taken", params, message: "en" })).toBe(NAMED);
  });

  it("falls back on the English message: unknown code, no code, missing value", () => {
    expect(translateRefusal({ code: "nothing_known", message: "Nope." })).toBe("Nope.");
    expect(translateRefusal({ message: "Nope." })).toBe("Nope.");
    expect(translateRefusal({ code: "venue_name_taken", message: "Nope." })).toBe("Nope.");
  });

  it("joins the causes with a line feed, each with its own fallback", () => {
    const causes = [
      { code: "venue_name_taken", params: { name: "Club" }, message: "en" },
      { code: null, message: "Plain." },
    ];
    expect(translateRefusal({ reason: "several_reasons", causes, message: "all" })).toBe(`${NAMED}\nPlain.`);
  });

  it("picks the plural form by the count, and labels enumerated params", () => {
    expect(translateRefusal({ code: "several_reasons", params: { count: 2 } })).toBe("Refusé pour 2 motifs.");
    expect(translateRefusal({ code: "several_reasons", params: { count: 1 } })).toBe("Refusé pour 1 motif.");
  });

  it("names what the server does not know: an unnamed deck, player or card", () => {
    const lent = translateRefusal({ code: "deck_has_lent_cards", params: { name: null, cards_count: 2 } });
    expect(lent).toMatch(/^Ce deck a 2 cartes prêtées pendant le tournoi/);
    expect(translateRefusal({ code: "opponent_score_not_tracked", params: { name: null } })).toMatch(
      /^Personne non nommée : /,
    );
    const line = { card_name: null, card_id: 12, language_code: "FR", card_set_abbrev: null, card_set_id: 3 };
    expect(translateRefusal({ code: "loan_line_changed_no_deck", params: line })).toBe(
      "Ligne changée : carte nº 12 (FR · extension nº 3), sans deck.",
    );
  });

  it("never reads the verdict family of a queue entry as a key", () => {
    const rejection = { code: "several_reasons", params: { count: 2 }, message: "Old row." };
    expect(translateRejection(rejection)).toBe("Old row.");
  });
});

describe("refusals on the wire", () => {
  it("translates an online error body, and a service 422 through `ctx`", () => {
    const code = "venue_name_taken";
    expect(describeErrorBody({ detail: "en", code, params: { name: "Club" } })).toBe(NAMED);
    const detail = [{ loc: ["body", "name"], msg: "en", type: "value_error", ctx: { code, params: { name: "Club" } } }];
    expect(describeErrorBody({ detail })).toBe(NAMED);
    expect(describeErrorBody({ detail: [{ loc: ["body", "name"], msg: "short", type: "x" }] })).toBe(
      "body.name : short",
    );
  });

  it("keeps reason, params and causes in the verdict, and nothing when absent", () => {
    const base = { operation_id: "o", type: "venue.create", outcome: "rejected", client_ref: null, resource: null };
    const error = { code: "conflict", message: "en", reason: "venue_name_taken", params: { name: "Club" }, causes: null };
    expect(toVerdict({ ...base, error } as never).error).toEqual({
      code: "conflict",
      message: "en",
      reason: "venue_name_taken",
      params: { name: "Club" },
    });
    expect(toVerdict({ ...base, error: { code: "conflict", message: "en" } } as never).error).toEqual({
      code: "conflict",
      message: "en",
    });
  });
});

describe("the reasons of a legality verdict", () => {
  const detail = { code: "crypt_too_small", params: { cards_count: 11, minimum: 12 }, message: "Crypt too small." };

  it("are translated from their code, else shown as the server wrote them", () => {
    expect(legalityReasons({ issues: ["Crypt too small."], issue_details: [detail] })).toEqual([
      "Crypte trop petite : 11 cartes, 12 minimum.",
    ]);
    expect(legalityReasons({ issues: ["Old server."], issue_details: [] })).toEqual(["Old server."]);
  });
});
