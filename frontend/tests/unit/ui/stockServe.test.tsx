import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import type { DeckCardInput, DeckKey } from "../../../src/offline/vtes";
import { createFakeServer, type FakeServer } from "../offline/fakeServer";
import { crypt, library } from "../offline/fixtures/syntheticCatalog";
import { renderApp, setOnline, deckAction } from "./harness";

/**
 * Lot Import VDB, A3 : le formulaire commun de service des cartes par la
 * collection, dans ses trois entrées (aperçu de l'import, mise à jour depuis
 * VDB, « Prendre dans la collection »), et le bouton « Ajouter à ma collection » du
 * détail d'une carte (P6). Tout se joue hors ligne : la collection se lit sur
 * le miroir local.
 */

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => {
  setViewportWidth(1024);
});

const go = (route: Parameters<typeof hrefFor>[0]) =>
  act(() => {
    window.location.hash = hrefFor(route);
  });

function serveServer(): FakeServer {
  const server = createFakeServer();
  server.state.catalog = [
    crypt({ id: 10, name: "Theo Bell", group: "G2", capacity: 7, clan: "Brujah" }),
    library({ id: 20, name: "Blur", types: ["Combat"], cardSetIds: [9, 31] }),
    library({ id: 21, name: "Vessel", types: ["Master"], text: "Trifle." }),
  ];
  return server;
}

const operations = async (app: { runtime: { outbox: { list: () => Promise<Array<{ operation: { type: string; data?: unknown } }>> } } }) =>
  (await app.runtime.outbox.list()).map((entry) => entry.operation);

/** Le champ `data` d'une opération de la file, en clair. */
const dataOf = (operation: { data?: unknown }) => operation.data as Record<string, unknown>;

/**
 * Attente des écrans qui lisent le catalogue local et la collection (IndexedDB) :
 * sous une machine chargée (suite complète en parallèle d'autres runs), les
 * 5 s par défaut de `asyncUtilTimeout` ont expiré le 2026-12-10.
 */
const LOADED = { timeout: 10_000 };

async function openImportPreview(text: string, setup?: (app: Awaited<ReturnType<typeof renderApp>>) => Promise<void>) {
  const app = await renderApp({ server: serveServer(), catalog: true, online: false, hash: "#/decks?action=importer" });
  await setup?.(app);
  const sheet = await screen.findByTestId("deck-import-sheet");
  await within(sheet).findByTestId("deck-import-input");
  fireEvent.change(screen.getByTestId("deck-import-text"), { target: { value: text } });
  fireEvent.click(screen.getByTestId("deck-import-continue"));
  const preview = await screen.findByTestId("deck-import-preview", {}, LOADED);
  return { ...app, preview };
}

const plusOf = (card: HTMLElement, index = 0) => within(card).getAllByTestId("stock-serve-plus")[index];
/** Le formulaire lit la collection en direct : ses cartes arrivent après le premier rendu. */
async function cardOf(preview: HTMLElement, cardId: number): Promise<HTMLElement> {
  const cards = await within(preview).findAllByTestId("stock-serve-card", {}, LOADED);
  return cards.find((card) => card.getAttribute("data-card-id") === String(cardId)) as HTMLElement;
}

/** Les opérations de l'import : à partir de la création du deck. */
const fromCreate = async (app: Parameters<typeof operations>[0]) => {
  const ops = await operations(app);
  return ops.slice(ops.map((op) => op.type).indexOf("deck.create"));
};

/** D15 : « Remplacer des proxies » est replié par défaut ; déplie la pilule du détail et rend la section. */
async function unfold(detail: HTMLElement): Promise<HTMLElement> {
  const toggle = await within(detail).findByTestId("deck-card-proxies-toggle", {}, LOADED);
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
  return within(detail).findByTestId("deck-card-proxies", {}, LOADED);
}

/** Les opérations rangées après la saisie du stock de départ. */
const afterStock = async (app: Parameters<typeof operations>[0]) => {
  const ops = await operations(app);
  return ops.slice(ops.map((op) => op.type).lastIndexOf("stock.upsert") + 1);
};

