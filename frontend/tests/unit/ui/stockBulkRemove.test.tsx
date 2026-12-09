import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "./harness";

/** Ouvre la feuille de suppression groupée depuis la Collection. */
async function openBulk() {
  fireEvent.click(await screen.findByTestId("stock-bulk-open"));
  return screen.findByTestId("stock-bulk-remove");
}

const rowOf = (sheet: HTMLElement, key: string) =>
  within(sheet)
    .getAllByTestId("stock-bulk-row")
    .find((row) => row.dataset.lineKey === key)!;

describe("collection : suppression groupée", () => {
  it("retire les lignes affichées après filtrage, sauf celles qu'on décoche, hors ligne", async () => {
    const { runtime, ui } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 3 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "ÉLAN" } });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    expect(screen.getByTestId("stock-bulk-open")).toHaveTextContent("Supprimer les 2 lignes affichées");

    const sheet = await openBulk();
    expect(within(sheet).getAllByTestId("stock-bulk-row")).toHaveLength(2);
    expect(within(sheet).getAllByTestId("stock-bulk-check").every((box) => (box as HTMLInputElement).checked)).toBe(true);
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("2 lignes (5 exemplaires) sur 2 lignes");

    // On garde la ligne française.
    fireEvent.click(within(rowOf(sheet, "1|FR|9")).getByTestId("stock-bulk-check"));
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("1 ligne (3 exemplaires)");

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    expect(await runtime.outbox.list()).toHaveLength(3); // pas encore : il faut confirmer
    expect(within(sheet).getByTestId("stock-bulk-warning")).toHaveTextContent("Supprimer 1 ligne (3 exemplaires) ?");
    fireEvent.click(within(sheet).getByTestId("stock-bulk-confirm"));

    await waitFor(() => expect(screen.queryByTestId("stock-bulk-remove")).not.toBeInTheDocument());
    const queued = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(queued.map((operation) => operation.type)).toEqual([
      "stock.upsert",
      "stock.upsert",
      "stock.upsert",
      "stock.delete",
    ]);
    expect(queued[3]).toMatchObject({ card_id: 1, language_code: "EN", card_set_id: 9 });
    expect(ui.requests).toEqual([]);

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "" } });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
  });

  it("« Garder » referme la confirmation sans rien écrire ; « Tout décocher » désactive la suppression", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await screen.findByTestId("stock-entry");
    expect(screen.getByTestId("stock-bulk-open")).toHaveTextContent("Supprimer la ligne affichée");

    const sheet = await openBulk();
    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    fireEvent.click(within(sheet).getByTestId("stock-bulk-cancel"));
    expect(within(sheet).queryByTestId("stock-bulk-confirm")).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByTestId("stock-bulk-select-none"));
    expect(within(sheet).getByTestId("stock-bulk-submit")).toBeDisabled();
    fireEvent.click(within(sheet).getByTestId("stock-bulk-select-all"));
    expect(within(sheet).getByTestId("stock-bulk-submit")).toBeEnabled();
    expect(await runtime.outbox.list()).toHaveLength(1);
  });

  it("une ligne dont un deck joue des exemplaires ne peut pas être cochée", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    const { key } = await runtime.actions.createDeck({ name: "Joué" });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    // Le deck se lit en même temps que la collection, mais pas forcément au même rendu.
    await waitFor(() =>
      expect(
        screen
          .getAllByTestId("stock-entry-zone-symbol")
          .some((symbol) => symbol.dataset.zone?.startsWith("deck:")),
      ).toBe(true),
    );

    const sheet = await openBulk();
    const played = within(rowOf(sheet, "1|FR|9")).getByTestId("stock-bulk-check") as HTMLInputElement;
    expect(played).toBeDisabled();
    expect(played.checked).toBe(false);
    expect(within(rowOf(sheet, "1|FR|9")).getByTestId("stock-bulk-kept")).toHaveTextContent("un deck en joue");
    expect(within(sheet).getByTestId("stock-bulk-kept-count")).toHaveTextContent("1 ligne ne peut pas partir");

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    fireEvent.click(within(sheet).getByTestId("stock-bulk-confirm"));
    await waitFor(() => expect(screen.queryByTestId("stock-bulk-remove")).not.toBeInTheDocument());
    const deletes = (await runtime.outbox.list()).filter((entry) => entry.type === "stock.delete");
    expect(deletes.map((entry) => entry.operation)).toEqual([expect.objectContaining({ card_id: 3 })]);
  });

  it("pas de bouton quand la collection est vide", async () => {
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    await screen.findByTestId("stock-empty");
    expect(screen.queryByTestId("stock-bulk-open")).not.toBeInTheDocument();
  });
});
