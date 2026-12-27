import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { crypt, library, mirrorRows } from "../offline/fixtures/syntheticCatalog";
import { renderApp } from "./harness";

/**
 * `HomePage` bascule sa liste « Joués » vers un tableau bureau (comptes,
 * légalité, Lot 5bis étape 5) par une lecture réactive de `window.innerWidth`
 * (`useIsDesktop`), pas par une media query CSS : jsdom n'applique aucune CSS
 * ici (`css: false`, `vitest.config.ts`). Depuis le Lot 15 (D6), la légalité
 * se juge dans le miroir local aux deux largeurs : l'accueil ne fait aucun
 * appel serveur. jsdom vaut 1024 par défaut (bureau, cf.
 * `tests/unit/components/Sheet.test.tsx`) : les tests qui veulent le mobile
 * le fixent explicitement, avant le rendu, et le remettent après coup.
 */
function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

afterEach(() => {
  setViewportWidth(1024);
});

type App = Awaited<ReturnType<typeof renderApp>>;

/** Détails du catalogue (dates de bannissement et de légalité) que la règle de légalité lit : Élan vital (1) et Theo Bell (3). */
async function seedLegalityDetails(app: App) {
  const { cards, details } = mirrorRows([library({ id: 1, name: "Élan vital" }), crypt({ id: 3, name: "Theo Bell" })]);
  await act(async () => {
    await app.runtime.db.cards.bulkPut(cards);
    await app.runtime.db.cardDetails.bulkPut(details);
  });
}

/** Un deck de 12 cartes de crypte et 60 de bibliothèque : légal, mais encore « en préparation » côté miroir. */
async function createLegalDeck(app: App, name: string) {
  const { key } = await app.runtime.actions.createDeck({ name, proxyAllowed: true });
  await app.runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 12, proxyQuantity: 12 });
  await app.runtime.actions.saveDeckCard(key, { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 60, proxyQuantity: 60 });
  return key;
}

describe("Atelier : disposition mobile (inchangée, Lot 5)", () => {
  it("garde la liste simple (nom, discriminant, statut, archétype), sans colonne ni appel de légalité", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: true, catalog: true });
    await app.runtime.actions.createDeck({ name: "Malkavien", archetype: "vote" });
    await act(async () => {
      await app.runtime.engine.whenIdle();
      await app.runtime.refresh();
    });

    const name = await screen.findByText("Malkavien");
    // Le code `vote` s'affiche par son libellé (Lot 8, P5).
    expect(name.closest(".row")).toHaveTextContent("Vote");
    expect(screen.queryByTestId("home-deck-table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-deck-row")).not.toBeInTheDocument();
    // Aucune lecture de légalité par deck sur cette disposition : la colonne
    // qui l'afficherait n'existe pas.
    expect(app.ui.requests).toEqual([]);
  });

  it("garde le badge Légal / Illégal et la date de la dernière partie dans la liste « Joués »", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    const key = await createLegalDeck(app, "Nosferatu");
    await app.runtime.actions.createGame({
      playedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: key, victoryPoints: 1 }],
    });

    const badge = await screen.findByTestId("home-deck-legality", undefined, { timeout: 4000 });
    expect(badge).toHaveTextContent("Légal");
    expect(badge).toHaveAttribute("data-legal", "true");
    expect(await screen.findByTestId("home-deck-played", undefined, { timeout: 4000 })).toHaveTextContent("Il y a 3 jours");
    expect(screen.queryByTestId("home-deck-row-legality")).not.toBeInTheDocument();
    expect(app.ui.requests).toEqual([]);
  });

  it("n'affiche pas les raccourcis principaux bureau (masqués, pas un second composant)", async () => {
    setViewportWidth(390);
    await renderApp({ online: false });
    // Toujours dans le DOM (un seul composant, CSS/JS tranchent), mais sans
    // équivalent mobile : présents mais non pertinents à ce gabarit.
    expect(screen.getByTestId("home-shortcuts")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-panel")).toBeInTheDocument();
  });
});