describe("import : le formulaire de service", () => {
  it("propose les exemplaires libres, replie les cartes sans rien de libre, et ne prend rien d'office", async () => {
    const { preview, runtime } = await openImportPreview("2x Blur\n1x Vessel", (app) =>
      app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 1 }).then(() => undefined),
    );
    const form = await within(preview).findByTestId("stock-serve", {}, LOADED);
    const cards = within(form).getAllByTestId("stock-serve-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveTextContent("Blur");
    expect(within(cards[0]).getByTestId("stock-serve-need")).toHaveTextContent("2 exemplaires à servir");
    expect(within(cards[0]).getByTestId("stock-serve-source")).toHaveTextContent("Non rangé · 1 libre");
    expect(within(cards[0]).getByTestId("stock-serve-count")).toHaveTextContent("0");
    expect(within(form).getByTestId("stock-serve-idle-summary")).toHaveTextContent("1 carte reste en proxy, rien de libre");
    expect(within(form).getByTestId("stock-serve-idle-card")).toHaveTextContent("Vessel");
    expect(within(form).getByTestId("stock-serve-summary")).toHaveTextContent("Rien n'est choisi");
    expect(within(preview).getByTestId("deck-import-effect")).toHaveTextContent("3 cartes en proxy");
    expect(await afterStock({ runtime })).toEqual([]);
  });

  it("un compteur monte jusqu'au libre, le résumé le dit, et « Créer le deck » écrit le proxy puis la prise", async () => {
    const { preview, runtime } = await openImportPreview("2x Blur\n1x Vessel", (app) =>
      app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 1 }).then(() => undefined),
    );
    const card = await cardOf(preview, 20);
    fireEvent.click(plusOf(card));
    fireEvent.click(plusOf(card)); // un seul libre : le second clic ne fait rien
    expect(within(card).getByTestId("stock-serve-count")).toHaveTextContent("1");
    expect(plusOf(card)).toBeDisabled();
    const summary = within(preview).getByTestId("stock-serve-summary");
    expect(summary).toHaveTextContent("1 exemplaire pris à la collection.");
    expect(summary).toHaveTextContent("2 exemplaires restent en proxy.");
    expect(within(preview).getByTestId("deck-import-effect")).toHaveTextContent("1 prise à la collection, 2 en proxy");

    fireEvent.click(within(preview).getByTestId("deck-import-create"));
    await screen.findByTestId("deck-page", {}, LOADED);
    const ops = await fromCreate({ runtime });
    expect(ops.map((op) => op.type)).toEqual(["deck.create", "deck_card.upsert", "deck_card.upsert", "deck_card.upsert"]);
    const lines = ops.slice(1).map((op) => dataOf(op));
    expect(lines[0]).toMatchObject({ card_id: 20, language_code: "EN", card_set_id: 31, quantity: 2, proxy_quantity: 2 });
    expect(lines[1]).toMatchObject({ card_id: 21, quantity: 1, proxy_quantity: 1 });
    // La prise est la dernière : même clé, un proxy de moins.
    expect(lines[2]).toMatchObject({ card_id: 20, language_code: "EN", card_set_id: 31, quantity: 2, proxy_quantity: 1 });
  });

  it("une autre impression d'un classeur : le transfert est rangé avant la prise, et tout servi ne retire plus l'autorisation côté appareil", async () => {
    let binderKey = "";
    const { preview, runtime } = await openImportPreview("1x Blur", async (app) => {
      const binder = await app.runtime.actions.createInventory({ name: "Classeur Toreador", kind: "binder" });
      binderKey = binder.key;
      await app.runtime.actions.saveStock({
        cardId: 20,
        languageCode: "FR",
        cardSetId: 9,
        quantityOwned: 1,
        inventory: binder.key,
      });
    });
    const card = await cardOf(preview, 20);
    expect(card).toHaveTextContent("FR · TEST");
    expect(within(card).getByTestId("stock-serve-source")).toHaveTextContent("Classeur Toreador · 1 libre");
    fireEvent.click(plusOf(card));
    const summary = within(preview).getByTestId("stock-serve-summary");
    expect(summary).toHaveTextContent("1 exemplaire déplacé de Classeur Toreador vers Non rangé.");
    expect(summary).not.toHaveTextContent("l'autorisation sera retirée");
    expect(within(preview).getByTestId("deck-import-effect")).toHaveTextContent("Aucun proxy");

    fireEvent.click(within(preview).getByTestId("deck-import-create"));
    await screen.findByTestId("deck-page");
    const ops = await fromCreate({ runtime });
    expect(ops.map((op) => op.type)).toEqual([
      "deck.create",
      "deck_card.upsert",
      "stock.transfer",
      "deck_card.upsert",
    ]);
    expect(dataOf(ops[1])).toMatchObject({ card_id: 20, language_code: "FR", card_set_id: 9, quantity: 1, proxy_quantity: 1 });
    expect(dataOf(ops[2])).toMatchObject({ card_id: 20, language_code: "FR", card_set_id: 9, quantity: 1 });
    expect(binderKey).not.toBe("");
    expect(dataOf(ops[3])).toMatchObject({ card_id: 20, language_code: "FR", quantity: 1, proxy_quantity: 0 });
    // Le serveur retire l'autorisation s'il rend le deck complet : l'appareil n'envoie rien.
    expect(ops.some((op) => op.type === "deck.update" && dataOf(op).proxy_allowed === false)).toBe(false);
  });

  it("le raccourci remplit « Non rangé » jusqu'au besoin, « Tout remettre à zéro » le vide", async () => {
    const { preview } = await openImportPreview("3x Blur", (app) =>
      app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 2 }).then(() => undefined),
    );
    const card = await cardOf(preview, 20);
    fireEvent.click(within(preview).getByTestId("stock-serve-take-all"));
    expect(within(card).getByTestId("stock-serve-count")).toHaveTextContent("2");
    expect(within(preview).getByTestId("stock-serve-summary")).toHaveTextContent("2 exemplaires pris à la collection.");
    expect(within(preview).getByTestId("stock-serve-summary")).toHaveTextContent("1 exemplaire reste en proxy.");
    fireEvent.click(within(preview).getByTestId("stock-serve-clear"));
    expect(within(card).getByTestId("stock-serve-count")).toHaveTextContent("0");
  });

  it("rien de libre : seule la ligne repliée, sans compteur ni raccourci", async () => {
    const { preview } = await openImportPreview("2x Blur");
    expect(await within(preview).findByTestId("stock-serve-idle-summary")).toHaveTextContent("1 carte reste en proxy, rien de libre");
    expect(within(preview).queryByTestId("stock-serve-card")).not.toBeInTheDocument();
    expect(within(preview).queryByTestId("stock-serve-take-all")).not.toBeInTheDocument();
  });

  it("au mobile aussi : mêmes compteurs et même résumé", async () => {
    setViewportWidth(390);
    const { preview } = await openImportPreview("2x Blur", (app) =>
      app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 2 }).then(() => undefined),
    );
    fireEvent.click(plusOf(await cardOf(preview, 20)));
    expect(within(preview).getByTestId("stock-serve-summary")).toHaveTextContent("1 exemplaire pris");
  });
});

