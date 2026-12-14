import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hrefFor } from "../../../src/app/routes";
import type { DeckKey } from "../../../src/offline/vtes";
import { flushEffects, renderApp, setOnline, type AppOptions } from "./harness";

type App = Awaited<ReturnType<typeof renderApp>>;

/**
 * jsdom vaut 1024 par défaut (bureau) : les tests qui veulent le mobile le
 * fixent explicitement, avant le rendu, et le remettent après coup (même
 * convention que `tests/unit/ui/home.test.tsx`, Lot 5bis étape 5).
 */
function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => {
  setViewportWidth(1024);
});

/** Les lignes de deck de la file, sans les `deck.update`. */
const upserts = async (runtime: App["runtime"]) =>
  (await runtime.outbox.list()).filter((entry) => entry.type === "deck_card.upsert");

const openDeck = (key: DeckKey) =>
  act(() => {
    window.location.hash = hrefFor({ name: "deck", key });
  });

/** Crée un deck via la couche offline et l'ouvre (hors ligne : il n'a pas encore d'identifiant). */
async function withDeck(
  options: AppOptions = {},
  name = "Malkavien",
  proxyAllowed = false,
) {
  const app = await renderApp({ online: false, catalog: true, ...options });
  const { key } = await app.runtime.actions.createDeck({ name, proxyAllowed });
  openDeck(key);
  await screen.findByTestId("deck-page");
  return { ...app, key };
}

/**
 * Le `+` de la ligne d'une carte, recherché à chaque appel : les tableaux se
 * remontent quand une lecture locale se relance, une référence gardée serait
 * détachée du DOM.
 */
const plusOf = (name: RegExp) =>
  within(screen.getByTestId("deck-card")).getByRole("button", { name });

/** Ouvre la feuille « Ajouter » depuis le détail d'un deck déjà affiché. */
async function openAddCardSheet() {
  fireEvent.click(await screen.findByTestId("deck-card-add"));
  return screen.findByTestId("deck-card-form");
}

/** Un deck déjà connu du serveur (identifiant attribué), miroir rafraîchi. */
async function withSyncedDeck(app: App, name = "Malkavien") {
  const { key } = await app.runtime.actions.createDeck({ name });
  await act(async () => {
    await app.runtime.engine.flush();
    await app.runtime.refresh();
  });
  openDeck(key);
  await screen.findByTestId("deck-page");
  return key;
}

/** Le serveur rend ce deck « Complet » (statut calculé, Lot 17, P11) : le miroir le relit. */
async function serverRendersComplete(app: App) {
  const row = app.server.state.decks[app.server.state.decks.length - 1];
  if (!row) throw new Error("aucun deck sur le faux serveur");
  row.status = "active";
  await act(async () => {
    await app.runtime.refresh();
  });
}

const LEGALITY = {
  deck_id: 1,
  evaluated_on: "2026-09-21",
  crypt_count: 11,
  library_count: 60,
  crypt_minimum: 12,
  library_minimum: 60,
  library_maximum: 90,
  crypt_groups: ["G2"],
  banned_cards: [],
  not_yet_legal_cards: [],
  is_legal: false,
  issues: ["La crypte compte 11 cartes (minimum 12)."],
};