describe("Atelier : tableau « Joués » bureau (d08, Lot 5bis étape 5)", () => {
  it("juge la légalité dans le miroir local : comptes et badge « Légal », sans aucun appel serveur", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Ventrue");

    const row = await screen.findByTestId("home-deck-row");
    expect(row).toHaveTextContent("Ventrue");
    await waitFor(() =>
      expect(within(row).getByTestId("home-deck-row-counts")).toHaveTextContent("12 crypte · 60 bibliothèque"),
    );
    const badge = await within(row).findByTestId("home-deck-row-legality");
    expect(badge).toHaveTextContent("Légal");
    expect(badge).toHaveAttribute("data-legal", "true");
    expect(app.ui.requests).toEqual([]);
  });

  it("badge « Illégal » pour un deck sous le minimum de crypte, et « À faire » le propose à corriger", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    await seedLegalityDetails(app);
    const { key } = await app.runtime.actions.createDeck({ name: "Lasombra", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 11, proxyQuantity: 11 });

    const badge = await screen.findByTestId("home-deck-row-legality");
    expect(badge).toHaveTextContent("Illégal");
    expect(badge).toHaveAttribute("data-legal", "false");
    const todo = await screen.findByTestId("home-todo-illegal");
    expect(todo).toHaveTextContent("Lasombra est illégal");
    // La première raison du verdict de la jumelle, telle quelle.
    await waitFor(() => expect(todo).toHaveTextContent("Crypt trop petite : 11 carte(s), 12 minimum."));
    expect(todo).toHaveTextContent("Corriger le deck");
    expect(todo.getAttribute("href")).toMatch(/^#\/decks\//);
    expect(todo.getAttribute("href")).toContain(key.split(":")[1]);
    // Un deck illégal n'apparaît qu'une fois : pas non plus parmi ceux qui attendent des cartes.
    expect(screen.queryByTestId("home-todo-drafts")).not.toBeInTheDocument();
  });

  it("sans détails du catalogue, le verdict est indisponible : aucun badge, jamais « Légal » par défaut", async () => {
    setViewportWidth(1440);
    // Hors ligne : aucun rafraîchissement du catalogue ne vient réécrire les détails.
    const app = await renderApp({ online: false, catalog: true });
    await act(async () => {
      await app.runtime.db.cardDetails.clear();
    });
    await createLegalDeck(app, "Tremere");

    const row = await screen.findByTestId("home-deck-row");
    await waitFor(() =>
      expect(within(row).getByTestId("home-deck-row-counts")).toHaveTextContent("12 crypte · 60 bibliothèque"),
    );
    // Laisse la lecture de la légalité aboutir : elle reste « indisponible », sans badge.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(within(row).queryByTestId("home-deck-row-legality")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-todo-illegal")).not.toBeInTheDocument();
    // Il reste un deck en préparation qui attend des cartes.
    expect(await screen.findByTestId("home-todo-drafts")).toHaveTextContent("Tremere attend des cartes");
  });

  it("hors ligne, un deck jamais synchronisé a le même verdict qu'en ligne (plus d'« Indisponible hors ligne »)", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Gangrel");

    const row = await screen.findByTestId("home-deck-row");
    await waitFor(() => expect(within(row).getByTestId("home-deck-row-legality")).toHaveTextContent("Légal"));
    expect(row).not.toHaveTextContent("Indisponible hors ligne");
    expect(row).not.toHaveTextContent("En attente de synchronisation");
    expect(app.ui.requests).toEqual([]);
  });

  it("date de la dernière partie du deck dans le tableau, rien si le deck n'a jamais été joué", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    const played = await app.runtime.actions.createDeck({ name: "Joué" });
    await app.runtime.actions.createDeck({ name: "Jamais joué" });
    await app.runtime.actions.createGame({
      playedAt: new Date().toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: played.key, victoryPoints: 2 }],
    });

    await waitFor(() => expect(screen.getAllByTestId("home-deck-row")).toHaveLength(2));
    const rows = screen.getAllByTestId("home-deck-row");
    const playedRow = rows.find((row) => row.textContent?.includes("Joué") && !row.textContent.includes("Jamais"))!;
    const neverRow = rows.find((row) => row.textContent?.includes("Jamais joué"))!;
    await waitFor(() => expect(within(playedRow).getByTestId("home-deck-row-played")).toHaveTextContent("Joué aujourd'hui"));
    expect(within(neverRow).getByTestId("home-deck-row-played")).toBeEmptyDOMElement();
  });

  it("garde `.page--atelier` sur la coquille de page et expose les raccourcis vers Decks et Collection", async () => {
    setViewportWidth(1440);
    await renderApp({ online: false });

    expect(screen.getByTestId("home-page")).toHaveClass("page--atelier");
    const shortcuts = screen.getByTestId("home-shortcuts");
    // Adapté au Lot 5c (étape 5) : les raccourcis portent désormais une intention
    // d'ouverture dans le hash (la feuille annoncée s'ouvre à l'arrivée) ; la route
    // reste la même (écart D2 de l'audit).
    expect(within(shortcuts).getByTestId("home-shortcut-deck")).toHaveAttribute("href", "#/decks?action=nouveau");
    expect(within(shortcuts).getByTestId("home-shortcut-stock")).toHaveAttribute(
      "href",
      "#/collection?action=ajouter",
    );
    expect(within(shortcuts).getByTestId("home-shortcut-bundle")).toHaveAttribute(
      "href",
      "#/collection?action=verser",
    );
    expect(screen.getByTestId("catalog-panel")).toBeInTheDocument();
  });
});