// --- « Prendre dans la collection » ------------------------------------------------------

async function deckWithProxies(options: { lines?: DeckCardInput[]; archived?: boolean; proxyAllowed?: boolean } = {}) {
  const app = await renderApp({ server: serveServer(), catalog: true, online: false });
  const { key } = await app.runtime.actions.importDeck({
    deck: { name: "Brujah", proxyAllowed: options.proxyAllowed ?? true },
    lines: options.lines ?? [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 3, proxyQuantity: 3 }],
  });
  if (options.archived) await app.runtime.actions.archiveDeck(key, true);
  return { ...app, key };
}

async function openDeck(key: DeckKey) {
  await go({ name: "deck", key });
  return screen.findByTestId("deck-page");
}

describe("« Prendre dans la collection »", () => {
  it("le bouton est absent d'un deck sans proxy ou archivé", async () => {
    const noProxy = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 0 }] });
    await openDeck(noProxy.key);
    await screen.findByTestId("deck-card");
    expect(screen.queryByTestId("deck-menu-collection")).not.toBeInTheDocument();
  });

  it("le bouton est absent d'un deck archivé", async () => {
    const archived = await deckWithProxies({ archived: true });
    await openDeck(archived.key);
    await screen.findByTestId("deck-archived-note");
    expect(screen.queryByTestId("deck-menu-collection")).not.toBeInTheDocument();
  });

  it("rien de libre : la feuille explique, sans « Appliquer »", async () => {
    const app = await deckWithProxies();
    await openDeck(app.key);
    await screen.findByTestId("deck-menu-collection");
    fireEvent.click(deckAction("deck-take-stock"));
    const sheet = await screen.findByTestId("deck-take-stock-sheet");
    expect(await within(sheet).findByTestId("deck-take-stock-nothing")).toHaveTextContent("Aucun exemplaire libre");
    expect(within(sheet).getByTestId("stock-serve-idle-summary")).toHaveTextContent("1 carte reste en proxy, rien de libre");
    expect(within(sheet).queryByTestId("deck-take-stock-apply")).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByTestId("deck-take-stock-close"));
    await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument());
    expect(await operations(app)).toHaveLength(2); // deck.create et sa ligne : rien de plus
  });

  for (const width of [1440, 390]) {
    it(`prend une autre impression : la ligne d'origine baisse par ses proxies, puis la prise (${width} px)`, async () => {
      setViewportWidth(width);
      const app = await deckWithProxies();
      await app.runtime.actions.saveStock({ cardId: 20, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
      await openDeck(app.key);
      await screen.findByTestId("deck-menu-collection");
    fireEvent.click(deckAction("deck-take-stock"));
      const sheet = await screen.findByTestId("deck-take-stock-sheet");
      const apply = await within(sheet).findByTestId("deck-take-stock-apply");
      expect(apply).toBeDisabled(); // rien n'est choisi d'office
      const card = within(sheet).getByTestId("stock-serve-card");
      fireEvent.click(plusOf(card));
      fireEvent.click(plusOf(card));
      expect(within(sheet).getByTestId("stock-serve-summary")).toHaveTextContent("1 exemplaire reste en proxy.");
      fireEvent.click(apply);
      await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument());

      const ops = await afterStock(app);
      expect(ops.map((op) => op.type)).toEqual(["deck.update", "deck_card.upsert", "deck_card.upsert", "deck_card.upsert"]);
      expect(ops.map((op) => dataOf(op))).toMatchObject([
        { proxy_allowed: true },
        { card_id: 20, language_code: "EN", card_set_id: 31, quantity: 1, proxy_quantity: 1 },
        { card_id: 20, language_code: "FR", card_set_id: 9, quantity: 2, proxy_quantity: 2 },
        { card_id: 20, language_code: "FR", card_set_id: 9, quantity: 2, proxy_quantity: 0 },
      ]);
    });
  }

  it("tout servir n'envoie aucun retrait de l'autorisation, et le bouton disparaît du deck", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 2 });
    await openDeck(app.key);
    await screen.findByTestId("deck-menu-collection");
    fireEvent.click(deckAction("deck-take-stock"));
    const sheet = await screen.findByTestId("deck-take-stock-sheet");
    fireEvent.click(await within(sheet).findByTestId("stock-serve-take-all"));
    expect(within(sheet).getByTestId("stock-serve-summary")).not.toHaveTextContent("l'autorisation sera retirée");
    fireEvent.click(within(sheet).getByTestId("deck-take-stock-apply"));
    await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument());
    const ops = await operations(app);
    expect(ops.some((op) => op.type === "deck.update" && dataOf(op).proxy_allowed === false)).toBe(false);
    await waitFor(() => expect(screen.queryByTestId("deck-menu-collection")).not.toBeInTheDocument());
  });
});

