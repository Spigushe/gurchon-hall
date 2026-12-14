import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { refreshStock } from "../../../src/offline/vtes/refresh";
import { renderApp, setOnline } from "./harness";

/**
 * Lot 14, D2 : la feuille d'une ligne (un bloc par rangement, decks en lecture,
 * « Ranger… », « Ajouter dans un autre rangement »), le transfert borné, et le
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
  return seedStock({ runtime }, await seedInventories({ runtime }));
}

async function seedInventories({ runtime }: Pick<App, "runtime">) {
  const binder = await runtime.actions.createInventory({ name: "Échanges", kind: "binder", icon: "handshake", color: "blue" });
  const box = await runtime.actions.createInventory({ name: "Boîte rouge", kind: "box", icon: "package", color: "red" });
  return { binder, box };
}

async function seedStock(
  { runtime }: Pick<App, "runtime">,
  { binder, box }: Awaited<ReturnType<typeof seedInventories>>,
) {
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

/**
 * Comme `openLine`, mais les rangements ont été créés et relus en ligne : « Non
 * rangé » a sa vraie clé, et les transferts de la vue « Tout » peuvent partir.
 * Le stock et le deck se saisissent ensuite hors ligne, dans la file (le serveur
 * factice ne range pas le stock par rangement).
 */
async function openLineRead(width: number, cardId = "1") {
  setViewportWidth(width);
  const app = await renderApp({ online: true, hash: "#/collection", catalog: true });
  const inventories = await seedInventories(app);
  await app.settle();
  // Le harnais coupe le rafraîchissement automatique : on relit ce que l'appli relit après un rejeu.
  await refreshStock(app.server.client, app.runtime.db);
  setOnline(false);
  const data = await seedStock(app, inventories);
  await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
  await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
  fireEvent.click(within(rowOf(cardId)).getByRole("button", { name: /Modifier/ }));
  await screen.findByTestId("stock-form");
  await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory").length).toBeGreaterThan(0));
  return { ...app, ...data };
}

/** Filtre la Collection sur un rangement, par la feuille de filtres. */
async function filterOn(key: string) {
  fireEvent.click(screen.getByTestId("stock-filters-open"));
  const filter = await screen.findByTestId("stock-inventory-filter");
  await waitFor(() => expect(Array.from((filter as HTMLSelectElement).options).some((o) => o.value === key)).toBe(true));
  fireEvent.change(filter, { target: { value: key } });
  fireEvent.click(screen.getByTestId("stock-filters-done"));
  await waitFor(() => expect(screen.getByTestId("stock-filter-chip")).toBeInTheDocument());
}

const rowOf = (cardId: string) =>
  screen.getAllByTestId("stock-entry").find((row) => row.getAttribute("data-card-id") === cardId)!;

const queued = async (app: App) => (await app.runtime.outbox.list()).map((entry) => entry.operation as unknown as Op);
const blockOf = (name: string) =>
  screen.getAllByTestId("stock-line-inventory").find((block) => within(block).getByTestId("stock-line-inventory-name").textContent === name)!;