describe("decks : liste et création", () => {
  it("crée un deck hors ligne, ouvre son détail sous une clé ref:<uuid> et le met en file", async () => {
    const { runtime, server } = await renderApp({ online: false, hash: "#/decks" });
    await screen.findByTestId("decks-page");
    expect(await screen.findByTestId("decks-empty")).toBeInTheDocument();

    fireEvent.click(await screen.findByTestId("deck-add"));
    const form = await screen.findByTestId("deck-form");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "  Malkavien 2022 " } });
    fireEvent.click(within(form).getByTestId("deck-form-submit"));

    const page = await screen.findByTestId("deck-page");
    expect(page.getAttribute("data-deck-key")).toMatch(/^ref:[0-9a-f-]{36}$/);
    expect(screen.getByTestId("deck-title")).toHaveTextContent("Malkavien 2022");
    expect(screen.getByTestId("deck-discriminator")).toHaveTextContent("numéro à l'attribution");
    expect(screen.getByTestId("deck-status")).toHaveAttribute("data-status", "draft");
    expect(screen.getByTestId("pending-badge")).toBeInTheDocument();

    const queued = await runtime.outbox.list();
    expect(queued).toHaveLength(1);
    expect(queued[0].operation).toMatchObject({
      type: "deck.create",
      data: { name: "Malkavien 2022" },
    });
    expect(server.state.requests).toEqual([]);
    // Le hash, jamais un chemin : rien ne ressemble à une ressource de l'API.
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toMatch(/^#\/decks\/ref:/);
  });

  it("autorise les proxies à la création, et peut désactiver l'autorisation à l'édition (Lot 4)", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await screen.findByTestId("decks-page");

    fireEvent.click(await screen.findByTestId("deck-add"));
    const form = await screen.findByTestId("deck-form");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Gangrel" } });
    fireEvent.click(within(form).getByTestId("deck-form-proxy-allowed"));
    fireEvent.click(within(form).getByTestId("deck-form-submit"));

    await screen.findByTestId("deck-page");
    expect(screen.getByTestId("deck-proxy-allowed")).toBeInTheDocument();
    const created = await runtime.outbox.list();
    expect(created[0].operation).toMatchObject({
      type: "deck.create",
      data: { name: "Gangrel", proxy_allowed: true },
    });

    fireEvent.click(screen.getByTestId("deck-edit"));
    const editForm = await screen.findByTestId("deck-edit-form");
    expect(within(editForm).getByTestId("deck-edit-proxy-allowed")).toBeChecked();
    fireEvent.click(within(editForm).getByTestId("deck-edit-proxy-allowed"));
    fireEvent.click(within(editForm).getByTestId("deck-edit-submit"));

    await waitFor(() => expect(screen.queryByTestId("deck-proxy-allowed")).not.toBeInTheDocument());
    const ops = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(ops[ops.length - 1]).toMatchObject({
      type: "deck.update",
      data: { proxy_allowed: false },
    });
    // Un renommage ou une note inchangés ne partent pas : seul le champ modifié.
    expect(ops[ops.length - 1]).not.toHaveProperty("data.name");
  });

  it("ne crée qu'un deck quand on valide deux fois de suite, et refuse un nom vide", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    fireEvent.click(await screen.findByTestId("deck-add"));
    const form = await screen.findByTestId("deck-form");

    fireEvent.click(within(form).getByTestId("deck-form-submit"));
    expect(await screen.findByTestId("deck-form-error")).toHaveTextContent("obligatoire");
    expect(await runtime.outbox.list()).toHaveLength(0);

    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Gangrel" } });
    await act(async () => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await screen.findByTestId("deck-page");
    expect(await runtime.outbox.list()).toHaveLength(1);
  });

  it("liste les decks, filtre par nom et sépare actifs et archivés", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    const a = await runtime.actions.createDeck({ name: "Ventrue" });
    await runtime.actions.createDeck({ name: "Toreador" });
    await runtime.actions.archiveDeck(a.key);

    await waitFor(() => expect(screen.getAllByTestId("deck-item")).toHaveLength(1));
    expect(screen.getByTestId("deck-item")).toHaveTextContent("Toreador");

    fireEvent.click(screen.getByLabelText("Archivés"));
    await waitFor(() => expect(screen.getByTestId("deck-item")).toHaveTextContent("Ventrue"));
    expect(screen.getByTestId("deck-item")).toHaveTextContent(/archivé/);

    fireEvent.click(screen.getByLabelText("Tous"));
    await waitFor(() => expect(screen.getAllByTestId("deck-item")).toHaveLength(2));
    fireEvent.change(screen.getByLabelText("Filtrer par nom"), { target: { value: "TOREADOR" } });
    await waitFor(() => expect(screen.getAllByTestId("deck-item")).toHaveLength(1));
  });

  it("sépare actifs et brouillons parmi les decks joués, et garde l'onglet dans l'adresse", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.db.decks.put({
      id: 900,
      name: "Ventrue",
      foldedName: "ventrue",
      discriminator: "0900",
      createdOn: null,
      status: "active",
      archetype: null,
      notes: null,
      proxyAllowed: false,
      archivedAt: null,
      vdbDeckId: null,
    });
    await runtime.actions.createDeck({ name: "Toreador" });
    const archived = await runtime.actions.createDeck({ name: "Brujah" });
    await runtime.actions.archiveDeck(archived.key);

    const names = () => screen.getAllByTestId("deck-item").map((item) => item.querySelector(".row__name")?.textContent);
    const filter = screen.getByTestId("decks-filter");
    expect(within(filter).getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual([
      "Joués",
      "Complets",
      "En préparation",
      "Archivés",
      "Tous",
    ]);
    // « Joués » par défaut : actifs et brouillons, pas l'archivé.
    await waitFor(() => expect(names()).toEqual(["Toreador", "Ventrue"]));

    fireEvent.click(screen.getByLabelText("Complets"));
    await waitFor(() => expect(names()).toEqual(["Ventrue"]));
    expect(window.location.hash).toBe("#/decks?filtre=actifs");

    fireEvent.click(screen.getByLabelText("En préparation"));
    await waitFor(() => expect(names()).toEqual(["Toreador"]));
    expect(window.location.hash).toBe("#/decks?filtre=brouillons");

    fireEvent.click(screen.getByLabelText("Joués"));
    await waitFor(() => expect(names()).toEqual(["Toreador", "Ventrue"]));
    expect(window.location.hash).toBe("#/decks");
  });

  it("ouvre l'onglet que l'adresse demande, et dit qu'aucun deck ne correspond", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks?filtre=actifs" });
    await runtime.actions.createDeck({ name: "Toreador" });

    expect(await screen.findByLabelText("Complets")).toBeChecked();
    await waitFor(() => expect(screen.getByTestId("decks-empty")).toHaveTextContent("Aucun deck ne correspond."));
  });

  it("route par deck.key : un lien de la liste ouvre le détail, une clé inconnue est introuvable (mobile)", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    const { key } = await runtime.actions.createDeck({ name: "Brujah" });
    fireEvent.click(await screen.findByTestId("deck-link"));
    expect((await screen.findByTestId("deck-page")).getAttribute("data-deck-key")).toBe(key);

    act(() => {
      window.location.hash = hrefFor({ name: "deck", key: "id:999" });
    });
    expect(await screen.findByTestId("deck-not-found")).toBeInTheDocument();
  });

  it("garde la même clé (et la même page) après la synchronisation, et affiche le numéro attribué", async () => {
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Nosferatu" });
    openDeck(key);
    await screen.findByTestId("deck-page");
    expect(screen.getByTestId("deck-discriminator")).toHaveTextContent("numéro à l'attribution");

    await act(async () => {
      // Réseau de retour : rejeu de la file, puis relecture des miroirs.
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
      window.dispatchEvent(new Event("online"));
      await app.runtime.engine.whenIdle();
      await app.runtime.refresh();
    });

    await waitFor(() =>
      expect(screen.getByTestId("deck-discriminator")).toHaveTextContent(/^#\d{4}$/),
    );
    expect(screen.getByTestId("deck-page").getAttribute("data-deck-key")).toBe(key);
    expect(screen.queryByTestId("pending-badge")).not.toBeInTheDocument();
  });

  it("ne perd pas le deck entre le verdict du serveur et le rafraîchissement des miroirs", async () => {
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Tzimisce" });
    openDeck(key);
    await screen.findByTestId("deck-page");

    // « Introuvable » ne doit s'afficher à aucun moment, même une fraction de seconde.
    let flashed = false;
    const observer = new MutationObserver(() => {
      if (screen.queryByTestId("deck-not-found")) flashed = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // Verdict reçu (l'opération a quitté la file) ; aucune relecture du serveur.
    await act(async () => {
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
      await app.runtime.engine.flush();
    });
    expect(await app.runtime.outbox.list()).toEqual([]);
    expect(await app.runtime.db.decks.count()).toBe(0);

    // Le serveur l'a confirmé : la marque « en attente » tombe, la page reste.
    await waitFor(() => expect(screen.queryByTestId("pending-badge")).not.toBeInTheDocument());
    observer.disconnect();
    expect(flashed).toBe(false);
    expect(screen.queryByTestId("deck-not-found")).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-page").getAttribute("data-deck-key")).toBe(key);
    expect(screen.getByTestId("deck-title")).toHaveTextContent("Tzimisce");
  });
});

describe("decks : maître/détail bureau (Lot 5bis, étape 6)", () => {
  it("sélectionne un deck dans la liste sans naviguer, et prévisualise le premier par défaut", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.actions.createDeck({ name: "Assamite" });
    await runtime.actions.createDeck({ name: "Brujah" });

    await waitFor(() => expect(screen.getAllByTestId("deck-item")).toHaveLength(2));
    // La liste est triée par nom (comme le serveur) : « Assamite » d'abord.
    expect(await screen.findByTestId("decks-detail-title")).toHaveTextContent("Assamite");

    const items = screen.getAllByTestId("deck-select");
    fireEvent.click(items[1]); // « Brujah »
    expect(await screen.findByTestId("decks-detail-title")).toHaveTextContent("Brujah");
    // La sélection reste sur /decks : elle ne navigue jamais vers /decks/<clé>.
    expect(window.location.hash).toBe("#/decks");
    expect(screen.getAllByTestId("deck-item")[1]).toHaveAttribute("data-selected", "true");
    expect(screen.getAllByTestId("deck-item")[0]).toHaveAttribute("data-selected", "false");
  });

  it("P12 : la mention « proxies autorisés » (ligne de liste et aperçu) disparaît sur un deck complet", async () => {
    const app = await renderApp({ online: true, catalog: true, hash: "#/decks?filtre=tous" });
    await app.runtime.actions.createDeck({ name: "Assamite", proxyAllowed: true });
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });

    // En préparation : mention sur la ligne de liste et dans l'aperçu.
    expect(await screen.findByTestId("deck-proxy-allowed-badge")).toHaveTextContent("proxies autorisés");
    expect(await screen.findByTestId("decks-detail-title")).toHaveTextContent("Assamite");
    expect(document.querySelector(".deck-preview__meta")).toHaveTextContent("proxies autorisés");

    // Complet : la mention n'apparaît plus nulle part dans la liste.
    await serverRendersComplete(app);
    await waitFor(() => expect(screen.queryByTestId("deck-proxy-allowed-badge")).not.toBeInTheDocument());
    expect(document.querySelector(".deck-preview__meta")).toHaveTextContent("complet");
    expect(document.querySelector(".deck-preview__meta")).not.toHaveTextContent("proxies autorisés");
  });

  it("ouvre le deckbuilder depuis le panneau de droite, au clic puis au raccourci Entrée", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    const { key } = await runtime.actions.createDeck({ name: "Gangrel" });
    await screen.findByTestId("decks-detail-title");

    fireEvent.click(screen.getByTestId("decks-detail-open"));
    expect((await screen.findByTestId("deck-page")).getAttribute("data-deck-key")).toBe(key);

    act(() => {
      window.location.hash = "#/decks";
    });
    await screen.findByTestId("decks-detail-title");
    await flushEffects();
    fireEvent.keyDown(document, { key: "Enter" });
    expect((await screen.findByTestId("deck-page")).getAttribute("data-deck-key")).toBe(key);
  });

  it("le raccourci N ouvre « Nouveau deck », qui désactive Entrée tant qu'elle reste ouverte", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.actions.createDeck({ name: "Lasombra" });
    await screen.findByTestId("decks-detail-title");

    fireEvent.keyDown(document, { key: "n" });
    await screen.findByTestId("deck-form-sheet");
    await flushEffects();

    // Entrée ne doit jamais agir derrière une feuille ouverte (elle démonterait
    // la feuille en changeant de route, cf. le commentaire de `DecksPage.tsx`).
    fireEvent.keyDown(document, { key: "Enter" });
    expect(screen.getByTestId("deck-form-sheet")).toBeInTheDocument();
    expect(window.location.hash).toBe("#/decks");
  });

  it("hors ligne : badge « Légalité hors ligne », tableaux et comptes de la liste lus localement", async () => {
    const app = await renderApp({ online: true, catalog: true, hash: "#/decks" });
    const { key } = await app.runtime.actions.createDeck({ name: "Tremere", proxyAllowed: true });
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });
    // Hors ligne avant d'écrire : les deux lignes restent en file (la lecture du
    // miroir par `saveDeckCard` laisserait sinon partir la première tout de suite).
    act(() => setOnline(false));
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 1, // Élan vital, bibliothèque
      languageCode: "EN",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 2,
    });
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 3, // Theo Bell, crypte
      languageCode: "EN",
      cardSetId: 9,
      quantity: 1,
      proxyQuantity: 1,
    });

    await waitFor(async () => expect(await app.runtime.outbox.list()).toHaveLength(4)); // deux lignes en proxy, chacune précédée de l'autorisation (P12)

    await waitFor(() => expect(screen.getByTestId("deck-legality-tag")).toHaveTextContent("Légalité hors ligne"));
    // Composition et miroir du catalogue se lisent par des lectures IndexedDB
    // asynchrones, distinctes du verdict : attendre qu'elles reflètent les deux lignes.
    await waitFor(() => expect(screen.getByTestId("deck-tables-crypt-total")).toHaveTextContent("1"));
    expect(screen.getByTestId("deck-tables-library-total")).toHaveTextContent("2");
    await waitFor(() => expect(screen.getByTestId("deck-item-counts")).toHaveTextContent("1 / 2"));

    expect(within(screen.getByTestId("deck-tables-crypt")).getByText(/Theo Bell/)).toBeInTheDocument();
    expect(within(screen.getByTestId("deck-tables-library")).getByText(/Élan vital/)).toBeInTheDocument();
  });

  it("fusionne dans l'aperçu les lignes d'une même carte tenues séparément (langue et extension différentes)", async () => {
    const app = await renderApp({ online: true, catalog: true, hash: "#/decks" });
    const { key } = await app.runtime.actions.createDeck({ name: "Ventrue", proxyAllowed: true });
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });
    // Hors ligne avant d'écrire : les deux lignes restent en file (la lecture du
    // miroir par `saveDeckCard` laisserait sinon partir la première tout de suite).
    act(() => setOnline(false));
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 1, // Élan vital, bibliothèque
      languageCode: "EN",
      cardSetId: 9,
      quantity: 1,
      proxyQuantity: 1,
    });
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 1, // même carte, langue différente : une deuxième ligne dans le miroir
      languageCode: "FR",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 2,
    });

    await waitFor(async () => expect(await app.runtime.outbox.list()).toHaveLength(4)); // idem

    // Le tableau peut être remonté pendant la lecture asynchrone (composition,
    // stock, catalogue) : on relit section et ligne dans chaque attente, sans garder
    // de nœud d'un rendu précédent. Une seule ligne, pas une par triplet carte ×
    // langue × extension.
    await waitFor(
      () => {
        const library = screen.getByTestId("deck-tables-library");
        expect(within(library).getAllByTestId("deck-card")).toHaveLength(1);
        const row = within(library).getByTestId("deck-card");
        expect(row).toHaveAttribute("data-quantity", "3");
        expect(row).toHaveAttribute("data-lines", "2");
        expect(row).toHaveTextContent("3×");
        expect(within(library).getAllByText(/Élan vital/)).toHaveLength(1);
      },
      { timeout: 10_000 },
    );
  });

  it("badge de légalité : « Illégal » sans motif, une fois le deck synchronisé", async () => {
    const app = await renderApp({ online: true, catalog: true, hash: "#/decks" });
    app.ui.legality = { status: 200, body: LEGALITY };
    await app.runtime.actions.createDeck({ name: "Nosferatu" });
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });

    await waitFor(() => expect(screen.getByTestId("deck-legality-tag")).toHaveTextContent(/^Illégal$/));
    expect(screen.getByTestId("deck-legality-tag").closest("[data-legal]")).toHaveAttribute("data-legal", "false");
  });

  it("aucune régression mobile : liste plein écran, sans panneau de droite ni bouton d'en-tête (Lot 5)", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.actions.createDeck({ name: "Malkavien" });
    await screen.findByTestId("deck-item");

    expect(screen.queryByTestId("decks-detail")).not.toBeInTheDocument();
    expect(screen.queryByTestId("decks-new-desktop")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-select")).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-link")).toBeInTheDocument();
  });
});

