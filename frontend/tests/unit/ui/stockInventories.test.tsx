import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CARDS, createFakeServer } from "../offline/fakeServer";
import { searchItem } from "../offline/fixtures/syntheticCatalog";
import { renderApp } from "./harness";

/**
 * Lot 14, D1 : la Collection en vue « Tout » (symboles et détail des zones,
 * filtres par rangement et par type, puces, état vide) et la feuille
 * « Rangements » (création, renommage, double confirmation de la suppression),
 * aux deux largeurs, hors ligne : tout s'écrit par la file, jamais par l'API.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

/**
 * Données de départ, écrites par la file : une carte (1, FR) à 3 en « Non rangé »
 * et 2 dans le classeur « Échanges », dont 2 jouées par le deck « Banu Princes » ;
 * une carte (2, FR) seulement dans le classeur.
 */
async function seed({ runtime }: Pick<App, "runtime">) {
  const binder = await runtime.actions.createInventory({
    name: "Échanges",
    kind: "binder",
    icon: "handshake",
    color: "blue",
  });
  await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
  await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
  await runtime.actions.saveStock({ cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 1, inventory: binder.key });
  const deck = await runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
  await runtime.actions.saveDeckCard(deck.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, proxyQuantity: 0 });
  return { binderKey: binder.key, deckKey: deck.key };
}

/** Choisit un rangement dans la feuille de filtres (ouverte), une fois son option arrivée dans la liste. */
async function chooseInventory(key: string) {
  const select = await screen.findByTestId("stock-inventory-filter");
  await waitFor(() =>
    expect(Array.from((select as HTMLSelectElement).options).some((option) => option.value === key)).toBe(true),
  );
  fireEvent.change(select, { target: { value: key } });
}

const rowOf = (cardId: string) =>
  screen.getAllByTestId("stock-entry").find((row) => row.getAttribute("data-card-id") === cardId)!;