/** En vue « Tout », le bloc de « Non rangé » porte le total de la ligne (recette R5, 2026-12-08). */
const totalBlock = () => screen.getAllByTestId("stock-line-inventory").find((block) => block.dataset.total === "true")!;
const TOTAL = "Total, tous rangements réunis";

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("feuille d'une ligne (%s)", (_label, width) => {
  it("détaille chaque rangement (quantité, notes, libres) et chaque deck avec son lien", async () => {
    await openLine(width);
    const blocks = screen.getAllByTestId("stock-line-inventory");
    // En vue « Tout », « Non rangé » s'affiche comme le total de la ligne : 3 non rangés + 2 dans Échanges.
    expect(blocks.map((block) => within(block).getByTestId("stock-line-inventory-name").textContent)).toEqual(["Exemplaires possédés", "Échanges"]);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("dont 3 dans « Non rangé », 2 joués par des decks");
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(5);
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
    // Une note seule : l'entrée garde sa quantité. Sans note, le champ est replié derrière un bouton.
    expect(within(blockOf("Échanges")).queryByLabelText("Notes")).not.toBeInTheDocument();
    const toggle = within(blockOf("Échanges")).getByTestId("stock-notes-toggle");
    expect(toggle).toHaveTextContent("Ajouter une note");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Notes"), { target: { value: "foil" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(before);
    expect(ops).toHaveLength(1);
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 2, notes: "foil", inventory: { client_ref: expect.any(String) } });
    expect(app.server.state.requests).toEqual([]);

    // Monter le total ajoute des exemplaires dans « Non rangé », sans désignation de rangement : 3 + 1.
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    fireEvent.change(within(totalBlock()).getByLabelText(TOTAL), { target: { value: "6" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const last = (await queued(app)).at(-1)!;
    expect(last.data).toMatchObject({ quantity_owned: 4 });
    expect(last.data).not.toHaveProperty("inventory");
  });

  it("vue « Tout » : un autre rangement ne monte pas au-delà de ce que « Non rangé » a de libre", async () => {
    const app = await openLine(width);
    const before = (await queued(app)).length;
    // « Non rangé » : 3, dont 2 joués par Banu Princes, donc 1 libre ; Échanges monte de 2 à 3 au plus.
    const input = within(blockOf("Échanges")).getByLabelText("Exemplaires possédés");
    expect(input).toHaveAttribute("max", "3");
    fireEvent.change(input, { target: { value: "4" } });
    // Le total ne bouge pas : seul « Non rangé » baisse.
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(5);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("dont 1 dans « Non rangé »");
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("« Non rangé » n'a que 1 exemplaire libre");
    expect((await queued(app)).length).toBe(before);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-hint")).toHaveTextContent("Monter ce total ajoute des exemplaires");
  });

  it("refuse un total sous ce qui est rangé ailleurs et joué, sans rien mettre en file", async () => {
    const app = await openLine(width);
    const before = (await queued(app)).length;
    const input = within(totalBlock()).getByLabelText(TOTAL);
    // 2 dans Échanges et 2 joués par Banu Princes dans « Non rangé » : le total ne descend pas sous 4.
    expect(input).toHaveAttribute("min", "4");
    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent(
      "Le total ne descend pas sous 4 : 2 exemplaires dans d'autres rangements, 2 exemplaires joués par des decks dans « Non rangé ».",
    );
    expect((await queued(app)).length).toBe(before);
  });

  it("retire l'entrée d'un rangement après confirmation ; le total n'a pas de retrait", async () => {
    const app = await openLine(width);
    expect(within(totalBlock()).queryByTestId("stock-entry-delete")).not.toBeInTheDocument();
    fireEvent.click(within(blockOf("Échanges")).getByTestId("stock-entry-delete"));
    fireEvent.click(within(blockOf("Échanges")).getByTestId("stock-entry-delete-confirm"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const last = (await queued(app)).at(-1)!;
    expect(last.type).toBe("stock.delete");
  });

  it("« Ajouter dans un autre rangement » prend dans « Non rangé », et la feuille reste ouverte tant qu'il en reste", async () => {
    const app = await openLineRead(width);
    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("Choisissez le rangement");
    const select = screen.getByTestId("stock-line-extra-inventory") as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(["Choisir un rangement…", "Boîte rouge"]);
    fireEvent.change(select, { target: { value: select.options[1].value } });
    const extra = screen.getByTestId("stock-line-extra");
    // 1 seul exemplaire libre dans « Non rangé » (2 des 3 sont joués) : l'ajout est borné à 1.
    expect(within(extra).getByLabelText("Exemplaires à ranger")).toHaveAttribute("max", "1");
    expect(within(extra).getByTestId("stock-line-extra-hint")).toHaveTextContent("Pris dans « Non rangé » : 1 au plus.");
    fireEvent.change(within(extra).getByLabelText("Exemplaires à ranger"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("n'a que 1 exemplaire libre");
    const before = (await queued(app)).length;
    fireEvent.change(within(extra).getByLabelText("Exemplaires à ranger"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () => expect((await queued(app)).length).toBe(before + 1));
    const op = (await queued(app)).at(-1)!;
    expect(op.type).toBe("stock.transfer");
    expect(op.data).toMatchObject({ card_id: 1, quantity: 1 });
    // Il reste 2 exemplaires dans « Non rangé » (joués) : la feuille reste ouverte, sur la ligne à jour, total inchangé.
    await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(3));
    expect(screen.getByTestId("stock-form")).toBeInTheDocument();
    expect(screen.queryByTestId("stock-line-extra")).not.toBeInTheDocument();
    expect(within(blockOf("Boîte rouge")).getByLabelText("Exemplaires possédés")).toHaveValue(1);
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(5);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("dont 2 dans « Non rangé »");
  });

  it("vue « Tout » : plusieurs « Ajouter dans un autre rangement » sur la même feuille (recette du 2026-12-08)", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: true, hash: "#/collection", catalog: true });
    const inventories = await seedInventories(app);
    await app.runtime.actions.createInventory({ name: "Tiroir", kind: "drawer", icon: "dresser", color: "green" });
    await app.settle();
    await refreshStock(app.server.client, app.runtime.db);
    setOnline(false);
    await seedStock(app, inventories);
    await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
    // Carte 1 : 3 dans « Non rangé » dont 2 joués, 2 dans Échanges. Le total monte à 6 : 2 libres à ranger.
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    await waitFor(() => expect(totalBlock()).toBeDefined());
    fireEvent.change(within(totalBlock()).getByLabelText(TOTAL), { target: { value: "6" } });

    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    // Deux rangements libres (Boîte rouge, Tiroir) : deux ajouts au plus, le bouton disparaît.
    expect(screen.queryByTestId("stock-line-add-inventory")).not.toBeInTheDocument();
    const [first, second] = screen.getAllByTestId("stock-line-extra");
    const options = (extra: HTMLElement) =>
      Array.from((within(extra).getByTestId("stock-line-extra-inventory") as HTMLSelectElement).options).map((option) => option.textContent);
    const choose = (extra: HTMLElement, name: string) => {
      const select = within(extra).getByTestId("stock-line-extra-inventory") as HTMLSelectElement;
      fireEvent.change(select, { target: { value: Array.from(select.options).find((option) => option.textContent === name)!.value } });
    };
    choose(first, "Boîte rouge");
    // Le rangement pris par le premier ajout n'est plus proposé au second.
    expect(options(second)).toEqual(["Choisir un rangement…", "Tiroir"]);
    choose(second, "Tiroir");
    // 2 libres en tout, 1 par ajout : chacun est borné par ce que l'autre laisse.
    expect(within(first).getByLabelText("Exemplaires à ranger")).toHaveAttribute("max", "1");
    fireEvent.click(within(second).getByTestId("stock-line-extra-cancel"));
    expect(within(first).getByLabelText("Exemplaires à ranger")).toHaveAttribute("max", "2");
    // Le rangement rendu par l'ajout annulé est de nouveau proposé.
    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    const reopened = screen.getAllByTestId("stock-line-extra")[1];
    expect(options(reopened)).toEqual(["Choisir un rangement…", "Tiroir"]);
    choose(reopened, "Tiroir");

    const before = (await queued(app)).length;
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () => expect((await queued(app)).length).toBe(before + 3));
    const ops = (await queued(app)).slice(before);
    expect(ops.map((op) => op.type)).toEqual(["stock.upsert", "stock.transfer", "stock.transfer"]);
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 4 });
    // Il reste 2 exemplaires dans « Non rangé » (joués) : la feuille reste ouverte, les ajouts sont refermés.
    await waitFor(() => expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(4));
    expect(screen.queryByTestId("stock-line-extra")).not.toBeInTheDocument();
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(6);
  });

  it("vue « Tout » : monter le total puis un rangement, sans enregistrer entre deux (recette du 2026-12-08)", async () => {
    // Carte 2 : 2 dans Échanges, rien dans « Non rangé ».
    const app = await openLineRead(width, "2");
    const before = (await queued(app)).length;
    const binder = () => within(blockOf("Échanges")).getByLabelText("Exemplaires possédés");
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(2);
    expect(binder()).toHaveAttribute("max", "2");
    fireEvent.click(within(totalBlock()).getByRole("button", { name: `Ajouter : ${TOTAL}` }));
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(3);
    expect(binder()).toHaveAttribute("max", "3");
    fireEvent.click(within(blockOf("Échanges")).getByRole("button", { name: "Ajouter : Exemplaires possédés" }));
    expect(binder()).toHaveValue(3);
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(3);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("aucun dans « Non rangé »");
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    // L'exemplaire entre dans « Non rangé », puis part dans Échanges : le total passe à 3, rien ne reste à ranger.
    const ops = (await queued(app)).slice(before);
    expect(ops.map((op) => op.type)).toEqual(["stock.upsert", "stock.transfer"]);
    expect(ops[0].data).toMatchObject({ card_id: 2, quantity_owned: 1 });
    expect(ops[0].data).not.toHaveProperty("inventory");
    expect(ops[1].data).toMatchObject({ card_id: 2, quantity: 1 });
  });

  it("vue « Tout » : monter un rangement part en transfert depuis « Non rangé », baisser l'y rend", async () => {
    const app = await openLineRead(width);
    const before = (await queued(app)).length;
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés"), { target: { value: "3" } });
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(5);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("dont 2 dans « Non rangé »");
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const [up] = (await queued(app)).slice(before);
    expect(up.type).toBe("stock.transfer");
    expect(up.data).toMatchObject({ card_id: 1, quantity: 1 });

    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    await waitFor(() => expect(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés")).toHaveValue(3));
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const down = (await queued(app)).at(-1)!;
    expect(down.type).toBe("stock.transfer");
    expect(down.data).toMatchObject({ card_id: 1, quantity: 2 });
  });

  it("vue filtrée : « Ajouter dans un autre rangement » demande un rangement puis au moins un exemplaire, et écrit l'ajout", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    const { binderKey, boxKey } = await seed(app);
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    await filterOn(binderKey);
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    fireEvent.click(screen.getByTestId("stock-line-add-inventory"));
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("Choisissez le rangement");
    const select = screen.getByTestId("stock-line-extra-inventory") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: boxKey } });
    const extra = screen.getByTestId("stock-line-extra");
    fireEvent.change(within(extra).getByLabelText("Exemplaires à ranger"), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    expect(await screen.findByTestId("stock-form-error")).toHaveTextContent("Rangez au moins un exemplaire");
    const before = (await queued(app)).length;
    fireEvent.change(within(extra).getByLabelText("Exemplaires à ranger"), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(async () => expect((await queued(app)).length).toBe(before + 1));
    const ops = (await queued(app)).slice(before);
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("stock.upsert");
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 2, inventory: { client_ref: boxKey.slice(4) } });
  });

  it("vue filtrée sur un rangement : la quantité d'un bloc s'écrit telle quelle", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    const { binderKey } = await seed(app);
    await waitFor(() => expect(screen.getAllByTestId("stock-entry")).toHaveLength(2));
    await filterOn(binderKey);
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    const before = (await queued(app)).length;
    expect(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés")).not.toHaveAttribute("max");
    fireEvent.change(within(blockOf("Échanges")).getByLabelText("Exemplaires possédés"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(before);
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("stock.upsert");
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 4, inventory: { client_ref: binderKey.slice(4) } });
  });
});