// --- Mise à jour depuis VDB ----------------------------------------------------

describe("mise à jour depuis VDB : le formulaire sert ce qui entre", () => {
  const VDB_ID = "31203cb9e";

  it("une hausse servie par « Non rangé » : proxy d'abord, prise ensuite, l'autorisation reste", async () => {
    const app = await renderApp({ server: serveServer(), catalog: true, online: false });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 1 });
    const { key } = await app.runtime.actions.importDeck({
      deck: { name: "Brujah", proxyAllowed: true, vdbDeckId: VDB_ID },
      lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }],
    });
    app.ui.vdbDecks.set(VDB_ID, {
      vdb_deck_id: VDB_ID,
      name: "Brujah",
      author: null,
      description: null,
      cards: [{ vekn_id: 100020, quantity: 3 }],
      fetched_at: "2026-12-09T10:00:00Z",
    });
    // La lecture chez VDB demande le réseau ; la saisie, non.
    setOnline(true);
    await openDeck(key);
    fireEvent.click(deckAction("deck-vdb-refresh"));
    const sheet = await screen.findByTestId("deck-refresh-sheet");
    const card = await within(sheet).findByTestId("stock-serve-card");
    expect(card).toHaveTextContent("Blur");
    expect(within(card).getByTestId("stock-serve-need")).toHaveTextContent("1 exemplaire à servir");
    const change = within(sheet).getByTestId("deck-refresh-change");
    expect(change).toHaveTextContent("2 → 3, 1 proxy ajouté");
    setOnline(false);
    fireEvent.click(plusOf(card));
    // La liste des changements suit le compteur : plus de « proxy ajouté » pour ce qui est pris.
    expect(change).toHaveTextContent("2 → 3, 1 exemplaire de la collection");
    fireEvent.click(within(sheet).getByTestId("deck-refresh-apply"));
    await waitFor(() => expect(screen.queryByTestId("deck-refresh-sheet")).not.toBeInTheDocument());

    const ops = (await operations(app)).filter((op) => op.type !== "stock.upsert");
    const written = ops.filter((op) => op.type === "deck_card.upsert").map((op) => dataOf(op));
    expect(written.at(-2)).toMatchObject({ card_id: 20, quantity: 3, proxy_quantity: 3 });
    expect(written.at(-1)).toMatchObject({ card_id: 20, quantity: 3, proxy_quantity: 2 });
    expect(ops.some((op) => op.type === "deck.update" && dataOf(op).proxy_allowed === false)).toBe(false);
  });
});

// --- P6 : « Ajouter à ma collection » -------------------------------------------

