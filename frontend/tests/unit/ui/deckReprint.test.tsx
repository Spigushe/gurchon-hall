import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import { DeckReprintError, type DeckKey } from "../../../src/offline/vtes";
import { renderApp } from "./harness";

/**
 * Lot 18 (D1), l'écran : changer l'impression d'une part d'une ligne de deck,
 * depuis le détail de la carte. Tout se joue hors ligne, sur le miroir local.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

beforeEach(() => setViewportWidth(390));
afterEach(() => setViewportWidth(1024));

type App = Awaited<ReturnType<typeof renderApp>>;

const LOADED = { timeout: 10_000 };

/** Une carte (id 1) imprimée dans trois extensions, un deck qui autorise les proxies, ouvert. */
async function withDeck(proxyAllowed = true) {
  const app = await renderApp({ online: false, catalog: true });
  const { runtime } = app;
  for (const [id, abbrev, releaseDate] of [
    [31, "KMW", "2021-01-01"],
    [40, "SW", "2022-01-01"],
  ] as const) {
    await runtime.db.cardSets.put({ id, abbrev, fullName: null, releaseDate, company: null, isPlaceholder: false });
  }
  const card = await runtime.db.cards.get(1);
  await runtime.db.cards.put({ ...card!, cardSetIds: [9, 31, 40], latestCardSetId: 40 });
  const { key } = await runtime.actions.createDeck({ name: "Malkavien", proxyAllowed });
  return { ...app, key };
}

const openDeck = async (key: DeckKey) => {
  act(() => {
    window.location.hash = hrefFor({ name: "deck", key });
  });
  await screen.findByTestId("deck-page");
};

/** Ouvre le détail de la carte, puis le contrôle de la ligne. */
async function openControl(ready = "deck-card-reprint-submit") {
  await screen.findByTestId("deck-card", {}, LOADED);
  // La ligne naît « Hors catalogue local » puis change de groupe quand le catalogue arrive : ce changement remonte
  // le détail et referme le contrôle. On attend le groupe définitif avant d'agir (comme decks.test.tsx).
  await waitFor(() =>
    expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute("data-group", "Hors catalogue local"),
  LOADED);
  fireEvent.click(within(await screen.findByTestId("deck-card", {}, LOADED)).getByTestId("deck-card-open"));
  fireEvent.click(await screen.findByTestId("deck-card-reprint-toggle", {}, LOADED));
  const found = await screen.findByTestId("deck-card-reprint-panel", {}, LOADED);
  await within(found).findByTestId(ready, {}, LOADED);
  return found;
}

const reprints = async (app: App) =>
  (await app.runtime.outbox.list()).map((entry) => entry.operation).filter((operation) => operation.type === "deck_card.reprint");

const panel = () => within(screen.getByTestId("deck-card-reprint-panel"));
const count = () => panel().getByTestId("deck-card-reprint-count");