describe("Atelier : symétrie mobile / bureau (Lot 5c, étape 5)", () => {
  async function withComposedDeck() {
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Tremere", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 1, // Élan vital, bibliothèque
      languageCode: "EN",
      cardSetId: 9,
      quantity: 3,
      proxyQuantity: 3,
    });
    await app.runtime.actions.saveDeckCard(key, {
      cardId: 3, // Theo Bell, crypte
      languageCode: "EN",
      cardSetId: 9,
      quantity: 2,
      proxyQuantity: 2,
    });
    return app;
  }

  it("mobile : la liste « Joués » affiche les comptes crypte / bibliothèque, calculés localement", async () => {
    setViewportWidth(390);
    const app = await withComposedDeck();
    const counts = await screen.findByTestId("home-deck-counts");
    await waitFor(() => expect(counts).toHaveTextContent("2 crypte · 3 bibliothèque"));
    // Aucun verdict de légalité ni appel serveur : comptes purement locaux.
    expect(screen.queryByTestId("home-deck-row-legality")).not.toBeInTheDocument();
    expect(app.ui.requests).toEqual([]);
  });

  it("bureau : discriminant et statut sous le nom dans le tableau « Joués »", async () => {
    setViewportWidth(1440);
    await withComposedDeck();
    const row = await screen.findByTestId("home-deck-row");
    expect(within(row).getByTestId("home-deck-row-discriminator")).toHaveTextContent("numéro à l'attribution");
    expect(within(row).getByTestId("home-deck-row-status")).toHaveTextContent("en préparation");
    expect(within(row).getByTestId("home-deck-row-status")).toHaveAttribute("data-status", "draft");
  });

  it("le compteur « en préparation » ouvre l'onglet correspondant de Decks", async () => {
    setViewportWidth(390);
    await withComposedDeck();
    expect(await screen.findByText("Joués")).toHaveClass("kicker");
    await waitFor(() => expect(screen.getByTestId("home-drafts")).toHaveTextContent("1en préparation"));
    // D8 : aucun deck complet, donc pas de case « decks complets ».
    expect(screen.queryByTestId("home-decks")).not.toBeInTheDocument();
    expect(screen.getByTestId("home-drafts")).toHaveAttribute("href", "#/decks?filtre=brouillons");

    fireEvent.click(screen.getByTestId("home-drafts"));
    expect(await screen.findByLabelText("En préparation")).toBeChecked();
  });

  it("raccourci « Ajouter une carte » : ouvre la feuille de saisie, une seule fois", async () => {
    setViewportWidth(1440);
    await renderApp({ online: false, catalog: true });
    fireEvent.click(screen.getByTestId("home-shortcut-stock"));

    expect(await screen.findByTestId("stock-form-sheet")).toBeInTheDocument();
    // Consommée : l'adresse est redevenue nue, sans nouvelle entrée d'historique.
    await waitFor(() => expect(window.location.hash).toBe("#/collection"));

    // Quitter puis revenir à l'écran (retour arrière, rechargement) ne rouvre rien.
    act(() => {
      window.location.hash = "#/";
    });
    await screen.findByTestId("home-page");
    act(() => {
      window.location.hash = "#/collection";
    });
    await screen.findByTestId("stock-page");
    expect(screen.queryByTestId("stock-form-sheet")).not.toBeInTheDocument();
  });

  it("raccourci « Verser un produit » : ouvre la feuille de versement", async () => {
    setViewportWidth(1440);
    await renderApp({ online: false, catalog: true });
    fireEvent.click(screen.getByTestId("home-shortcut-bundle"));
    expect(await screen.findByTestId("bundle-deposit")).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe("#/collection"));
    expect(screen.queryByTestId("stock-form-sheet")).not.toBeInTheDocument();
  });

  it("raccourci « Nouveau deck » : ouvre la feuille de création, une seule fois", async () => {
    setViewportWidth(1440);
    await renderApp({ online: false, catalog: true });
    fireEvent.click(screen.getByTestId("home-shortcut-deck"));
    expect(await screen.findByTestId("deck-form-sheet")).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe("#/decks"));

    // Fermer la feuille ne la rouvre pas (l'intention est consommée).
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("deck-form-sheet")).not.toBeInTheDocument());
  });

  it("un rechargement de l'adresse à intention rouvre la feuille une fois, pas en boucle", async () => {
    setViewportWidth(1440);
    await renderApp({ online: false, catalog: true, hash: "#/decks?action=nouveau" });
    expect(await screen.findByTestId("deck-form-sheet")).toBeInTheDocument();
    await waitFor(() => expect(window.location.hash).toBe("#/decks"));
  });
});

