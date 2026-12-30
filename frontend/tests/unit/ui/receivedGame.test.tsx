import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { navigate } from "../../../src/app/routes";
import { receiveGameLink, resetGameLinks } from "../../../src/features/games/gameLinkStore";
import { createFakeServer } from "../offline/fakeServer";
import { renderApp } from "./harness";

const LINK =
  "action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=4&siege=3&pv=2.5&gw=1&ref=g-h:999&deck=100001=12";

afterEach(() => resetGameLinks());

/** Hors ligne, catalogue au miroir et un deck en file : les saisies restent en file. */
async function openSeeded(hash = "#/parties") {
  const app = await renderApp({ hash, catalog: true, online: false });
  await act(async () => {
    await app.runtime.actions.createDeck({ name: "Toreador" });
  });
  return app;
}

const operations = async (app: Awaited<ReturnType<typeof openSeeded>>) =>
  (await app.runtime.outbox.list()).map((entry) => entry.operation);

const receive = (query: string) => act(() => receiveGameLink(query));

describe("partie reçue d'un lien", () => {
  it("préremplit la saisie et ne crée le lieu qu'à l'enregistrement", async () => {
    const app = await openSeeded();
    await receive(LINK);

    await screen.findByTestId("received-game");
    expect(screen.getByTestId("game-form-venue").textContent).toContain("Master of the Night (à créer)");
    expect(screen.getByTestId("game-form-deck").textContent).toBe("Aucun deck choisi");
    expect(screen.getByTestId("received-note").textContent).toBe("Deck non reconnu.");
    expect(screen.getByTestId("game-form-vp-value").textContent).toContain("2,5 VP");
    expect((await operations(app)).map((op) => op.type)).toEqual(["deck.create"]);

    fireEvent.click(screen.getByTestId("game-form-deck-change"));
    fireEvent.click(within(await screen.findByTestId("game-deck-picker-options")).getByText("Toreador"));
    fireEvent.click(await screen.findByTestId("game-form-submit"));

    await waitFor(() => expect(screen.queryByTestId("game-form")).toBeNull());
    const ops = await operations(app);
    expect(ops.map((op) => op.type)).toEqual(["deck.create", "venue.create", "game.create"]);
    expect(ops[2]).toMatchObject({
      client_ref: "jeu-85e4d8d6ff1bb3d1",
      data: { player_count: 4, played_decklist: [{ card_id: 1, quantity: 12 }] },
    });

    // Le même lien rouvert : la partie est déjà là.
    await receive(LINK);
    await screen.findByTestId("received-game-known");

    // « Voir la partie » : sans adversaire saisi, la table montre les sièges autour du mien.
    fireEvent.click(screen.getByTestId("received-game-open"));
    const table = within(await screen.findByTestId("game-page")).getByTestId("game-table");
    expect(within(table).getAllByTestId("game-seat").map((seat) => seat.textContent)).toEqual([
      "Siège 1 grande proie et grand prédateur",
      "Siège 2 prédateur",
      "Siège 3 moi",
      "Siège 4 proie",
    ]);
    expect(screen.getByTestId("game-detail-title").textContent).toBe("2,5 VP · Game Win");
    expect(screen.getByTestId("game-edit-table").textContent).toBe("Nommer les adversaires");
  });

  it("attend la fin de la saisie en cours, sans la toucher", async () => {
    await openSeeded("#/parties?action=nouvelle");
    fireEvent.change(await screen.findByTestId("game-form-notes"), { target: { value: "en cours" } });

    await receive(LINK);
    await receive("action=nouvelle&v=2");
    expect(screen.getByTestId("pending-game-link").textContent).toContain("2 parties reçues");
    expect(screen.getByTestId<HTMLTextAreaElement>("game-form-notes").value).toBe("en cours");
    expect(screen.queryByTestId("received-game")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    await screen.findByTestId("received-game");
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    await screen.findByTestId("received-game-unsupported");
  });

  it("attend aussi la fermeture d'une autre feuille, puis mène à Parties", async () => {
    await openSeeded("#/decks?action=nouveau");
    const sheet = await screen.findByRole("dialog");
    await receive(LINK);
    expect(within(sheet).getByTestId("pending-game-link")).toBeDefined();
    expect(window.location.hash).toMatch(/^#\/decks/);

    fireEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    await screen.findByTestId("received-game");
    expect(window.location.hash).toBe("#/parties");

    // Quitter la page n'y ramène pas de force ; la partie se rouvre à la visite suivante.
    await act(async () => navigate({ name: "decks" }));
    await waitFor(() => expect(screen.queryByTestId("received-game")).toBeNull());
    expect(window.location.hash).toBe("#/decks");
    await act(async () => navigate({ name: "games" }));
    await screen.findByTestId("received-game");
  });

  it("attend l'ajout d'une carte commencé dans le volet bureau d'un deck", async () => {
    const width = window.innerWidth;
    window.innerWidth = 1440;
    try {
      const app = await renderApp({ hash: "#/decks", catalog: true, online: false });
      const { key } = await act(() => app.runtime.actions.createDeck({ name: "Brujah" }));
      await act(async () => navigate({ name: "deck", key }));
      const picker = await screen.findByTestId("deck-builder-picker");
      fireEvent.change(within(picker).getByLabelText("Rechercher une carte"), { target: { value: "élan" } });
      fireEvent.click((await within(picker).findAllByTestId("card-picker-option"))[0]);
      await screen.findByTestId("deck-card-form-selected");

      await receive(LINK);
      expect(within(picker).getByTestId("pending-game-link")).toBeDefined();
      expect(screen.queryByTestId("received-game")).toBeNull();

      fireEvent.click(screen.getByTestId("deck-card-form-clear"));
      await screen.findByTestId("received-game");
    } finally {
      window.innerWidth = width;
    }
  });

  it("n'oblige pas la coquille à relire l'adresse quand une feuille se ferme", async () => {
    await openSeeded("#/decks?action=nouveau");
    const sheet = await screen.findByRole("dialog");
    await act(async () => {});
    // Une page réécrit l'adresse en silence ; seul un `hashchange` doit la faire relire.
    // Rien d'asynchrone d'ici la fin : une relecture sans rapport avec la feuille fausserait le test.
    window.history.replaceState(null, "", "#/collection");
    fireEvent.click(within(sheet).getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("nav-decks").getAttribute("aria-current")).toBe("page");
  });

  it("ouvre un lien collé hors d'un champ, depuis une autre page", async () => {
    await openSeeded("#/decks");
    await act(async () => {
      fireEvent.paste(document.body, {
        clipboardData: { getData: () => `https://g.test/#/parties?${LINK}` },
      });
    });
    await screen.findByTestId("received-game");
  });

  it("sur un deck en retard, propose la mise à jour depuis VDB sans bloquer l'enregistrement", async () => {
    const server = createFakeServer();
    server.state.decks.push({
      id: 1,
      name: "Banu Princes",
      discriminator: "0001",
      client_ref: null,
      proxy_allowed: false,
      archived_at: null,
      vdb_deck_id: "abc",
    });
    const app = await renderApp({ server, hash: "#/parties", catalog: true });
    app.ui.vdbDecks.set("abc", {
      vdb_deck_id: "abc",
      name: "Banu",
      author: "Lea",
      description: null,
      cards: [{ vekn_id: 100001, quantity: 12 }],
      fetched_at: "2026-11-14T10:00:00Z",
    });
    await act(async () => {
      await app.runtime.refresh();
    });
    await receive(LINK.replace("ref=g-h:999", "ref=g-h:1"));

    fireEvent.click(await screen.findByTestId("received-vdb-refresh"));
    await screen.findByTestId("deck-refresh-effect");
    expect(screen.queryByTestId("game-form")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect((await screen.findByTestId("received-changes")).textContent).toContain("Élan vital : 12 en plus");
    expect(screen.getByTestId<HTMLButtonElement>("game-form-submit").disabled).toBe(false);
  });

  it("colle par le bouton, avec un champ quand le presse-papiers est refusé", async () => {
    await openSeeded();
    fireEvent.click(screen.getByTestId("games-paste-link"));
    const input = await screen.findByTestId("games-paste-input");
    fireEvent.change(input, { target: { value: "bonjour" } });
    fireEvent.click(screen.getByTestId("games-paste-open"));
    expect(screen.getByTestId("games-paste-error").textContent).toBe("Ce texte n'est pas un lien de partie.");
    fireEvent.change(input, { target: { value: `https://g.test/#/parties?${LINK}` } });
    fireEvent.click(screen.getByTestId("games-paste-open"));
    await screen.findByTestId("received-game");
  });
});
