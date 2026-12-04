import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderApp } from "./harness";

/**
 * Lot 14, D2 : la feuille d'une ligne (un bloc par rangement, decks en lecture,
 * « Déplacer… », « Ajouter dans un autre rangement »), le transfert borné, et le
 * champ « Rangement » de la création d'une entrée et du versement d'un produit.
 * Hors ligne : tout passe par la file, jamais par l'API.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}
afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;
type Op = { type: string; data: Record<string, unknown> };

/**
 * Carte (1, FR) : 3 dans « Non rangé », 2 dans le classeur « Échanges », dont 2
 * jouées par le deck « Banu Princes » (prises dans « Non rangé », il y reste 1 libre).
 * « Boîte rouge » est vide. La carte (2, FR) n'est que dans le classeur (2 exemplaires).
 */
async function seed({ runtime }: Pick<App, "runtime">) {
  const binder = await runtime.actions.createInventory({ name: "Échanges", kind: "binder", icon: "handshake", color: "blue" });
  const box = await runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
  await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
  await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
  await runtime.actions.saveStock({ cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
  const deck = await runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
  await runtime.actions.saveDeckCard(deck.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, proxyQuantity: 0 });
  return { binderKey: binder.key, boxKey: box.key, deckKey: deck.key };
}

async function openLine(width: number, cardId = "1") {
  setViewportWidth(width);
  const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
  const data = await seed(app);
  await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
  await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
  fireEvent.click(within(rowOf(cardId)).getByRole("button", { name: /Modifier/ }));
  await screen.findByTestId("stock-form");
  await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory").length).toBeGreaterThan(0));
  return { ...app, ...data };
}

const rowOf = (cardId: string) =>
  screen.getAllByTestId("stock-entry").find((row) => row.getAttribute("data-card-id") === cardId)!;

const queued = async (app: App) => (await app.runtime.outbox.list()).map((entry) => entry.operation as unknown as Op);
const blockOf = (name: string) =>
  screen.getAllByTestId("stock-line-inventory").find((block) => within(block).getByTestId("stock-line-inventory-name").textContent === name)!;

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("feuille d'une ligne (%s)", (_label, width) => {
  it("détaille chaque rangement (quantité, notes, libres) et chaque deck avec son lien", async () => {
    await openLine(width);
    const blocks = screen.getAllByTestId("stock-line-inventory");
    expect(blocks.map((block) => within(block).getByTestId("stock-line-inventory-name").textContent)).toEqual(["Non rangé", "Échanges"]);
    expect(within(blockOf("Non rangé")).getByTestId("stock-line-inventory-free")).toHaveTextContent("1 libre sur 3");
    expect(within(blockOf("Non rangé")).getByLabelText("Exemplaires possédés")).toHaveValue(3);
    expect(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés")).toHaveValue(2);
    const deck = within(screen.getByTestId("stock-line-decks")).getByTestId("stock-line-deck");
    expect(deck).toHaveTextContent("Banu Princes");
    expect(deck).toHaveTextContent("2 joués");
    expect(within(deck).getByTestId("stock-line-deck-link").getAttribute("href")).toMatch(/^#\/decks\/ref:/);
    expect(screen.queryByTestId("stock-form-scope")).not.toBeInTheDocument();
  });

  it("le surtitre dit « Dans ma collection », plus « Modifier une entrée », et l'aide parle d'une ligne", async () => {
    await openLine(width);
    expect(document.body).toHaveTextContent("Dans ma collection");
    expect(document.body).not.toHaveTextContent("Modifier une entrée");
    expect(document.body).not.toHaveTextContent("autre entrée");
    expect(screen.getByText("Pour une autre langue ou une autre extension, ajoutez une nouvelle ligne.")).toBeInTheDocument();
  });

  it("n'écrit que le bloc modifié, dans son rangement ; « Non rangé » s'omet", async () => {
    const app = await openLine(width);
    const before = (await queued(app)).length;
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés"), { target: { value: "4" } });
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Notes"), { target: { value: "foil" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(before);
    expect(ops).toHaveLength(1);
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 4, notes: "foil", inventory: { client_ref: expect.any(String) } });
    expect(app.server.state.requests).toEqual([]);

    // Le bloc « Non rangé » seul : aucune désignation de rangement.
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    fireEvent.change(within(blockOf("Non rangé")).getByLabelText("Exemplaires possédés"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const last = (await queued(app)).at(-1)!;
    expect(last.data).toMatchObject({ quantity_owned: 4 });
    expect(last.data).not.toHaveProperty("inventory");
  });

  it("refuse une baisse sous ce que les decks jouent, sans rien mettre en file", async () => {
    const app = await openLine(width);
    const before = (await queued(app)).length;
    const input = within(blockOf("Non rangé")).getByLabelText("Exemplaires possédés");
    expect(input).toHaveAttribute("min", "2");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("2 exemplaires sont joués par des decks");
    expect((await queued(app)).length).toBe(before);
  });

  it("retire l'entrée d'un rangement après confirmation ; refusé tant que des decks y puisent", async () => {
    const app = await openLine(width);
    expect(within(blockOf("Non rangé")).getByTestId("stock-entry-delete")).toBeDisabled();
    fireEvent.click(within(blockOf("Échanges")).getByTestId("stock-entry-delete"));
    fireEvent.click(within(blockOf("Échanges")).getByTestId("stock-entry-delete-confirm"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const last = (await queued(app)).at(-1)!;
    expect(last.type).toBe("stock.delete");
  });

  it("« Ajouter dans un autre rangement » écrit dans le rangement choisi, et la feuille reste ouverte tant qu'il reste des exemplaires non rangés", async () => {
    const app = await openLine(width);
    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("Choisissez le rangement");
    const select = screen.getByTestId("stock-line-extra-inventory") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(["Choisir un rangement…", "Boîte rouge"]);
    fireEvent.change(select, { target: { value: app.boxKey } });
    fireEvent.change(within(screen.getByTestId("stock-line-extra")).getByLabelText("Exemplaires à ranger"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () => expect((await queued(app)).at(-1)!.data).toMatchObject({ quantity_owned: 2, inventory: { client_ref: app.boxKey.slice(4) } }));
    // Il reste 3 exemplaires dans « Non rangé » : la feuille reste ouverte, sur la ligne à jour.
    await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(3));
    expect(screen.getByTestId("stock-form")).toBeInTheDocument();
    expect(screen.queryByTestId("stock-line-extra")).not.toBeInTheDocument();
    expect(within(blockOf("Boîte rouge")).getByLabelText("Exemplaires possédés")).toHaveValue(2);
  });
});

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("transfert (%s)", (_label, width) => {
  const openTransfer = async (name: string) => {
    fireEvent.click(within(blockOf(name)).getByTestId("stock-line-move"));
    return screen.findByTestId("stock-transfer-form");
  };

  it("une seule opération stock.transfer ; la feuille de la ligne reste ouverte tant qu'il reste des exemplaires non rangés", async () => {
    const app = await openLine(width);
    const before = (await queued(app)).length;
    const form = await openTransfer("Échanges");
    const destination = within(form).getByTestId("stock-transfer-destination") as HTMLSelectElement;
    // Tout autre rangement, y compris un rangement créé hors ligne (clé `ref:`) ; « Non rangé » est provisoire.
    expect(Array.from(destination.options).map((option) => [option.textContent, option.disabled])).toEqual([
      ["Choisir un rangement…", false],
      ["Non rangé (en cours de lecture)", true],
      ["Boîte rouge", false],
    ]);
    fireEvent.change(destination, { target: { value: app.boxKey } });
    fireEvent.change(within(form).getByLabelText("Exemplaires à déplacer"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-transfer-submit"));

    await waitFor(() => expect(screen.queryByTestId("stock-transfer-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(before);
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("stock.transfer");
    expect(ops[0].data).toMatchObject({
      source: { client_ref: app.binderKey.slice(4) },
      destination: { client_ref: app.boxKey.slice(4) },
      card_id: 1,
      quantity: 1,
    });
    // Exigence : 3 exemplaires restent dans « Non rangé », la feuille de la ligne reste ouverte, quantités relues.
    expect(await screen.findByTestId("stock-form")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(3));
    expect(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés")).toHaveValue(1);
    expect(within(blockOf("Boîte rouge")).getByLabelText("Exemplaires possédés")).toHaveValue(1);
    expect(app.server.state.requests).toEqual([]);
  });

  it("la quantité est bornée par le disponible à la source, avec le rappel des decks", async () => {
    const app = await openLine(width);
    const form = await openTransfer("Échanges");
    expect(within(form).getByLabelText("Exemplaires à déplacer")).toHaveAttribute("max", "2");
    fireEvent.change(within(form).getByTestId("stock-transfer-destination"), { target: { value: app.boxKey } });
    fireEvent.change(within(form).getByLabelText("Exemplaires à déplacer"), { target: { value: "3" } });
    const before = (await queued(app)).length;
    fireEvent.click(screen.getByTestId("stock-transfer-submit"));
    expect(await screen.findByTestId("stock-transfer-error")).toHaveTextContent("Au plus 2 exemplaires");
    expect((await queued(app)).length).toBe(before);
  });

  it("sans exemplaire non rangé, la feuille se ferme après le transfert", async () => {
    const app = await openLine(width, "2");
    expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(1);
    const form = await openTransfer("Échanges");
    fireEvent.change(within(form).getByTestId("stock-transfer-destination"), { target: { value: app.boxKey } });
    fireEvent.change(within(form).getByLabelText("Exemplaires à déplacer"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-transfer-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    expect((await queued(app)).at(-1)!.type).toBe("stock.transfer");
  });

  it("désactivé depuis « Non rangé » tant que sa clé est provisoire", async () => {
    await openLine(width);
    const move = within(blockOf("Non rangé")).getByTestId("stock-line-move");
    expect(move).toBeDisabled();
    expect(move).toHaveAttribute("title", "Les rangements sont en cours de lecture");
  });
});

describe("double-clic d'une ligne répartie (bureau)", () => {
  it("ouvre la feuille de la ligne, sans édition en place", async () => {
    await openLine(1440);
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    fireEvent.doubleClick(within(rowOf("1")).getByTestId("stock-entry-quantity-cell"));
    expect(await screen.findByTestId("stock-form")).toBeInTheDocument();
    expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(2);
    expect(screen.queryByTestId("stock-table-qty-input")).not.toBeInTheDocument();
  });
});

describe("champ « Rangement » (création et versement)", () => {
  const openCreate = async (hash: string) => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash, catalog: true });
    const data = await seed(app);
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    return { ...app, ...data };
  };
  const pickCard = async () => {
    const form = screen.getByTestId("stock-form");
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    await within(form).findByTestId("stock-form-card");
  };

  it("« Non rangé » par défaut, omis de l'opération", async () => {
    const app = await openCreate("#/collection");
    fireEvent.click(screen.getByTestId("stock-add"));
    await screen.findByTestId("stock-form");
    await waitFor(() => expect(screen.getByTestId("stock-form-inventory")).toHaveDisplayValue("Non rangé"));
    await pickCard();
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () => expect((await queued(app)).at(-1)!.type).toBe("stock.upsert"));
    expect((await queued(app)).at(-1)!.data).not.toHaveProperty("inventory");
  });

  it("le rangement filtré est proposé d'emblée, et partent dans l'opération", async () => {
    const app = await openCreate("#/collection");
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    const filter = await screen.findByTestId("stock-inventory-filter");
    await waitFor(() => expect(Array.from((filter as HTMLSelectElement).options).some((o) => o.value === app.boxKey)).toBe(true));
    fireEvent.change(filter, { target: { value: app.boxKey } });
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    fireEvent.click(await screen.findByTestId("stock-empty-add"));
    await screen.findByTestId("stock-form");
    await waitFor(() => expect(screen.getByTestId("stock-form-inventory")).toHaveDisplayValue("Boîte rouge"));
    await pickCard();
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () =>
      expect((await queued(app)).at(-1)!.data).toMatchObject({ card_id: 1, inventory: { client_ref: app.boxKey.slice(4) } }),
    );
  });

  it("l'état vide d'un rangement filtré propose d'ajouter ou de déplacer des cartes ici", async () => {
    const app = await openCreate("#/collection");
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    const filter = await screen.findByTestId("stock-inventory-filter");
    await waitFor(() => expect(Array.from((filter as HTMLSelectElement).options).some((o) => o.value === app.boxKey)).toBe(true));
    fireEvent.change(filter, { target: { value: app.boxKey } });
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    expect(await screen.findByTestId("stock-empty-add")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-empty-move"));
    await waitFor(() => expect(screen.getByTestId("stock-move-hint")).toHaveTextContent("Déplacer des cartes vers « Boîte rouge »"));
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    fireEvent.click(within(rowOf("2")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    fireEvent.click(within(blockOf("Échanges")).getByTestId("stock-line-move"));
    const destination = await screen.findByTestId("stock-transfer-destination");
    expect(destination).toHaveValue(app.boxKey);
  });

  it("le versement d'un produit va dans le rangement choisi, « Non rangé » par défaut", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: true, hash: "#/collection", catalog: true });
    app.ui.bundles = [{ id: 7, card_set_id: 1, code: "PB", name: "Précon Brujah", size: 90, release_date: null }];
    const data = await seed(app);
    await app.settle();
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    fireEvent.click(screen.getByTestId("bundle-open"));
    const panel = await screen.findByTestId("bundle-deposit");
    const field = within(panel).getByTestId("bundle-inventory") as HTMLSelectElement;
    await waitFor(() => expect(field).toHaveDisplayValue("Non rangé"));
    await within(panel).findByRole("option", { name: "Précon Brujah (PB) · 90 cartes" });
    fireEvent.change(within(panel).getByLabelText("Produit"), { target: { value: "7" } });
    fireEvent.change(field, { target: { value: data.boxKey } });
    app.server.state.requests.length = 0;
    fireEvent.click(within(panel).getByTestId("bundle-submit"));
    await waitFor(() => expect(within(panel).getByTestId("bundle-feedback")).toHaveTextContent("enregistré"));
    await app.settle();
    const sent = app.server.state.requests.filter((r) => r.path === "/sync").map((r) => JSON.stringify(r.body)).join("");
    expect(sent).toContain('"bundle.deposit"');
    expect(sent).toMatch(/"inventory":\{"(inventory_id|client_ref)"/);
  });
});
