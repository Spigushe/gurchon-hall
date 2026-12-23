import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { todayLocal, type ResourceKey } from "../../../src/offline/vtes";
import { CARD_SET_ID, createFakeServer } from "../offline/fakeServer";
import { renderApp } from "./harness";

/**
 * Lot 14b, D1 : « Mes prêts » dans la Collection (saisie, retour partiel puis complet,
 * correction d'un retour, suppression avec confirmation, emprunt, retard), la mention
 * des decks, le retard sur l'accueil, le carnet et les refus de saisie, aux deux
 * largeurs, hors ligne : tout s'écrit par la file, jamais par l'API.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

const LENT = { cardId: 1, languageCode: "FR", cardSetId: 9 };

/** Trois exemplaires de la carte 1 (FR) dans « Non rangé ». */
async function seedStock({ runtime }: Pick<App, "runtime">) {
  await runtime.actions.saveStock({ ...LENT, quantityOwned: 3 });
}

async function openLoans(width: number, hash = "#/collection?rangement=prets") {
  setViewportWidth(width);
  const app = await renderApp({ online: false, hash, catalog: true });
  await screen.findByTestId("loans-view");
  return app;
}

/** Un prêt de deux exemplaires à Léa, saisi par la file. */
async function lendToLea({ runtime }: Pick<App, "runtime">, extra: { dueOn?: string; lentOn?: string } = {}) {
  await seedStock({ runtime });
  return runtime.actions.createLoan({
    direction: "out",
    player: { name: "Léa" },
    lentOn: extra.lentOn ?? "2026-12-01",
    dueOn: extra.dueOn,
    lines: [{ ...LENT, quantity: 2 }],
  });
}

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("Mes prêts (%s)", (_label, width) => {
  it("sans prêt : un état vide, la puce « Mes prêts » et les deux gestes de saisie", async () => {
    await openLoans(width);
    expect(await screen.findByTestId("loans-empty")).toBeInTheDocument();
    expect(screen.getByTestId("stock-filter-chip")).toHaveTextContent("Mes prêts");
    expect(screen.getByTestId("loans-summary")).toHaveTextContent("aucun prêt en cours");
    expect(screen.getByTestId("loan-new-out")).toBeInTheDocument();
    expect(screen.getByTestId("loan-new-in")).toBeInTheDocument();
    expect(screen.queryByTestId("stock-search")).not.toBeInTheDocument();
  });

  it("prête depuis « Non rangé » : la personne se crée à la volée, le prêt s'affiche et les libres baissent", async () => {
    const app = await openLoans(width);
    await seedStock(app);
    fireEvent.click(screen.getByTestId("loan-new-out"));
    await screen.findByTestId("loan-form");
    expect(screen.getByTestId("loan-form-lent-on")).toHaveValue(todayLocal());

    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Léa" } });
    expect(screen.getByTestId("loan-form-person-new")).toHaveTextContent("sera ajoutée");
    const option = await screen.findByTestId("loan-form-lendable-option");
    expect(option).toHaveTextContent("3 libres");
    fireEvent.click(option);
    fireEvent.click(option);
    expect(within(screen.getByTestId("loan-form-lines")).getByTestId("loan-form-line")).toHaveTextContent("Élan vital");
    await waitFor(() => expect(screen.getByTestId("loan-form-lendable-option")).toHaveTextContent("1 libre"));

    fireEvent.click(screen.getByTestId("loan-form-submit"));
    const loan = await screen.findByTestId("loan");
    expect(screen.queryByTestId("loan-form-sheet")).not.toBeInTheDocument();
    expect(within(loan).getByTestId("loan-title")).toHaveTextContent("Prêté à Léa");
    expect(within(loan).getByTestId("loan-line-remaining")).toHaveTextContent("2 / 2");
    expect(within(loan).getByTestId("loan-lines")).toHaveTextContent("Élan vital");
    expect(within(loan).getByTestId("loan-lines")).toHaveTextContent("depuis Non rangé");
    expect(screen.getByTestId("loans-summary")).toHaveTextContent("1 en cours");
  });

  it("propose une personne du carnet et ne crée rien quand elle existe", async () => {
    const app = await openLoans(width);
    await seedStock(app);
    await app.runtime.actions.createPlayer({ name: "Léa" });
    fireEvent.click(screen.getByTestId("loan-new-out"));
    await screen.findByTestId("loan-form");
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "lé" } });
    fireEvent.click(await screen.findByTestId("loan-form-person-option"));
    expect(screen.getByTestId("loan-form-person-input")).toHaveValue("Léa");
    expect(screen.queryByTestId("loan-form-person-new")).not.toBeInTheDocument();
  });

  it("refuse un brouillon incomplet sans rien écrire", async () => {
    await openLoans(width);
    fireEvent.click(screen.getByTestId("loan-new-out"));
    await screen.findByTestId("loan-form");
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    expect(await screen.findByTestId("loan-form-problems")).toHaveTextContent("Choisissez la personne");
    expect(screen.getByTestId("loan-form-problems")).toHaveTextContent("Ajoutez au moins une carte");
    expect(screen.queryByTestId("loan")).not.toBeInTheDocument();
  });

  it("refuse un prêt au-delà des libres, avec la raison de la couche hors ligne", async () => {
    const app = await openLoans(width);
    await seedStock(app);
    fireEvent.click(screen.getByTestId("loan-new-out"));
    await screen.findByTestId("loan-form");
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Léa" } });
    fireEvent.click(await screen.findByTestId("loan-form-lendable-option"));
    fireEvent.change(screen.getByRole("spinbutton", { name: /Exemplaires : Élan vital/ }), { target: { value: "9" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    expect(await screen.findByTestId("loan-form-error")).toHaveTextContent(/libre|disponible|prêter/i);
    expect(screen.getByTestId("loan-form-sheet")).toBeInTheDocument();
    expect(screen.queryByTestId("loan")).not.toBeInTheDocument();
  });

  it("emprunte une carte du catalogue : « Emprunté à », sans source", async () => {
    await openLoans(width);
    fireEvent.click(screen.getByTestId("loan-new-in"));
    await screen.findByTestId("loan-form");
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Marc" } });
    fireEvent.change(screen.getByRole("searchbox", { name: /Rechercher une carte/ }), { target: { value: "theo" } });
    fireEvent.click(await screen.findByTestId("card-picker-option"));
    expect(screen.getByTestId("loan-form-borrow-card")).toHaveTextContent("Theo Bell");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Exemplaires empruntés" }), { target: { value: "2" } });
    fireEvent.click(screen.getByTestId("loan-form-borrow-add"));
    expect(screen.getByTestId("loan-form-line")).toHaveTextContent("Theo Bell");
    fireEvent.click(screen.getByTestId("loan-form-submit"));

    const loan = await screen.findByTestId("loan");
    expect(within(loan).getByTestId("loan-title")).toHaveTextContent("Emprunté à Marc");
    expect(within(loan).getByTestId("loan-lines")).not.toHaveTextContent("depuis");
    expect(loan).toHaveAttribute("data-direction", "in");
  });

  it("rend une partie puis le reste : le retour du jour par défaut, puis le prêt passe dans les rendus", async () => {
    const app = await openLoans(width);
    await lendToLea(app);
    const loan = await screen.findByTestId("loan");

    fireEvent.click(within(loan).getByTestId("loan-return"));
    await screen.findByTestId("loan-return-form");
    expect(screen.getByTestId("loan-return-day")).toHaveValue(todayLocal());
    fireEvent.change(screen.getByRole("spinbutton", { name: /Rendus : Élan vital/ }), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("loan-return-submit"));

    await waitFor(() => expect(screen.getByTestId("loan-line-remaining")).toHaveTextContent("1 / 2"));
    expect(screen.getByTestId("loan-line-returns")).toHaveTextContent("1 exemplaire rendu le");
    expect(screen.getByTestId("loan")).toHaveAttribute("data-running", "true");

    fireEvent.click(screen.getByTestId("loan-return"));
    await screen.findByTestId("loan-return-form");
    expect(screen.getByRole("spinbutton", { name: /Rendus : Élan vital/ })).toHaveValue(1);
    fireEvent.click(screen.getByTestId("loan-return-submit"));

    // Le prêt clos quitte « Mes prêts » : il est dans le journal.
    await screen.findByTestId("loans-empty");
    expect(screen.queryByTestId("loan")).not.toBeInTheDocument();
    expect(screen.getByTestId("loans-journal-open")).toHaveTextContent("(1)");
  });

  it("refuse un retour sans carte et un retour avant le prêt", async () => {
    const app = await openLoans(width);
    await lendToLea(app);
    fireEvent.click(await screen.findByTestId("loan-return"));
    await screen.findByTestId("loan-return-form");
    fireEvent.change(screen.getByRole("spinbutton", { name: /Rendus : Élan vital/ }), { target: { value: "0" } });
    fireEvent.change(screen.getByTestId("loan-return-day"), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByTestId("loan-return-submit"));
    expect(await screen.findByTestId("loan-return-problems")).toHaveTextContent("précède le jour du prêt");
    expect(screen.getByTestId("loan-return-problems")).toHaveTextContent("au moins une carte");
  });

  it("corrige la date d'un retour dans la modification du prêt", async () => {
    const app = await openLoans(width);
    await lendToLea(app);
    const key = (await screen.findByTestId("loan")).getAttribute("data-loan-key")! as ResourceKey;
    await app.runtime.actions.returnLoan(key, { returnedOn: "2026-12-05", lines: [{ ...LENT, quantity: 1 }] });
    await waitFor(() => expect(screen.getByTestId("loan-line-returns")).toHaveTextContent("5 déc. 2026"));

    fireEvent.click(screen.getByTestId("loan-edit"));
    await screen.findByTestId("loan-form");
    expect(screen.getByTestId("loan-form-person-input")).toHaveValue("Léa");
    fireEvent.change(screen.getByTestId("loan-form-return-day"), { target: { value: "2026-12-06" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.getByTestId("loan-line-returns")).toHaveTextContent("6 déc. 2026"));
    expect(screen.queryByTestId("loan-form-sheet")).not.toBeInTheDocument();
  });

  it("modifie la date prévue et les notes d'un prêt", async () => {
    const app = await openLoans(width);
    await lendToLea(app);
    fireEvent.click(await screen.findByTestId("loan-edit"));
    await screen.findByTestId("loan-form");
    fireEvent.change(screen.getByTestId("loan-form-due-on"), { target: { value: "2027-01-15" } });
    fireEvent.change(screen.getByTestId("loan-form-notes"), { target: { value: "pour le tournoi" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.getByTestId("loan-due")).toHaveTextContent("15 janv. 2027"));
    expect(screen.getByTestId("loan-notes")).toHaveTextContent("pour le tournoi");
  });

  it("supprime un prêt après confirmation, en cours ou non : « Garder » ne supprime rien", async () => {
    const app = await openLoans(width);
    await lendToLea(app);
    fireEvent.click(await screen.findByTestId("loan-delete"));
    expect(screen.getByTestId("loan-delete-confirmation")).toHaveTextContent("redeviennent libres");
    fireEvent.click(screen.getByTestId("loan-delete-keep"));
    expect(screen.getByTestId("loan")).toBeInTheDocument();
    expect(screen.queryByTestId("loan-delete-confirmation")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("loan-delete"));
    fireEvent.click(screen.getByTestId("loan-delete-confirm"));
    await screen.findByTestId("loans-empty");
    expect(screen.queryByTestId("loan")).not.toBeInTheDocument();
  });

  it("un prêt en retard porte un badge lisible, passe avant les autres et se compte dans le résumé", async () => {
    const app = await openLoans(width);
    await seedStock(app);
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-10",
      dueOn: "2099-01-01",
      lines: [{ ...LENT, quantity: 1 }],
    });
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Marc" },
      lentOn: "2020-01-01",
      dueOn: "2020-02-01",
      lines: [{ ...LENT, quantity: 1 }],
    });
    await waitFor(() => expect(screen.getAllByTestId("loan")).toHaveLength(2));
    const [first, second] = screen.getAllByTestId("loan");
    expect(first).toHaveAttribute("data-overdue", "true");
    expect(within(first).getByTestId("loan-overdue")).toHaveTextContent("En retard depuis le 1 févr. 2020");
    // La colonne Échéance : la date seule, en couleur de retard, puis un court badge lisible en entier.
    expect(within(first).getByTestId("loan-due")).not.toHaveTextContent("retour prévu");
    expect(within(first).getByTestId("loan-due").querySelector(".loan-due-date--late")).toHaveTextContent("1 févr. 2020");
    expect(within(first).getByTestId("loan-overdue").querySelector(".sr-only")).toHaveTextContent("depuis le 1 févr. 2020");
    expect(within(second).getByTestId("loan-due").querySelector(".loan-due-date--late")).toBeNull();
    expect(within(second).getByTestId("loan-due")).toHaveTextContent("1 janv. 2099");
    expect(within(second).queryByTestId("loan-overdue")).not.toBeInTheDocument();
    expect(first).toHaveTextContent("Prêté à Marc");
    expect(second).toHaveAttribute("data-overdue", "false");
    expect(screen.getByTestId("loans-summary")).toHaveTextContent("2 en cours · 1 en retard");
  });
});