describe("changer l'impression : part en proxy", () => {
  it("la part est implicite, extension puis langue, stepper borné aux proxies, écrit en file et replie", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 3, proxyQuantity: 3 });
    await openDeck(app.key);
    await openControl();

    expect(panel().queryByTestId("deck-card-reprint-part")).toBeNull();
    expect(panel().queryByTestId("deck-card-reprint-owned")).toBeNull();
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeDisabled();
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("Choisissez l'impression");

    const extension = panel().getByTestId("deck-card-reprint-extension");
    // L'extension de la ligne reste proposée : elle a d'autres langues.
    expect(within(extension).getAllByRole("option").map((option) => option.textContent)).toEqual(["Choisir une extension", "SW", "KMW", "TEST — Extension de test"]);
    fireEvent.change(extension, { target: { value: "31" } });
    expect(panel().getByTestId("deck-card-reprint-language")).toHaveValue("EN");
    fireEvent.change(panel().getByTestId("deck-card-reprint-language"), { target: { value: "ES" } });

    await waitFor(() => expect(count()).toHaveTextContent("1"));
    fireEvent.click(panel().getByTestId("deck-card-reprint-plus"));
    fireEvent.click(panel().getByTestId("deck-card-reprint-plus"));
    expect(count()).toHaveTextContent("3");
    expect(panel().getByTestId("deck-card-reprint-plus")).toBeDisabled();
    fireEvent.click(panel().getByTestId("deck-card-reprint-minus"));
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("2 proxies passent en ES · KMW.");

    fireEvent.click(panel().getByTestId("deck-card-reprint-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull());
    expect(await reprints(app)).toMatchObject([
      {
        type: "deck_card.reprint",
        data: { language_code: "ES", card_set_id: 31, proxy_quantity: 2, real_quantity: 0 },
      },
    ]);
    const lines = await screen.findAllByTestId("deck-card-line", {}, LOADED);
    await waitFor(() => expect(screen.getAllByTestId("deck-card-line")).toHaveLength(2));
    expect(lines.length).toBeGreaterThan(0);
  });

  it("ne changer que la langue : l'extension part de celle de la ligne, la langue se choisit aussitôt", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 });
    await openDeck(app.key);
    await openControl();

    expect(panel().getByTestId("deck-card-reprint-extension")).toHaveValue("31");
    const language = panel().getByTestId("deck-card-reprint-language");
    expect(language).toBeEnabled();
    expect(language).toHaveValue("");
    // La langue de la ligne n'est pas proposée pour sa propre extension.
    expect(within(language).getAllByRole("option").map((option) => option.textContent)).not.toContain("EN");
    fireEvent.change(language, { target: { value: "FR" } });
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("1 proxy passe en FR · KMW.");

    fireEvent.click(panel().getByTestId("deck-card-reprint-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull());
    expect(await reprints(app)).toMatchObject([{ data: { language_code: "FR", card_set_id: 31, proxy_quantity: 1, real_quantity: 0 } }]);
  });

  it("une impression de la collection est en tête, avec ses libres, et se choisit pour des proxies", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 31, quantityOwned: 2 });
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    await openDeck(app.key);
    await openControl();

    const owned = await panel().findByTestId("deck-card-reprint-owned");
    expect(owned).toHaveTextContent("EN · KMW · 2 libres");
    // Les deux listes se complètent : la collection ne se répète pas dans les autres impressions.
    const extension = panel().getByTestId("deck-card-reprint-extension");
    expect(within(extension).getAllByRole("option").map((option) => option.textContent)).toContain("KMW");
    fireEvent.click(owned);
    expect(owned).toHaveAttribute("aria-pressed", "true");
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeEnabled();
  });

  it("une erreur de l'action s'affiche sous le contrôle, qui reste ouvert", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    await openDeck(app.key);
    await openControl();
    vi.spyOn(app.runtime.actions, "reprintDeckCard").mockRejectedValue(new DeckReprintError("Désarchivez le deck pour changer l'impression d'une carte."));

    fireEvent.change(panel().getByTestId("deck-card-reprint-extension"), { target: { value: "40" } });
    fireEvent.click(panel().getByTestId("deck-card-reprint-submit"));
    expect(await panel().findByTestId("deck-card-reprint-error")).toHaveTextContent("Désarchivez le deck");
    expect(screen.getByTestId("deck-card-reprint-panel")).toBeInTheDocument();
  });

  it("le bouton replie et déplie le contrôle, et Annuler le replie", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    await openDeck(app.key);
    await openControl();
    const toggle = screen.getByTestId("deck-card-reprint-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName(/^Changer l'impression de Élan vital \(FR\)/);
    fireEvent.click(toggle);
    expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByTestId("deck-card-reprint-cancel"));
    expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull();
    expect(await reprints(app)).toEqual([]);
  });
});

describe("changer l'impression : rien à proposer (D16)", () => {
  it("sur une ligne possédée, le panneau n'a que l'explication, qui ajoute que les proxies changent librement, et « Annuler »", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2 });
    await openDeck(app.key);
    await openControl("deck-card-reprint-empty");
    const empty = panel().getByTestId("deck-card-reprint-empty");
    expect(empty).toHaveTextContent("Aucune autre impression de cette carte n'a d'exemplaire libre");
    expect(empty).toHaveTextContent("Les proxies, eux, changent librement d'impression.");
    expect(panel().queryByTestId("deck-card-reprint-status")).toBeNull();
    expect(panel().queryByTestId("deck-card-reprint-submit")).toBeNull();
    expect(panel().queryByText(/Choisissez l'impression/)).toBeNull();
    fireEvent.click(panel().getByTestId("deck-card-reprint-cancel"));
    expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull();
    expect(await reprints(app)).toEqual([]);
  });
});

