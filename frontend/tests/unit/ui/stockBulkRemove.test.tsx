import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderApp } from "./harness";

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => {
  setViewportWidth(1024);
});

const rowOf = (sheet: HTMLElement, key: string) =>
  within(sheet)
    .getAllByTestId("stock-bulk-row")
    .find((row) => row.dataset.lineKey === key)!;

const entryOf = (cardId: number, language: string) =>
  screen
    .getAllByTestId("stock-entry")
    .find((entry) => entry.dataset.cardId === String(cardId) && entry.dataset.language === language)!;

/** Attend qu'une ligne montre la zone d'un deck : la projection des decks arrive parfois un rendu plus tard. */
async function waitForDeckZone() {
  await waitFor(() =>
    expect(
      screen.getAllByTestId("stock-entry-zone-symbol").some((symbol) => symbol.dataset.zone?.startsWith("deck:")),
    ).toBe(true),
  );
}

describe("collection : supprimer les lignes affichées", () => {
  it("n'est proposé que sous une recherche, un filtre ou un rangement", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await screen.findByTestId("stock-entry");
    expect(screen.queryByTestId("stock-bulk-open")).not.toBeInTheDocument();
    expect(screen.getByTestId("stock-select-start")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "elan" } });
    expect(await screen.findByTestId("stock-bulk-open")).toHaveTextContent("Supprimer la ligne affichée");
  });

  it("retire les lignes affichées après filtrage, sauf celles qu'on décoche, hors ligne", async () => {
    const { runtime, ui } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 3 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "ÉLAN" } });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    fireEvent.click(await screen.findByTestId("stock-bulk-open"));
    const sheet = await screen.findByTestId("stock-bulk-remove");
    expect(within(sheet).getAllByTestId("stock-bulk-row")).toHaveLength(2);
    expect(within(sheet).getAllByTestId("stock-bulk-check").every((box) => (box as HTMLInputElement).checked)).toBe(true);
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("2 lignes (5 exemplaires) sur 2 lignes affichées");

    // On garde la ligne française.
    fireEvent.click(within(rowOf(sheet, "1|FR|9")).getByTestId("stock-bulk-check"));
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("1 ligne (3 exemplaires)");

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    expect(await runtime.outbox.list()).toHaveLength(3); // pas encore : il faut confirmer
    expect(within(sheet).getByTestId("stock-bulk-warning")).toHaveTextContent("Retirer 1 ligne (3 exemplaires)");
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
    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "elan" } });
    fireEvent.click(await screen.findByTestId("stock-bulk-open"));
    const sheet = await screen.findByTestId("stock-bulk-remove");

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    fireEvent.click(within(sheet).getByTestId("stock-bulk-cancel"));
    expect(within(sheet).queryByTestId("stock-bulk-confirm")).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByTestId("stock-bulk-select-none"));
    expect(within(sheet).getByTestId("stock-bulk-submit")).toBeDisabled();
    fireEvent.click(within(sheet).getByTestId("stock-bulk-select-all"));
    expect(within(sheet).getByTestId("stock-bulk-submit")).toBeEnabled();
    expect(await runtime.outbox.list()).toHaveLength(1);
  });
});

describe("collection : sélectionner des lignes à supprimer", () => {
  it("bureau : coche des lignes, retire une partie des exemplaires d'une ligne, puis quitte la sélection", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 4, notes: "abîmées" });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "EN", cardSetId: 9, quantityOwned: 2 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));

    fireEvent.click(screen.getByTestId("stock-select-start"));
    expect(screen.getByTestId("stock-select-remove")).toBeDisabled();
    // Le nom coche la ligne au lieu d'ouvrir sa feuille.
    fireEvent.click(within(entryOf(1, "FR")).getByRole("button", { name: "Sélectionner Élan vital (FR)" }));
    expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument();
    fireEvent.click(within(entryOf(3, "EN")).getByTestId("stock-entry-select"));
    expect(screen.getByTestId("stock-select-count")).toHaveTextContent("2 lignes sélectionnées");
    expect(entryOf(1, "FR")).toHaveAttribute("data-selected", "true");

    fireEvent.click(screen.getByTestId("stock-select-remove"));
    const sheet = await screen.findByTestId("stock-bulk-remove");
    expect(within(sheet).getAllByTestId("stock-bulk-row")).toHaveLength(2);
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("2 lignes (6 exemplaires) sur 2 lignes sélectionnées");

    // Élan vital FR : 4 exemplaires, on n'en retire que 3.
    const elan = rowOf(sheet, "1|FR|9");
    fireEvent.click(within(elan).getByRole("button", { name: "Retirer un exemplaire de moins de Élan vital (FR)" }));
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("2 lignes (5 exemplaires)");

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    fireEvent.click(within(sheet).getByTestId("stock-bulk-confirm"));
    await waitFor(() => expect(screen.queryByTestId("stock-bulk-remove")).not.toBeInTheDocument());

    const written = (await runtime.outbox.list()).slice(3).map((entry) => entry.operation);
    expect(written).toEqual([
      expect.objectContaining({
        type: "stock.upsert",
        data: expect.objectContaining({ card_id: 1, language_code: "FR", quantity_owned: 1, notes: "abîmées" }),
      }),
      expect.objectContaining({ type: "stock.delete", card_id: 3, language_code: "EN" }),
    ]);
    // La sélection est quittée : les noms rouvrent leur feuille.
    expect(screen.queryByTestId("stock-select-bar")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    expect(within(entryOf(1, "FR")).getByTestId("stock-entry-quantity")).toHaveTextContent("1");
  });

  it("mobile : « Tout sélectionner » prend les lignes affichées ; une ligne qu'un deck joue ne peut pas être cochée", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    const { key } = await runtime.actions.createDeck({ name: "Joué" });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    await waitForDeckZone();

    fireEvent.click(screen.getByTestId("stock-select-start"));
    fireEvent.click(screen.getByTestId("stock-select-all"));
    expect(screen.getByTestId("stock-select-count")).toHaveTextContent("2 lignes sélectionnées");
    fireEvent.click(screen.getByTestId("stock-select-remove"));
    const sheet = await screen.findByTestId("stock-bulk-remove");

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

  it("« Annuler » quitte la sélection sans rien écrire", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await screen.findByTestId("stock-entry");
    fireEvent.click(screen.getByTestId("stock-select-start"));
    fireEvent.click(screen.getByTestId("stock-entry-select"));
    fireEvent.click(screen.getByTestId("stock-select-stop"));
    expect(screen.queryByTestId("stock-entry-select")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-select-start"));
    expect(screen.getByTestId("stock-select-count")).toHaveTextContent("Aucune ligne sélectionnée");
    expect(await runtime.outbox.list()).toHaveLength(1);
  });

  it("pas de barre quand la collection est vide", async () => {
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    await screen.findByTestId("stock-empty");
    expect(screen.queryByTestId("stock-select-start")).not.toBeInTheDocument();
    expect(screen.queryByTestId("stock-bulk-open")).not.toBeInTheDocument();
  });
});
