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
  it("« Reprendre » : un deck créé figure dans « Derniers modifiés », sans appel serveur", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createDeck({ name: "Malkavien", archetype: "vote" });

    const modified = await screen.findByTestId("home-recent-modified");
    expect(within(modified).getByTestId("home-recent-row")).toHaveTextContent("Malkavien");
    expect(within(modified).getByTestId("home-recent-when")).toHaveTextContent("Modifié aujourd'hui");
    // Jamais joué : pas de liste « Derniers joués ».
    expect(screen.queryByTestId("home-recent-played")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-deck-table")).not.toBeInTheDocument();
  });

  it("« Derniers joués » : la date de la dernière partie et le badge Légal / Illégal", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    const key = await createLegalDeck(app, "Nosferatu");
    await app.runtime.actions.createGame({
      playedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: key, victoryPoints: 1 }],
    });

    const played = await screen.findByTestId("home-recent-played");
    const badge = await within(played).findByTestId("home-recent-legality", undefined, { timeout: 4000 });
    // Le verdict est « Illégal » le temps que les lignes du deck se lisent.
    await waitFor(() => expect(badge).toHaveTextContent("Légal"), { timeout: 4000 });
    expect(badge).toHaveAttribute("data-legal", "true");
    expect(within(played).getByTestId("home-recent-when")).toHaveTextContent("Il y a 3 jours");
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

describe("Atelier : « Reprendre » (D9) : légalité locale et date", () => {
  it("juge la légalité dans le miroir local : badge « Légal », sans aucun appel serveur", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Ventrue");

    const row = await within(await screen.findByTestId("home-recent-modified")).findByTestId("home-recent-row");
    expect(row).toHaveTextContent("Ventrue");
    const badge = await within(row).findByTestId("home-recent-legality");
    // Le verdict est « Illégal » le temps que les lignes du deck se lisent.
    await waitFor(() => expect(badge).toHaveTextContent("Légal"));
    expect(badge).toHaveAttribute("data-legal", "true");
    expect(app.ui.requests).toEqual([]);
  });

  it("badge « Illégal » pour un deck sous le minimum de crypte, sans bloc « À faire » (D9)", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    await seedLegalityDetails(app);
    const { key } = await app.runtime.actions.createDeck({ name: "Lasombra", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 11, proxyQuantity: 11 });

    const badge = await screen.findByTestId("home-recent-legality");
    expect(badge).toHaveTextContent("Illégal");
    expect(badge).toHaveAttribute("data-legal", "false");
    // « À faire » est retiré : le badge est le seul signal, et aucune ligne ne nomme le deck illégal.
    expect(screen.queryByTestId("home-todo-illegal")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-todo-drafts")).not.toBeInTheDocument();
    expect(screen.queryByText(/est illégal/)).not.toBeInTheDocument();
  });

  it("sans détails du catalogue, le verdict est indisponible : aucun badge, jamais « Légal » par défaut", async () => {
    setViewportWidth(1440);
    // Hors ligne : aucun rafraîchissement du catalogue ne vient réécrire les détails.
    const app = await renderApp({ online: false, catalog: true });
    await act(async () => {
      await app.runtime.db.cardDetails.clear();
    });
    await createLegalDeck(app, "Tremere");

    const row = await screen.findByTestId("home-recent-row");
    expect(row).toHaveTextContent("Tremere");
    // Laisse la lecture de la légalité aboutir : elle reste « indisponible », sans badge.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(within(row).queryByTestId("home-recent-legality")).not.toBeInTheDocument();
    expect(screen.queryByText(/est illégal/)).not.toBeInTheDocument();
  });

  it("hors ligne, un deck jamais synchronisé a le même verdict qu'en ligne (plus d'« Indisponible hors ligne »)", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Gangrel");

    const row = await screen.findByTestId("home-recent-row");
    await waitFor(() => expect(within(row).getByTestId("home-recent-legality")).toHaveTextContent("Légal"));
    expect(row).not.toHaveTextContent("Indisponible hors ligne");
    expect(row).not.toHaveTextContent("En attente de synchronisation");
    expect(app.ui.requests).toEqual([]);
  });

  it("un deck jamais joué figure dans « Derniers modifiés » seulement, pas dans « Derniers joués »", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    const played = await app.runtime.actions.createDeck({ name: "Joué" });
    await app.runtime.actions.createDeck({ name: "Jamais joué" });
    await app.runtime.actions.createGame({
      playedAt: new Date().toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: played.key, victoryPoints: 2 }],
    });

    const modified = await screen.findByTestId("home-recent-modified");
    await waitFor(() => expect(within(modified).getAllByTestId("home-recent-row")).toHaveLength(2));
    const playedList = await screen.findByTestId("home-recent-played");
    const rows = within(playedList).getAllByTestId("home-recent-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Joué");
    expect(within(rows[0]).getByTestId("home-recent-when")).toHaveTextContent("Joué aujourd'hui");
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

  it("le compteur « en préparation » ouvre l'onglet correspondant de Decks", async () => {
    setViewportWidth(390);
    await withComposedDeck();
    expect(await screen.findByTestId("home-recent")).toBeInTheDocument();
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

  it("la case « GW » ne compte que les trois derniers mois : une vieille partie n'y figure pas", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Ventrue" });
    await app.runtime.actions.createGame({
      playedAt: new Date(Date.now() - 130 * 86_400_000).toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: key, victoryPoints: 3, gameWin: true }],
    });
    await app.runtime.actions.createGame({
      playedAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      playerCount: 4,
      participations: [{ player: "me", deck: key, victoryPoints: 1, gameWin: false }],
    });

    const games = await screen.findByTestId("home-games");
    expect(games).toHaveTextContent("0 GWsur 1 partie");
  });

  it("sans partie récente, la case « GW » n'existe pas, même avec de vieilles parties", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createGame({
      playedAt: new Date(Date.now() - 200 * 86_400_000).toISOString(),
      playerCount: 4,
      participations: [{ player: "me", victoryPoints: 3, gameWin: true }],
    });

    await screen.findByTestId("home-recent-games");
    expect(screen.queryByTestId("home-games")).not.toBeInTheDocument();
  });
});