describe("détail des symboles (recette R2)", () => {
  it("le nom d'un rangement filtre la Collection sur lui", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await seed(app);
    await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
    fireEvent.click(within(rowOf("1")).getByTestId("stock-entry-zones-toggle"));
    const links = within(rowOf("1")).getAllByTestId("stock-entry-zone-link");
    // « Non rangé » et Échanges ; le deck reste du texte.
    expect(links.map((link) => link.textContent)).toEqual(["Non rangé : 1 libre sur 3", "Échanges : 2 libres"]);
    fireEvent.click(links[1]);
    await waitFor(() => expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Échanges"));
    expect(decodeURIComponent(window.location.hash)).toContain("rangement=");
    // Le choix replie le détail, survol compris (la ligne reste affichée dans la vue filtrée).
    const zones = within(rowOf("1")).getByTestId("stock-entry-zones");
    expect(zones).toHaveAttribute("data-open", "false");
    expect(zones).toHaveAttribute("data-dismissed", "true");
    fireEvent.mouseLeave(zones);
    expect(zones).toHaveAttribute("data-dismissed", "false");
  });

  it("le détail se replie au second appui, à un appui ailleurs et sur Échap (recette du 2026-12-08)", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await seed(app);
    await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(2));
    const zones = () => within(rowOf("1")).getByTestId("stock-entry-zones");
    const toggle = () => within(rowOf("1")).getByTestId("stock-entry-zones-toggle");

    fireEvent.click(toggle());
    expect(zones()).toHaveAttribute("data-open", "true");
    fireEvent.click(toggle());
    expect(zones()).toHaveAttribute("data-open", "false");

    fireEvent.click(toggle());
    // Un appui dans le détail le garde ouvert ; un appui ailleurs le replie.
    fireEvent.pointerDown(within(zones()).getByTestId("stock-entry-zones-detail"));
    expect(zones()).toHaveAttribute("data-open", "true");
    fireEvent.pointerDown(screen.getByTestId("stock-search"));
    expect(zones()).toHaveAttribute("data-open", "false");

    fireEvent.click(toggle());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(zones()).toHaveAttribute("data-open", "false");
  });
});