async function renderCollection(width: number, hash = "#/collection") {
  setViewportWidth(width);
  const app = await renderApp({ online: false, hash, catalog: true });
  const data = await seed(app);
  await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(hash.includes("decks") ? 1 : 2));
  // Le deck et le classeur arrivent par des lectures locales distinctes : on attend les deux symboles.
  await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
  return { ...app, ...data };
}

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("Collection en vue « Tout » (%s)", (_label, width) => {
  it("une ligne par carte, le total possédé puis un symbole par rangement et par deck, « Non rangé » sans symbole", async () => {
    await renderCollection(width);
    expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("5");
    expect(rowOf("1")).toHaveAttribute("data-quantity", "5");
    const symbols = within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol");
    expect(symbols.map((symbol) => symbol.getAttribute("data-zone"))).toEqual([
      expect.stringMatching(/^inventory:ref:/),
      expect.stringMatching(/^deck:ref:/),
    ]);
    expect(within(symbols[0]).getByText((_c, node) => node?.getAttribute("data-icon") === "handshake")).toBeTruthy();
    expect(within(rowOf("2")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(1);
    expect(screen.getByTestId("stock-total-copies")).toHaveTextContent("6 exemplaires");
  });

  it("le détail nomme chaque zone ; l'appui sur la zone des symboles l'ouvre et le referme", async () => {
    await renderCollection(width);
    const zones = within(rowOf("1")).getByTestId("stock-entry-zones");
    const toggle = within(zones).getByTestId("stock-entry-zones-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(zones).toHaveAttribute("data-open", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(zones).toHaveAttribute("data-open", "true");
    expect(within(zones).getAllByTestId("stock-entry-zone-detail").map((item) => item.textContent)).toEqual([
      "Non rangé : 1 libre sur 3",
      "Échanges : 2 libres",
      "Deck Banu Princes : 2 joués",
    ]);
    expect(toggle).toHaveAccessibleName(/Classeur|Échanges : 2 libres/);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("une ligne qui n'est que dans « Non rangé » n'affiche aucun symbole", async () => {
    const app = await renderCollection(width);
    await app.runtime.actions.saveStock({ cardId: 3, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));
    expect(within(rowOf("3")).queryByTestId("stock-entry-zones")).not.toBeInTheDocument();
  });

  it("filtre par rangement dans la feuille : les lignes qui y ont des exemplaires, leur nombre dans ce rangement, une puce, l'adresse", async () => {
    const { binderKey } = await renderCollection(width);
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(binderKey);
    fireEvent.click(screen.getByTestId("stock-filters-done"));

    await waitFor(() => expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("2"));
    expect(within(rowOf("2")).getByTestId("stock-entry-quantity")).toHaveTextContent("1");
    expect(screen.getByTestId("stock-total-copies")).toHaveTextContent("3 exemplaires");
    expect(screen.getByTestId("stock-total-copies").parentElement).toHaveTextContent("dans Échanges");
    expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Rangement : Échanges");
    expect(window.location.hash).toBe(`#/collection?rangement=${binderKey}`);

    fireEvent.click(screen.getByTestId("stock-filter-chip-remove"));
    await waitFor(() => expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("5"));
    expect(screen.queryByTestId("stock-filter-chip")).not.toBeInTheDocument();
    expect(window.location.hash).toBe("#/collection");
  });

  it("« Non rangé » : les lignes qui y ont des exemplaires, dont ce qui reste libre", async () => {
    await renderCollection(width);
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    const select = await screen.findByTestId("stock-inventory-filter");
    const unsorted = within(select).getByRole("option", { name: "Non rangé" }) as HTMLOptionElement;
    fireEvent.change(select, { target: { value: unsorted.value } });
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(1));
    expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("3");
    expect(rowOf("1")).toHaveTextContent(/libre sur 3|1 libre/);
  });

  it("l'adresse « Dans un deck » ne garde que les lignes jouées", async () => {
    await renderCollection(width, "#/collection?rangement=decks");
    expect(screen.getAllByTestId("stock-entry")).toHaveLength(1);
    expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Dans un deck");
    expect(screen.getByTestId("stock-tab-count-all")).toHaveTextContent("1");
  });

  it("un rangement vide filtré a son état vide, qui ramène à toute la collection", async () => {
    const app = await renderCollection(width);
    const empty = await app.runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(empty.key);
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    expect(await screen.findByTestId("stock-empty-inventory")).toBeInTheDocument();
    expect(screen.getByTestId("stock-empty")).toHaveTextContent("Rien dans « Boîte rouge »");
    fireEvent.click(screen.getByTestId("stock-empty-clear-inventory"));
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
  });

  it("un rangement vide sans recherche dit qu'il est vide ; avec une recherche, le message parle de la recherche", async () => {
    const app = await renderCollection(width);
    const empty = await app.runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(empty.key);
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    const message = await screen.findByTestId("stock-empty-inventory");
    expect(message).toHaveTextContent("Ce rangement est vide.");
    expect(message).not.toHaveTextContent("recherche");

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByTestId("stock-empty-inventory")).toHaveTextContent("cette recherche"));
    expect(screen.getByTestId("stock-empty-inventory")).not.toHaveTextContent("est vide");

    fireEvent.change(screen.getByTestId("stock-search"), { target: { value: "" } });
    await waitFor(() => expect(screen.getByTestId("stock-empty-inventory")).toHaveTextContent("Ce rangement est vide."));
  });

  it("un rangement vide n'a qu'un seul « Ajouter une carte » : l'état vide, pas la pilule flottante", async () => {
    const app = await renderCollection(width);
    const empty = await app.runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
    // Avec des cartes, la pilule est là.
    expect(screen.getByTestId("stock-add")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(empty.key);
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    await screen.findByTestId("stock-empty-inventory");
    expect(screen.queryByTestId("stock-add")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bundle-open")).not.toBeInTheDocument();
    // L'en-tête du bureau garde son bouton (`stock-add-desktop`), qui n'existe pas au téléphone.
    const adds = screen
      .getAllByRole("button", { name: /Ajouter une carte/ })
      .filter((button) => button.getAttribute("data-testid") !== "stock-add-desktop");
    expect(adds).toHaveLength(1);
    expect(adds[0]).toHaveAttribute("data-testid", "stock-empty-add");
    fireEvent.click(screen.getByTestId("stock-empty-deposit"));
    expect(await screen.findByTestId("bundle-deposit")).toBeInTheDocument();
  });

  it("le détail des zones réserve la place du symbole sur « Non rangé », pour aligner les textes", async () => {
    await renderCollection(width);
    const items = within(rowOf("1")).getAllByTestId("stock-entry-zone-detail");
    expect(items[0]).toHaveTextContent("Non rangé");
    expect(items[0].querySelector(".zone-symbols__spacer")).not.toBeNull();
    expect(items[1].querySelector(".zone-symbols__spacer")).toBeNull();
  });

  it("un rangement supprimé pendant qu'il est filtré remet la Collection sur « Tout »", async () => {
    const app = await renderCollection(width);
    const empty = await app.runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(empty.key);
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    await screen.findByTestId("stock-empty-inventory");
    await act(async () => {
      await app.runtime.actions.deleteInventory(empty.key);
    });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    expect(screen.queryByTestId("stock-filter-chip")).not.toBeInTheDocument();
  });
});

describe("écritures d'une ligne regroupée (D1)", () => {
  it("le « + » écrit dans « Non rangé » sans désigner de rangement, et le total suit", async () => {
    const { runtime } = await renderCollection(390);
    const before = (await runtime.outbox.list()).length;
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Ajouter un exemplaire/ }));
    await waitFor(async () => expect((await runtime.outbox.list()).length).toBe(before + 1));
    const last = (await runtime.outbox.list()).at(-1)!.operation as { type: string; data: Record<string, unknown> };
    expect(last.type).toBe("stock.upsert");
    expect(last.data).toMatchObject({ card_id: 1, quantity_owned: 4 }); // 3 en « Non rangé » + 1
    expect(last.data).not.toHaveProperty("inventory");
    await waitFor(() => expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("6"));
  });

  it("filtrée sur un rangement, la ligne écrit dans ce rangement", async () => {
    const { runtime, binderKey } = await renderCollection(390, "#/collection");
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    await chooseInventory(binderKey);
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    await waitFor(() => expect(within(rowOf("1")).getByTestId("stock-entry-quantity")).toHaveTextContent("2"));
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Ajouter un exemplaire/ }));
    await waitFor(async () => {
      const last = (await runtime.outbox.list()).at(-1)!.operation as { type: string; data: Record<string, unknown> };
      expect(last.data).toMatchObject({ card_id: 1, quantity_owned: 3, inventory: { client_ref: binderKey.slice(4) } });
    });
  });

  it("le « − » est désactivé sans exemplaire dans le rangement visé, jamais une écriture fausse", async () => {
    await renderCollection(390);
    // La carte 2 n'est que dans le classeur : rien dans « Non rangé », que le « − » viserait.
    const minus = within(rowOf("2")).getByRole("button", { name: /Retirer un exemplaire/ });
    expect(minus).toBeDisabled();
    expect(minus).toHaveAttribute("title", "Aucun exemplaire dans ce rangement");
  });

  it("à 1440 px, la cellule « Ex. » ne s'édite pas sur place quand des exemplaires sont hors du rangement visé : le double-clic ouvre la feuille", async () => {
    await renderCollection(1440);
    fireEvent.doubleClick(within(rowOf("1")).getByTestId("stock-entry-quantity-cell"));
    expect(await screen.findByTestId("stock-form")).toBeInTheDocument();
    expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(2); // la feuille de la ligne : un bloc par rangement
    expect(screen.queryByTestId("stock-table-qty-input")).not.toBeInTheDocument();
  });

  it("la feuille d'une ligne détaille ses rangements ; sans modification, rien n'est écrit", async () => {
    const { runtime } = await renderCollection(390);
    fireEvent.click(within(rowOf("2")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    // La carte 2 n'est que dans le classeur. En vue « Tout », le total de la ligne
    // s'affiche en tête, même sans entrée dans « Non rangé » (recette R5).
    const blocks = screen.getAllByTestId("stock-line-inventory");
    expect(blocks.map((block) => within(block).getByTestId("stock-line-inventory-name").textContent)).toEqual(["Exemplaires possédés", "Échanges"]);
    expect(within(blocks[0]).getByLabelText("Total, tous rangements réunis")).toHaveValue(1);
    const before = (await runtime.outbox.list()).length;
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    expect((await runtime.outbox.list()).length).toBe(before);
  });
});