describe("decks : nouveau deck, pied bureau/mobile (Lot 5bis, étape 7)", () => {
  it(
    "bureau (jsdom ≥ 1024px par défaut) : pied à deux actions, Annuler ferme la feuille " +
      "sans créer de deck",
    async () => {
      const { runtime } = await renderApp({ online: false, hash: "#/decks" });
      fireEvent.click(await screen.findByTestId("deck-add"));
      const form = await screen.findByTestId("deck-form");

      // Pas de pilule mobile ni de légende flottante sur ce pied.
      expect(within(form).getByTestId("deck-form-submit")).toHaveTextContent("Créer et ouvrir");
      expect(
        within(form).queryByText("Créé sur cet appareil, envoyé au prochain réseau"),
      ).not.toBeInTheDocument();

      fireEvent.click(within(form).getByRole("button", { name: "Annuler" }));
      expect(screen.queryByTestId("deck-form-sheet")).not.toBeInTheDocument();
      expect(await runtime.outbox.list()).toHaveLength(0);
    },
  );

  it("⌘↵ crée le deck et ouvre le deckbuilder, comme un clic sur « Créer et ouvrir »", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    fireEvent.click(await screen.findByTestId("deck-add"));
    const form = await screen.findByTestId("deck-form");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Ventrue" } });

    fireEvent.keyDown(document, { key: "Enter", ctrlKey: true });

    await screen.findByTestId("deck-page");
    expect(screen.getByTestId("deck-title")).toHaveTextContent("Ventrue");
    const queued = await runtime.outbox.list();
    expect(queued).toHaveLength(1);
    expect(queued[0].operation).toMatchObject({ type: "deck.create", data: { name: "Ventrue" } });
  });

  it(
    "aucune régression mobile : un seul bouton « Créer le deck », pas d'Annuler ni de kbd visible",
    async () => {
      setViewportWidth(390);
      const { runtime } = await renderApp({ online: false, hash: "#/decks" });
      fireEvent.click(await screen.findByTestId("deck-add"));
      const form = await screen.findByTestId("deck-form");

      expect(within(form).queryByRole("button", { name: "Annuler" })).not.toBeInTheDocument();
      const submit = within(form).getByTestId("deck-form-submit");
      expect(submit).toHaveTextContent("Créer le deck");
      expect(
        screen.getByText("Créé sur cet appareil, envoyé au prochain réseau"),
      ).toBeInTheDocument();

      fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Brujah" } });
      fireEvent.click(submit);
      await screen.findByTestId("deck-page");
      expect(await runtime.outbox.list()).toHaveLength(1);
    },
  );
});

