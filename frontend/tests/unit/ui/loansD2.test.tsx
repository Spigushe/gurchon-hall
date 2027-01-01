import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { todayLocal, type DeckKey } from "../../../src/offline/vtes";
import { CARD_SET_ID, createFakeServer } from "../offline/fakeServer";
import { renderApp, deckAction } from "./harness";

/**
 * Lot 14b, D2 : emprunter ou prêter depuis la fiche d'une carte (D17), « Suivre mes prêts »
 * sur l'accueil (D18), une carte empruntée qui sert un deck (D19) dans la saisie d'un emprunt,
 * dans le deckbuilder et dans « Mes prêts », et le refus des proxies en championnat (D20). Tout
 * se joue hors ligne : la saisie passe par la file, jamais par l'API.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

const FR = { cardId: 1, languageCode: "FR", cardSetId: CARD_SET_ID };
const EN = { cardId: 1, languageCode: "EN", cardSetId: CARD_SET_ID };
const LOADED = { timeout: 10_000 };

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

/** Les opérations de la file, dans l'ordre. */
const operations = async (app: Pick<App, "runtime">) =>
  (await app.runtime.outbox.list()).map((entry) => entry.operation as { type: string; data?: Record<string, unknown> });
const types = async (app: Pick<App, "runtime">) => (await operations(app)).map((operation) => operation.type);

/** Un deck qui joue `proxies` proxies de la carte 1 (FR) et autorise les proxies. */
async function deckWithProxies(app: App, proxies = 2, line = FR, name = "Banu Princes") {
  const deck = await app.runtime.actions.createDeck({ name, proxyAllowed: true });
  await app.runtime.actions.saveDeckCard(deck.key, { ...line, quantity: proxies, proxyQuantity: proxies });
  return deck;
}

/** Ouvre la composition d'un deck puis le détail de sa première carte. */
async function openCardDetail(key: DeckKey) {
  await go({ name: "deck", key });
  await screen.findByTestId("deck-page");
  fireEvent.click(within(await screen.findByTestId("deck-card", {}, LOADED)).getByTestId("deck-card-open"));
  return screen.findByTestId("deck-card-detail");
}

/** « Remplacer des proxies » est replié ; les tableaux se remontent à chaque lecture locale : on déplie jusqu'à voir la section. */
async function unfold(): Promise<HTMLElement> {
  await waitFor(() => {
    const toggle = within(screen.getByTestId("deck-card-detail")).getByTestId("deck-card-proxies-toggle");
    if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
    expect(screen.getByTestId("deck-card-proxies")).toBeInTheDocument();
  }, LOADED);
  return screen.getByTestId("deck-card-proxies");
}

/** Un élément de la section dépliée : la section se redéplie si une relecture a remonté le détail. */
async function inPanel(testId: string): Promise<HTMLElement> {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    const toggle = within(screen.getByTestId("deck-card-detail")).getByTestId("deck-card-proxies-toggle");
    if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
    found = screen.getByTestId(testId);
  }, LOADED);
  return found as HTMLElement;
}

/** « Emprunter une carte » : le clic se rejoue tant que la saisie ne s'est pas ouverte (le détail se remonte à chaque relecture). */
async function openBorrowForm(): Promise<HTMLElement> {
  await waitFor(() => {
    const toggle = within(screen.getByTestId("deck-card-detail")).getByTestId("deck-card-proxies-toggle");
    if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
    fireEvent.click(screen.getByTestId("deck-card-borrow-new"));
    expect(screen.getByTestId("loan-form")).toBeInTheDocument();
  }, LOADED);
  return screen.getByTestId("loan-form");
}

/** Déplie « Rendre » de la ligne jusqu'à voir son panneau. */
async function openReturn(): Promise<void> {
  await waitFor(() => {
    const toggle = screen.getAllByTestId("deck-card-return-toggle")[0];
    if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
    expect(screen.getByTestId("deck-card-return")).toBeInTheDocument();
  }, LOADED);
}

