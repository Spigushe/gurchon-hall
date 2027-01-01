import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import type { DeckKey } from "../../../src/offline/vtes";
import { createFakeServer } from "../offline/fakeServer";
import { library } from "../offline/fixtures/syntheticCatalog";
import { CARD_SET_ID } from "../offline/fakeServer";
import { renderApp, setOnline, deckAction } from "./harness";

/**
 * v2.5.1, D24 : une carte empruntée sans deck entre dans un deck par le picker, le `+`,
 * « Prendre dans la collection » et l'import, hors ligne, en une transaction de la file.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

const FR = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };
const LOADED = { timeout: 10_000 };

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

const operations = async (app: Pick<App, "runtime">) =>
  (await app.runtime.outbox.list()).map((entry) => entry.operation as { type: string; data?: Record<string, unknown> });

/** Les opérations rangées après le prêt de départ. */
const afterLoan = async (app: Pick<App, "runtime">) => {
  const ops = await operations(app);
  return ops.slice(ops.map((op) => op.type).indexOf("loan.create") + 1);
};

const borrow = (app: App, line: typeof FR = FR, quantity = 1) =>
  app.runtime.actions.createLoan({
    direction: "in",
    player: { name: "Paul" },
    lentOn: "2026-12-01",
    lines: [{ ...line, quantity }],
  });

async function openDeck(key: DeckKey) {
  await go({ name: "deck", key });
  await screen.findByTestId("deck-page", {}, LOADED);
}

async function deckPlaying(app: App, quantity: number, proxyQuantity: number) {
  const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: proxyQuantity > 0 });
  await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity, proxyQuantity, acquiredQuantity: quantity - proxyQuantity });
  return deck;
}

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("une carte empruntée entre dans un deck (%s)", (_label, width) => {
  async function start() {
    setViewportWidth(width);
    return renderApp({ cardLanguage: "FR", online: false, hash: "#/decks", catalog: true });
  }

  it("le `+` fait choisir, sans rien prendre, et la puce met la carte dans un deck sans proxy (D30, D31)", async () => {
    const app = await start();
    const deck = await deckPlaying(app, 1, 0);
    await borrow(app);
    await openDeck(deck.key);
    const plus = await screen.findByRole("button", { name: /^Ajouter un exemplaire de/ }, LOADED);
    await waitFor(() => expect(plus).toHaveAttribute("data-plus", "choose"), LOADED);
    fireEvent.click(plus);
    const chip = await screen.findByTestId("deck-card-borrowed-option", {}, LOADED);
    // The lender's name is read after the loan: “…” stands for it until then.
    await waitFor(() => expect(chip).toHaveTextContent(/^Empruntée à Paul · FR · .+ · 1$/), LOADED);
    expect((await afterLoan(app)).map((op) => op.type)).toEqual([]);

    fireEvent.click(chip);
    expect(await screen.findByTestId("deck-card-borrowed-entering", {}, LOADED)).toHaveTextContent(
      "1 carte empruntée à Paul entre dans le deck à la place d'un proxy",
    );
    const ops = await afterLoan(app);
    expect(ops.map((op) => op.type)).toEqual(["deck.update", "deck_card.upsert", "loan.update", "deck.update"]);
    expect(ops[1].data).toMatchObject({ quantity: 2, proxy_quantity: 1 });
    expect(ops[3].data).toMatchObject({ proxy_allowed: false });
  });

  it("le picker compte « Dont empruntées » et écrit la ligne et l'emprunt d'un seul geste", async () => {
    const app = await start();
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await borrow(app, { ...FR, languageCode: "EN" });
    await openDeck(deck.key);
    if (width < 1024) fireEvent.click(await screen.findByTestId("deck-card-add"));
    const form = await screen.findByTestId("deck-card-form", {}, LOADED);
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    const field = await within(form).findByTestId("deck-card-form-borrowed", {}, LOADED);
    await waitFor(
      () => expect(within(field).getByTestId("deck-card-form-borrowed-source")).toHaveTextContent(/Empruntée à Paul : 1 en EN/),
      LOADED,
    );
    fireEvent.click(within(field).getByTestId("deck-card-form-borrowed-take"));
    await waitFor(() => expect(within(form).queryByTestId("deck-card-form-borrowed-take")).not.toBeInTheDocument());
    fireEvent.click(within(field).getByRole("button", { name: "Ajouter : Dont empruntées" }));
    expect(within(form).getByTestId("deck-card-form-availability")).toHaveTextContent("1 empruntée");
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));
    await waitFor(() => expect(within(form).getByTestId("deck-card-form-feedback")).toHaveTextContent("empruntée à Paul"), LOADED);
    const ops = await afterLoan(app);
    expect(ops.map((op) => op.type)).toEqual(["deck.update", "deck_card.upsert", "loan.update"]);
    expect(ops[1].data).toMatchObject({ language_code: "EN", quantity: 1, proxy_quantity: 1 });
  });

  it("« Prendre dans la collection » propose la carte empruntée dans son groupe", async () => {
    const app = await start();
    const deck = await deckPlaying(app, 2, 2);
    await borrow(app);
    await openDeck(deck.key);
    await screen.findByTestId("deck-menu-collection", {}, LOADED);
    fireEvent.click(deckAction("deck-take-stock"));
    const group = await screen.findByTestId("stock-serve-borrowed", {}, LOADED);
    await waitFor(
      () => expect(within(group).getByTestId("stock-serve-borrowed-source")).toHaveTextContent(/Empruntée à Paul · FR/),
      LOADED,
    );
    expect(screen.getByTestId("deck-take-stock-apply")).toBeDisabled();
    fireEvent.click(within(group).getByTestId("stock-serve-plus"));
    expect(screen.getByTestId("stock-serve-summary")).toHaveTextContent("1 carte empruntée à Paul entre dans le deck");
    fireEvent.click(screen.getByTestId("deck-take-stock-apply"));
    await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument(), LOADED);
    const ops = await afterLoan(app);
    expect(ops.map((op) => op.type)).toEqual(["loan.update"]);
  });
});