describe("détail d'une carte : « Remplacer des proxies » (P6, D15)", () => {
  async function openCardDetail(freeCopies: number) {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 3, proxyQuantity: 3 }] });
    if (freeCopies > 0) {
      await app.runtime.actions.saveStock({ cardId: 20, languageCode: "FR", cardSetId: 9, quantityOwned: freeCopies });
    }
    await openDeck(app.key);
    await screen.findByTestId("deck-card");
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    const detail = await screen.findByTestId("deck-card-detail");
    return { app, detail };
  }

  it("la pilule est repliée par défaut, avec le nombre de proxies, et se déplie", async () => {
    const { detail } = await openCardDetail(0);
    const toggle = await within(detail).findByTestId("deck-card-proxies-toggle", {}, LOADED);
    expect(toggle).toHaveTextContent("Remplacer des proxies · 3");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(detail).queryByTestId("deck-card-proxies")).not.toBeInTheDocument();
    expect(within(detail).queryByTestId("deck-card-convert")).not.toBeInTheDocument();
    // Plus de titre « N proxies à remplacer » ; « + Un proxy » est sur la même rangée que la pilule.
    expect(detail).not.toHaveTextContent("à remplacer");
    expect(toggle.parentElement).toContainElement(within(detail).getByTestId("deck-card-add-proxy"));

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await within(detail).findByTestId("deck-card-proxies")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(within(detail).queryByTestId("deck-card-proxies")).not.toBeInTheDocument();
  });

  it("« + Un proxy » ajoute une copie en proxy sur la première ligne de la carte", async () => {
    const { app, detail } = await openCardDetail(0);
    fireEvent.click(within(detail).getByTestId("deck-card-add-proxy"));
    await waitFor(async () => {
      const queued = await operations(app);
      expect(queued.at(-1)).toMatchObject({ type: "deck_card.upsert", data: { card_id: 20, quantity: 4, proxy_quantity: 4 } });
    });
  });

  it("sans exemplaire libre : pas de bloc « Depuis votre collection », des steppers à 0 et « Confirmer » grisé", async () => {
    const { detail } = await openCardDetail(0);
    const section = await unfold(detail);
    expect(within(section).queryByTestId("deck-card-proxies-stock")).not.toBeInTheDocument();
    expect(within(section).queryByTestId("deck-card-take-stock")).not.toBeInTheDocument();
    const convert = within(section).getByTestId("deck-card-convert");
    expect(convert).toHaveTextContent("Cartes nouvellement acquises");
    expect(within(convert).getByTestId("deck-card-proxies-line")).toHaveAttribute("data-language", "EN");
    expect(within(convert).getByTestId("deck-card-convert-count")).toHaveTextContent("0");
    expect(within(convert).getByTestId("deck-card-convert-submit")).toHaveTextContent("Confirmer · 0");
    expect(within(convert).getByTestId("deck-card-convert-submit")).toBeDisabled();
    expect(within(convert).getByRole("button", { name: /Retirer un proxy à acquérir/ })).toBeDisabled();
    expect(within(convert).queryByTestId("deck-card-convert-guard")).not.toBeInTheDocument();

    fireEvent.click(within(convert).getByRole("button", { name: /Ajouter un proxy à acquérir/ }));
    expect(within(convert).getByTestId("deck-card-convert-help")).toHaveTextContent(
      "1 proxy devient une carte possédée, ajoutée à votre collection",
    );
    fireEvent.click(within(convert).getByRole("button", { name: /Ajouter un proxy à acquérir/ }));
    expect(within(convert).getByTestId("deck-card-convert-help")).toHaveTextContent(
      "2 proxies deviennent des cartes possédées, ajoutées à votre collection",
    );
    expect(within(convert).getByTestId("deck-card-convert-submit")).toHaveTextContent("Confirmer · 2");
    expect(within(convert).getByTestId("deck-card-convert-submit")).toBeEnabled();
  });

  it("des exemplaires libres : le bloc « Depuis votre collection » précède la garde et la conversion", async () => {
    const { detail } = await openCardDetail(2);
    const section = await unfold(detail);
    const stock = await within(section).findByTestId("deck-card-proxies-stock", {}, LOADED);
    expect(stock).toHaveTextContent("Depuis votre collection");
    expect(await within(stock).findByTestId("deck-card-take-stock", {}, LOADED)).toBeInTheDocument();
    const option = within(stock).getByTestId("deck-card-stock-option");
    expect(option).toHaveAttribute("data-replaces", "true");
    const convert = within(section).getByTestId("deck-card-convert");
    expect(await within(convert).findByTestId("deck-card-convert-guard")).toHaveTextContent(
      "Vous avez 2 exemplaires disponibles dans la collection : prenez-les directement",
    );
    expect(option.compareDocumentPosition(convert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Confirmer convertit deux lignes en une seule transaction ; Annuler remet à 0 et replie", async () => {
    const app = await deckWithProxies({
      lines: [
        { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 3, proxyQuantity: 3 },
        { cardId: 20, languageCode: "FR", cardSetId: 9, quantity: 2, proxyQuantity: 2 },
      ],
    });
    await openDeck(app.key);
    await screen.findByTestId("deck-card");
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    const detail = await screen.findByTestId("deck-card-detail");
    const section = await unfold(detail);
    const lines = await within(section).findAllByTestId("deck-card-proxies-line");
    expect(lines).toHaveLength(2);
    const plus = (line: HTMLElement) => within(line).getByTestId("deck-card-proxies-plus");

    // Annuler remet à 0 et replie.
    fireEvent.click(plus(lines[0]));
    expect(within(lines[0]).getByTestId("deck-card-convert-count")).toHaveTextContent("1");
    fireEvent.click(within(section).getByTestId("deck-card-proxies-cancel"));
    expect(within(detail).queryByTestId("deck-card-proxies")).not.toBeInTheDocument();
    const reopened = await unfold(detail);
    for (const line of within(reopened).getAllByTestId("deck-card-proxies-line")) {
      expect(within(line).getByTestId("deck-card-convert-count")).toHaveTextContent("0");
    }

    const before = (await operations(app)).length;
    const again = within(reopened).getAllByTestId("deck-card-proxies-line");
    const en = again.find((line) => line.getAttribute("data-language") === "EN") as HTMLElement;
    const fr = again.find((line) => line.getAttribute("data-language") === "FR") as HTMLElement;
    fireEvent.click(plus(en));
    fireEvent.click(plus(en));
    fireEvent.click(plus(fr));
    expect(within(reopened).getByTestId("deck-card-convert-help")).toHaveTextContent("3 proxies deviennent");
    fireEvent.click(within(reopened).getByTestId("deck-card-convert-submit"));

    await waitFor(async () => expect((await operations(app)).length).toBe(before + 2));
    const sent = (await operations(app)).slice(before);
    expect(sent.map((op) => op.type)).toEqual(["deck_card.upsert", "deck_card.upsert"]);
    expect(sent.map((op) => dataOf(op))).toMatchObject([
      { card_id: 20, language_code: "EN", card_set_id: 31, quantity: 3, proxy_quantity: 1, acquired_quantity: 2 },
      { card_id: 20, language_code: "FR", card_set_id: 9, quantity: 2, proxy_quantity: 1, acquired_quantity: 1 },
    ]);
    // Rangées ensemble, à la queue de la file (la transaction unique est vérifiée sur l'action, vtesAcquisition).
    const [first, second] = (await app.runtime.outbox.list()).slice(-2);
    expect(second.rank).toBe(first.rank + 1);
    await waitFor(() => expect(within(detail).queryByTestId("deck-card-proxies")).not.toBeInTheDocument());
  });

  it("un deck verrouillé n'a pas de pilule", async () => {
    const app = await deckWithProxies({
      lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 3, proxyQuantity: 3 }],
      archived: true,
    });
    await openDeck(app.key);
    await screen.findByTestId("deck-card");
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    const detail = await screen.findByTestId("deck-card-detail");
    expect(within(detail).queryByTestId("deck-card-proxies-toggle")).not.toBeInTheDocument();
    expect(within(detail).queryByTestId("deck-card-add-proxy")).not.toBeInTheDocument();
  });
});

