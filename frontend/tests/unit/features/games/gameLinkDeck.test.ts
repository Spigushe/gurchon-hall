import { describe, expect, it } from "vitest";
import { buildCardIndex, type ImportCard } from "../../../../src/features/decks/import";
import { matchGameDeck } from "../../../../src/features/games/gameLinkDeck";
import type { DeckVersionRow, LocalDeck, LocalDeckCard } from "../../../../src/offline/vtes";

/** Carte `n` : identifiant `n`, VEKN `100000 + n`. */
const index = buildCardIndex(
  [1, 2, 3].map((id) => ({ id, veknId: 100000 + id, name: `Carte ${id}` }) as ImportCard),
);

const deck = (id: number, vdbDeckId: string | null = null): LocalDeck =>
  ({ id, key: `id:${id}`, name: `Deck ${id}`, vdbDeckId }) as LocalDeck;

const line = (cardId: number, quantity: number) => ({ cardId, quantity }) as LocalDeckCard;

/** Une liste par deck : la quantité de la carte 1 (deux lignes, comme deux langues). */
function match(
  quantities: number[],
  played: Array<[number, number]> | null,
  options: { gurchonId?: number; vdbDeckId?: string; linked?: number[]; versions?: DeckVersionRow[] } = {},
) {
  const decks = quantities.map((_, at) => deck(at + 1, options.linked?.includes(at + 1) ? "abc" : null));
  return matchGameDeck({
    link: {
      origin: { gurchonId: options.gurchonId ?? null, vdbDeckId: options.vdbDeckId ?? null },
      deck: played ? new Map(played) : null,
    },
    decks,
    cardsByDeck: new Map(decks.map((d, at) => [d.key, [line(1, quantities[at] - 1), line(1, 1)]])),
    versions: options.versions ?? [],
    index,
  });
}

describe("matchGameDeck", () => {
  it("prend la référence d'abord et avertit si la liste est loin", () => {
    const result = match([40, 20], [[100001, 20]], { gurchonId: 1 });
    expect(result).toMatchObject({ by: "reference", distance: 20, farWarning: true });
    expect(result.deck?.id).toBe(1);
    expect(result.changes?.changed).toEqual([{ cardId: 1, name: "Carte 1", from: 40, to: 20 }]);
  });

  it("départage les decks d'un même identifiant VDB, ou laisse choisir", () => {
    const options = { gurchonId: 99, vdbDeckId: "abc", linked: [1, 2] };
    expect(match([40, 20], [[100001, 20]], options).deck?.id).toBe(2);
    expect(match([20, 20], [[100001, 20]], options)).toMatchObject({ by: "ambiguous", deck: null });
    expect(match([20, 20], null, options)).toMatchObject({ by: "ambiguous", compared: false });
  });

  it("applique les seuils à la liste seule", () => {
    expect(match([20, 60], [[100001, 20]]).by).toBe("identical");
    expect(match([20, 40], [[100001, 24]])).toMatchObject({ by: "near", distance: 4 });
    expect(match([20, 28], [[100001, 22]]).by).toBe("ambiguous");
    expect(match([20, 20], [[100001, 20]]).by).toBe("ambiguous");
    const far = match([60, 40], [[100001, 20]]);
    expect(far).toMatchObject({ by: "unknown", deck: null });
    expect(far.candidates.map((candidate) => candidate.deck.id)).toEqual([2, 1]);
  });

  it("reconnaît une version jouée plus ancienne", () => {
    const versions = [{ deckId: 1, cards: [{ cardId: 1, quantity: 20 }] } as DeckVersionRow];
    const result = match([60], [[100001, 20]], { versions });
    expect(result).toMatchObject({ by: "identical", distance: 40, farWarning: false });
  });

  it("n'envoie pas de liste avec une carte inconnue, qui compte dans la distance", () => {
    const result = match([20], [[100001, 20], [999999, 2]]);
    expect(result).toMatchObject({ by: "near", distance: 2, played: null, changes: null, unknownVeknIds: [999999] });
  });
});