it("l'import propose la carte empruntée et la range après la ligne en proxy", async () => {
  const server = createFakeServer();
  server.state.catalog = [library({ id: 20, name: "Blur", types: ["Combat"], cardSetIds: [31] })];
  const app = await renderApp({ server, catalog: true, online: false, hash: "#/decks?action=importer" });
  await borrow(app, { cardId: 20, languageCode: "EN", cardSetId: 31 });
  await screen.findByTestId("deck-import-input", {}, LOADED);
  fireEvent.change(screen.getByTestId("deck-import-text"), { target: { value: "1x Blur" } });
  fireEvent.click(screen.getByTestId("deck-import-continue"));
  const group = await screen.findByTestId("stock-serve-borrowed", {}, LOADED);
  fireEvent.click(within(group).getByTestId("stock-serve-plus"));
  expect(screen.getByTestId("deck-import-effect")).toHaveTextContent("1 empruntée, 0 en proxy");
  fireEvent.click(screen.getByTestId("deck-import-create"));
  await screen.findByTestId("deck-page", {}, LOADED);
  const ops = await afterLoan(app);
  expect(ops.map((op) => op.type)).toEqual(["deck.create", "deck_card.upsert", "loan.update"]);
});

it("D32 : le compteur de « Remplacer par une carte empruntée » a le format des autres, sans champ de saisie", async () => {
  setViewportWidth(1440);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await deckPlaying(app, 2, 2);
  await borrow(app, FR, 2);
  await openDeck(deck.key);
  const plus = await screen.findByRole("button", { name: /^Ajouter un exemplaire de/ }, LOADED);
  await waitFor(() => expect(plus).toHaveAttribute("data-plus", "choose"), LOADED);
  fireEvent.click(plus);
  const row = await screen.findByTestId("deck-card-borrow-existing", {}, LOADED);
  expect(within(row).queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(within(row).getByTestId("deck-card-borrow-minus")).toBeDisabled();
  fireEvent.click(within(row).getByTestId("deck-card-borrow-plus"));
  expect(within(row).getByTestId("deck-card-borrow-count")).toHaveTextContent("2");
  expect(within(row).getByTestId("deck-card-borrow-plus")).toBeDisabled();
});

/** Ouvre le détail d'une carte qui joue des proxies et rend le bouton « + Une carte empruntée ». */
async function addBorrowedButton(key: DeckKey) {
  await openDeck(key);
  fireEvent.click(within(await screen.findByTestId("deck-card", {}, LOADED)).getByTestId("deck-card-open"));
  return screen.findByTestId("deck-card-add-borrowed", {}, LOADED);
}

it("D33 : un seul emprunt, « + Une carte empruntée » remplace aussitôt un proxy et nomme le prêteur", async () => {
  setViewportWidth(1440);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await deckPlaying(app, 1, 1);
  await borrow(app);
  fireEvent.click(await addBorrowedButton(deck.key));
  expect(await screen.findByTestId("deck-card-borrowed-entering", {}, LOADED)).toHaveTextContent("empruntée à Paul");
  // Le proxy est déjà là : seul l'emprunt s'écrit, la quantité de la ligne ne change pas.
  expect((await afterLoan(app)).map((op) => op.type)).toEqual(["loan.update"]);
  await waitFor(() => expect(screen.queryByTestId("deck-card-add-borrowed")).not.toBeInTheDocument(), LOADED);
});

it("D33 : des proxies d'une autre impression passent à celle de l'emprunt, sans `deck_card.reprint`", async () => {
  setViewportWidth(1440);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await deckPlaying(app, 2, 2);
  await borrow(app, { ...FR, languageCode: "EN" });
  const before = (await operations(app)).length;
  fireEvent.click(await addBorrowedButton(deck.key));
  expect(await screen.findByTestId("deck-card-borrowed-entering", {}, LOADED)).toHaveTextContent("à la place d'un proxy");
  const ops = (await operations(app)).slice(before);
  expect(ops.map((op) => op.type)).not.toContain("deck_card.reprint");
  expect(ops.at(-1)?.type).toBe("loan.update");
  // Une ligne FR perd un exemplaire, une ligne EN le reçoit : le deck garde deux cartes.
  const lines = ops.filter((op) => op.type === "deck_card.upsert").map((op) => op.data);
  expect(lines).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ language_code: "FR", quantity: 1, proxy_quantity: 1 }),
      expect.objectContaining({ language_code: "EN", quantity: 1, proxy_quantity: 1 }),
    ]),
  );
  expect(lines).toHaveLength(2);
});