/** L'icône « empruntée » du tableau (le détail ouvert porte la sienne, au même identifiant). */
const tableMark = () => within(screen.getByTestId("deck-card")).findByTestId("deck-card-borrowed", {}, LOADED);

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("fiche d'une carte : emprunter ou prêter (D17, %s)", (_label, width) => {
  async function openSheet() {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await app.runtime.actions.saveStock({ ...FR, quantityOwned: 3 });
    await screen.findByTestId("stock-entry");
    return app;
  }
  const open = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Modifier Élan vital (FR)" }));
    return screen.findByTestId("stock-form");
  };

  it("« Prêter » ouvre la saisie d'un prêt sur cette carte, prise dans « Non rangé », et revient à la fiche", async () => {
    const app = await openSheet();
    await open();
    expect(screen.getByTestId("stock-line-loans")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("stock-line-lend"));
    await screen.findByTestId("loan-form");
    expect(screen.getByTestId("loan-form")).toHaveAttribute("data-direction", "out");
    const line = screen.getByTestId("loan-form-line");
    expect(line).toHaveTextContent("Élan vital");
    expect(line).toHaveTextContent("FR");
    await waitFor(() => expect(screen.getByTestId("loan-form-line")).toHaveTextContent("depuis Non rangé"));

    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Léa" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());
    // La saisie s'est refermée sur la fiche.
    expect(await screen.findByTestId("stock-form")).toBeInTheDocument();
    expect(await types(app)).toEqual(["stock.upsert", "player.create", "loan.create"]);
  });

  it("« Emprunter » ouvre la saisie d'un emprunt sur cette carte, sans source", async () => {
    const app = await openSheet();
    await open();
    fireEvent.click(screen.getByTestId("stock-line-borrow"));
    await screen.findByTestId("loan-form");
    expect(screen.getByTestId("loan-form")).toHaveAttribute("data-direction", "in");
    expect(screen.getByTestId("loan-form-line")).toHaveTextContent("Élan vital");
    expect(screen.getByTestId("loan-form-line")).not.toHaveTextContent("depuis");
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Marc" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());
    const created = (await operations(app)).find((operation) => operation.type === "loan.create");
    expect(created?.data).toMatchObject({ direction: "in", lines: [{ card_id: 1, language_code: "FR", quantity: 1 }] });
  });

  it("les boutons suivent « Mes prêts » : « Prêter » d'abord en primaire, puis « Emprunter » en secondaire (D26)", async () => {
    await openSheet();
    await open();
    const buttons = within(screen.getByTestId("stock-line-loans")).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Prêter", "Emprunter"]);
    expect(buttons[0]).toHaveClass("btn", "btn-primary");
    expect(buttons[1]).toHaveClass("btn", "btn-secondary");
    for (const button of buttons) expect(button.querySelector("svg")).toBeInTheDocument();
  });

  it("« Prêter » n'est pas proposé quand rien n'est libre ; « Emprunter » l'est toujours", async () => {
    const app = await openSheet();
    await app.runtime.actions.createLoan({ direction: "out", player: { name: "Léa" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 3 }] });
    await open();
    expect(screen.getByTestId("stock-line-borrow")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("stock-line-lend")).not.toBeInTheDocument());
  });
});

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("accueil : le bouton des prêts, selon qu'un prêt court (D18, %s)", (_label, width) => {
  // Au téléphone, les libellés sont abrégés (Lot 15, D11).
  const lendLabel = width < 1024 ? /^Prêter$/ : /^Prêter une carte$/;
  const followLabel = width < 1024 ? /^Prêts$/ : /^Suivre mes prêts$/;
  it("sans prêt en cours : « Prêter une carte » ouvre la saisie ; avec un prêt : « Suivre mes prêts » mène à « Mes prêts »", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    await app.runtime.actions.saveStock({ ...FR, quantityOwned: 3 });
    const button = await screen.findByTestId("home-loans-follow");
    expect(button).toHaveTextContent(lendLabel);
    expect(button).toHaveAttribute("data-mode", "lend");
    fireEvent.click(button);
    await screen.findByTestId("loan-form", {}, LOADED);
    expect(screen.getByTestId("loan-form")).toHaveAttribute("data-direction", "out");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());

    await app.runtime.actions.createLoan({ direction: "out", player: { name: "Léa" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 1 }] });
    await waitFor(() => expect(screen.getByTestId("home-loans-follow")).toHaveTextContent(followLabel));
    const follow = screen.getByTestId("home-loans-follow");
    expect(follow).toHaveAttribute("data-mode", "follow");
    expect(follow).toHaveAttribute("href", "#/collection?rangement=prets");
    expect(screen.queryByTestId("home-loans-overdue")).not.toBeInTheDocument();
    fireEvent.click(follow);
    await screen.findByTestId("loans-view");
  });

  it("un emprunt compte comme un prêt en cours, et le retour complet du dernier ramène « Prêter une carte »", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/", catalog: true });
    const loan = await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 1 }] });
    await waitFor(() => expect(screen.getByTestId("home-loans-follow")).toHaveTextContent(followLabel));
    await app.runtime.actions.returnLoan(loan.key, { returnedOn: todayLocal(), lines: [{ ...FR, quantity: 1 }] });
    await waitFor(() => expect(screen.getByTestId("home-loans-follow")).toHaveTextContent(lendLabel));
    expect(screen.getAllByTestId("home-loans-follow")).toHaveLength(1);
  });
});

describe("emprunt pour un deck : la saisie (D19, C19)", () => {
  async function openBorrow(setup: (app: App) => Promise<void>) {
    setViewportWidth(1440);
    const app = await renderApp({ cardLanguage: "FR", online: false, hash: "#/collection?rangement=prets", catalog: true });
    await setup(app);
    await screen.findByTestId("loans-view");
    fireEvent.click(screen.getByTestId("loan-new-in"));
    await screen.findByTestId("loan-form");
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Marc" } });
    fireEvent.change(screen.getByRole("searchbox", { name: /Rechercher une carte/ }), { target: { value: "elan" } });
    fireEvent.click(await screen.findByTestId("card-picker-option"));
    fireEvent.click(screen.getByTestId("loan-form-borrow-add"));
    return app;
  }

  it("propose le deck dont la ligne a des proxies de cette impression, et l'emprunt le sert", async () => {
    const app = await openBorrow(async (a) => void (await deckWithProxies(a)));
    const select = await screen.findByTestId("loan-form-line-deck");
    expect(within(select).getByRole("option", { name: /Banu Princes : 1 proxy/ })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: (within(select).getByRole("option", { name: /Banu Princes/ }) as HTMLOptionElement).value } });
    expect(screen.getByTestId("loan-form-line-deck-hint")).toHaveTextContent("prend la place d'un proxy");
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());

    const ops = await operations(app);
    const created = ops.find((operation) => operation.type === "loan.create");
    expect(created?.data).toMatchObject({ direction: "in", lines: [{ card_id: 1, language_code: "FR", deck: { client_ref: expect.any(String) } }] });
    expect(ops.map((operation) => operation.type)).not.toContain("deck_card.reprint");
    const loan = await screen.findByTestId("loan");
    expect(within(loan).getByTestId("loan-line-deck")).toHaveTextContent("pour le deck « Banu Princes »");
  });

  it("change d'abord l'impression des proxies quand elle diffère (deck_card.reprint avant loan.create)", async () => {
    const app = await openBorrow(async (a) => void (await deckWithProxies(a, 2, EN)));
    const select = await screen.findByTestId("loan-form-line-deck");
    const option = within(select).getByRole("option", { name: /Banu Princes/ }) as HTMLOptionElement;
    expect(option).toHaveAttribute("data-plan", "reprint");
    expect(option).toHaveTextContent("changé d'impression");
    fireEvent.change(select, { target: { value: option.value } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());

    const list = await types(app);
    expect(list.indexOf("deck_card.reprint")).toBeGreaterThan(-1);
    expect(list.indexOf("deck_card.reprint")).toBeLessThan(list.indexOf("loan.create"));
  });

  it("ajoute la carte en proxy puis l'emprunte quand le deck ne l'a pas encore et autorise les proxies", async () => {
    const app = await openBorrow(async (a) => void (await a.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true })));
    const select = await screen.findByTestId("loan-form-line-deck");
    const option = within(select).getByRole("option", { name: /Banu Princes/ }) as HTMLOptionElement;
    expect(option).toHaveAttribute("data-plan", "add-proxy");
    fireEvent.change(select, { target: { value: option.value } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());
    const list = await types(app);
    expect(list.indexOf("deck_card.upsert")).toBeGreaterThan(-1);
    expect(list.indexOf("deck_card.upsert")).toBeLessThan(list.indexOf("loan.create"));
  });

  it("ne propose pas un deck sans proxy de la carte qui n'en autorise pas, ni un deck archivé", async () => {
    await openBorrow(async (a) => {
      await a.runtime.actions.createDeck({ name: "Sans proxy", proxyAllowed: false });
      const archived = await deckWithProxies(a, 2, FR, "Archivé");
      await a.runtime.actions.updateDeck(archived.key, { archived: true });
    });
    const select = await screen.findByTestId("loan-form-line-deck");
    expect(within(select).queryByRole("option", { name: /Sans proxy/ })).not.toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: /Archivé/ })).not.toBeInTheDocument();
    expect(within(select).getAllByRole("option")).toHaveLength(1);
  });
});

