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

    // Le pas « à supprimer » est dans la ligne cochée ; une ligne non cochée garde son nombre.
    expect(within(entryOf(1, "EN")).queryByTestId("stock-entry-remove-count")).not.toBeInTheDocument();
    expect(within(entryOf(1, "EN")).getByTestId("stock-entry-quantity")).toHaveTextContent("1");
    // Un seul exemplaire : le pas s'affiche aussi, bloqué sur 1/1.
    fireEvent.click(within(entryOf(1, "EN")).getByTestId("stock-entry-select"));
    const single = within(entryOf(1, "EN")).getByTestId("stock-entry-remove-count");
    expect(single).toHaveTextContent("1/1+à supprimer");
    expect(within(single).getAllByRole("button").every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(within(entryOf(1, "EN")).getByTestId("stock-entry-select"));
    const elanCount = within(entryOf(1, "FR")).getByTestId("stock-entry-remove-count");
    expect(within(elanCount).getByTestId("stock-entry-remove-value")).toHaveTextContent("4");
    // Au bureau, dans la colonne « Ex. », en version compacte.
    expect(within(entryOf(1, "FR")).getByTestId("stock-entry-quantity-cell")).toContainElement(elanCount);
    expect(elanCount).toHaveTextContent("4/4+à supprimer");
    expect(within(entryOf(1, "FR")).queryByTestId("stock-entry-quantity")).not.toBeInTheDocument();
    // Élan vital FR : 4 exemplaires, on n'en retire que 3.
    fireEvent.click(within(elanCount).getByRole("button", { name: "Retirer un exemplaire de moins de Élan vital (FR)" }));
    expect(within(elanCount).getByTestId("stock-entry-remove-value")).toHaveTextContent("3");
    expect(within(entryOf(3, "EN")).getByTestId("stock-entry-remove-value")).toHaveTextContent("2");

    fireEvent.click(screen.getByTestId("stock-select-remove"));
    const sheet = await screen.findByTestId("stock-bulk-remove");
    expect(within(sheet).getAllByTestId("stock-bulk-row")).toHaveLength(2);
    expect(within(sheet).getByTestId("stock-bulk-summary")).toHaveTextContent("2 lignes (5 exemplaires) sur 2 lignes sélectionnées");
    expect(rowOf(sheet, "1|FR|9")).toHaveTextContent("3/4 à supprimer");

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

  it("mobile : « Tout sélectionner » ; l'exemplaire libre d'une ligne jouée part, une ligne toute jouée reste", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveStock({ cardId: 3, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    const { key } = await runtime.actions.createDeck({ name: "Recette R20" });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    // Les deux lignes montrent leur deck : la projection des decks est lue.
    await waitFor(() => {
      for (const cardId of [1, 3]) {
        const symbols = within(entryOf(cardId, "FR")).getAllByTestId("stock-entry-zone-symbol");
        expect(symbols.some((symbol) => symbol.dataset.zone?.startsWith("deck:"))).toBe(true);
      }
    });

    fireEvent.click(screen.getByTestId("stock-select-start"));
    fireEvent.click(screen.getByTestId("stock-select-all"));
    expect(screen.getByTestId("stock-select-count")).toHaveTextContent("2 lignes sélectionnées");
    // Élan vital : 2 possédés, 1 joué, 1 libre à supprimer ; la carte 3, toute jouée, n'a pas de pas.
    expect(within(entryOf(1, "FR")).getByTestId("stock-entry-remove-count")).toHaveTextContent("1/1+à supprimer");
    expect(within(entryOf(3, "FR")).queryByTestId("stock-entry-remove-count")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-select-remove"));
    const sheet = await screen.findByTestId("stock-bulk-remove");

    const partial = rowOf(sheet, "1|FR|9");
    expect(within(partial).getByTestId("stock-bulk-check")).toBeChecked();
    expect(partial).toHaveTextContent("1 exemplaire à supprimer");
    expect(within(partial).getByTestId("stock-bulk-kept")).toHaveTextContent(
      "1 exemplaire joué dans « Recette R20 » reste en collection.",
    );
    const played = within(rowOf(sheet, "3|FR|9")).getByTestId("stock-bulk-check") as HTMLInputElement;
    expect(played).toBeDisabled();
    expect(played.checked).toBe(false);
    expect(within(rowOf(sheet, "3|FR|9")).getByTestId("stock-bulk-kept")).toHaveTextContent(
      "Gardée : 1 exemplaire, joué dans « Recette R20 ».",
    );
    expect(within(sheet).getByTestId("stock-bulk-kept-count")).toHaveTextContent(
      "1 ligne ne peut pas partir : tous ses exemplaires sont joués dans un deck.",
    );

    fireEvent.click(within(sheet).getByTestId("stock-bulk-submit"));
    fireEvent.click(within(sheet).getByTestId("stock-bulk-confirm"));
    await waitFor(() => expect(screen.queryByTestId("stock-bulk-remove")).not.toBeInTheDocument());
    const written = (await runtime.outbox.list()).filter((entry) => entry.type.startsWith("stock."));
    expect(written.slice(2).map((entry) => entry.operation)).toEqual([
      expect.objectContaining({
        type: "stock.upsert",
        data: expect.objectContaining({ card_id: 1, language_code: "FR", quantity_owned: 1 }),
      }),
    ]);
  });

  it("mobile : le pas « à retirer » remplace celui des exemplaires ; décocher la ligne le remet à tous", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
    const entry = await screen.findByTestId("stock-entry");
    expect(within(entry).getByRole("group", { name: "Exemplaires de Élan vital (FR)" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("stock-select-start"));
    expect(within(entry).queryByRole("group", { name: "Exemplaires de Élan vital (FR)" })).not.toBeInTheDocument();
    fireEvent.click(within(entry).getByTestId("stock-entry-select"));
    const count = within(entry).getByRole("group", { name: "Exemplaires à retirer de Élan vital (FR)" });
    expect(within(count).getByRole("button", { name: "Retirer un exemplaire de plus de Élan vital (FR)" })).toBeDisabled();
    fireEvent.click(within(count).getByRole("button", { name: "Retirer un exemplaire de moins de Élan vital (FR)" }));
    fireEvent.click(within(count).getByRole("button", { name: "Retirer un exemplaire de moins de Élan vital (FR)" }));
    expect(within(count).getByTestId("stock-entry-remove-value")).toHaveTextContent("1");
    expect(count).toHaveTextContent("1/3+à supprimer");
    expect(within(count).getByRole("button", { name: "Retirer un exemplaire de moins de Élan vital (FR)" })).toBeDisabled();

    fireEvent.click(within(count).getByRole("button", { name: "Retirer un exemplaire de plus de Élan vital (FR)" }));
    expect(within(count).getByTestId("stock-entry-remove-value")).toHaveTextContent("2");
    fireEvent.click(within(entry).getByTestId("stock-entry-select"));
    expect(within(entry).queryByTestId("stock-entry-remove-count")).not.toBeInTheDocument();
    fireEvent.click(within(entry).getByTestId("stock-entry-select"));
    expect(within(entry).getByTestId("stock-entry-remove-value")).toHaveTextContent("3");
    expect(await runtime.outbox.list()).toHaveLength(1);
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