describe("type de carte (D1)", () => {
  async function renderTyped(width: number) {
    setViewportWidth(width);
    const server = createFakeServer();
    server.state.catalog = CARDS.map((card, index) =>
      searchItem({ ...card, cardSetIds: [9], types: [index === 0 ? "Action" : index === 1 ? "Master" : "Vampire"] }),
    );
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true, server });
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await app.runtime.actions.saveStock({ cardId: 2, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await app.runtime.actions.saveStock({ cardId: 3, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));
    return app;
  }

  it.each([
    ["mobile", 390],
    ["bureau", 1440],
  ])("le sélecteur à côté de l'onglet ne propose que les types de bibliothèque présents (%s)", async (_label, width) => {
    await renderTyped(width);
    const select = await screen.findByTestId("stock-type-filter");
    await waitFor(() => expect(select).toBeEnabled());
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["Type : tous", "Action", "Master"]);
    fireEvent.change(select, { target: { value: "Action" } });
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(1));
    expect(rowOf("1")).toBeInTheDocument();
    expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Type : Action");
    expect(screen.getByTestId("stock-tab-count-all")).toHaveTextContent("1");
    fireEvent.click(screen.getByTestId("stock-filter-chip-remove"));
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(3));
  });

  it("l'onglet Crypte masque le type de bibliothèque", async () => {
    await renderTyped(1440);
    await screen.findByTestId("stock-type-filter");
    fireEvent.click(screen.getByLabelText(/^Crypte/));
    await waitFor(() => expect(screen.queryByTestId("stock-type-filter")).not.toBeInTheDocument());
  });
});