it("D33 : plusieurs impressions, le bouton ouvre le choix sans rien écrire", async () => {
  setViewportWidth(1440);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await deckPlaying(app, 1, 1);
  await borrow(app);
  await app.runtime.actions.createLoan({
    direction: "in",
    player: { name: "Marie" },
    lentOn: "2026-12-02",
    lines: [{ ...FR, languageCode: "EN", quantity: 1 }],
  });
  await addBorrowedButton(deck.key);
  const before = (await operations(app)).length;
  await waitFor(() => {
    const button = screen.getByTestId("deck-card-add-borrowed");
    if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button);
    expect(screen.getAllByTestId("deck-card-borrowed-option")).toHaveLength(2);
  }, LOADED);
  expect(await operations(app)).toHaveLength(before);
});

it("D34 : la feuille d'ajout de Chercher propose la carte empruntée et l'écrit par `borrows`", async () => {
  setViewportWidth(390);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
  await borrow(app);
  await go({ name: "search", q: "elan", deck: deck.key });
  fireEvent.click(within(await screen.findByTestId("search-row", {}, LOADED)).getByRole("button"));
  fireEvent.click(within(await screen.findByTestId("search-detail-sheet", {}, LOADED)).getByTestId("search-detail-add"));
  const sheet = await screen.findByTestId("search-add-sheet", {}, LOADED);
  const field = await within(sheet).findByTestId("search-add-borrowed", {}, LOADED);
  const take = within(field).queryByTestId("search-add-borrowed-take");
  if (take) fireEvent.click(take);
  fireEvent.click(within(field).getByRole("button", { name: "Ajouter : Dont empruntées" }));
  await waitFor(() => expect(within(sheet).getByTestId("search-add-effect")).toHaveTextContent("1 empruntée"), LOADED);
  fireEvent.click(within(sheet).getByTestId("search-add-submit"));
  await waitFor(async () => expect((await afterLoan(app)).map((op) => op.type)).toContain("loan.update"), LOADED);
});

it("avec des proxies, le `+` déplie « Remplacer des proxies » ; une autre impression y entre en un seul geste (C38)", async () => {
  setViewportWidth(1440);
  const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
  const deck = await deckPlaying(app, 2, 2);
  await borrow(app, { ...FR, languageCode: "EN" });
  await openDeck(deck.key);
  const plus = await screen.findByRole("button", { name: /^Ajouter un exemplaire de/ }, LOADED);
  await waitFor(() => expect(plus).toHaveAttribute("data-plus", "choose"), LOADED);
  fireEvent.click(plus);
  const row = await screen.findByTestId("deck-card-borrow-existing", {}, LOADED);
  await waitFor(() => expect(row).toHaveTextContent("Empruntée à Paul"), LOADED);
  fireEvent.click(within(row).getByTestId("deck-card-borrow-put"));
  await waitFor(async () => expect((await afterLoan(app)).map((op) => op.type)).toContain("loan.update"), LOADED);
  const ops = await afterLoan(app);
  // Les proxies FR passent à l'impression EN de l'emprunt, puis l'emprunt prend leur place : aucun `deck_card.reprint`.
  expect(ops.map((op) => op.type)).not.toContain("deck_card.reprint");
  expect(ops.at(-1)?.type).toBe("loan.update");
});