describe("Accueil : « Reprendre » (D9)", () => {
  it.each([390, 1440])("à %ipx, compte vide : pas de bloc « Reprendre »", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: false, catalog: true });
    await screen.findByTestId("home-onboarding");
    expect(screen.queryByTestId("home-recent")).not.toBeInTheDocument();
  });

  it("garde cinq decks au plus par liste, le plus récent d'abord", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    const keys: string[] = [];
    for (let index = 1; index <= 7; index += 1) {
      const { key } = await app.runtime.actions.createDeck({ name: `Deck ${index}` });
      keys.push(key);
      await app.runtime.actions.createGame({
        playedAt: new Date(Date.now() - (8 - index) * 86_400_000).toISOString(),
        playerCount: 4,
        participations: [{ player: "me", deck: key, victoryPoints: 1 }],
      });
    }

    const played = await screen.findByTestId("home-recent-played");
    // Deck 7 joué hier, Deck 6 il y a 2 jours… ; Decks 1 et 2 sortent de la liste.
    await waitFor(() => {
      const names = within(played)
        .getAllByTestId("home-recent-row")
        .map((row) => row.querySelector(".row__name")?.textContent);
      expect(names).toEqual(["Deck 7", "Deck 6", "Deck 5", "Deck 4", "Deck 3"]);
    });
    expect(within(screen.getByTestId("home-recent-modified")).getAllByTestId("home-recent-row")).toHaveLength(5);
  });

  it("modifier la composition d'un deck le fait remonter en tête de « Derniers modifiés »", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    const first = await app.runtime.actions.createDeck({ name: "Premier", proxyAllowed: true });
    await app.runtime.actions.createDeck({ name: "Second" });
    await app.runtime.actions.saveDeckCard(first.key, { cardId: 1, languageCode: "EN", cardSetId: 9, quantity: 1, proxyQuantity: 1 });

    const modified = await screen.findByTestId("home-recent-modified");
    await waitFor(() => {
      const names = within(modified).getAllByTestId("home-recent-row").map((row) => row.querySelector(".row__name")?.textContent);
      expect(names).toEqual(["Premier", "Second"]);
    });
  });

  it("un deck archivé n'est dans aucune liste", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    const { key } = await app.runtime.actions.createDeck({ name: "Ancien" });
    await app.runtime.actions.createDeck({ name: "Actuel" });
    await app.runtime.actions.updateDeck(key, { archived: true });

    const modified = await screen.findByTestId("home-recent-modified");
    await waitFor(() => expect(within(modified).getAllByTestId("home-recent-row")).toHaveLength(1));
    expect(modified).toHaveTextContent("Actuel");
    expect(modified).not.toHaveTextContent("Ancien");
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

describe("Accueil guidé : mise en route et bonjour", () => {
  it.each([390, 1440])("à %ipx, compte vide : les quatre étapes sont à faire en même temps, chacune avec son bouton (D7)", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: false });

    const onboarding = await screen.findByTestId("home-onboarding");
    expect(within(onboarding).getByTestId("home-onboarding-progress")).toHaveTextContent("0 étape faite sur 4");
    const expected: Array<[string, string, string]> = [
      ["stock", "Ajouter une carte", "#/collection?action=ajouter"],
      ["deck", "Nouveau deck", "#/decks?action=nouveau"],
      ["game", "Nouvelle partie", "#/parties?action=nouvelle"],
      ["loan", "Mes prêts", "#/collection?rangement=prets"],
    ];
    for (const [id, label, href] of expected) {
      const step = within(onboarding).getByTestId(`home-onboarding-${id}`);
      expect(step).toHaveAttribute("data-state", "todo");
      expect(within(step).getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(within(onboarding).getAllByRole("link")).toHaveLength(4);
    expect(screen.getByTestId("home-greeting")).toHaveTextContent(/^Bon(jour|soir)/);
    expect(screen.queryByTestId("home-sync")).not.toBeInTheDocument();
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
    expect(within(screen.getByTestId("home-onboarding")).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByTestId("home-onboarding-progress")).toHaveTextContent("1 étape faite sur 4");
  });

  it("un deck légal en préparation : l'étape deck est faite, le compteur mène à l'onglet", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    await createLegalDeck(app, "Molly");

    const drafts = await screen.findByTestId("home-drafts");
    expect(drafts).toHaveTextContent("1en préparation");
    expect(drafts).toHaveAttribute("href", "#/decks?filtre=brouillons");
    expect(screen.getByTestId("home-summary")).toHaveTextContent("Un deck attend encore des cartes.");
    await waitFor(() => expect(screen.getByTestId("home-onboarding-deck")).toHaveAttribute("data-state", "done"));
    expect(screen.getByTestId("home-onboarding-stock")).toHaveAttribute("data-state", "todo");
  });
});