describe("notes d'une entrée, repliées (recette du 2026-12-08)", () => {
  it("une note écrite s'affiche d'emblée et se replie ; un champ vide attend « Ajouter une note »", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    const { binder } = await seedInventories(app);
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1, notes: "foil" });
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
    await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(1));
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");

    // Le bloc du total porte la note de « Non rangé », et le dit.
    const unsorted = within(totalBlock());
    expect(unsorted.getByLabelText("Notes de « Non rangé »")).toHaveValue("foil");
    fireEvent.click(unsorted.getByTestId("stock-notes-toggle"));
    expect(unsorted.queryByLabelText("Notes de « Non rangé »")).not.toBeInTheDocument();
    expect(unsorted.getByTestId("stock-notes-toggle")).toHaveTextContent("Afficher la note de « Non rangé »");

    const binderBlock = within(blockOf("Échanges"));
    expect(binderBlock.queryByLabelText("Notes")).not.toBeInTheDocument();
    expect(binderBlock.getByTestId("stock-notes-toggle")).toHaveTextContent("Ajouter une note");
  });
});

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("note d'une ligne enregistrée et affichée (recette T1, %s)", (_label, width) => {
  /** Carte (1, FR) : `unsorted` exemplaires dans « Non rangé », 2 dans « Échanges ». */
  const open = async (unsorted: number) => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    const { binder } = await seedInventories(app);
    if (unsorted > 0) await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: unsorted });
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2, inventory: binder.key });
    // « Non rangé » n'a pas de symbole sur la ligne : seul celui d'« Échanges ».
    await waitFor(() => expect(within(rowOf("1")).getAllByTestId("stock-entry-zone-symbol")).toHaveLength(1));
    fireEvent.click(within(rowOf("1")).getByRole("button", { name: /Modifier/ }));
    await screen.findByTestId("stock-form");
    return { ...app, before: (await queued(app)).length };
  };
  const write = (block: HTMLElement, label: string) => {
    fireEvent.click(within(block).getByTestId("stock-notes-toggle"));
    fireEvent.change(within(block).getByLabelText(label), { target: { value: "foil" } });
    fireEvent.click(screen.getByTestId("stock-form-submit"));
  };

  it("note de « Non rangé » depuis le total : elle part, et la ligne l'affiche", async () => {
    const app = await open(3);
    expect(within(totalBlock()).getByTestId("stock-notes-toggle")).toHaveTextContent("Ajouter une note à « Non rangé »");
    write(totalBlock(), "Notes de « Non rangé »");
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(app.before);
    expect(ops).toHaveLength(1);
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 3, notes: "foil" });
    expect(ops[0].data).not.toHaveProperty("inventory");
    await waitFor(() => expect(rowOf("1")).toHaveTextContent("foil"));
  });

  it("rien dans « Non rangé » : le total ne propose pas de note, celle du rangement part et s'affiche", async () => {
    const app = await open(0);
    expect(within(totalBlock()).queryByTestId("stock-notes-toggle")).not.toBeInTheDocument();
    write(blockOf("Échanges"), "Notes");
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    const ops = (await queued(app)).slice(app.before);
    expect(ops).toHaveLength(1);
    expect(ops[0].data).toMatchObject({ card_id: 1, quantity_owned: 2, notes: "foil", inventory: { client_ref: expect.any(String) } });
    await waitFor(() => expect(rowOf("1")).toHaveTextContent("foil"));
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
    fireEvent.change(within(form).getByLabelText("Exemplaires à ranger"), { target: { value: "1" } });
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
    expect(within(form).getByLabelText("Exemplaires à ranger")).toHaveAttribute("max", "2");
    fireEvent.change(within(form).getByTestId("stock-transfer-destination"), { target: { value: app.boxKey } });
    fireEvent.change(within(form).getByLabelText("Exemplaires à ranger"), { target: { value: "3" } });
    const before = (await queued(app)).length;
    fireEvent.click(screen.getByTestId("stock-transfer-submit"));
    expect(await screen.findByTestId("stock-transfer-error")).toHaveTextContent("Au plus 2 exemplaires");
    expect((await queued(app)).length).toBe(before);
  });

  it("sans exemplaire non rangé, la feuille se ferme après le transfert", async () => {
    const app = await openLine(width, "2");
    // En vue « Tout », le total est montré même sans entrée dans « Non rangé », pour pouvoir ajouter des exemplaires ; sans action.
    expect(screen.getAllByTestId("stock-line-inventory")).toHaveLength(2);
    expect(within(totalBlock()).getByLabelText(TOTAL)).toHaveValue(2);
    expect(within(totalBlock()).getByTestId("stock-line-inventory-free")).toHaveTextContent("aucun dans « Non rangé »");
    expect(within(totalBlock()).queryByTestId("stock-line-move")).not.toBeInTheDocument();
    const form = await openTransfer("Échanges");
    fireEvent.change(within(form).getByTestId("stock-transfer-destination"), { target: { value: app.boxKey } });
    fireEvent.change(within(form).getByLabelText("Exemplaires à ranger"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("stock-transfer-submit"));
    await waitFor(() => expect(screen.queryByTestId("stock-form")).not.toBeInTheDocument());
    expect((await queued(app)).at(-1)!.type).toBe("stock.transfer");
  });

  it("désactivé depuis « Non rangé » tant que sa clé est provisoire", async () => {
    await openLine(width);
    const move = within(totalBlock()).getByTestId("stock-line-move");
    expect(move).toHaveTextContent("Ranger…");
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

  it("l'état vide d'un rangement filtré propose d'ajouter ou de ranger des cartes ici", async () => {
    const app = await openCreate("#/collection");
    fireEvent.click(screen.getByTestId("stock-filters-open"));
    const filter = await screen.findByTestId("stock-inventory-filter");
    await waitFor(() => expect(Array.from((filter as HTMLSelectElement).options).some((o) => o.value === app.boxKey)).toBe(true));
    fireEvent.change(filter, { target: { value: app.boxKey } });
    fireEvent.click(screen.getByTestId("stock-filters-done"));
    expect(await screen.findByTestId("stock-empty-add")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-empty-move"));
    await waitFor(() => expect(screen.getByTestId("stock-move-hint")).toHaveTextContent("Ranger des cartes dans « Boîte rouge »"));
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