it("N49 : le formulaire modifie un emprunt dont une ligne rendue nomme un deck supprimé", async () => {
  const server = createFakeServer();
  server.state.players.push({ id: 2, name: "Paul", is_me: false });
  const returned = { returned_on: "2026-12-05", quantity: 1 };
  server.state.loans.push({
    id: 4,
    direction: "in",
    player_id: 2,
    lent_on: "2026-12-01",
    due_on: null,
    notes: null,
    lines: [
      { deck_id: 7, returned_quantity: 1, returns: [returned] },
      { deck_id: null, returned_quantity: 0, returns: [] },
    ].map((line) => ({
      card_id: 1,
      language_code: "FR",
      card_set_id: CARD_SET_ID,
      quantity: 1,
      inventory_id: null,
      card: { id: 1, vekn_id: 1, name: "Carte", category: "library" },
      ...line,
    })),
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  });
  const app = await renderApp({ server, catalog: true, hash: "#/collection?rangement=prets" });
  await act(async () => void (await app.runtime.refresh()));
  fireEvent.click(await screen.findByTestId("loan-edit", {}, LOADED));
  await screen.findByTestId("loan-form", {}, LOADED);
  act(() => setOnline(false));
  const loose = screen.getAllByTestId("loan-form-line")[1];
  fireEvent.click(within(loose).getByRole("button", { name: /^Ajouter/ }));
  fireEvent.click(screen.getByTestId("loan-form-submit"));

  await waitFor(() => expect(screen.queryByTestId("loan-form-sheet")).not.toBeInTheDocument(), LOADED);
  const ops = await operations(app);
  expect(ops.map((op) => op.type)).toEqual(["loan.update"]);
  expect(ops[0].data!.lines).toMatchObject([
    { quantity: 1, deck: { deck_id: 7 } },
    { quantity: 2 },
  ]);
});

it("le formulaire corrige la date d'un retour d'un prêt sortant dont le deck est supprimé", async () => {
  const server = createFakeServer();
  server.state.players.push({ id: 2, name: "Paul", is_me: false });
  server.state.loans.push({
    id: 4,
    direction: "out",
    player_id: 2,
    lent_on: "2026-12-01",
    due_on: null,
    notes: null,
    lines: [
      {
        card_id: 1,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity: 1,
        inventory_id: null,
        deck_id: 7,
        returned_quantity: 1,
        returns: [{ returned_on: "2026-12-05", quantity: 1 }],
        card: { id: 1, vekn_id: 1, name: "Carte", category: "library" },
      },
      // Une ligne encore dehors : un prêt entièrement rendu est au journal, qui ne le modifie pas.
      {
        card_id: 1,
        language_code: "FR",
        card_set_id: CARD_SET_ID,
        quantity: 1,
        inventory_id: 1,
        deck_id: null,
        returned_quantity: 0,
        returns: [],
        card: { id: 1, vekn_id: 1, name: "Carte", category: "library" },
      },
    ],
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  });
  server.state.stock.set(`1|FR|${CARD_SET_ID}`, {
    card_id: 1,
    language_code: "FR",
    card_set_id: CARD_SET_ID,
    quantity_owned: 2,
    notes: null,
  });
  const app = await renderApp({ server, catalog: true, hash: "#/collection?rangement=prets" });
  await act(async () => void (await app.runtime.refresh()));
  fireEvent.click(await screen.findByTestId("loan-edit", {}, LOADED));
  await screen.findByTestId("loan-form", {}, LOADED);
  act(() => setOnline(false));
  fireEvent.change(screen.getByTestId("loan-form-return-day"), { target: { value: "2026-12-06" } });
  fireEvent.click(screen.getByTestId("loan-form-submit"));

  await waitFor(() => expect(screen.queryByTestId("loan-form-sheet")).not.toBeInTheDocument(), LOADED);
  const ops = await operations(app);
  expect(ops.map((op) => op.type)).toEqual(["loan.update"]);
  expect(ops[0].data!.lines).toMatchObject([
    { deck: { deck_id: 7 }, returns: [{ returned_on: "2026-12-06", quantity: 1 }] },
    { quantity: 1 },
  ]);
});