describe("deckbuilder : une carte empruntée remplace un proxy (D19)", () => {
  async function openDeck() {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await deckWithProxies(app, 2);
    await openCardDetail(deck.key);
    await unfold();
    return { app, deck };
  }

  it("« Emprunter une carte » ouvre la saisie d'un emprunt qui sert déjà ce deck ; la ligne porte l'icône, le deck la mention", async () => {
    const { app } = await openDeck();
    const form = await openBorrowForm();
    expect(form).toHaveAttribute("data-direction", "in");
    expect(await screen.findByTestId("loan-form-line-deck", {}, LOADED)).toHaveDisplayValue(/Banu Princes/);
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Marc" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument());

    expect(await tableMark()).toHaveAttribute("data-count", "1");
    expect(await tableMark()).toHaveTextContent("1 exemplaire emprunté");
    expect(await screen.findByTestId("deck-borrowed-note")).toHaveTextContent("avec au moins une carte empruntée");
    expect(await types(app)).toContain("loan.create");
  });

  it("met dans le deck une part d'un emprunt en cours sans deck (loan.update, ligne coupée en deux)", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await deckWithProxies(app, 2);
    const loan = await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 2 }] });
    await openCardDetail(deck.key);
    const row = await inPanel("deck-card-borrow-existing");
    await waitFor(() => expect(row).toHaveTextContent("Empruntée à Marc"));
    fireEvent.click(within(row).getByTestId("deck-card-borrow-put"));

    expect(await tableMark()).toHaveAttribute("data-count", "1");
    const update = (await operations(app)).find((operation) => operation.type === "loan.update");
    expect(update?.data).toMatchObject({ lines: [{ quantity: 1 }, { quantity: 1, deck: expect.anything() }] });
    expect(loan.key).toMatch(/^ref:/);
  });

  it("rend la carte depuis sa ligne : le deck retrouve un proxy, `loan.return` désigne la ligne par son deck", async () => {
    const { app, deck } = await openDeck();
    await openBorrowForm();
    fireEvent.change(screen.getByTestId("loan-form-person-input"), { target: { value: "Marc" } });
    fireEvent.click(screen.getByTestId("loan-form-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-form")).not.toBeInTheDocument(), LOADED);
    await tableMark();

    await openReturn();
    expect(await screen.findByTestId("deck-card-return-hint")).toHaveTextContent("Le deck retrouve 1 proxy");
    expect(screen.getByTestId("deck-card-return-day")).toHaveValue(todayLocal());
    fireEvent.click(screen.getByTestId("deck-card-return-confirm"));

    await waitFor(() => expect(screen.queryAllByTestId("deck-card-borrowed")).toHaveLength(0));
    const returned = (await operations(app)).find((operation) => operation.type === "loan.return");
    expect(returned?.data).toMatchObject({ returned_on: todayLocal(), lines: [{ card_id: 1, quantity: 1, deck: expect.anything() }] });
    expect(deck.key).toMatch(/^ref:/);
  });

  it("une ligne servie par deux emprunts demande lequel rendre", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await deckWithProxies(app, 2);
    const lines = [{ ...FR, quantity: 1, deck: deck.key }];
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Léa" }, lentOn: "2026-12-02", lines });
    const detail = await openCardDetail(deck.key);
    await within(detail).findByTestId("deck-card-line");
    await openReturn();
    const select = await screen.findByTestId("deck-card-return-loan");
    expect(within(select).getAllByRole("option")).toHaveLength(2);
    fireEvent.change(select, { target: { value: (within(select).getByRole("option", { name: /Léa/ }) as HTMLOptionElement).value } });
    fireEvent.click(screen.getByTestId("deck-card-return-confirm"));
    await waitFor(() => expect(within(screen.getByTestId("deck-card")).getByTestId("deck-card-borrowed")).toHaveAttribute("data-count", "1"));
    const returns = (await operations(app)).filter((operation) => operation.type === "loan.return");
    expect(returns).toHaveLength(1);
  });

  async function deckBorrowing(quantity: number, extra = false) {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity, proxyQuantity: quantity });
    if (extra) await app.runtime.actions.saveDeckCard(deck.key, { cardId: 3, languageCode: "FR", cardSetId: CARD_SET_ID, quantity: 1, proxyQuantity: 1 });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity, deck: deck.key }] });
    if (extra) {
      await go({ name: "deck", key: deck.key });
      await screen.findByTestId("deck-page");
      await screen.findAllByTestId("deck-card", {}, LOADED);
      return { app, deck };
    }
    const detail = await openCardDetail(deck.key);
    expect(await within(detail).findByTestId("deck-card-borrowed-hint", {}, LOADED)).toHaveTextContent("chaque carte empruntée qui sort est remplacée par un proxy");
    return { app, deck };
  }

  /** La poubelle de la ligne d'Élan vital, au bout de sa rangée : la rangée se remonte à chaque relecture, le clic se rejoue. */
  const TRASH = "Retirer toute la ligne Élan vital (FR) du deck";
  const removeLine = () =>
    waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: TRASH }));
    }, LOADED);

  it("retirer la ligne entière avertit en tête de la composition, la carte nommée, sans avis sur une ligne disparue (C23)", async () => {
    await deckBorrowing(1);
    await removeLine();
    const notice = await screen.findByTestId("deck-removed-borrowed-notice", {}, LOADED);
    expect(notice).toHaveTextContent("La carte empruntée Élan vital quitte le deck : elle reste dans « Mes prêts ».");
    expect(notice).toHaveAttribute("role", "status");
    // Le deck n'a plus de ligne : l'avis reste affiché au-dessus de l'état vide.
    expect(await screen.findByTestId("deck-cards-empty", {}, LOADED)).toBeInTheDocument();
    expect(screen.getByTestId("deck-removed-borrowed-notice")).toBeInTheDocument();
    expect(screen.queryByTestId("deck-card-borrowed-leaving")).not.toBeInTheDocument();
  });

  it("au pluriel : « N cartes empruntées (carte) quittent le deck », et la fermeture le retire", async () => {
    await deckBorrowing(2);
    // Le détail se remonte à chaque relecture locale : le clic se rejoue tant que l'avis n'est pas là.
    await waitFor(() => {
      const remove = screen.queryByRole("button", { name: TRASH });
      if (remove) fireEvent.click(remove);
      expect(screen.getByTestId("deck-removed-borrowed-notice")).toBeInTheDocument();
    }, LOADED);
    const notice = screen.getByTestId("deck-removed-borrowed-notice");
    expect(notice).toHaveTextContent("2 cartes empruntées (Élan vital) quittent le deck : elles restent dans « Mes prêts ».");
    fireEvent.click(screen.getByTestId("deck-removed-borrowed-close"));
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
  });

  it("l'avis de tête s'efface à la modification suivante du deck", async () => {
    await deckBorrowing(1, true);
    const elan = (await screen.findAllByTestId("deck-card", {}, LOADED)).find((card) => /Élan vital/.test(card.textContent ?? ""));
    fireEvent.click(within(elan as HTMLElement).getByTestId("deck-card-open"));
    await screen.findByTestId("deck-card-detail", {}, LOADED);
    await removeLine();
    await screen.findByTestId("deck-removed-borrowed-notice", {}, LOADED);
    // La relecture locale qui suit le retrait remonte la composition : attendre qu'elle soit faite,
    // sans quoi le clic suivant peut tomber sur un bouton aussitôt remplacé.
    await waitFor(() => expect(screen.queryByRole("button", { name: /Élan vital \(FR\)/ })).not.toBeInTheDocument(), LOADED);
    fireEvent.click(await screen.findByRole("button", { name: /Retirer Theo Bell \(FR\) du deck/ }));
    await waitFor(() => expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument(), LOADED);
  });

  /** Les lignes écrites de la file, dans l'ordre : le type et les quantités. */
  const written = async (app: App) =>
    (await operations(app))
      .filter((operation) => operation.type === "deck_card.upsert" || operation.type === "deck_card.delete" || operation.type === "deck.update")
      .map((operation) =>
        operation.type === "deck.update"
          ? `update:${String(operation.data?.proxy_allowed)}`
          : operation.type === "deck_card.delete"
            ? "delete"
            : `${String(operation.data?.quantity)},${String(operation.data?.proxy_quantity)}`,
      );

  const lineQuantity = () => within(screen.getByTestId("deck-card")).getByTestId("deck-card-quantity");

  it("D23 : « − » sur une ligne (2, 0) toute empruntée la garde à 2 avec un proxy, l'avis dit l'échange, sans avis de tête", async () => {
    const { app } = await deckBorrowing(2);
    fireEvent.click(screen.getByRole("button", { name: "Remplacer par un proxy un exemplaire emprunté de Élan vital (FR)" }));
    const notice = await screen.findByTestId("deck-card-borrowed-leaving", {}, LOADED);
    expect(notice).toHaveTextContent(
      "1 carte empruntée quitte le deck, remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour.",
    );
    expect(notice).not.toHaveTextContent("aucun proxy ne la remplace");
    expect(notice).not.toHaveTextContent("autorise de nouveau");
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
    await waitFor(() => expect(lineQuantity()).toHaveTextContent("2"));
    const line = await screen.findByTestId("deck-card-line", {}, LOADED);
    await waitFor(() => expect(line).toHaveAttribute("data-proxy-quantity", "1"));
    expect(await written(app)).toContain("2,1");
    expect(await written(app)).not.toContain("delete");
  });

  it("D23 : « − » suivant, la ligne (2, 1) passe toute en proxy, et « − » encore la baisse sans carte empruntée", async () => {
    const { app } = await deckBorrowing(2);
    const swap = "Remplacer par un proxy un exemplaire emprunté de Élan vital (FR)";
    fireEvent.click(screen.getByRole("button", { name: swap }));
    await waitFor(() => expect(screen.getAllByTestId("deck-card-borrowed")[0]).toHaveAttribute("data-count", "1"), LOADED);
    fireEvent.click(await screen.findByRole("button", { name: swap }));
    const notice = await screen.findByTestId("deck-card-borrowed-leaving", {}, LOADED);
    await waitFor(() => expect(screen.queryAllByTestId("deck-card-borrowed")).toHaveLength(0), LOADED);
    expect(await written(app)).toContain("2,2");
    expect(notice).toBeInTheDocument();
    // Plus aucune carte empruntée : le « − » baisse le total, sans avis.
    fireEvent.click(await screen.findByRole("button", { name: "Retirer un exemplaire de Élan vital (FR)" }));
    await waitFor(() => expect(lineQuantity()).toHaveTextContent("1"), LOADED);
    expect(screen.queryByTestId("deck-card-borrowed-leaving")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
  });

  it("D23, Q6 : « − » à 1 sur (1, 0) empruntée échange, puis « − » retire la ligne sans avis", async () => {
    const { app } = await deckBorrowing(1);
    fireEvent.click(screen.getByRole("button", { name: "Remplacer par un proxy un exemplaire emprunté de Élan vital (FR)" }));
    const notice = await screen.findByTestId("deck-card-borrowed-leaving", {}, LOADED);
    expect(notice).toHaveTextContent("1 carte empruntée quitte le deck, remplacée par un proxy");
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryAllByTestId("deck-card-borrowed")).toHaveLength(0), LOADED);
    expect(lineQuantity()).toHaveTextContent("1");
    expect(await written(app)).not.toContain("delete");
    // Sans carte empruntée, le « − » à 1 retire la ligne : son nom le dit, aucun avis.
    fireEvent.click((await screen.findAllByRole("button", { name: "Retirer Élan vital (FR) du deck" }))[0]);
    expect(await screen.findByTestId("deck-cards-empty", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-card-borrowed-leaving")).not.toBeInTheDocument();
    expect((await written(app)).filter((item) => item === "delete")).toHaveLength(1);
  });

  it("D23 : sur un deck qui avait perdu l'autorisation de proxy, elle est rendue et l'avis le dit", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 2, proxyQuantity: 2 });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 2, deck: deck.key }] });
    await app.runtime.actions.updateDeck(deck.key, { proxyAllowed: false });
    await go({ name: "deck", key: deck.key });
    await screen.findByTestId("deck-page");
    fireEvent.click(await screen.findByRole("button", { name: "Remplacer par un proxy un exemplaire emprunté de Élan vital (FR)" }));
    const notice = await screen.findByTestId("deck-card-borrowed-leaving", {}, LOADED);
    expect(notice).toHaveTextContent("remplacée par un proxy : elle reste dans « Mes prêts » jusqu'à son retour. Le deck autorise de nouveau les proxies.");
    const sent = await written(app);
    expect(sent.slice(-2)).toEqual(["update:true", "2,1"]);
  });

  it("D23 : « − » d'une ligne (1, 0) qui ne tient pas d'emprunt garde « Retirer … du deck » et ne remplace rien", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 1, proxyQuantity: 1 });
    await go({ name: "deck", key: deck.key });
    await screen.findByTestId("deck-page");
    expect(await screen.findByRole("button", { name: "Retirer Élan vital (FR) du deck" }, LOADED)).not.toHaveAttribute("title");
    expect(screen.queryByRole("button", { name: /Remplacer par un proxy/ })).not.toBeInTheDocument();
  });

  it("Q7 : le bouton « Retirer du deck » de la ligne garde C23, sans proxy et sans rendre l'autorisation, avec l'avis de tête", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 2, proxyQuantity: 2 });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 2, deck: deck.key }] });
    await app.runtime.actions.updateDeck(deck.key, { proxyAllowed: false });
    await openCardDetail(deck.key);
    await within(screen.getByTestId("deck-card-detail")).findByTestId("deck-card-borrowed-hint", {}, LOADED);
    const before = (await written(app)).length;
    await removeLine();
    const notice = await screen.findByTestId("deck-removed-borrowed-notice", {}, LOADED);
    expect(notice).toHaveTextContent("2 cartes empruntées (Élan vital) quittent le deck : elles restent dans « Mes prêts ».");
    expect((await written(app)).slice(before)).toEqual(["delete"]);
    expect(screen.queryByTestId("deck-card-borrowed-leaving")).not.toBeInTheDocument();
  });

  /** Une ligne mixte : (2, 1) dont une carte empruntée, d'un deck qui n'autorise plus les proxies. */
  async function mixedLine() {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 2, proxyQuantity: 2 });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 1, deck: deck.key }] });
    await app.runtime.actions.updateDeck(deck.key, { proxyAllowed: false });
    const detail = await openCardDetail(deck.key);
    await within(detail).findAllByTestId("deck-card-line-part", {}, LOADED);
    return { app, deck };
  }

  it("la poubelle d'une ligne mixte (1 empruntée + 1 proxy) la retire d'un coup : C23, avis de tête, autorisation inchangée", async () => {
    const { app } = await mixedLine();
    // Une seule poubelle par ligne : au bout de la rangée du tableau, pas dans le détail ; son nom n'est pas celui du « − » à 1.
    const trash = screen.getByTestId("deck-card-line-remove");
    expect(within(screen.getByTestId("deck-card-detail")).queryByTestId("deck-card-line-remove")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("deck-card")).getByTestId("deck-card-line-remove")).toBe(trash);
    expect(trash).toHaveAttribute("aria-label", "Retirer toute la ligne Élan vital (FR) du deck");
    expect(trash).toHaveAttribute("title", "Retirer toute la ligne Élan vital (FR) du deck");
    // Les retraits de part : du texte seul, et « réel » plutôt que « possédé » pour la part qui tient l'emprunt.
    const parts = within(screen.getByTestId("deck-card-detail")).getAllByTestId("deck-card-line-part");
    expect(parts[0]).toHaveTextContent("exemplaire réel");
    expect(parts[0]).not.toHaveTextContent("possédé");
    const partRemove = within(parts[0]).getByTestId("deck-card-detail-remove");
    expect(partRemove).toHaveAttribute("aria-label", "Retirer du deck les exemplaires réels de Élan vital (FR)");
    expect(partRemove.querySelector("svg")).toBeNull();
    const before = (await written(app)).length;
    await removeLine();
    const notice = await screen.findByTestId("deck-removed-borrowed-notice", {}, LOADED);
    expect(notice).toHaveTextContent("La carte empruntée Élan vital quitte le deck : elle reste dans « Mes prêts ».");
    expect((await written(app)).slice(before)).toEqual(["delete"]);
    expect(screen.queryByTestId("deck-card-borrowed-leaving")).not.toBeInTheDocument();
  });

  it("une carte à deux lignes : la poubelle est dans le détail, à côté du stepper de chaque ligne, pas sur la rangée", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 1, proxyQuantity: 1 });
    await app.runtime.actions.saveDeckCard(deck.key, { ...EN, quantity: 1, proxyQuantity: 1 });
    const detail = await openCardDetail(deck.key);
    await waitFor(() => expect(within(detail).getAllByTestId("deck-card-line")).toHaveLength(2), LOADED);
    const trashes = within(detail).getAllByTestId("deck-card-line-remove");
    expect(trashes.map((trash) => trash.getAttribute("aria-label")).sort()).toEqual([
      "Retirer toute la ligne Élan vital (EN) du deck",
      "Retirer toute la ligne Élan vital (FR) du deck",
    ]);
    expect(screen.getAllByTestId("deck-card-line-remove")).toHaveLength(2);
  });

  it("la part possédée garde « possédé » quand rien n'est emprunté", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 2, proxyQuantity: 1 });
    const detail = await openCardDetail(deck.key);
    const parts = await within(detail).findAllByTestId("deck-card-line-part", {}, LOADED);
    expect(parts[0]).toHaveTextContent("exemplaire possédé");
  });

  it("les steppers d'une ligne mixte gardent D23 : échange, puis baisse sans emprunt, puis retrait de la ligne", async () => {
    const { app } = await mixedLine();
    // « − » du stepper : la carte empruntée est échangée, la ligne reste à 2 et passe toute en proxy.
    fireEvent.click(screen.getByRole("button", { name: "Remplacer par un proxy un exemplaire emprunté de Élan vital (FR)" }));
    await screen.findByTestId("deck-card-borrowed-leaving", {}, LOADED);
    await waitFor(() => expect(screen.queryAllByTestId("deck-card-borrowed")).toHaveLength(0), LOADED);
    expect(await written(app)).toContain("2,2");
    fireEvent.click(await screen.findByRole("button", { name: "Retirer un exemplaire de Élan vital (FR)" }));
    await waitFor(() => expect(lineQuantity()).toHaveTextContent("1"), LOADED);
    fireEvent.click((await screen.findAllByRole("button", { name: "Retirer Élan vital (FR) du deck" }))[0]);
    expect(await screen.findByTestId("deck-cards-empty", {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByTestId("deck-removed-borrowed-notice")).not.toBeInTheDocument();
  });

  it("D21 : décocher les proxies reste possible, et la feuille dit que le retour rendra l'autorisation", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const deck = await app.runtime.actions.createDeck({ name: "Banu Princes", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(deck.key, { ...FR, quantity: 1, proxyQuantity: 1 });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 1, deck: deck.key }] });
    await go({ name: "deck", key: deck.key });
    await screen.findByTestId("deck-page");
    await screen.findByTestId("deck-menu-edit");
    fireEvent.click(deckAction("deck-edit"));
    const sheet = await screen.findByTestId("deck-edit-form");
    expect(within(sheet).queryByTestId("deck-edit-borrowed-hint")).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("switch", { name: /Proxies autorisés/ }));
    expect(within(sheet).getByTestId("deck-edit-borrowed-hint")).toHaveTextContent("l'autorisation de proxy lui sera rendue d'office");
    fireEvent.click(within(sheet).getByTestId("deck-edit-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-edit-form")).not.toBeInTheDocument());
    const update = (await operations(app)).filter((operation) => operation.type === "deck.update").pop();
    expect(update?.data).toMatchObject({ proxy_allowed: false });
  });
});