describe("decks : composition", () => {
  // Le picker d'ajout (`AddDeckCardForm` en feuille, pilule flottante « Ajouter
  // des cartes ») est une présentation mobile depuis le Lot 5bis étape 11 : en
  // bureau (largeur par défaut de jsdom), l'ajout se fait dans la colonne du
  // Deckbuilder, sans pilule ni feuille — hors périmètre de ces tests, qui
  // portent sur la logique de saisie elle-même, pas sur la disposition.
  beforeEach(() => setViewportWidth(390));

  it("ajoute une carte de la collection au deck, hors ligne, par la file", async () => {
    const { runtime, server, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
    server.state.requests.length = 0;

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "ELAN" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    expect(within(form).getByTestId("deck-card-form-chosen")).toHaveTextContent("Élan vital");
    fireEvent.change(within(form).getByLabelText("Copies dans le deck"), { target: { value: "2" } });
    // Une seule des deux copies est déclarée possédée : l'autre reste un proxy.
    fireEvent.click(within(form).getByRole("button", { name: "Ajouter : Dont déjà possédées" }));
    expect(within(form).getByTestId("deck-card-form-availability")).toHaveTextContent("1 proxy");
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    const line = await screen.findByTestId("deck-card");
    expect(line).toHaveAttribute("data-quantity", "2");
    expect(line).toHaveAttribute("data-proxy-quantity", "1");
    expect(within(line).getByTestId("pending-badge")).toBeInTheDocument();

    const queued = await runtime.outbox.list();
    const last = queued[queued.length - 1].operation;
    expect(last).toMatchObject({
      type: "deck_card.upsert",
      deck: { client_ref: key.slice(4) },
      data: { card_id: 1, language_code: "FR", card_set_id: 9, quantity: 2, proxy_quantity: 1 },
    });
    expect(server.state.requests).toEqual([]);
  });

  it("distingue deux impressions de la même carte et langue, et laisse choisir l'entrée précise", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.db.cardSets.put({
      id: 21,
      abbrev: "NEW",
      fullName: "Extension récente",
      releaseDate: "2022-01-01",
      company: null,
      isPlaceholder: false,
    });
    const card = await runtime.db.cards.get(1);
    await runtime.db.cards.put({ ...card!, cardSetIds: [9, 21], latestCardSetId: 21 });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 21, quantityOwned: 5 });

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "ELAN" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));

    // Déclarer au moins une copie possédée révèle le choix de l'impression (D2a).
    fireEvent.click(within(form).getByRole("button", { name: "Ajouter : Dont déjà possédées" }));
    const select = await within(form).findByTestId("deck-card-form-card-set");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "TEST — Extension de test",
      "NEW — Extension récente",
    ]);
    // Présélectionnée sur la dernière version (D2a).
    expect(select).toHaveValue("21");

    fireEvent.change(select, { target: { value: "9" } }); // choisit l'autre impression, à 3 exemplaires
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    const line = await screen.findByTestId("deck-card");
    // Langue et extension se lisent dans le détail de la carte (P2).
    fireEvent.click(within(line).getByTestId("deck-card-open"));
    const detailLine = await screen.findByTestId("deck-card-line");
    await waitFor(() => expect(within(detailLine).getByTestId("deck-card-set")).toHaveTextContent("TEST"));
    const last = (await runtime.outbox.list()).at(-1)!.operation;
    expect(last).toMatchObject({
      type: "deck_card.upsert",
      deck: { client_ref: key.slice(4) },
      data: { card_id: 1, language_code: "FR", card_set_id: 9 },
    });
  });

  it("ajoute une carte absente de la collection, entièrement en proxy (deck qui autorise les proxies)", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));

    // Rien en collection : D2a prend la dernière version sans demander l'extension,
    // et la copie entre entièrement en proxy (aucune acquisition).
    expect(within(form).queryByTestId("deck-card-form-card-set")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-availability")).toHaveTextContent(
        "Disponible en collection : 0",
      ),
    );
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    const line = await screen.findByTestId("deck-card");
    expect(line).toHaveAttribute("data-quantity", "1");
    expect(line).toHaveAttribute("data-proxy-quantity", "1");
    const last = (await runtime.outbox.list()).at(-1)!.operation;
    expect(last).toMatchObject({
      type: "deck_card.upsert",
      deck: { client_ref: key.slice(4) },
      data: { card_id: 1, language_code: "FR", card_set_id: 9, quantity: 1, proxy_quantity: 1 },
    });
  });

  it("acquiert les exemplaires manquants quand on possède plus que le stock ne l'autorise", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    fireEvent.change(within(form).getByLabelText("Copies dans le deck"), { target: { value: "3" } });
    // La disponibilité se lit en IndexedDB (asynchrone) : attendre qu'elle soit à
    // jour avant d'enchaîner les clics, pour ne pas incrémenter « possédées » sur
    // une valeur encore obsolète (0) le temps que la lecture locale se résolve.
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-availability")).toHaveTextContent(
        "Disponible en collection : 1 exemplaire",
      ),
    );

    fireEvent.click(within(form).getByRole("button", { name: "Ajouter : Dont déjà possédées" }));
    fireEvent.click(within(form).getByRole("button", { name: "Ajouter : Dont déjà possédées" }));
    fireEvent.click(within(form).getByRole("button", { name: "Ajouter : Dont déjà possédées" }));
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-acquire")).toHaveTextContent("2 exemplaires"),
    );

    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    const line = await screen.findByTestId("deck-card");
    expect(line).toHaveAttribute("data-quantity", "3");
    expect(line).toHaveAttribute("data-proxy-quantity", "0");
    // P11 du lot Import VDB : l'exemplaire pris au stock entre en proxy avec les
    // 2 acquis, puis la prise ; elle ne porte pas d'acquisition.
    const [first, take] = (await runtime.outbox.list()).slice(-2).map((entry) => entry.operation);
    expect(first).toMatchObject({
      type: "deck_card.upsert",
      deck: { client_ref: key.slice(4) },
      data: { card_id: 1, language_code: "FR", card_set_id: 9, quantity: 3, proxy_quantity: 1, acquired_quantity: 2 },
    });
    expect(take).toMatchObject({
      type: "deck_card.upsert",
      data: { card_id: 1, language_code: "FR", card_set_id: 9, quantity: 3, proxy_quantity: 0 },
    });
    expect((take as { data?: unknown }).data).not.toHaveProperty("acquired_quantity");
  });

  it("verrouille les exemplaires possédés à la quantité quand le deck n'autorise pas les proxies", async () => {
    await withDeck({}, "Malkavien", false);
    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));

    expect(within(form).getByTestId("deck-card-form-no-proxy")).toBeInTheDocument();
    expect(within(form).queryByLabelText("Dont déjà possédées")).not.toBeInTheDocument();
  });

  it("modifie la quantité d'une ligne sans perdre ses proxies, et le − à 1 retire la ligne (P4)", async () => {
    const { runtime } = await withDeck();
    const key = screen.getByTestId("deck-page").getAttribute("data-deck-key") as DeckKey;
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 4 });
    await runtime.actions.saveDeckCard(key, {
      cardId: 1,
      languageCode: "FR",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 1,
    });
    await screen.findByTestId("deck-card");
    const plus = () => plusOf(/Ajouter un exemplaire de Élan vital/);
    // Le stock disponible se relit après l'apparition de la ligne (lecture asynchrone).
    await waitFor(() => expect(plus()).toHaveAttribute("data-plus", "real"));

    fireEvent.click(plus());
    await waitFor(() => expect(screen.getByTestId("deck-card-quantity")).toHaveTextContent("3"));
    const ops = await runtime.outbox.list();
    expect(ops[ops.length - 1].operation).toMatchObject({
      type: "deck_card.upsert",
      data: { quantity: 3, proxy_quantity: 1 },
    });

    // Le − retire d'abord les exemplaires réels, puis la ligne quand il n'en reste qu'un.
    fireEvent.click(within(screen.getByTestId("deck-card")).getByRole("button", { name: /Retirer un exemplaire de Élan vital/ }));
    await waitFor(() => expect(screen.getByTestId("deck-card-quantity")).toHaveTextContent("2"));
    fireEvent.click(within(screen.getByTestId("deck-card")).getByRole("button", { name: /Retirer un exemplaire de Élan vital/ }));
    await waitFor(() => expect(screen.getByTestId("deck-card-quantity")).toHaveTextContent("1"));
    fireEvent.click(within(screen.getByTestId("deck-card")).getByRole("button", { name: "Retirer Élan vital (FR) du deck" }));
    await waitFor(() => expect(screen.getByTestId("deck-cards-empty")).toBeInTheDocument());
    const after = await runtime.outbox.list();
    expect(after[after.length - 1].operation.type).toBe("deck_card.delete");
  });

  it("bureau : « +1 à l'instant » marque la ligne qui vient de gagner un exemplaire, puis s'efface", async () => {
    setViewportWidth(1440);
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 4 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 0 });
    await screen.findByTestId("deck-card");
    await waitFor(() => expect(plusOf(/Ajouter un exemplaire de Élan vital/)).toHaveAttribute("data-plus", "real"));
    fireEvent.click(plusOf(/Ajouter un exemplaire de Élan vital/));
    expect(await screen.findByText(/à l'instant/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/à l'instant/)).not.toBeInTheDocument(), { timeout: 5000 });
  });

  it("une écriture refusée se dit sous la ligne, et la suivante efface le message", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 4 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 0 });
    await screen.findByTestId("deck-card");
    await waitFor(() => expect(plusOf(/Ajouter un exemplaire de Élan vital/)).toHaveAttribute("data-plus", "real"));
    vi.spyOn(runtime.actions, "saveDeckCard").mockRejectedValueOnce(new Error("Écriture impossible"));
    fireEvent.click(plusOf(/Ajouter un exemplaire de Élan vital/));
    expect(await screen.findByRole("alert")).toHaveTextContent("Écriture impossible");
    fireEvent.click(plusOf(/Ajouter un exemplaire de Élan vital/));
    await waitFor(() => expect(screen.queryByText("Écriture impossible")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId("deck-card-quantity")).toHaveTextContent("2"));
  });

  it("le + prend au stock identique, sinon fait choisir une autre impression dans le détail (P3)", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", false);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await screen.findByTestId("deck-card");
    const plus = () => plusOf(/Ajouter un exemplaire de Élan vital/);

    // Le seul exemplaire FR est déjà pris : il en reste en EN, l'utilisateur choisit.
    await waitFor(() => expect(plus()).toHaveAttribute("data-plus", "choose"));
    const before = (await runtime.outbox.list()).length;
    fireEvent.click(plus());
    const option = await screen.findByTestId("deck-card-stock-option");
    expect(option).toHaveAttribute("data-language", "EN");
    expect((await runtime.outbox.list()).length).toBe(before); // rien d'envoyé sans choix

    fireEvent.click(option);
    await waitFor(async () =>
      expect((await runtime.outbox.list()).at(-1)!.operation).toMatchObject({
        type: "deck_card.upsert",
        data: { card_id: 1, language_code: "EN", card_set_id: 9, quantity: 1, proxy_quantity: 0 },
      }),
    );
    // Deux impressions : la ligne fusionnée n'a plus de stepper, mais l'icône de P2.
    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-lines", "2"));
    expect(within(screen.getByTestId("deck-card")).getByTestId("deck-card-merged")).toHaveAccessibleName(
      /2 impressions : modifiez les quantités dans le détail/,
    );
    expect(screen.getAllByTestId("deck-card-line")).toHaveLength(2);

    // L'icône des impressions ouvre et referme le détail, comme le nom.
    const merged = within(screen.getByTestId("deck-card")).getByTestId("deck-card-merged");
    expect(merged).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(merged);
    expect(screen.queryByTestId("deck-card-detail")).not.toBeInTheDocument();
    expect(merged).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(merged);
    expect(screen.getAllByTestId("deck-card-line")).toHaveLength(2);
  });

  it("le + ajoute un proxy sans stock si le deck l'autorise, et se désactive sinon (P3)", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    await screen.findByTestId("deck-card");
    const plus = () => plusOf(/Ajouter un exemplaire de Élan vital/);
    await waitFor(() => expect(plus()).toHaveAttribute("data-plus", "proxy"));
    fireEvent.click(plus());
    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-proxy-quantity", "2"));
    expect((await runtime.outbox.list()).at(-1)!.operation).toMatchObject({
      type: "deck_card.upsert",
      data: { quantity: 2, proxy_quantity: 2 },
    });
  });

  it("le + est désactivé sans stock dans un deck qui refuse les proxies (P3)", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", false);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 1 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await screen.findByTestId("deck-card");
    const plus = () => plusOf(/Ajouter un exemplaire de Élan vital/);
    await waitFor(() => expect(plus()).toHaveAttribute("data-plus", "disabled"));
    expect(plus()).toBeDisabled();
    expect(plus()).toHaveAttribute("title", expect.stringMatching(/n'autorise pas les proxies/));
  });

  it("clampe le nombre de copies à 1 au minimum (saisie directe, pas seulement le bouton −)", async () => {
    await withDeck({}, "Malkavien", true);
    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));

    const copies = within(form).getByLabelText("Copies dans le deck");
    fireEvent.change(copies, { target: { value: "0" } });
    expect(copies).toHaveValue(1);
    fireEvent.change(copies, { target: { value: "-5" } });
    expect(copies).toHaveValue(1);
  });

  it("borne les exemplaires déjà possédés entre 0 et le nombre de copies, y compris en rabaissant les copies", async () => {
    await withDeck({}, "Malkavien", true);
    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    fireEvent.change(within(form).getByLabelText("Copies dans le deck"), { target: { value: "3" } });

    const owned = within(form).getByLabelText("Dont déjà possédées");
    fireEvent.change(owned, { target: { value: "-2" } });
    expect(owned).toHaveValue(0);
    fireEvent.change(owned, { target: { value: "10" } });
    expect(owned).toHaveValue(3); // plafonné au nombre de copies

    // Rabaisser les copies re-plafonne ce qui était déjà saisi comme possédé.
    fireEvent.change(within(form).getByLabelText("Copies dans le deck"), { target: { value: "1" } });
    expect(owned).toHaveValue(1);
  });

  it("borne le nombre de proxies à convertir entre 0 et le total de proxies de la ligne", async () => {
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 5 });
    await runtime.actions.saveDeckCard(key, {
      cardId: 1,
      languageCode: "FR",
      cardSetId: 9,
      quantity: 4,
      proxyQuantity: 3,
    });
    await screen.findByTestId("deck-card");
    // La ligne naît « Hors catalogue local » puis change de groupe quand le catalogue arrive :
    // ce changement remonte le panneau et remet son compteur à 1. Sous couverture, il tombait
    // parfois après les clics (2026-12-08) ; on attend donc le groupe définitif avant d'agir.
    await waitFor(() =>
      expect(screen.getByTestId("deck-card").closest('[data-testid="deck-tables-library-group"]')).not.toHaveAttribute(
        "data-group",
        "Hors catalogue local",
      ),
    );
    fireEvent.click(within(screen.getByTestId("deck-card")).getByTestId("deck-card-open"));
    fireEvent.click(await screen.findByTestId("deck-card-proxies-toggle"));
    await screen.findByTestId("deck-card-convert");
    // Le panneau et ses boutons sont relus à chaque usage et assertions attendues : sous charge, le rendu suit les clics avec retard.
    const convert = () => within(screen.getByTestId("deck-card-convert"));
    const minus = () => convert().getByRole("button", { name: /Retirer un proxy à acquérir/ });
    const plus = () => convert().getByRole("button", { name: /Ajouter un proxy à acquérir/ });
    const count = () => convert().getByTestId("deck-card-convert-count");

    // Départ à 0 (D15), bouton − déjà désactivé (borne basse).
    await waitFor(() => expect(count()).toHaveTextContent("0"));
    await waitFor(() => expect(minus()).toBeDisabled());

    for (const expected of ["1", "2", "3"]) {
      fireEvent.click(plus());
      await waitFor(() => expect(count()).toHaveTextContent(expected));
    }
    await waitFor(() => expect(plus()).toBeDisabled()); // borne haute : le total de proxies de la ligne
    fireEvent.click(plus()); // un clic de trop : reste à 3
    await waitFor(() => expect(count()).toHaveTextContent("3"));

    fireEvent.click(convert().getByTestId("deck-card-convert-submit"));
    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-proxy-quantity", "0"));
    // P12 : la conversion du dernier proxy n'envoie aucun retrait de l'autorisation, le serveur s'en charge.
    const last = (await upserts(runtime)).at(-1)!.operation;
    expect(last).toMatchObject({
      type: "deck_card.upsert",
      data: { quantity: 4, proxy_quantity: 0, acquired_quantity: 3 },
    });
  });
});