describe("feuille « Rangements » (D1, P7)", () => {
  const openSheet = async () => {
    fireEvent.click(screen.getByTestId("stock-inventories-open"));
    const sheet = await screen.findByTestId("inventories-sheet");
    await screen.findByTestId("inventory-list");
    return sheet;
  };
  const rowByName = (name: string) =>
    screen.getAllByTestId("inventory-row").find((row) => within(row).getByTestId("inventory-row-name").textContent === name)!;
  const queued = async (app: App) =>
    (await app.runtime.outbox.list()).map((entry) => entry.operation as { type: string; data?: Record<string, unknown> });

  it.each([
    ["mobile", 390],
    ["bureau", 1440],
  ])("liste « Non rangé » en tête sans suppression, puis les rangements avec symbole et compteurs (%s)", async (_label, width) => {
    await renderCollection(width);
    const sheet = await openSheet();
    const rows = within(sheet).getAllByTestId("inventory-row");
    expect(rows.map((row) => within(row).getByTestId("inventory-row-name").textContent)).toEqual(["Non rangé", "Échanges"]);
    expect(within(rows[0]).queryByTestId("inventory-delete")).not.toBeInTheDocument();
    expect(within(rows[0]).getByTestId("inventory-row-counts")).toHaveTextContent("Rangement réservé · 1 ligne · 3 exemplaires");
    expect(within(rows[0]).queryByText((_c, node) => node?.hasAttribute("data-icon") ?? false)).not.toBeInTheDocument();
    expect(within(rows[1]).getByTestId("inventory-row-counts")).toHaveTextContent("Classeur · 2 lignes · 3 exemplaires");
    expect(rows[1].querySelector("[data-icon='handshake'][data-color='blue']")).not.toBeNull();
  });

  it("crée un rangement avec son genre, son pictogramme et sa couleur, par la file seulement", async () => {
    const app = await renderCollection(390);
    await openSheet();
    fireEvent.click(screen.getByTestId("inventory-new"));
    fireEvent.change(await screen.findByTestId("inventory-name-input"), { target: { value: "  Boîte rouge " } });
    fireEvent.click(screen.getByTestId("inventory-kind-box"));
    expect(screen.getByTestId("inventory-icon-package")).toBeChecked(); // le pictogramme du genre
    fireEvent.click(screen.getByTestId("inventory-icon-skull"));
    fireEvent.click(screen.getByTestId("inventory-color-red"));
    fireEvent.change(screen.getByTestId("inventory-notes-input"), { target: { value: "doublons" } });
    app.server.state.requests.length = 0;
    fireEvent.click(screen.getByTestId("inventory-save"));

    await waitFor(() => expect(screen.getByTestId("inventory-list")).toBeInTheDocument());
    const created = (await queued(app)).filter((op) => op.type === "inventory.create");
    expect(created.at(-1)?.data).toEqual({ name: "Boîte rouge", kind: "box", icon: "skull", color: "red", notes: "doublons" });
    await waitFor(() => expect(rowByName("Boîte rouge")).toBeDefined());
    expect(rowByName("Boîte rouge").querySelector("[data-icon='skull'][data-color='red']")).not.toBeNull();
    expect(rowByName("Boîte rouge")).toHaveTextContent("Boîte · 0 ligne · 0 exemplaire");
    expect(app.server.state.requests).toEqual([]);
  });

  it("refuse un nom vide, « Non rangé » et un doublon, sans rien mettre en file", async () => {
    const app = await renderCollection(390);
    await openSheet();
    fireEvent.click(screen.getByTestId("inventory-new"));
    const before = (await queued(app)).length;
    fireEvent.click(await screen.findByTestId("inventory-save"));
    expect(await screen.findByTestId("inventory-name-error")).toHaveTextContent("Le nom ne peut pas être vide.");
    fireEvent.change(screen.getByTestId("inventory-name-input"), { target: { value: "NON RANGE" } });
    fireEvent.click(screen.getByTestId("inventory-save"));
    expect(screen.getByTestId("inventory-name-error")).toHaveTextContent(/réservé/);
    fireEvent.change(screen.getByTestId("inventory-name-input"), { target: { value: "échanges" } });
    fireEvent.click(screen.getByTestId("inventory-save"));
    // Recette T3 : le refus est une alerte liée au champ, qui reprend le focus.
    const error = screen.getByTestId("inventory-name-error");
    expect(error).toHaveTextContent("Un rangement porte déjà ce nom.");
    expect(error).toHaveAttribute("role", "alert");
    expect(error).toHaveClass("error-text--alert");
    const input = screen.getByTestId("inventory-name-input");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Un rangement porte déjà ce nom.");
    expect(input).toHaveFocus();
    expect((await queued(app)).length).toBe(before);
  });

  it("renomme et change la couleur d'un rangement : seuls les champs modifiés partent", async () => {
    const app = await renderCollection(1440);
    await openSheet();
    fireEvent.click(within(rowByName("Échanges")).getByTestId("inventory-edit"));
    const name = await screen.findByTestId("inventory-name-input");
    expect(name).toHaveValue("Échanges");
    fireEvent.change(name, { target: { value: "Troc" } });
    fireEvent.click(screen.getByTestId("inventory-color-green"));
    fireEvent.click(screen.getByTestId("inventory-save"));
    await waitFor(() => expect(screen.getByTestId("inventory-list")).toBeInTheDocument());
    const update = (await queued(app)).filter((op) => op.type === "inventory.update").at(-1);
    expect(update?.data).toEqual({ name: "Troc", color: "green" });
    await waitFor(() => expect(rowByName("Troc")).toBeDefined());
    expect(rowByName("Troc").querySelector("[data-color='green']")).not.toBeNull();
  });

  it("« Non rangé » : seules les notes se modifient ; provisoire, l'enregistrement attend le miroir", async () => {
    await renderCollection(390);
    await openSheet();
    fireEvent.click(within(rowByName("Non rangé")).getByTestId("inventory-edit"));
    expect(await screen.findByTestId("inventory-reserved-hint")).toBeInTheDocument();
    expect(screen.queryByTestId("inventory-name-input")).not.toBeInTheDocument();
    expect(screen.queryByTestId("inventory-icon-grid")).not.toBeInTheDocument();
    expect(screen.getByTestId("inventory-save")).toBeDisabled();
  });

  it("« Non rangé » lu depuis le serveur : ses notes partent seules", async () => {
    const app = await renderApp({ online: true, hash: "#/collection", catalog: true });
    await act(async () => {
      await app.runtime.refresh();
    });
    await openSheet();
    fireEvent.click(within(rowByName("Non rangé")).getByTestId("inventory-edit"));
    fireEvent.change(await screen.findByTestId("inventory-notes-input"), { target: { value: "en vrac" } });
    fireEvent.click(screen.getByTestId("inventory-save"));
    await waitFor(() => expect(screen.getByTestId("inventory-list")).toBeInTheDocument());
    await waitFor(() => expect(app.server.state.requests.some((r) => r.path === "/sync")).toBe(true));
    const sent = app.server.state.requests.filter((r) => r.path === "/sync").map((r) => JSON.stringify(r.body)).join("");
    expect(sent).toContain('"inventory.update"');
    expect(sent).toContain('"notes":"en vrac"');
    expect(sent).not.toContain('"name"');
  });

  it("supprime en deux confirmations : ce qui part, puis le nom du classeur ; les cartes passent dans « Non rangé »", async () => {
    const app = await renderCollection(390);
    await openSheet();
    fireEvent.click(within(rowByName("Échanges")).getByTestId("inventory-delete"));
    expect(await screen.findByTestId("inventory-delete-warning")).toHaveTextContent(
      "3 exemplaires sur 2 lignes iront dans Non rangé.",
    );
    expect((await queued(app)).some((op) => op.type === "inventory.delete")).toBe(false);
    fireEvent.click(screen.getByTestId("inventory-delete-continue"));
    const confirm = await screen.findByTestId("inventory-delete-confirm");
    expect(confirm).toHaveTextContent("Supprimer le classeur Échanges");
    expect((await queued(app)).some((op) => op.type === "inventory.delete")).toBe(false);
    fireEvent.click(confirm);

    await waitFor(() => expect(screen.getByTestId("inventory-list")).toBeInTheDocument());
    expect((await queued(app)).filter((op) => op.type === "inventory.delete")).toHaveLength(1);
    // Le contenu est versé dans « Non rangé » : la ligne 2 y est, la ligne 1 y cumule 3 + 2.
    await waitFor(() => expect(screen.queryByText("Échanges", { selector: "button" })).not.toBeInTheDocument());
    await waitFor(() =>
      expect(within(rowByName("Non rangé")).getByTestId("inventory-row-counts")).toHaveTextContent("2 lignes · 6 exemplaires"),
    );
  });

  it("garder à la première confirmation, annuler à la seconde : rien n'est supprimé", async () => {
    const app = await renderCollection(390);
    await openSheet();
    fireEvent.click(within(rowByName("Échanges")).getByTestId("inventory-delete"));
    fireEvent.click(await screen.findByTestId("inventory-delete-keep"));
    expect(screen.getByTestId("inventory-list")).toBeInTheDocument();
    fireEvent.click(within(rowByName("Échanges")).getByTestId("inventory-delete"));
    fireEvent.click(await screen.findByTestId("inventory-delete-continue"));
    fireEvent.click(await screen.findByTestId("inventory-delete-cancel"));
    expect(screen.getByTestId("inventory-list")).toBeInTheDocument();
    expect((await queued(app)).some((op) => op.type === "inventory.delete")).toBe(false);
  });

  it("depuis le filtre : « Gérer les rangements » referme les filtres et ouvre la feuille ; un nom filtre la Collection", async () => {
    const { binderKey } = await renderCollection(390);
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    fireEvent.click(await screen.findByTestId("stock-filters-manage-inventories"));
    expect(await screen.findByTestId("inventories-sheet")).toBeInTheDocument();
    expect(screen.queryByTestId("stock-filters-sheet")).not.toBeInTheDocument();
    await screen.findByTestId("inventory-list");
    fireEvent.click(within(rowByName("Échanges")).getByTestId("inventory-row-name"));
    await waitFor(() => expect(screen.queryByTestId("inventories-sheet")).not.toBeInTheDocument());
    expect(window.location.hash).toBe(`#/collection?rangement=${binderKey}`);
    expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Rangement : Échanges");
  });
});