describe("Accueil : masquer la mise en route (D12)", () => {
  it.each([390, 1440])("à %ipx : « Masquer » retire le bloc, pour le compte, hors ligne compris", async (width) => {
    setViewportWidth(width);
    const app = await renderApp({ online: false });
    fireEvent.click(await screen.findByTestId("home-onboarding-hide"));
    await waitFor(() => expect(screen.queryByTestId("home-onboarding")).not.toBeInTheDocument());
    const queued = await app.runtime.db.outbox.toArray();
    expect(queued.map((entry) => entry.operation)).toEqual([
      expect.objectContaining({ type: "tutorial.record", tutorial_key: "mise-en-route", data: { status: "dismissed" } }),
    ]);
  });
});

describe("Accueil : mise en route en tableau au bureau (D1)", () => {
  it("bureau : une ligne par étape, avec l'état en mots « Faite » ou « À faire »", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: false, catalog: true });
    await app.runtime.actions.createDeck({ name: "Premier" });

    const table = await screen.findByTestId("home-onboarding-table");
    expect(within(table).getAllByRole("row")).toHaveLength(5); // en-tête masquée + quatre étapes
    const stock = within(table).getByTestId("home-onboarding-stock");
    expect(stock).toHaveAttribute("data-state", "todo");
    expect(stock).toHaveTextContent("À faire");
    expect(stock).toHaveTextContent("Remplir votre collection");
    await waitFor(() => expect(within(table).getByTestId("home-onboarding-deck")).toHaveTextContent("Faite"));
    expect(within(table).getByTestId("home-onboarding-game")).toHaveTextContent("À faire");
    expect(within(table).queryByText("À venir")).not.toBeInTheDocument();
    expect(within(table).queryByText("À faire maintenant")).not.toBeInTheDocument();
    expect(screen.getByTestId("home-onboarding-progress")).toHaveTextContent("1 étape faite sur 4");
  });

  it("téléphone : la liste, pas de tableau", async () => {
    setViewportWidth(390);
    await renderApp({ online: false });
    await screen.findByTestId("home-onboarding");
    expect(screen.queryByTestId("home-onboarding-table")).not.toBeInTheDocument();
  });
});

describe("Accueil : alerte de synchronisation (D2, D9) et « Dernières parties » (D3, D5)", () => {
  it.each([390, 1440])("à %ipx : aucune alerte quand tout va bien", async (width) => {
    setViewportWidth(width);
    await renderApp({ online: true, catalog: true });
    await screen.findByTestId("home-page");
    expect(screen.queryByTestId("home-sync")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sync-alert")).not.toBeInTheDocument();
  });

  it("hors ligne : l'alerte dit les saisies en attente, sans « Synchroniser maintenant », et rien sur les decks", async () => {
    setViewportWidth(390);
    const app = await renderApp({ online: false, catalog: true });
    await seedLegalityDetails(app);
    const { key } = await app.runtime.actions.createDeck({ name: "Trop court", proxyAllowed: true });
    await app.runtime.actions.saveDeckCard(key, { cardId: 3, languageCode: "EN", cardSetId: 9, quantity: 2, proxyQuantity: 2 });

    const alert = await screen.findByTestId("sync-alert");
    await waitFor(() => expect(alert).toHaveTextContent(/^Hors ligne : \d+ opérations? en attente/));
    expect(within(alert).queryByTestId("sync-flush")).not.toBeInTheDocument();
    // « À faire » est retiré (D9) : un deck illégal ou en préparation n'a plus de ligne à lui.
    expect(screen.queryByTestId("home-todo")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-todo-illegal")).not.toBeInTheDocument();
    expect(screen.queryByTestId("home-todo-drafts")).not.toBeInTheDocument();
  });

  it("la synchronisation en échec propose « Synchroniser maintenant » en ligne", async () => {
    setViewportWidth(1440);
    const app = await renderApp({ online: true, catalog: true });
    app.server.next.networkFailure = true;
    await act(async () => {
      await app.runtime.actions.saveStock({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 });
      await app.runtime.engine.whenIdle();
    });

    const alert = await screen.findByTestId("sync-alert");
    expect(screen.getByTestId("home-sync")).toContainElement(alert);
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