describe("changer l'impression : part possédée", () => {
  /** FR · TEST : 2 possédés et 1 proxy ; EN · KMW : 1 libre dans « Non rangé », 2 dans le classeur ; ES · SW : 1 libre. */
  async function mixed() {
    const app = await withDeck();
    const { actions } = app.runtime;
    const binder = await actions.createInventory({ name: "Classeur Échanges", kind: "binder" });
    await actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 31, quantityOwned: 1 });
    await actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 31, quantityOwned: 2, inventory: binder.key });
    await actions.saveStock({ cardId: 1, languageCode: "ES", cardSetId: 40, quantityOwned: 1 });
    await actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 3, proxyQuantity: 1 });
    await openDeck(app.key);
    await openControl();
    return { ...app, binderKey: binder.key };
  }

  it("commence par le choix de la part ; les possédés ne proposent que la collection", async () => {
    await mixed();
    expect(panel().queryByTestId("deck-card-reprint-owned")).toBeNull();
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("Choisissez ce qui change");
    const parts = panel().getAllByTestId("deck-card-reprint-part");
    expect(parts.map((part) => part.getAttribute("data-part"))).toEqual(["proxy", "real"]);

    fireEvent.click(parts[1]);
    expect(await panel().findAllByTestId("deck-card-reprint-owned")).toHaveLength(2);
    expect(panel().queryByTestId("deck-card-reprint-extension")).toBeNull();

    fireEvent.click(panel().getAllByTestId("deck-card-reprint-part")[0]);
    expect(panel().getByTestId("deck-card-reprint-extension")).toBeInTheDocument();
  });

  it("borne le stepper aux libres de l'impression, demande les rangements qui manquent et écrit le transfert avant le changement", async () => {
    const app = await mixed();
    fireEvent.click(panel().getAllByTestId("deck-card-reprint-part")[1]);
    const kmw = (await panel().findAllByTestId("deck-card-reprint-owned")).find((item) => item.getAttribute("data-card-set-id") === "31")!;
    expect(kmw).toHaveTextContent("EN · KMW · 3 libres");
    fireEvent.click(kmw);
    // Deux possédés dans la ligne, trois libres : borné à la part.
    fireEvent.click(panel().getByTestId("deck-card-reprint-plus"));
    expect(count()).toHaveTextContent("2");
    expect(panel().getByTestId("deck-card-reprint-plus")).toBeDisabled();

    // « Non rangé » en couvre un, l'autre vient d'un rangement choisi.
    const source = panel().getByTestId("deck-card-reprint-source");
    expect(source).toHaveTextContent("Classeur Échanges · 2 libres");
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeDisabled();
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("Il manque 1 exemplaire");
    fireEvent.click(within(source).getByTestId("deck-card-reprint-source-plus"));
    expect(within(source).getByTestId("deck-card-reprint-source-plus")).toBeDisabled(); // le compte y est
    expect(panel().getByTestId("deck-card-reprint-status")).toHaveTextContent("2 exemplaires possédés passent en EN · KMW");
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeEnabled();

    fireEvent.click(panel().getByTestId("deck-card-reprint-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-card-reprint-panel")).toBeNull());
    const types = (await app.runtime.outbox.list()).map((entry) => entry.operation.type);
    expect(types.slice(-2)).toEqual(["stock.transfer", "deck_card.reprint"]);
    expect(await reprints(app)).toMatchObject([{ data: { language_code: "EN", card_set_id: 31, proxy_quantity: 0, real_quantity: 2 } }]);
  });

  it("une impression qui couvre le besoin sans transfert n'ouvre pas de choix de rangement", async () => {
    await mixed();
    fireEvent.click(panel().getAllByTestId("deck-card-reprint-part")[1]);
    const sw = (await panel().findAllByTestId("deck-card-reprint-owned")).find((item) => item.getAttribute("data-card-set-id") === "40")!;
    fireEvent.click(sw);
    expect(count()).toHaveTextContent("1");
    expect(panel().queryByTestId("deck-card-reprint-sources")).toBeNull();
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeEnabled();
  });

  it("ramène le nombre réglé quand l'impression choisie a moins de libres, et le dit", async () => {
    await mixed();
    fireEvent.click(panel().getAllByTestId("deck-card-reprint-part")[1]);
    const items = await panel().findAllByTestId("deck-card-reprint-owned");
    fireEvent.click(items.find((item) => item.getAttribute("data-card-set-id") === "31")!);
    fireEvent.click(panel().getByTestId("deck-card-reprint-plus"));
    expect(count()).toHaveTextContent("2");
    fireEvent.click(panel().getAllByTestId("deck-card-reprint-owned").find((item) => item.getAttribute("data-card-set-id") === "40")!);
    expect(count()).toHaveTextContent("1");
    expect(panel().getByTestId("deck-card-reprint-notice")).toHaveTextContent("Ramené à 1 : ES · SW n'a que 1 exemplaire libre.");
    // D11 : l'impression à un seul libre n'était ni grisée ni masquée.
    expect(items.every((item) => !(item as HTMLButtonElement).disabled)).toBe(true);
  });

  it("un nombre qui baisse retire des rangements choisis ce qui dépasse le besoin", async () => {
    await mixed();
    fireEvent.click(panel().getAllByTestId("deck-card-reprint-part")[1]);
    const kmw = (await panel().findAllByTestId("deck-card-reprint-owned")).find((item) => item.getAttribute("data-card-set-id") === "31")!;
    fireEvent.click(kmw);
    fireEvent.click(panel().getByTestId("deck-card-reprint-plus"));
    fireEvent.click(panel().getByTestId("deck-card-reprint-source-plus"));
    expect(panel().getByTestId("deck-card-reprint-source-count")).toHaveTextContent("1");
    fireEvent.click(panel().getByTestId("deck-card-reprint-minus"));
    expect(panel().queryByTestId("deck-card-reprint-sources")).toBeNull();
    expect(panel().getByTestId("deck-card-reprint-submit")).toBeEnabled();
  });
});

describe("changer l'impression : accès", () => {
  it("n'existe pas sur un deck archivé", async () => {
    const app = await withDeck();
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    await app.runtime.actions.archiveDeck(app.key, true);
    await openDeck(app.key);
    fireEvent.click(await screen.findByTestId("deck-card-open", {}, LOADED));
    await screen.findByTestId("deck-card-detail", {}, LOADED);
    expect(screen.queryByTestId("deck-card-reprint-toggle")).toBeNull();
  });
});