// --- 2026-12-10 : possédés et proxies d'une même impression sur deux rangées ---

describe("détail d'une carte : possédés et proxies sur deux rangées", () => {
  async function openSplitLine() {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }] });
    // Un exemplaire possédé pris sur la ligne : 2 exemplaires, dont 1 proxy.
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 1 });
    await app.runtime.actions.saveDeckCard(app.key, { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 1 });
    await openDeck(app.key);
    await screen.findByTestId("deck-card");
    // Le catalogue local chargé remonte la ligne de la carte : attendre avant d'ouvrir le détail.
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    const line = await screen.findByTestId("deck-card-line");
    await waitFor(() => expect(within(line).getAllByTestId("deck-card-line-part")).toHaveLength(2));
    return { app, line };
  }

  it("une rangée pour le possédé, une pour le proxy, la conversion dans la section des proxies", async () => {
    const { line } = await openSplitLine();
    expect(line).toHaveAttribute("data-quantity", "2");
    expect(line).toHaveAttribute("data-proxy-quantity", "1");
    const [owned, proxy] = within(line).getAllByTestId("deck-card-line-part");
    expect(owned).toHaveAttribute("data-part", "owned");
    expect(owned).toHaveTextContent(/^1 × EN · .+ · exemplaire possédé/);
    expect(within(owned).queryByTestId("deck-card-convert")).not.toBeInTheDocument();
    expect(proxy).toHaveAttribute("data-part", "proxy");
    expect(proxy).toHaveTextContent(/^1 × EN · .+ · proxy/);
    // Relecture V16 puis D15 : la conversion quitte la rangée pour la section « Remplacer des proxies », repliée, sous les lignes.
    expect(within(line).queryByTestId("deck-card-convert")).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-card-proxies-toggle")).toHaveTextContent("Remplacer des proxies · 1");
    const proxies = await unfold(screen.getByTestId("deck-card-detail"));
    expect(within(proxies).getByTestId("deck-card-convert")).toBeInTheDocument();
    expect(within(proxies).queryByTestId("deck-card-add-proxy")).not.toBeInTheDocument();
  });

  it("« Retirer du deck » sur la rangée des proxies garde le possédé", async () => {
    const { app, line } = await openSplitLine();
    const proxy = within(line).getAllByTestId("deck-card-line-part")[1];
    fireEvent.click(within(proxy).getByTestId("deck-card-detail-remove"));
    await waitFor(() => expect(screen.getByTestId("deck-card-line")).toHaveAttribute("data-proxy-quantity", "0"));
    const written = (await operations(app)).filter((op) => op.type === "deck_card.upsert").map((op) => dataOf(op));
    expect(written.at(-1)).toMatchObject({ card_id: 20, quantity: 1, proxy_quantity: 0 });
  });

  it("« Retirer du deck » sur la rangée du possédé garde les proxies", async () => {
    const { app, line } = await openSplitLine();
    const owned = within(line).getAllByTestId("deck-card-line-part")[0];
    fireEvent.click(within(owned).getByTestId("deck-card-detail-remove"));
    await waitFor(() => expect(screen.getByTestId("deck-card-line")).toHaveAttribute("data-quantity", "1"));
    const written = (await operations(app)).filter((op) => op.type === "deck_card.upsert").map((op) => dataOf(op));
    expect(written.at(-1)).toMatchObject({ card_id: 20, quantity: 1, proxy_quantity: 1 });
  });

  describe("avec une seconde impression : un stepper par rangée", () => {
    /** EN · 31 en deux rangées (1 possédé, 1 proxy), plus une ligne FR · 9 en proxy ; `free` exemplaires EN · 31 libres. */
    async function openTwoLines(free: number) {
      const app = await deckWithProxies({
        lines: [
          { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 },
          { cardId: 20, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 },
        ],
      });
      await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 1 + free });
      await app.runtime.actions.saveDeckCard(app.key, { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 1 });
      await openDeck(app.key);
      await screen.findByTestId("deck-card");
      await waitFor(() =>
        expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
          "data-group",
          "Hors catalogue local",
        ),
      );
      fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-merged"));
      const splitLine = async () => {
        const lines = await screen.findAllByTestId("deck-card-line", {}, LOADED);
        return lines.find((line) => line.getAttribute("data-language") === "EN") as HTMLElement;
      };
      await waitFor(async () => expect(within(await splitLine()).getAllByTestId("deck-card-part-stepper")).toHaveLength(2), LOADED);
      return { app, splitLine };
    }

    const steppers = async (splitLine: () => Promise<HTMLElement>) => {
      const [owned, proxy] = within(await splitLine()).getAllByTestId("deck-card-part-stepper");
      return { owned, proxy };
    };

    const lastUpsert = async (app: Parameters<typeof operations>[0]) =>
      dataOf((await operations(app)).filter((op) => op.type === "deck_card.upsert").at(-1) as { data?: unknown });

    it("chaque rangée montre son nombre ; sans exemplaire libre, le `+` des possédés est désactivé", async () => {
      const { splitLine } = await openTwoLines(0);
      const { owned, proxy } = await steppers(splitLine);
      expect(owned).toHaveAccessibleName(/exemplaires possédés$/);
      expect(within(owned).getByText("1")).toBeInTheDocument();
      expect(within(owned).getByRole("button", { name: /^Ajouter un exemplaire/ })).toBeDisabled();
      expect(within(proxy).getByText("1")).toBeInTheDocument();
      expect(within(proxy).getByRole("button", { name: /^Ajouter un exemplaire/ })).toBeEnabled();
    });

    it("`+` sur les proxies ajoute un proxy à la ligne", async () => {
      const { app, splitLine } = await openTwoLines(0);
      fireEvent.click(within((await steppers(splitLine)).proxy).getByRole("button", { name: /^Ajouter un exemplaire/ }));
      await waitFor(async () => expect(await splitLine()).toHaveAttribute("data-proxy-quantity", "2"), LOADED);
      expect(await lastUpsert(app)).toMatchObject({ card_id: 20, language_code: "EN", quantity: 3, proxy_quantity: 2 });
    });

    it("`+` sur les possédés prend un exemplaire libre, `−` en retire un", async () => {
      const { app, splitLine } = await openTwoLines(1);
      const plus = within((await steppers(splitLine)).owned).getByRole("button", { name: /^Ajouter un exemplaire/ });
      await waitFor(() => expect(plus).toBeEnabled(), LOADED);
      fireEvent.click(plus);
      await waitFor(async () => expect(await splitLine()).toHaveAttribute("data-quantity", "3"), LOADED);
      expect(await lastUpsert(app)).toMatchObject({ card_id: 20, language_code: "EN", quantity: 3, proxy_quantity: 1 });
      fireEvent.click(within((await steppers(splitLine)).owned).getByRole("button", { name: /^Retirer un exemplaire/ }));
      await waitFor(async () => expect(await splitLine()).toHaveAttribute("data-quantity", "2"), LOADED);
      expect(await lastUpsert(app)).toMatchObject({ card_id: 20, language_code: "EN", quantity: 2, proxy_quantity: 1 });
    });
  });
});