describe("Accueil : les compteurs n'existent que non nuls (D8)", () => {
  it.each([390, 1440])("à %ipx, compte vide : aucune rangée de compteurs, aucune case", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: false, catalog: true });

    await screen.findByTestId("home-onboarding");
    await waitFor(() => expect(screen.queryByLabelText("Chargement en cours")).not.toBeInTheDocument());
    expect(screen.queryByTestId("home-stats")).not.toBeInTheDocument();
    for (const id of ["home-stock", "home-decks", "home-drafts", "home-games"]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });

  it("une carte en collection fait apparaître la rangée, avec cette seule case", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 2 });

    const stock = await screen.findByTestId("home-stock");
    expect(stock).toHaveTextContent("2cartes en collection");
    expect(stock).toHaveAttribute("href", "#/collection");
    expect(screen.getByTestId("home-stats")).toBeInTheDocument();
    for (const id of ["home-decks", "home-drafts", "home-games"]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });

  it("une partie fait apparaître la case « GW » seule, sans les cases à zéro", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Gangrel" });
    await app.runtime.actions.createGame({
      playedAt: new Date().toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: key, victoryPoints: 2 }],
    });

    expect(await screen.findByTestId("home-games")).toBeInTheDocument();
    // Le deck créé est un brouillon : sa case existe aussi ; les cartes, à zéro, non.
    expect(await screen.findByTestId("home-drafts")).toHaveTextContent("1en préparation");
    expect(screen.queryByTestId("home-stock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-decks")).not.toBeInTheDocument();
  });
});

