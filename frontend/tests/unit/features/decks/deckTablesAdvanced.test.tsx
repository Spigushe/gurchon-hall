import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildDeckTables, type DeckCardFacts } from "../../../../src/features/decks/deckTablesModel";
import { DeckTables } from "../../../../src/features/decks/DeckTables";
import type { LocalDeckCard } from "../../../../src/offline/vtes";
import { crypt, mirrorRows } from "../../offline/fixtures/syntheticCatalog";

// Retour de recette (staging, v2.2) : un vampire advanced porte l'icône ADV à côté de son nom.

const line = (cardId: number, setId: number): LocalDeckCard => ({
  cardId,
  languageCode: "EN",
  cardSetId: setId,
  quantity: 1,
  proxyQuantity: 0,
  cardName: null,
  pending: false,
});

function tables() {
  const items = [
    crypt({ id: 1, name: "Nefertiti", capacity: 8, group: "G5", clan: "Follower of Set", advanced: true }),
    crypt({ id: 2, name: "Theo Bell", capacity: 7, group: "G2", clan: "Brujah" }),
  ];
  const { cards, details } = mirrorRows(items);
  const facts = new Map<number, DeckCardFacts>(cards.map((card, index) => [card.id, { card, details: details[index] }]));
  return buildDeckTables([line(1, 1), line(2, 2)], facts);
}

describe("icône ADV dans les tableaux de deck", () => {
  it("s'affiche sur une ligne advanced, avec son libellé accessible, et pas sur une ligne normale", () => {
    render(<DeckTables tables={tables()} showProxies={false} />);
    const rows = screen.getAllByTestId("deck-card");
    const advanced = rows.find((row) => row.textContent?.includes("Nefertiti")) as HTMLElement;
    const normal = rows.find((row) => row.textContent?.includes("Theo Bell")) as HTMLElement;
    expect(within(advanced).getByRole("img", { name: "Advanced" })).toBeInTheDocument();
    expect(within(normal).queryByRole("img", { name: "Advanced" })).not.toBeInTheDocument();
  });
});