describe("Mes prêts, entrées et sorties de la Collection", () => {
  it("s'ouvre depuis la feuille « Rangements » et depuis le filtre, et se quitte par la puce", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await seedStock(app);
    await screen.findAllByTestId("stock-entry");

    fireEvent.click(screen.getByTestId("stock-inventories-open"));
    expect(await screen.findByTestId("inventory-loans-row")).toHaveTextContent("Rangement fictif");
    fireEvent.click(screen.getByTestId("inventory-loans-name"));
    await screen.findByTestId("loans-view");
    expect(window.location.hash).toBe("#/collection?rangement=prets");

    fireEvent.click(screen.getByTestId("stock-filter-chip-remove"));
    await screen.findAllByTestId("stock-entry");
    expect(window.location.hash).toBe("#/collection");

    fireEvent.click(screen.getByTestId("stock-filters-open"));
    fireEvent.change(await screen.findByTestId("stock-inventory-filter"), { target: { value: "loans" } });
    await screen.findByTestId("loans-view");
    expect(window.location.hash).toBe("#/collection?rangement=prets");
  });

  it("une carte empruntée a sa ligne à zéro possédé, un symbole des prêts, et un lien vers « Mes prêts »", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await app.runtime.actions.createLoan({
      direction: "in",
      player: { name: "Marc" },
      lentOn: "2026-12-01",
      lines: [{ cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 2 }],
    });
    const row = await screen.findByTestId("stock-entry");
    expect(within(row).getByTestId("stock-entry-quantity")).toHaveTextContent("0");
    const symbol = within(row).getByTestId("stock-entry-zone-symbol");
    expect(symbol).toHaveAttribute("data-zone", "loans");
    expect(within(symbol).getByText((_c, node) => node?.getAttribute("data-icon") === "loans")).toBeTruthy();
    fireEvent.click(within(row).getByTestId("stock-entry-zones-toggle"));
    expect(within(row).getByTestId("stock-entry-zone-detail")).toHaveTextContent("Mes prêts : 2 empruntés");
    fireEvent.click(within(row).getByTestId("stock-entry-zone-loans-link"));
    await screen.findByTestId("loans-view");
    expect(window.location.hash).toBe("#/collection?rangement=prets");
  });

  it("n'ouvre pas la saisie d'une carte au clavier sous « Mes prêts »", async () => {
    await openLoans(1440);
    await act(async () => {});
    fireEvent.keyDown(document.body, { key: "n" });
    expect(screen.queryByTestId("stock-form-sheet")).not.toBeInTheDocument();
  });
});

