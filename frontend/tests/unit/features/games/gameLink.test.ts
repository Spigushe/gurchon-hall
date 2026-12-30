import { describe, expect, it } from "vitest";
import { gameLinkQueryOf, parseGameLink } from "../../../../src/features/games/gameLink";

const QUERY =
  "action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=5&siege=3&pv=2.5&gw=1&ref=g-h:42&vdb=7ba857a1c&deck=100059=1;100131=3";

const linkOf = (query: string) => {
  const read = parseGameLink(query);
  if (read.kind !== "link") throw new Error(read.kind);
  return read.link;
};

describe("parseGameLink", () => {
  it("lit un lien complet, encodé ou non", () => {
    const expected = {
      id: "85e4d8d6ff1bb3d1",
      playedAt: "2026-12-29T20:15:00Z",
      playerCount: 5,
      seat: 3,
      vp: 2.5,
      gameWin: true,
      origin: { gurchonId: 42, vdbDeckId: "7ba857a1c" },
      deck: new Map([
        [100059, 1],
        [100131, 3],
      ]),
    };
    expect(linkOf(QUERY)).toEqual(expected);
    expect(linkOf(QUERY.replace("100059=1;100131=3", "100059%3D1%3B100131%3D3"))).toEqual(expected);
  });

  it("laisse vides les champs abîmés sans annuler les autres", () => {
    const link = linkOf("action=nouvelle&v=1&id=XYZ&le=hier&joueurs=3&siege=4&pv=2,5&gw=oui&ref=vdb:abc");
    expect(link).toEqual({
      id: null,
      playedAt: null,
      playerCount: 3,
      seat: null,
      vp: null,
      gameWin: null,
      origin: { gurchonId: null, vdbDeckId: "abc" },
      deck: null,
    });
  });

  it("ignore en entier une liste abîmée", () => {
    for (const deck of ["100059=1;100131=", "100059=0", ";"]) {
      expect(linkOf(`action=nouvelle&v=1&deck=${deck}`).deck).toBeNull();
    }
  });

  it("distingue le lien ordinaire et la version inconnue", () => {
    expect(parseGameLink("action=nouvelle")).toEqual({ kind: "none" });
    expect(parseGameLink("action=nouvelle&v=2")).toEqual({ kind: "unsupported", version: "2" });
  });
});

describe("gameLinkQueryOf", () => {
  it("retrouve la query d'un lien collé, rien d'autre", () => {
    expect(gameLinkQueryOf(`  https://gurchon.spigushe.com/#/parties?${QUERY}\n`)).toBe(QUERY);
    expect(gameLinkQueryOf("bonjour")).toBeNull();
    expect(gameLinkQueryOf("https://gurchon.spigushe.com/#/decks/id:42?deck=1=1")).toBeNull();
    expect(gameLinkQueryOf("https://gurchon.spigushe.com/#/parties?action=nouvelle")).toBeNull();
  });
});