describe("« Mes prêts » : le deck servi par un emprunt (D19)", () => {
  async function borrowForDeck() {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, hash: "#/collection?rangement=prets", catalog: true });
    const deck = await deckWithProxies(app, 2);
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Marc" }, lentOn: "2026-12-01", lines: [{ ...FR, quantity: 2, deck: deck.key }] });
    await screen.findByTestId("loan");
    return { app, deck };
  }

  it("dit le deck servi sur la ligne, et au retour combien de proxies il retrouve", async () => {
    const { app } = await borrowForDeck();
    expect(screen.getByTestId("loan-line-deck")).toHaveTextContent("pour le deck « Banu Princes »");
    fireEvent.click(screen.getByTestId("loan-return"));
    await screen.findByTestId("loan-return-form");
    await waitFor(() => expect(screen.getByTestId("loan-return-refill")).toHaveTextContent("Le deck « Banu Princes » retrouve 2 proxies"));
    fireEvent.change(screen.getByRole("spinbutton", { name: /Rendus : Élan vital/ }), { target: { value: "1" } });
    expect(screen.getByTestId("loan-return-refill")).toHaveTextContent("retrouve 1 proxy");
    fireEvent.click(screen.getByTestId("loan-return-submit"));
    await waitFor(() => expect(screen.queryByTestId("loan-return-form")).not.toBeInTheDocument());
    const returned = (await operations(app)).find((operation) => operation.type === "loan.return");
    expect(returned?.data).toMatchObject({ lines: [{ quantity: 1, deck: expect.anything() }] });
  });

  it("la suppression d'un emprunt qui sert un deck le dit", async () => {
    await borrowForDeck();
    fireEvent.click(screen.getByTestId("loan-delete"));
    expect(await screen.findByTestId("loan-delete-confirmation")).toHaveTextContent("Le deck « Banu Princes » retrouve 2 proxies");
  });
});