describe("decks : icône « prêtée », mention et exemplaires empruntés (D2, D12, D13)", () => {
  async function lendFromDeck(app: App) {
    await app.runtime.actions.saveStock({ ...LENT, quantityOwned: 3 });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: false });
    await app.runtime.actions.saveDeckCard(deck.key, { ...LENT, quantity: 2, proxyQuantity: 0 });
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      lines: [{ ...LENT, quantity: 1, deck: deck.key }],
    });
    return deck;
  }

  it("la liste des decks et le détail disent « avec au moins une carte prêtée », la ligne porte l'icône et le nombre", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await lendFromDeck(app);
    const note = await screen.findByTestId("deck-lent-note");
    expect(note).toHaveTextContent("avec au moins une carte prêtée");

    window.location.hash = `#/decks/${deck.key}`;
    await screen.findByTestId("deck-page");
    expect(await screen.findByTestId("deck-lent-note")).toHaveTextContent("avec au moins une carte prêtée");
    expect(screen.getByTestId("deck-status")).toHaveTextContent("Deck");
    const mark = await screen.findByTestId("deck-card-lent");
    expect(mark).toHaveAttribute("data-count", "1");
    expect(mark).toHaveTextContent("1 exemplaire prêté");
  });

  it("sans prêt en cours, ni mention ni icône", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: false });
    await screen.findByText(/Banu Princes/);
    expect(screen.queryByTestId("deck-lent-note")).not.toBeInTheDocument();
  });
});