describe("decks : cycle de vie", () => {
  it("archive (composition verrouillée), désarchive, puis supprime un deck archivé après confirmation", async () => {
    const { runtime, key } = await withDeck();
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 2 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 1 });
    await screen.findByTestId("deck-card");
    expect(screen.queryByTestId("deck-delete")).not.toBeInTheDocument(); // pas de suppression d'un deck vivant

    fireEvent.click(screen.getByTestId("deck-archive"));
    expect(await screen.findByTestId("deck-archived-note")).toBeInTheDocument();
    // Deck archivé : plus de stepper, la quantité se lit seulement.
    expect(screen.queryByRole("button", { name: /Ajouter un exemplaire de Élan vital/ })).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-card")).toHaveTextContent("1×");
    expect(screen.getByTestId("deck-edit")).toBeDisabled();
    expect(screen.queryByTestId("deck-card-form")).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-unarchive")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("deck-unarchive"));
    await waitFor(() => expect(screen.queryByTestId("deck-archived-note")).not.toBeInTheDocument());
    fireEvent.click(screen.getByTestId("deck-archive"));
    await screen.findByTestId("deck-archived-note");

    fireEvent.click(screen.getByTestId("deck-delete"));
    expect(
      (await runtime.outbox.list()).some((entry) => entry.operation.type === "deck.delete"),
    ).toBe(false);
    fireEvent.click(screen.getByTestId("deck-delete-confirm"));

    await waitFor(() => expect(window.location.hash).toBe("#/decks"));
    const types = (await runtime.outbox.list()).map((entry) => entry.operation.type);
    expect(types[types.length - 1]).toBe("deck.delete");
  });

  it("renomme par la file, en n'envoyant que les champs modifiés", async () => {
    const { runtime } = await withDeck();
    fireEvent.click(screen.getByTestId("deck-edit"));
    const form = await screen.findByTestId("deck-edit-form");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Malkavien 2023" } });
    fireEvent.click(within(form).getByTestId("deck-edit-submit"));
    await waitFor(() => expect(screen.getByTestId("deck-title")).toHaveTextContent("Malkavien 2023"));

    const ops = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(ops[1]).toMatchObject({ type: "deck.update", data: { name: "Malkavien 2023" } });
    expect(ops[1]).not.toHaveProperty("data.archetype");
  });
});