// --- P10 : « Prendre dans la collection » pour une seule carte ---------------------------

describe("détail d'une carte : « Prendre dans la collection » pour elle seule (P10)", () => {
  async function openDetail(app: Awaited<ReturnType<typeof deckWithProxies>>, cardId = 20) {
    await openDeck(app.key);
    const row = () =>
      screen.getAllByTestId("deck-card").find((item) => item.getAttribute("data-card-id") === String(cardId)) as HTMLElement;
    await waitFor(() => expect(row()).toBeDefined());
    await waitFor(() =>
      expect(row().closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute("data-group", "Hors catalogue local"),
    );
    fireEvent.click(within(row()).getByTestId("deck-card-open"));
    return screen.findByTestId("deck-card-detail");
  }

  it("absent sans exemplaire libre", async () => {
    const noFree = await deckWithProxies();
    const detail = await openDetail(noFree);
    await unfold(detail);
    expect(within(detail).queryByTestId("deck-card-take-stock")).not.toBeInTheDocument();
  });

  it("absent d'une carte sans proxy, même avec des libres", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 1, proxyQuantity: 0 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    const detail = await openDetail(app);
    expect(within(detail).queryByTestId("deck-card-take-stock")).not.toBeInTheDocument();
  });

  it("ne sert que cette carte, et garde l'autorisation tant qu'une autre joue des proxies", async () => {
    const app = await deckWithProxies({
      lines: [
        { cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 },
        { cardId: 21, languageCode: "EN", cardSetId: 9, quantity: 1, proxyQuantity: 1 },
      ],
    });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 2 });
    await app.runtime.actions.saveStock({ cardId: 21, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
    const detail = await openDetail(app, 20);
    await unfold(detail);
    const take = await within(detail).findByTestId("deck-card-take-stock");
    expect(within(detail).getByTestId("deck-card-take-hint")).toHaveTextContent("2 exemplaires libres en collection");
    fireEvent.click(take);

    const sheet = await screen.findByTestId("deck-take-stock-sheet");
    const cards = await within(sheet).findAllByTestId("stock-serve-card");
    expect(cards).toHaveLength(1); // Vessel, qui a aussi un libre, n'est pas proposé
    expect(cards[0]).toHaveTextContent("Blur");
    fireEvent.click(within(sheet).getByTestId("stock-serve-take-all"));
    // Vessel joue encore un proxy : l'autorisation reste.
    expect(within(sheet).getByTestId("stock-serve-summary")).not.toHaveTextContent("l'autorisation sera retirée");
    fireEvent.click(within(sheet).getByTestId("deck-take-stock-apply"));
    await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument());

    // Même impression : rien à écrire en proxy d'abord, seule la prise part ; Vessel n'est pas touché.
    const ops = await afterStock(app);
    expect(ops.map((op) => op.type)).toEqual(["deck_card.upsert"]);
    expect(dataOf(ops[0])).toMatchObject({ card_id: 20, language_code: "EN", card_set_id: 31, quantity: 2, proxy_quantity: 0 });
  });

  it("la seule carte en proxy toute servie n'envoie aucun retrait, comme le deck entier", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 2 });
    const detail = await openDetail(app);
    await unfold(detail);
    fireEvent.click(await within(detail).findByTestId("deck-card-take-stock"));
    const sheet = await screen.findByTestId("deck-take-stock-sheet");
    fireEvent.click(await within(sheet).findByTestId("stock-serve-take-all"));
    expect(within(sheet).getByTestId("stock-serve-summary")).not.toHaveTextContent("l'autorisation sera retirée");
    fireEvent.click(within(sheet).getByTestId("deck-take-stock-apply"));
    await waitFor(() => expect(screen.queryByTestId("deck-take-stock-sheet")).not.toBeInTheDocument());
    const sent = await operations(app);
    expect(sent.some((op) => op.type === "deck.update" && dataOf(op).proxy_allowed === false)).toBe(false);
  });
});

