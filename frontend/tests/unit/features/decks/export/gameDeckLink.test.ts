import { describe, expect, it } from "vitest";
import { gameDeckLink } from "../../../../../src/features/decks/export/gameDeckLink";

const veknIds = new Map([
  [1, 100131],
  [2, 100059],
]);
const build = (id: number | null, lines: Array<{ cardId: number; quantity: number }>) =>
  gameDeckLink("https://g.test", "/", { id, name: "A & B#1", vdbDeckId: "abc" }, lines, (cardId) =>
    veknIds.get(cardId),
  );

describe("gameDeckLink", () => {
  it("additionne par identifiant VEKN, trie et encode le nom", () => {
    const lines = [
      { cardId: 1, quantity: 2 },
      { cardId: 2, quantity: 1 },
      { cardId: 1, quantity: 1 },
      { cardId: 2, quantity: 0 },
    ];
    expect(build(42, lines)).toBe(
      "https://g.test/#/decks/id:42?vdb=abc&nom=A%20%26%20B%231&deck=100059=1;100131=3",
    );
  });

  it("ne rend rien sans identifiant serveur, sans carte ou avec une carte inconnue", () => {
    expect(build(null, [{ cardId: 1, quantity: 1 }])).toBeNull();
    expect(build(42, [])).toBeNull();
    expect(build(42, [{ cardId: 9, quantity: 1 }])).toBeNull();
  });
});