describe("decks : cycle de vie, modifier et supprimer", () => {
  it("modifier : un nom vide est refusé, un formulaire inchangé se referme sans rien écrire", async () => {
    const { runtime } = await withDeck();
    const before = (await runtime.outbox.list()).length;
    fireEvent.click(screen.getByTestId("deck-edit"));
    const form = await screen.findByTestId("deck-edit-form");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "   " } });
    fireEvent.click(within(form).getByTestId("deck-edit-submit"));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Le nom du deck est obligatoire.");
    fireEvent.change(within(form).getByLabelText("Nom du deck"), { target: { value: "Malkavien" } });
    fireEvent.click(within(form).getByTestId("deck-edit-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-edit-form")).not.toBeInTheDocument());
    expect((await runtime.outbox.list()).length).toBe(before);
  });

  it("modifier : l'archétype et les notes partent, et les notes vidées s'effacent", async () => {
    const { runtime } = await withDeck();
    fireEvent.click(screen.getByTestId("deck-edit"));
    let form = await screen.findByTestId("deck-edit-form");
    fireEvent.click(within(form).getByTestId("deck-edit-archetype-bleed"));
    fireEvent.change(within(form).getByLabelText("Notes"), { target: { value: "Plan B" } });
    fireEvent.click(within(form).getByTestId("deck-edit-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-edit-form")).not.toBeInTheDocument());
    let ops = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(ops.at(-1)).toMatchObject({ type: "deck.update", data: { archetype: "bleed", notes: "Plan B" } });
    expect(await screen.findByText("Plan B")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("deck-edit"));
    form = await screen.findByTestId("deck-edit-form");
    fireEvent.change(within(form).getByLabelText("Notes"), { target: { value: "  " } });
    fireEvent.click(within(form).getByTestId("deck-edit-submit"));
    await waitFor(() => expect(screen.queryByTestId("deck-edit-form")).not.toBeInTheDocument());
    ops = (await runtime.outbox.list()).map((entry) => entry.operation);
    expect(ops.at(-1)).toMatchObject({ type: "deck.update", data: { notes: null } });
  });

  it("le retour à la liste : « ← Decks » au bureau, la ligne « Decks » au mobile", async () => {
    await withDeck();
    fireEvent.click(screen.getByRole("button", { name: /← Decks/ }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/decks(\?|$)/));
    cleanup();
    setViewportWidth(390);
    await withDeck();
    fireEvent.click(screen.getByRole("button", { name: /Decks/ }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/decks(\?|$)/));
  });

  it("« Exporter » ouvre la feuille d'export du deck vivant", async () => {
    await withDeck();
    fireEvent.click(screen.getByTestId("deck-export"));
    expect(await screen.findByTestId("deck-export-sheet")).toBeInTheDocument();
  });

  it("« Garder » renonce à la suppression d'un deck archivé", async () => {
    const { runtime } = await withDeck();
    fireEvent.click(screen.getByTestId("deck-archive"));
    await screen.findByTestId("deck-archived-note");
    fireEvent.click(screen.getByTestId("deck-delete"));
    fireEvent.click(await screen.findByRole("button", { name: "Garder" }));
    expect(screen.queryByTestId("deck-delete-confirm")).not.toBeInTheDocument();
    expect((await runtime.outbox.list()).some((entry) => entry.operation.type === "deck.delete")).toBe(false);
  });
});

describe("decks : légalité", () => {
  // Depuis la v1.2.2 (A3), la pastille `DeckLegalityBadge` est la même aux deux
  // largeurs : au téléphone, un appui sur elle déplie le détail sous l'en-tête.
  // Aucun recalcul manuel : le verdict suit le deck (`deckLegalityVersion`).
  beforeEach(() => setViewportWidth(390));

  it("affiche le verdict du serveur en ligne : effectifs, groupes et motifs en clair", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: LEGALITY };
    await withSyncedDeck(app);

    const toggle = await screen.findByTestId("deck-legality-toggle");
    await waitFor(() => expect(screen.getByTestId("deck-legality-tag")).toHaveTextContent("Illégal"));
    expect(screen.getByTestId("deck-legality-tag")).not.toHaveTextContent("crypte");
    // Un appui ouvre le détail sous l'en-tête, un second le referme.
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("deck-legality-tooltip")).toHaveClass("legality-badge__tooltip--open");
    const details = screen.getByTestId("legality-details");
    expect(screen.getByTestId("deck-legality-tooltip")).toHaveTextContent("Deck illégal · crypte 11, bibliothèque");
    expect(screen.getByTestId("deck-legality-tooltip")).toHaveTextContent("G2");
    expect(within(details).getByTestId("legality-issues")).toHaveTextContent("minimum 12");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("legality-panel")).not.toBeInTheDocument();
    // Un deck illégal est en préparation : le statut calculé l'explique.
    expect(screen.getByTestId("deck-status-explain")).toHaveTextContent("n'est pas légal");
  });

  it("dit clairement que le verdict est indisponible hors ligne", async () => {
    const app = await renderApp({ online: true, catalog: true });
    await withSyncedDeck(app);
    act(() => {
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
      window.dispatchEvent(new Event("offline"));
    });

    expect(await screen.findByTestId("legality-unavailable")).toHaveTextContent(
      "indisponible hors ligne",
    );
    expect(screen.getByTestId("deck-legality-tag")).toHaveTextContent("Légalité hors ligne");
  });

  it("dit que le verdict n'existe pas encore pour un deck créé hors ligne", async () => {
    await withDeck();
    expect(screen.getByTestId("legality-unavailable")).toHaveTextContent(
      "une fois le deck synchronisé",
    );
  });

  it("explique le statut calculé : en préparation parce que le deck n'est pas légal", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: LEGALITY };
    await withSyncedDeck(app);

    expect(await screen.findByTestId("deck-status-explain")).toHaveTextContent(
      "En préparation : le deck n'est pas légal.",
    );
  });

  it("explique le statut calculé : complet quand le serveur le rend complet", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: { ...LEGALITY, is_legal: true, issues: [] } };
    await withSyncedDeck(app);
    await serverRendersComplete(app);

    expect(await screen.findByTestId("deck-status-explain")).toHaveTextContent(
      "Complet : le deck est légal et sans proxy.",
    );
  });

  it("P12 : la checklist n'est proposée que si le deck joue un proxy (en préparation avec un proxy : oui)", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: { ...LEGALITY, is_legal: true, issues: [] } };
    const key = await withSyncedDeck(app);
    expect(screen.queryByTestId("deck-checklist-link")).not.toBeInTheDocument();
    await act(async () => {
      await app.runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    });
    expect(await screen.findByTestId("deck-checklist-link")).toBeInTheDocument();
  });

  it("Lot 18, D17 : un deck archivé qui joue un proxy n'a pas de bouton checklist", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: { ...LEGALITY, is_legal: true, issues: [] } };
    const key = await withSyncedDeck(app);
    await act(async () => {
      await app.runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 1, proxyQuantity: 1 });
    });
    expect(await screen.findByTestId("deck-checklist-link")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("deck-archive"));
    await screen.findByTestId("deck-archived-note");
    expect(screen.queryByTestId("deck-checklist-link")).not.toBeInTheDocument();
  });

  it("P12 : un deck illégal sans proxy n'a pas de bouton checklist", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: LEGALITY };
    await withSyncedDeck(app);
    await screen.findByTestId("deck-status-explain");
    expect(screen.queryByTestId("deck-checklist-link")).not.toBeInTheDocument();
  });

  it("P12 : mention des proxies présente en préparation, absente sur un deck complet (sans checklist ; la case reste)", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: { ...LEGALITY, is_legal: true, issues: [] } };
    const { key } = await app.runtime.actions.createDeck({ name: "Malkavien", proxyAllowed: true });
    await act(async () => {
      await app.runtime.engine.flush();
      await app.runtime.refresh();
    });
    openDeck(key);
    await screen.findByTestId("deck-page");

    expect(await screen.findByTestId("deck-proxy-allowed")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("deck-edit"));
    const editForm = await screen.findByTestId("deck-edit-form");
    expect(within(editForm).getByTestId("deck-edit-proxy-allowed")).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId("deck-edit-sheet")).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByTestId("deck-edit-form")).not.toBeInTheDocument());

    await serverRendersComplete(app);
    await waitFor(() => expect(screen.getByTestId("deck-status")).toHaveAttribute("data-status", "active"));
    expect(screen.queryByTestId("deck-checklist-link")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-proxy-allowed")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("deck-edit"));
    const completeForm = await screen.findByTestId("deck-edit-form");
    // Décision de l'utilisateur : la case reste, pour pouvoir réautoriser les proxies.
    expect(within(completeForm).getByTestId("deck-edit-proxy-allowed")).toBeInTheDocument();
  });

  it("explique le statut calculé : le nombre de proxies que le deck joue", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: { ...LEGALITY, is_legal: true, issues: [] } };
    const key = await withSyncedDeck(app);
    await act(async () => {
      await app.runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "EN", cardSetId: 1, quantity: 2, proxyQuantity: 2 });
    });

    await waitFor(() =>
      expect(screen.getByTestId("deck-status-explain")).toHaveTextContent("En préparation : le deck joue 2 proxies."),
    );
  });

  it("affiche l'échec du calcul (serveur en erreur ou injoignable) au lieu de se taire", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 409, body: { detail: "Deck supprimé : composition figée." } };
    await withSyncedDeck(app);
    const error = await screen.findByTestId("legality-error");
    expect(error).toHaveTextContent("Deck supprimé");
    // Pas de bouton de recalcul : on invite à modifier le deck.
    expect(error).toHaveTextContent("Modifiez le deck pour relancer le calcul.");
    expect(screen.queryByRole("button", { name: /recalcul/i })).not.toBeInTheDocument();
  });

  it("relit le verdict quand la composition du deck change, sans aucun clic", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 200, body: LEGALITY };
    const key = await withSyncedDeck(app);
    await screen.findByTestId("deck-legality-tag");
    const requests = () => app.ui.requests.filter((request) => request.path.endsWith("/legalite")).length;
    const before = requests();
    await act(async () => {
      await app.runtime.actions.saveDeckCard(key, {
        cardId: 1,
        languageCode: "EN",
        cardSetId: 1,
        quantity: 1,
        proxyQuantity: 1,
      });
    });
    await waitFor(() => expect(requests()).toBeGreaterThan(before));
  });
});