describe("Accueil : mention du Dark Pack", () => {
  it.each([390, 1440])("pied de page à %ipx : logo, texte de l'accord et lien vers worldofdarkness.com", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: false });
    const notice = await screen.findByTestId("dark-pack-notice");
    expect(within(notice).getByRole("img", { name: "Dark Pack" })).toBeInTheDocument();
    expect(notice).toHaveTextContent(
      "Portions of the materials are the copyrights and trademarks of Paradox Interactive AB, and are used with permission. All rights reserved. You can use this content under the Dark Pack agreement. For more information please visit www.worldofdarkness.com.",
    );
    expect(within(notice).getByRole("link", { name: "www.worldofdarkness.com" })).toHaveAttribute(
      "href",
      "https://www.worldofdarkness.com",
    );
    // Pied de la page entière, hors des deux colonnes du bureau.
    expect(notice.parentElement).toBe(screen.getByTestId("home-page"));
  });
});

describe("Accueil guidé : mise en route, « À faire », bonjour", () => {
  it.each([390, 1440])("à %ipx, compte vide : les trois étapes sont à faire en même temps, chacune avec son bouton (D7)", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: false });

    const onboarding = await screen.findByTestId("home-onboarding");
    expect(within(onboarding).getByTestId("home-onboarding-progress")).toHaveTextContent("0 étape faite sur 3");
    const expected: Array<[string, string, string]> = [
      ["stock", "Ajouter une carte", "#/collection?action=ajouter"],
      ["deck", "Nouveau deck", "#/decks?action=nouveau"],
      ["game", "Nouvelle partie", "#/parties?action=nouvelle"],
    ];
    for (const [id, label, href] of expected) {
      const step = within(onboarding).getByTestId(`home-onboarding-${id}`);
      expect(step).toHaveAttribute("data-state", "todo");
      expect(within(step).getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(within(onboarding).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByTestId("home-greeting")).toHaveTextContent(/^Bon(jour|soir)/);
    expect(screen.queryByTestId("home-todo")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-summary")).not.toBeInTheDocument();
  });

  it.each([390, 1440])("à %ipx : une étape faite se coche seule et ne montre plus de bouton, les autres gardent le leur", async (width) => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createDeck({ name: "Premier" });

    const deck = await screen.findByTestId("home-onboarding-deck");
    await waitFor(() => expect(deck).toHaveAttribute("data-state", "done"));
    expect(within(deck).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByTestId("home-onboarding-stock")).toHaveAttribute("data-state", "todo");
    expect(within(screen.getByTestId("home-onboarding-stock")).getByRole("link")).toBeInTheDocument();
    expect(screen.getByTestId("home-onboarding-game")).toHaveAttribute("data-state", "todo");
    expect(within(screen.getByTestId("home-onboarding-game")).getByRole("link", { name: "Nouvelle partie" })).toBeInTheDocument();
    expect(within(screen.getByTestId("home-onboarding")).getAllByRole("link")).toHaveLength(2);
    expect(screen.getByTestId("home-onboarding-progress")).toHaveTextContent("1 étape faite sur 3");
  });

  it("un deck légal en préparation : l'étape deck est faite, « À faire » le nomme et mène à l'onglet", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Molly");

    const drafts = await screen.findByTestId("home-todo-drafts");
    expect(drafts).toHaveTextContent("1 deck en préparation");
    expect(drafts).toHaveTextContent("Molly attend des cartes avant d'être complet.");
    expect(drafts).toHaveAttribute("href", "#/decks?filtre=brouillons");
    expect(screen.getByTestId("home-summary")).toHaveTextContent("Un deck attend encore des cartes.");
    await waitFor(() => expect(screen.getByTestId("home-onboarding-deck")).toHaveAttribute("data-state", "done"));
    expect(screen.getByTestId("home-onboarding-stock")).toHaveAttribute("data-state", "todo");
  });
});