describe("saisie d'une partie : D20, un deck qui joue un proxy en championnat", () => {
  async function openChampionship(setup: (server: ReturnType<typeof createFakeServer>) => void, tier = "grand_prix") {
    const server = createFakeServer();
    server.state.stock.set(`1|FR|${CARD_SET_ID}`, { card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity_owned: 3, notes: null });
    server.state.decks.push({ id: 1, name: "Banu Princes", discriminator: "0001", client_ref: null, proxy_allowed: true, archived_at: null });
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
    setup(server);
    const app = await renderApp({ server, hash: "#/parties" });
    await act(async () => {
      await app.runtime.refresh();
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

  const proxyLine = (server: ReturnType<typeof createFakeServer>) =>
    server.state.deckCards.push({ deck_id: 1, card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 2, proxy_quantity: 1 });

  it("refuse la partie d'un Grand Prix avec un proxy, en citant VEKN 4.5, et n'écrit rien", async () => {
    const app = await openChampionship(proxyLine);
    await app.settle();
    const queued = (await app.runtime.outbox.list()).length;
    await fillGame();
    const error = await screen.findByTestId("game-form-error");
    expect(error).toHaveTextContent("Banu Princes#0001 joue 1 carte proxy pendant le tournoi");
    expect(error).toHaveTextContent("VEKN 4.5");
    expect(screen.getByTestId("game-form")).toBeInTheDocument();
    expect((await app.runtime.outbox.list()).length).toBe(queued);
  });

  it("accepte la même partie dans un tournoi standard", async () => {
    const app = await openChampionship(proxyLine, "standard");
    await fillGame();
    await waitFor(() => expect(screen.queryByTestId("game-form")).not.toBeInTheDocument());
    expect((await types(app)).pop()).toBe("game.create");
  });

  it("quand D12 et D20 refusent ensemble, l'erreur porte les deux séries de messages", async () => {
    const app = await openChampionship((server) => {
      server.state.deckCards.push({ deck_id: 1, card_id: 1, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 2, proxy_quantity: 0 });
      server.state.deckCards.push({ deck_id: 1, card_id: 2, language_code: "FR", card_set_id: CARD_SET_ID, quantity: 1, proxy_quantity: 1 });
    });
    await app.runtime.actions.createLoan({
      direction: "out",
      player: "id:2",
      lentOn: "2026-12-01",
      lines: [{ ...FR, quantity: 1, deck: "id:1" }],
    });
    await fillGame();
    const error = await screen.findByTestId("game-form-error");
    expect(error).toHaveTextContent("a 1 carte prêtée pendant le tournoi");
    expect(error).toHaveTextContent("joue 1 carte proxy pendant le tournoi");
  });
});

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("journal des prêts et rangements (%s)", (_label, width) => {
  async function lendAndReturn(app: App, partial = false) {
    await app.runtime.actions.saveStock({ ...FR, quantityOwned: 3 });
    const loan = await app.runtime.actions.createLoan({
      direction: "out",
      player: { name: "Léa" },
      lentOn: "2026-12-01",
      notes: "Pour son deck Brujah",
      lines: [{ ...FR, quantity: 2 }],
    });
    await app.runtime.actions.returnLoan(loan.key, { returnedOn: "2026-12-05", lines: [{ ...FR, quantity: partial ? 1 : 2 }] });
    return loan;
  }

  it("un prêt entièrement rendu passe de « Mes prêts » au journal, avec ses colonnes ; le bouton « Rangements » n'y est plus", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection?rangement=prets", catalog: true });
    await screen.findByTestId("loans-view");
    await lendAndReturn(app);
    await waitFor(() => expect(screen.queryByTestId("loan")).not.toBeInTheDocument());
    expect(screen.getByTestId("loans-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("loans-inventories-open")).not.toBeInTheDocument();
    expect(screen.queryByTestId("stock-inventories-open")).not.toBeInTheDocument();
    expect(screen.getByTestId("loans-summary")).toHaveTextContent("aucun prêt en cours");

    fireEvent.click(await screen.findByTestId("loans-journal-open"));
    const row = await screen.findByTestId("journal-row");
    expect(within(row).getByTestId("journal-card")).toHaveTextContent("Élan vital");
    expect(within(row).getByTestId("journal-qty")).toHaveTextContent("× 2");
    expect(within(row).getByTestId("journal-who")).toHaveTextContent("Prêté à Léa");
    expect(within(row).getByTestId("journal-from")).toHaveTextContent("1 déc. 2026");
    expect(within(row).getByTestId("journal-to")).toHaveTextContent("5 déc. 2026");
    expect(within(row).getByTestId("journal-notes")).toHaveTextContent("Pour son deck Brujah");
    expect(screen.queryByTestId("stock-inventories-open")).not.toBeInTheDocument();

    // La suppression garde sa confirmation.
    fireEvent.click(within(row).getByTestId("journal-delete"));
    expect(await screen.findByTestId("loan-delete-confirmation")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("loan-delete-confirm"));
    await waitFor(() => expect(screen.getByTestId("loans-journal-empty")).toBeInTheDocument());
    expect(await types(app)).toContain("loan.delete");

    fireEvent.click(screen.getByTestId("loans-journal-back"));
    await screen.findByTestId("loans-empty");
  });

  it("un prêt rendu en partie reste sur la page principale, et le journal ne le liste pas", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection?rangement=prets", catalog: true });
    await screen.findByTestId("loans-view");
    await lendAndReturn(app, true);
    await waitFor(() => expect(screen.getByTestId("loan-line-remaining")).toHaveTextContent("1 / 2"));
    fireEvent.click(screen.getByTestId("loans-journal-open"));
    expect(await screen.findByTestId("loans-journal-empty")).toBeInTheDocument();
  });

  it("le bouton « Rangements » reste sur la Collection, où « Mes prêts » vient juste sous « Non rangé »", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    await app.runtime.actions.createInventory({ name: "Échanges", kind: "binder", icon: "notebook", color: "violet" });
    const open = await screen.findByTestId("stock-inventories-open");
    fireEvent.click(open);
    await screen.findByTestId("inventory-loans-row");
    const rows = within(screen.getByTestId("inventory-list")).getAllByRole("listitem");
    const kinds = rows.map((row) => row.getAttribute("data-kind") ?? row.getAttribute("data-testid"));
    const loansAt = kinds.findIndex((kind) => kind === "loans");
    expect(loansAt).toBe(1);
    expect(rows[0]).toHaveTextContent("Non rangé");
    expect(rows.length).toBeGreaterThan(2);
  });
});

describe.each([
  ["mobile", 390],
  ["bureau", 1440],
])("menu « Trier par » de « Mes prêts » et du journal (%s)", (_label, width) => {
  const THEO = { cardId: 3, languageCode: "FR", cardSetId: CARD_SET_ID };
  const choose = (value: string) => fireEvent.change(screen.getByTestId("loans-sort"), { target: { value } });
  const column = (testId: string) => screen.getAllByTestId(testId).map((node) => node.textContent);

  async function openJournal() {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection?rangement=prets", catalog: true });
    await screen.findByTestId("loans-view");
    await app.runtime.actions.saveStock({ ...FR, quantityOwned: 9 });
    await app.runtime.actions.saveStock({ ...THEO, quantityOwned: 9 });
    const close = async (name: string, line: typeof FR, quantity: number, lentOn: string, returnedOn: string, notes?: string, direction: "out" | "in" = "out") => {
      const loan = await app.runtime.actions.createLoan({ direction, player: { name }, lentOn, notes, lines: [{ ...line, quantity }] });
      await app.runtime.actions.returnLoan(loan.key, { returnedOn, lines: [{ ...line, quantity }] });
    };
    await close("Zoé", FR, 1, "2026-11-01", "2026-12-10", "zèbre");
    await close("Émile", THEO, 3, "2026-12-03", "2026-12-04", undefined, "in");
    await close("Alice", FR, 2, "2026-12-02", "2026-12-07", "abeille");
    await close("Alice", THEO, 2, "2026-12-01", "2026-12-07");
    fireEvent.click(await screen.findByTestId("loans-journal-open"));
    await waitFor(() => expect(screen.getAllByTestId("journal-who")).toHaveLength(4));
    return app;
  }

  it("journal : un menu de sept options, la date de clôture par défaut, et chaque ordre dans son sens naturel", async () => {
    await openJournal();
    expect(screen.getByLabelText("Trier par")).toBe(screen.getByTestId("loans-sort"));
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("value"))).toEqual([
      "closed", "lent", "card", "qty", "person", "direction", "notes",
    ]);
    expect(screen.getByTestId("loans-sort")).toHaveValue("closed");
    expect(column("journal-who")).toEqual(["Prêté à Zoé", "Prêté à Alice", "Prêté à Alice", "Emprunté à Émile"].slice(0, 0).concat(
      // 10 déc., puis les deux du 7 déc. (départ le plus récent d'abord), puis le 4 déc.
      ["Prêté à Zoé", "Prêté à Alice", "Prêté à Alice", "Emprunté à Émile"],
    ));
    expect(column("journal-to")).toEqual(["10 déc. 2026", "7 déc. 2026", "7 déc. 2026", "4 déc. 2026"]);

    choose("lent");
    await waitFor(() => expect(column("journal-from")[0]).toBe("3 déc. 2026"));
    expect(column("journal-from")).toEqual(["3 déc. 2026", "2 déc. 2026", "1 déc. 2026", "1 nov. 2026"]);
    expect(window.location.hash).toBe("#/collection?rangement=prets&vue=journal&tri=lent");

    choose("person");
    await waitFor(() => expect(column("journal-who")).toEqual(["Prêté à Alice", "Prêté à Alice", "Emprunté à Émile", "Prêté à Zoé"]));
    // À égalité (Alice) : la clôture la plus récente d'abord, puis le prêt le plus récent.
    expect(column("journal-from").slice(0, 2)).toEqual(["2 déc. 2026", "1 déc. 2026"]);

    choose("qty");
    await waitFor(() => expect(column("journal-qty")).toEqual(["× 3", "× 2", "× 2", "× 1"]));

    choose("direction");
    await waitFor(() => expect(column("journal-who")[3]).toBe("Emprunté à Émile"));

    choose("notes");
    await waitFor(() => expect(column("journal-notes")).toEqual(["abeille", "zèbre", "", ""]));

    choose("card");
    await waitFor(() => expect(column("journal-card")[0]).toMatch(/^Élan vital/));
    expect(column("journal-card")[3]).toMatch(/^Theo Bell/);

    choose("closed");
    await waitFor(() => expect(column("journal-to")[0]).toBe("10 déc. 2026"));
    expect(window.location.hash).toBe("#/collection?rangement=prets&vue=journal");
  });

  it("le tri est dans l'adresse : une valeur inconnue ou d'une autre vue retombe sur le défaut, et rien ne passe d'une vue à l'autre", async () => {
    setViewportWidth(width);
    await renderApp({ online: false, hash: "#/collection?rangement=prets&vue=journal&tri=due", catalog: true });
    await screen.findByTestId("loans-journal");
    expect(screen.getByTestId("loans-sort")).toHaveValue("closed");
    choose("person");
    await waitFor(() => expect(window.location.hash).toContain("tri=person"));
    fireEvent.click(screen.getByTestId("loans-journal-back"));
    await screen.findByTestId("loans-view");
    await waitFor(() => expect(screen.queryByTestId("loans-journal")).not.toBeInTheDocument());
    expect(screen.getByTestId("loans-sort")).toHaveValue("due");
  });

  it("Mes prêts : l'échéance par défaut (retards d'abord, sans échéance en dernier), puis chaque colonne, dans les deux sens de prêt", async () => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, hash: "#/collection?rangement=prets", catalog: true });
    await screen.findByTestId("loans-view");
    await app.runtime.actions.saveStock({ ...FR, quantityOwned: 9 });
    await app.runtime.actions.saveStock({ ...THEO, quantityOwned: 9 });
    const lend = (name: string, line: typeof FR, quantity: number, lentOn: string, dueOn?: string, notes?: string) =>
      app.runtime.actions.createLoan({ direction: "out", player: { name }, lentOn, dueOn, notes, lines: [{ ...line, quantity }] });
    await lend("Zoé", FR, 1, "2026-12-01", undefined, "zèbre");
    await lend("Émile", THEO, 3, "2026-12-02", "2099-02-01");
    await lend("Alice", FR, 2, "2026-12-03", "2099-01-01");
    await lend("Marc", THEO, 1, "2020-01-01", "2020-02-01");
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Bob" }, lentOn: "2026-12-04", lines: [{ ...FR, quantity: 1 }] });
    await app.runtime.actions.createLoan({ direction: "in", player: { name: "Ana" }, lentOn: "2026-12-05", lines: [{ ...THEO, quantity: 5 }] });
    await waitFor(() => expect(screen.getAllByTestId("loan")).toHaveLength(6));
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("value"))).toEqual([
      "due", "lent", "card", "qty", "person", "direction", "notes",
    ]);
    expect(screen.getByTestId("loans-sort")).toHaveValue("due");
    const out = () => within(screen.getAllByTestId("loans-running")[0]).getAllByTestId("loan-title").map((node) => node.textContent);
    const inn = () => within(screen.getAllByTestId("loans-running")[1]).getAllByTestId("loan-title").map((node) => node.textContent);
    // Retard, échéance proche, échéance lointaine, sans échéance.
    expect(out()).toEqual(["Prêté à Marc", "Prêté à Alice", "Prêté à Émile", "Prêté à Zoé"]);
    // Sans échéance des deux côtés : le prêt le plus récent d'abord.
    expect(inn()).toEqual(["Emprunté à Ana", "Emprunté à Bob"]);

    choose("person");
    await waitFor(() => expect(out()).toEqual(["Prêté à Alice", "Prêté à Émile", "Prêté à Marc", "Prêté à Zoé"]));
    expect(inn()).toEqual(["Emprunté à Ana", "Emprunté à Bob"]);
    expect(window.location.hash).toBe("#/collection?rangement=prets&tri=person");

    choose("qty");
    await waitFor(() => expect(out()).toEqual(["Prêté à Émile", "Prêté à Alice", "Prêté à Marc", "Prêté à Zoé"]));
    expect(inn()).toEqual(["Emprunté à Ana", "Emprunté à Bob"]);

    choose("lent");
    await waitFor(() => expect(out()).toEqual(["Prêté à Alice", "Prêté à Émile", "Prêté à Zoé", "Prêté à Marc"]));

    choose("notes");
    await waitFor(() => expect(out()[0]).toBe("Prêté à Zoé"));
    // Notes vides : à égalité, l'ordre d'échéance.
    expect(out().slice(1)).toEqual(["Prêté à Marc", "Prêté à Alice", "Prêté à Émile"]);

    choose("card");
    await waitFor(() => expect(inn()).toEqual(["Emprunté à Bob", "Emprunté à Ana"]));

    choose("due");
    await waitFor(() => expect(out()[0]).toBe("Prêté à Marc"));
    expect(window.location.hash).toBe("#/collection?rangement=prets");
  });
});