describe("accueil : le retard se signale (D9)", () => {
  it("un prêt en retard apparaît sur l'accueil avec un lien vers « Mes prêts »", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    await seedStock(app);
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2020-01-01",
      dueOn: "2020-02-01",
      lines: [{ ...LENT, quantity: 1 }],
    });
    const alert = await screen.findByTestId("home-loans-overdue");
    expect(alert).toHaveTextContent("1 prêt en retard");
    expect(within(alert).getByTestId("home-loans-overdue-line")).toHaveTextContent("Prêté à Léa : retour prévu le 1 févr. 2020");
    expect(alert).toHaveAttribute("href", "#/collection?rangement=prets");
  });

  it("rien sur l'accueil sans prêt en retard, ni pour un prêt à date prévue future ou sans date", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    await seedStock(app);
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      dueOn: "2099-01-01",
      lines: [{ ...LENT, quantity: 1 }],
    });
    await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Marc" },
      lentOn: "2020-01-01",
      lines: [{ ...LENT, quantity: 1 }],
    });
    await screen.findByTestId("home-page");
    await act(async () => {});
    expect(screen.queryByTestId("home-loans-overdue")).not.toBeInTheDocument();
  });
});

describe("carnet : une personne qui a des prêts ne se supprime pas (C13)", () => {
  it("dit combien de prêts et où les supprimer, sans rien écrire", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, hash: "#/carnet", catalog: true });
    await lendToLea(app);
    await waitFor(() => expect(screen.getByTestId("notebook-player-usage")).toHaveTextContent("1 prêt"));
    fireEvent.click(screen.getByTestId("notebook-player-delete"));
    expect(await screen.findByTestId("notebook-player-refused")).toHaveTextContent("a 1 prêt, en cours ou rendu");
    expect(screen.getByTestId("notebook-player-refused")).toHaveTextContent("Mes prêts");
    expect(screen.queryByTestId("notebook-player-confirmation")).not.toBeInTheDocument();
  });
});