describe("Accueil : mise en route en tableau au bureau (D1)", () => {
  it("bureau : une ligne par étape, avec l'état en mots « Faite » ou « À faire »", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createDeck({ name: "Premier" });

    const table = await screen.findByTestId("home-onboarding-table");
    expect(within(table).getAllByRole("row")).toHaveLength(4); // en-tête masquée + trois étapes
    const stock = within(table).getByTestId("home-onboarding-stock");
    expect(stock).toHaveAttribute("data-state", "todo");
    expect(stock).toHaveTextContent("À faire");
    expect(stock).toHaveTextContent("Remplir ta collection");
    await waitFor(() => expect(within(table).getByTestId("home-onboarding-deck")).toHaveTextContent("Faite"));
    expect(within(table).getByTestId("home-onboarding-game")).toHaveTextContent("À faire");
    expect(within(table).queryByText("À venir")).not.toBeInTheDocument();
    expect(within(table).queryByText("À faire maintenant")).not.toBeInTheDocument();
    expect(screen.getByTestId("home-onboarding-progress")).toHaveTextContent("1 étape faite sur 3");
  });

  it("téléphone : la liste, pas de tableau", async () => {
    setViewportWidth(390);
    await renderApp({ online: false });
    await screen.findByTestId("home-onboarding");
    expect(screen.queryByTestId("home-onboarding-table")).not.toBeInTheDocument();
  });
});

describe("Accueil : « À faire » (D2) et « Dernières parties » (D3, D5)", () => {
  it.each([390, 1440])("à %ipx : « À faire » n'est pas rendu quand il est vide", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: true, catalog: true });
    await screen.findByTestId("home-page");
    expect(screen.queryByTestId("home-todo")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sync-alert")).not.toBeInTheDocument();
  });

  it("range les decks illégaux, puis les decks qui attendent des cartes, puis la synchronisation", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Légal en préparation");
    const { key } = await app.runtime.actions.createDeck({ name: "Trop court", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 2 });

    const todo = await screen.findByTestId("home-todo");
    await waitFor(() => expect(within(todo).getByTestId("sync-alert")).toHaveTextContent(/^Hors ligne : \d+ opérations? en attente/));
    const order = within(todo)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[data-testid]")?.getAttribute("data-testid"));
    expect(order).toEqual(["home-todo-illegal", "home-todo-drafts", "sync-alert"]);
    expect(within(todo).getByTestId("home-todo-illegal")).toHaveTextContent("Trop court est illégal");
    expect(within(todo).getByTestId("home-todo-drafts")).toHaveTextContent("1 deck en préparation");
    expect(within(todo).getByTestId("home-todo-drafts")).toHaveTextContent("Légal en préparation attend des cartes");
    // Hors ligne : pas de « Synchroniser maintenant ».
    expect(within(todo).queryByTestId("sync-flush")).not.toBeInTheDocument();
  });

  it("la synchronisation seule suffit à faire apparaître « À faire », avec « Synchroniser maintenant » en ligne", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    app.server.next.networkFailure = true;
    await act(async () => {
      await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
      await app.runtime.engine.whenIdle();
    });

    const alert = await screen.findByTestId("sync-alert");
    expect(screen.getByTestId("home-todo")).toContainElement(alert);
    expect(alert).toHaveTextContent("1 opération en attente : serveur injoignable");
    expect(within(alert).getByTestId("sync-flush")).toHaveTextContent("Synchroniser maintenant");
  });

  it.each([390, 1440])("à %ipx : « Dernières parties » mène au bilan et il n'y a pas de classement provisoire", async (width) => {
    setViewportWidth(width);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createGame({
      playedAt: "2026-10-24T20:00:00Z",
      playerCount: 4,
      participations: [{ player: "me", victoryPoints: 2 }],
    });

    const recent = await screen.findByTestId("home-recent-games");
    expect(within(recent).getByTestId("home-recent-bilan")).toHaveTextContent("Bilan →");
    expect(within(recent).getByTestId("home-recent-bilan")).toHaveAttribute("href", "#/bilan");
    expect(screen.queryByText(/classement provisoire/i)).not.toBeInTheDocument();
  });
});