describe("decks : légalité détaillée au bureau (Lot 5c, étape 1 ; pastille au lot Affichage des decks)", () => {
  // jsdom vaut 1024 par défaut : bureau. Le détail vit dans l'infobulle de la
  // pastille `DeckLegalityBadge`, à côté de la méta, sur la lecture unique du
  // verdict ; il est dans le DOM même masqué, relié par `aria-describedby`.
  const requestsForLegality = (app: App) =>
    app.ui.requests.filter((request) => request.path.endsWith("/legalite"));

  it("affiche motifs, cartes bannies et pas encore légales dans l'en-tête, avec une seule lecture", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = {
      status: 200,
      body: {
        ...LEGALITY,
        banned_cards: [{ id: 7, name: "Théo Bannie" }],
        not_yet_legal_cards: [{ id: 8, name: "Future Carte" }],
      },
    };
    await withSyncedDeck(app);

    const issues = await screen.findByTestId("legality-issues");
    expect(issues).toHaveTextContent("minimum 12");
    expect(screen.getByTestId("legality-banned-names")).toHaveTextContent("Théo Bannie");
    expect(screen.getByTestId("legality-not-yet-legal-names")).toHaveTextContent("Future Carte");
    // Deck illégal : en préparation, avec l'explication du statut calculé.
    expect(screen.getByTestId("deck-status-explain")).toHaveTextContent("En préparation : le deck n'est pas légal.");
    // La pastille ne porte plus de motif, l'infobulle le verdict chiffré et le
    // détail ; le mobile n'est pas rendu en double.
    expect(screen.getByTestId("deck-legality-tag")).toHaveTextContent(/^Illégal$/);
    const pastille = screen.getByTestId("deck-legality-toggle");
    expect(pastille).toHaveAttribute("data-legal", "false");
    const tooltip = screen.getByTestId("deck-legality-tooltip");
    expect(tooltip).toHaveAttribute("role", "tooltip");
    expect(pastille).toHaveAttribute("aria-describedby", tooltip.id);
    expect(tooltip).toHaveTextContent("Deck illégal · crypte 11, bibliothèque");
    expect(tooltip).toContainElement(issues);
    expect(screen.queryByTestId("legality-panel")).not.toBeInTheDocument();

    // Le clic n'ouvre qu'un détail épinglé : aucune lecture de plus, aucun recalcul.
    const before = requestsForLegality(app).length;
    fireEvent.click(pastille);
    expect(pastille).toHaveAttribute("aria-expanded", "true");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requestsForLegality(app)).toHaveLength(before);
  });

  it("prévient que le verdict d'une version non synchronisée porte sur celle du serveur", async () => {
    const app = await renderApp({ online: true, catalog: true });
    const key = await withSyncedDeck(app);
    app.ui.legality = { status: 200, body: LEGALITY };
    app.server.next.status = 503;
    await act(async () => {
      await app.runtime.actions.updateDeck(key, { name: "Malkavien bis" });
      await app.runtime.engine.whenIdle();
    });

    expect(await screen.findByTestId("deck-status-explain")).toBeInTheDocument();
    expect(screen.getByTestId("legality-stale")).toBeInTheDocument();
  });

  it("dit que le verdict est indisponible hors ligne, ou en erreur", async () => {
    const app = await renderApp({ online: true, catalog: true });
    app.ui.legality = { status: 409, body: { detail: "Deck supprimé : composition figée." } };
    await withSyncedDeck(app);
    expect(await screen.findByTestId("legality-error")).toHaveTextContent("Deck supprimé");

    act(() => setOnline(false));
    expect(await screen.findByTestId("legality-unavailable")).toHaveTextContent(
      "indisponible hors ligne",
    );
    expect(screen.queryByTestId("legality-error")).not.toBeInTheDocument();
  });

  it("dit que le verdict n'existe pas encore pour un deck créé hors ligne (bureau)", async () => {
    await withDeck();
    expect(screen.getByTestId("legality-unavailable")).toHaveTextContent(
      "une fois le deck synchronisé",
    );
  });
});