// --- 2026-12-10 : un exemplaire du stock remplace un proxy au lieu d'ajouter -----

describe("détail d'une carte : un exemplaire du stock remplace un proxy", () => {
  async function openDetail(app: Awaited<ReturnType<typeof deckWithProxies>>) {
    await openDeck(app.key);
    await screen.findByTestId("deck-card");
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    return screen.findByTestId("deck-card-detail");
  }

  it("même impression : la ligne garde son compte, un proxy devient l'exemplaire du stock", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 4 });
    const detail = await openDetail(app);
    await unfold(detail);
    expect(await within(detail).findByTestId("deck-card-stock-kicker")).toHaveTextContent("Remplacer un proxy par un exemplaire de la collection");
    const option = await within(detail).findByTestId("deck-card-stock-option");
    expect(option).toHaveAttribute("data-replaces", "true");
    fireEvent.click(option);
    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-proxy-quantity", "1"));
    expect(screen.getByTestId("deck-card")).toHaveAttribute("data-quantity", "2");
    const ops = await afterStock(app);
    expect(ops.map((op) => op.type)).toEqual(["deck_card.upsert"]);
    expect(dataOf(ops[0])).toMatchObject({ card_id: 20, language_code: "EN", card_set_id: 31, quantity: 2, proxy_quantity: 1 });
  });

  it("autre impression : proxy d'abord sur la nouvelle ligne, la ligne d'origine perd un proxy, puis la prise", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 2, proxyQuantity: 2 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    const detail = await openDetail(app);
    await unfold(detail);
    fireEvent.click(await within(detail).findByTestId("deck-card-stock-option"));
    await waitFor(async () => expect((await afterStock(app)).length).toBeGreaterThan(0));
    const ops = await afterStock(app);
    expect(ops.map((op) => op.type)).toEqual(["deck.update", "deck_card.upsert", "deck_card.upsert", "deck_card.upsert"]);
    expect(ops.map((op) => dataOf(op))).toMatchObject([
      { proxy_allowed: true },
      { card_id: 20, language_code: "EN", card_set_id: 31, quantity: 1, proxy_quantity: 1 },
      { card_id: 20, language_code: "FR", card_set_id: 9, quantity: 1, proxy_quantity: 1 },
      { card_id: 20, language_code: "FR", card_set_id: 9, quantity: 1, proxy_quantity: 0 },
    ]);
  });

  it("sans proxy, le bouton ajoute un exemplaire comme avant", async () => {
    const app = await deckWithProxies({ lines: [{ cardId: 20, languageCode: "EN", cardSetId: 31, quantity: 1, proxyQuantity: 0 }] });
    await app.runtime.actions.saveStock({ cardId: 20, languageCode: "EN", cardSetId: 31, quantityOwned: 3 });
    const detail = await openDetail(app);
    expect(await within(detail).findByTestId("deck-card-stock-kicker")).toHaveTextContent("Ajouter un exemplaire de la collection");
    const option = await within(detail).findByTestId("deck-card-stock-option");
    expect(option).toHaveAttribute("data-replaces", "false");
    fireEvent.click(option);
    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-quantity", "2"));
  });
});