describe("saisie d'une partie : D12, un deck dont une carte est prêtée (C9, C10)", () => {
  /** Un Grand Prix qui court aujourd'hui, un deck de deux exemplaires dont un est prêté. */
  async function openGrandPrix(tier: string) {
    const server = createFakeServer();
    server.state.stock.set(`1|FR|${CARD_SET_ID}`, { card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity_owned: 3, notes: null });
    server.state.decks.push({ id: 1, name: "Banu Princes", discriminator: "0001", client_ref: null, proxy_allowed: false, archived_at: null });
    server.state.deckCards.push({ deck_id: 1, card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 2, proxy_quantity: 0 });
    server.state.players.push({ id: 2, name: "Léa", is_me: false });
    server.state.tournaments.push({
      id: 1,
      name: "Grand Prix de Lyon",
      start_date: todayLocal(),
      end_date: null,
      venue_id: null,
      deck_policy: "multi",
      format: "constructed",
      event_tier: tier,
      final_deck_rule: "best_performing",
      round_count: 3,
      player_count: null,
      my_ranking: null,
      notes: null,
      updated_at: "2026-10-24T10:00:00Z",
    });
    const app = await renderApp({ server, hash: "#/parties" });
    await act(async () => {
      await app.runtime.refresh();
    });
    await app.runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-01",
      lines: [{ cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1, deck: "id:1" }],
    });
    return app;
  }

  async function fillGame() {
    await screen.findByTestId("games-empty");
    fireEvent.click(screen.getByTestId("games-new-desktop"));
    await screen.findByTestId("game-form");
    fireEvent.click(screen.getByTestId("game-form-tournament"));
    fireEvent.click(within(screen.getByTestId("game-tournament-picker-options")).getByText("Grand Prix de Lyon"));
    fireEvent.click(await screen.findByTestId("game-form-deck-change"));
    fireEvent.click(within(screen.getByTestId("game-deck-picker-options")).getByText("Banu Princes"));
    fireEvent.click(screen.getByTestId("game-form-submit"));
  }

  it("refuse la partie d'un Grand Prix avec ce deck, en disant pourquoi, et n'écrit rien", async () => {
    const app = await openGrandPrix("grand_prix");
    await app.settle();
    const queued = (await app.runtime.outbox.list()).length;
    await fillGame();
    const error = await screen.findByTestId("game-form-error");
    expect(error).toHaveTextContent("Banu Princes#0001 a une carte prêtée pendant le tournoi");
    expect(error).toHaveTextContent("championnat national, en Grand Prix ni en championnat continental");
    expect(screen.getByTestId("game-form")).toBeInTheDocument();
    expect((await app.runtime.outbox.list()).length).toBe(queued);
  });

  it("accepte la même partie dans un tournoi standard", async () => {
    const app = await openGrandPrix("standard");
    await fillGame();
    await waitFor(() => expect(screen.queryByTestId("game-form")).not.toBeInTheDocument());
    const types = (await app.runtime.outbox.list()).map((entry) => entry.operation.type);
    expect(types[types.length - 1]).toBe("game.create");
  });
});