describe("decks : picker, symétrie mobile / bureau (Lot 5c, étape 4)", () => {
  it("mobile : le bloc de la carte choisie dit combien d'exemplaires sont déjà dans le deck", async () => {
    setViewportWidth(390);
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveDeckCard(key, {
      cardId: 1,
      languageCode: "FR",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 2,
    });
    await screen.findByTestId("deck-card");

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-in-deck")).toHaveTextContent("Dans le deck : 2"),
    );

    // Une langue sans ligne : zéro.
    fireEvent.click(within(form).getByRole("radio", { name: "EN" }));
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-in-deck")).toHaveTextContent("Dans le deck : 0"),
    );
  });

  it("ajouter 1 copie d'une carte déjà à 2 exemplaires dans le deck porte la ligne à 3, sans écraser (D1a)", async () => {
    setViewportWidth(390);
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveDeckCard(key, {
      cardId: 1,
      languageCode: "FR",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 2,
    });
    await screen.findByTestId("deck-card");

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-in-deck")).toHaveTextContent("Dans le deck : 2"),
    );
    // Une copie ajoutée, proxy par défaut : la ligne passe de 2 à 3, proxies de 2 à 3.
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-quantity", "3"));
    expect(screen.getByTestId("deck-card")).toHaveAttribute("data-proxy-quantity", "3");
    const last = (await runtime.outbox.list()).at(-1)!.operation;
    expect(last).toMatchObject({
      type: "deck_card.upsert",
      data: { card_id: 1, language_code: "FR", card_set_id: 9, quantity: 3, proxy_quantity: 3 },
    });
  });

  it("ajouter des exemplaires possédés à une ligne existante acquiert seulement le manque total (D1a)", async () => {
    setViewportWidth(390);
    const { runtime, key } = await withDeck({}, "Malkavien", true);
    await runtime.actions.saveStock({ cardId: 1, languageCode: "FR", cardSetId: 9, quantityOwned: 3 });
    await runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "FR", cardSetId: 9, quantity: 2, proxyQuantity: 0 });
    await screen.findByTestId("deck-card");

    const form = await openAddCardSheet();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-in-deck")).toHaveTextContent("Dans le deck : 2"),
    );
    fireEvent.change(within(form).getByLabelText("Copies dans le deck"), { target: { value: "2" } });
    await waitFor(() =>
      expect(within(form).getByTestId("deck-card-form-availability")).toHaveTextContent("Disponible en collection : 3"),
    );
    fireEvent.change(within(form).getByLabelText("Dont déjà possédées"), { target: { value: "2" } });
    fireEvent.click(within(form).getByTestId("deck-card-form-submit"));

    await waitFor(() => expect(screen.getByTestId("deck-card")).toHaveAttribute("data-quantity", "4"));
    // P11 : 1 acquis et 1 pris au stock, ce dernier en proxy d'abord.
    const [first, take] = (await runtime.outbox.list()).slice(-2).map((entry) => entry.operation);
    expect(first).toMatchObject({ type: "deck_card.upsert", data: { quantity: 4, proxy_quantity: 1, acquired_quantity: 1 } });
    expect(take).toMatchObject({ type: "deck_card.upsert", data: { quantity: 4, proxy_quantity: 0 } });
  });

  it("bureau : un bouton « Changer » vide la sélection, comme Échap", async () => {
    await withDeck({}, "Malkavien", true);
    const form = await screen.findByTestId("deck-card-form");
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    expect(await screen.findByTestId("deck-card-form-selected")).toHaveTextContent("Élan vital");

    fireEvent.click(screen.getByTestId("deck-card-form-clear"));
    expect(screen.queryByTestId("deck-card-form-selected")).not.toBeInTheDocument();

    // Et Échap fait toujours la même chose.
    fireEvent.click(await within(form).findByTestId("card-picker-option"));
    await screen.findByTestId("deck-card-form-selected");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("deck-card-form-selected")).not.toBeInTheDocument());
  });
});

describe("decks : clavier et refus du formulaire d'ajout (bureau)", () => {
  it("↑ et ↓ déplacent le focus parmi les résultats, + et − changent le nombre de copies", async () => {
    await withDeck({}, "Malkavien", true);
    const form = await screen.findByTestId("deck-card-form");
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    const option = await within(form).findByTestId("card-picker-option");

    // Aucun élément actif parmi les résultats : ↓ va au premier, ↑ au dernier.
    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(option).toHaveFocus();
    fireEvent.keyDown(document, { key: "ArrowUp" });
    expect(option).toHaveFocus();

    fireEvent.click(option);
    await screen.findByTestId("deck-card-form-selected");
    const copies = () => within(form).getByLabelText("Copies dans le deck");
    const before = Number((copies() as HTMLInputElement).value);
    fireEvent.keyDown(document, { key: "+" });
    expect(Number((copies() as HTMLInputElement).value)).toBe(before + 1);
    fireEvent.keyDown(document, { key: "-" });
    expect(Number((copies() as HTMLInputElement).value)).toBe(before);
  });

  it("« Ajouter » sans carte choisie le dit au lieu d'écrire", async () => {
    const { runtime } = await withDeck({}, "Malkavien", true);
    const form = await screen.findByTestId("deck-card-form");
    fireEvent.submit(form.querySelector("form") ?? form);
    expect(await within(form).findByText("Choisissez une carte dans le catalogue.")).toBeInTheDocument();
    expect((await runtime.outbox.list()).map((entry) => entry.operation.type)).not.toContain("deck_card.upsert");
  });
});

describe("decks : picker repliable et onglets (lot Affichage des decks, D5)", () => {
  const PICKER_OPEN_KEY = "gurchon-hall:deck-picker-open";
  beforeEach(() => window.localStorage.removeItem(PICKER_OPEN_KEY));
  afterEach(() => window.localStorage.removeItem(PICKER_OPEN_KEY));

  it("bureau : le picker, ouvert par défaut, se replie et le reste après un retour sur le deck (P9)", async () => {
    const { key } = await withDeck();
    expect(await screen.findByTestId("deck-card-form")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("deck-picker-collapse"));
    expect(screen.queryByTestId("deck-card-form")).not.toBeInTheDocument();
    expect(screen.getByTestId("deck-picker-expand")).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem(PICKER_OPEN_KEY)).toBe("false");

    // La page se remonte : le choix vient de l'appareil, pas de l'état du composant.
    act(() => {
      window.location.hash = hrefFor({ name: "decks" });
    });
    await screen.findByTestId("decks-page");
    openDeck(key);
    await screen.findByTestId("deck-page");
    expect(screen.getByTestId("deck-picker-expand")).toBeInTheDocument();
    expect(screen.queryByTestId("deck-card-form")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("deck-picker-expand"));
    expect(await screen.findByTestId("deck-card-form")).toBeInTheDocument();
    expect(window.localStorage.getItem(PICKER_OPEN_KEY)).toBe("true");
  });

  it("bureau : un deck archivé n'a ni picker ni bouton pour le rouvrir", async () => {
    const { runtime, key } = await withDeck();
    await act(() => runtime.actions.archiveDeck(key, true));
    await screen.findByTestId("deck-archived-note");
    expect(screen.queryByTestId("deck-card-form")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-picker-expand")).not.toBeInTheDocument();
    expect(screen.queryByTestId("deck-picker-collapse")).not.toBeInTheDocument();
  });

  it("bureau : onglets Crypte / Bibliothèque, Bibliothèque par défaut, qui filtrent la recherche (P9)", async () => {
    await withDeck();
    const form = await screen.findByTestId("deck-card-form");
    expect(within(form).getByTestId("deck-card-form-category-library")).toBeChecked();

    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "theo" } });
    expect(await within(form).findByTestId("card-picker-no-result")).toBeInTheDocument();

    fireEvent.click(within(form).getByTestId("deck-card-form-category-crypt"));
    expect(await within(form).findByTestId("card-picker-option")).toHaveTextContent("Theo Bell");
  });

  it("mobile : la feuille d'ajout a les mêmes onglets (P9)", async () => {
    setViewportWidth(390);
    await withDeck();
    const form = await openAddCardSheet();
    expect(within(form).getByTestId("deck-card-form-category-library")).toBeChecked();
    fireEvent.click(within(form).getByTestId("deck-card-form-category-crypt"));
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "elan" } });
    expect(await within(form).findByTestId("card-picker-no-result")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Rechercher une carte"), { target: { value: "theo" } });
    expect(await within(form).findByTestId("card-picker-option")).toHaveTextContent("Theo Bell");
  });
});

describe("decks : raccourci Entrée (Lot 5c, étape 7)", () => {
  it("bureau : Entrée sur un contrôle interactif l'active au lieu d'ouvrir le deckbuilder", async () => {
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.actions.createDeck({ name: "Assamite" });
    await runtime.actions.createDeck({ name: "Brujah" });
    await screen.findByTestId("decks-detail-title");
    await flushEffects();

    const select = screen.getAllByTestId("deck-select")[1];
    select.focus();
    // Entrée sur le bouton : le navigateur le ferait cliquer ; le raccourci ne doit pas
    // confisquer la touche (pas de preventDefault) ni changer de route.
    expect(fireEvent.keyDown(select, { key: "Enter" })).toBe(true);
    expect(window.location.hash).toBe("#/decks");
    expect(screen.queryByTestId("deck-page")).not.toBeInTheDocument();

    // Hors contrôle (le document, comme avant), le raccourci ouvre le deck prévisualisé.
    fireEvent.keyDown(document, { key: "Enter" });
    expect(await screen.findByTestId("deck-page")).toBeInTheDocument();
  });

  it("mobile : Entrée n'est pas écouté (aucun panneau à ouvrir, la touche garde son effet)", async () => {
    setViewportWidth(390);
    const { runtime } = await renderApp({ online: false, hash: "#/decks" });
    await runtime.actions.createDeck({ name: "Gangrel" });
    await screen.findByTestId("deck-item");

    expect(fireEvent.keyDown(document, { key: "Enter" })).toBe(true); // pas de preventDefault
    expect(window.location.hash).toBe("#/decks");

    // `N` reste actif aux deux largeurs.
    fireEvent.keyDown(document, { key: "n" });
    expect(await screen.findByTestId("deck-form-sheet")).toBeInTheDocument();
  });
});
