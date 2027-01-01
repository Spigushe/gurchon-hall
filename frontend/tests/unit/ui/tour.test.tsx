import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ADD_CARD_TOUR, DISCOVER_TOUR, SCAN_TOUR } from "../../../src/features/tour/tours";
import { ADD_CARD_TUTORIAL_KEY, DISCOVER_TUTORIAL_KEY, readTutorialProgress, SCAN_TUTORIAL_KEY } from "../../../src/offline/vtes";
import { stubLayout } from "../features/tour/layout";
import { renderApp, setOnline } from "./harness";

const ACCOUNT = { id: 1, email: "lea@example.org", username: "lea-v", role: "user" as const };

type App = Awaited<ReturnType<typeof renderApp>>;

const progress = (app: App) => readTutorialProgress(app.runtime.db);

async function recordedTypes(app: App) {
  return (await app.runtime.outbox.list()).map((entry) => entry.type);
}

async function openHome(options: { online?: boolean } = {}) {
  stubLayout();
  const app = await renderApp({ online: options.online ?? false, hash: "", account: ACCOUNT, catalog: true });
  await screen.findByTestId("home-page");
  await screen.findByTestId("account-menu");
  return app;
}

describe("proposition du premier lancement (D3)", () => {
  it("s'affiche sur l'accueil d'un compte sans issue, discrète, sans rien lancer", async () => {
    const app = await openHome();
    const card = await screen.findByTestId("home-tour-proposal");
    expect(card).toHaveTextContent("Faire le tour de l'application");
    expect(within(card).getByTestId("home-tour-start")).toHaveTextContent("Faire le tour");
    expect(within(card).getByTestId("home-tour-later")).toHaveTextContent("Plus tard");
    // Ni démarrage automatique ni fenêtre bloquante.
    expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument();
    expect(document.querySelector('[aria-modal="true"]')).toBeNull();
    expect(await progress(app)).toEqual(new Map());
  });

  it("« Faire le tour » lance le tutoriel et masque la proposition, sans écrire d'issue", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    expect(await screen.findByTestId("tour-card")).toBeInTheDocument();
    expect(screen.getByTestId("tour-progress")).toHaveTextContent(`1 sur ${DISCOVER_TOUR.steps.length}`);
    expect(screen.queryByTestId("home-tour-proposal")).not.toBeInTheDocument();
    expect(await progress(app)).toEqual(new Map());
    expect(await recordedTypes(app)).toEqual([]);
  });

  it("« Plus tard » l'écarte : issue « quittée » mise en file, jamais reproposée", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-later"));
    await waitFor(() => expect(screen.queryByTestId("home-tour-proposal")).not.toBeInTheDocument());
    expect(await progress(app)).toEqual(new Map([[DISCOVER_TUTORIAL_KEY, "dismissed"]]));
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
    expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument();
  });

  it("absente quand le tutoriel a déjà une issue, terminé comme quitté", async () => {
    stubLayout();
    const app = await renderApp({ online: false, hash: "", account: ACCOUNT });
    await act(async () => {
      await app.runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    });
    await screen.findByTestId("home-page");
    await screen.findByTestId("account-menu");
    expect(screen.queryByTestId("home-tour-proposal")).not.toBeInTheDocument();
  });

  it("se règle hors ligne comme en ligne : aucun appel serveur", async () => {
    const app = await openHome({ online: false });
    fireEvent.click(await screen.findByTestId("home-tour-later"));
    await waitFor(() => expect(screen.queryByTestId("home-tour-proposal")).not.toBeInTheDocument());
    expect(app.ui.requests).toEqual([]);
    expect(app.server.state.requests).toEqual([]);
  });
});

describe("tutoriel « Découvrir l'application »", () => {
  it("se parcourt jusqu'au bout : étapes, repères, issue « terminée » écrite une fois", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    const total = DISCOVER_TOUR.steps.length;
    for (let index = 0; index < total; index += 1) {
      expect(screen.getByTestId("tour-progress")).toHaveTextContent(`${index + 1} sur ${total}`);
      expect(screen.getByTestId("tour-title")).toHaveTextContent(DISCOVER_TOUR.steps[index].title);
      const target = DISCOVER_TOUR.steps[index].target;
      if (target) {
        // Une cible présente : un seul élément en évidence, celui de l'ancrage.
        await waitFor(() => expect(document.querySelectorAll('[data-tour-active="true"]')).toHaveLength(1));
        expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", target);
      } else {
        expect(document.querySelector('[data-tour-active="true"]')).toBeNull();
      }
      expect(await progress(app)).toEqual(new Map());
      fireEvent.click(screen.getByTestId("tour-next"));
    }
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    expect(document.querySelector('[data-tour-active="true"]')).toBeNull();
    await waitFor(async () => expect(await progress(app)).toEqual(new Map([[DISCOVER_TUTORIAL_KEY, "completed"]])));
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
    await waitFor(() => expect(screen.queryByTestId("home-tour-proposal")).not.toBeInTheDocument());
  });

  it("shows behind each step the screen it talks about, and comes back with “Previous”", async () => {
    await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    const showing = (id: string, hash: string) =>
      waitFor(() => {
        const step = DISCOVER_TOUR.steps.find((candidate) => candidate.id === id);
        expect(screen.getByTestId("tour-title")).toHaveTextContent(step!.title);
        expect(window.location.hash).toBe(hash);
        expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", step!.target);
      });
    const screens = [
      ["stock", "#/collection"],
      ["scan", "#/collection"],
      ["loans", "#/collection"],
      ["decks", "#/decks"],
      ["games", "#/parties"],
      ["search", "#/chercher"],
      ["account", "#/compte"],
      ["help", "#/aide"],
    ] as const;
    fireEvent.click(screen.getByTestId("tour-next"));
    for (const [id, hash] of screens) {
      await showing(id, hash);
      if (id !== "help") fireEvent.click(screen.getByTestId("tour-next"));
    }
    for (const [id, hash] of screens.slice(0, -1).reverse()) {
      fireEvent.click(screen.getByTestId("tour-previous"));
      await showing(id, hash);
    }
  });

  it("Quitter avant la fin écrit « quitté », une fois, et rend la main", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-quit"));
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    await waitFor(async () => expect(await progress(app)).toEqual(new Map([[DISCOVER_TUTORIAL_KEY, "dismissed"]])));
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
  });

  it("Échap quitte, y compris quand le focus n'est pas dans la carte", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    await screen.findByTestId("tour-card");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    await waitFor(async () => expect((await progress(app)).get(DISCOVER_TUTORIAL_KEY)).toBe("dismissed"));
  });

  it("garde le focus sur la carte quand le tutoriel change d'écran", async () => {
    await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    const card = await screen.findByTestId("tour-card");
    expect(card).toHaveFocus();
    act(() => {
      window.location.hash = "#/decks";
    });
    await screen.findByTestId("decks-page").catch(() => null);
    expect(screen.getByTestId("tour-card")).toHaveFocus();
  });

  it("n'effectue aucune opération : ni stock, ni deck, ni saisie en file hors celle de l'issue", async () => {
    const app = await openHome();
    fireEvent.click(await screen.findByTestId("home-tour-start"));
    for (let index = 0; index < DISCOVER_TOUR.steps.length; index += 1) fireEvent.click(await screen.findByTestId("tour-next"));
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    await waitFor(async () => expect(await recordedTypes(app)).toEqual(["tutorial.record"]));
    expect(await app.runtime.db.stock.count()).toBe(0);
  });
});

describe("tutorial “Scan cards” (Lot 22)", () => {
  const highlighted = () => document.querySelector('[data-tour-active="true"]')?.getAttribute("data-tour");

  it("goes from the Collection to the scans, back and to the end, without opening the camera", async () => {
    stubLayout();
    const app = await renderApp({ online: false, hash: "#/aide/scanner-des-cartes", account: ACCOUNT, catalog: true });
    fireEvent.click(await screen.findByTestId("help-article-tour"));

    await waitFor(() => expect(highlighted()).toBe("stock-scan"));
    expect(window.location.hash).toBe("#/collection");
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(highlighted()).toBe("scan-burst"));
    expect(window.location.hash).toBe("#/collection?rangement=a-valider");

    // Back: the first step leaves the scans for the whole Collection.
    fireEvent.click(screen.getByTestId("tour-previous"));
    await waitFor(() => expect(highlighted()).toBe("stock-scan"));
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(highlighted()).toBe("scan-burst"));
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(highlighted()).toBe("scan-photos"));

    // No scan yet: the step says so and does not block.
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(await screen.findByTestId("tour-missing", {}, { timeout: 5000 })).toHaveTextContent("Aucune carte n'attend");
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent(`${SCAN_TOUR.steps.length} sur ${SCAN_TOUR.steps.length}`);
    fireEvent.click(screen.getByTestId("tour-next"));

    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    await waitFor(async () => expect((await progress(app)).get(SCAN_TUTORIAL_KEY)).toBe("completed"));
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
  });
});

describe("relancer à la demande (D5)", () => {
  it("un tutoriel terminé se relance depuis l'aide, et le quitter ne défait pas l'issue", async () => {
    stubLayout();
    const app = await renderApp({ online: false, hash: "#/aide", account: ACCOUNT });
    await act(async () => {
      await app.runtime.actions.recordTutorial(DISCOVER_TUTORIAL_KEY, "completed");
    });
    const start = await screen.findByTestId(`help-tour-start-${DISCOVER_TUTORIAL_KEY}`);
    await waitFor(() => expect(start).toHaveTextContent("Relancer le tour guidé"));
    expect(screen.getByTestId(`help-tour-status-${DISCOVER_TUTORIAL_KEY}`)).toHaveTextContent("Terminé");
    fireEvent.click(start);
    expect(await screen.findByTestId("tour-card")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("tour-quit"));
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    expect((await progress(app)).get(DISCOVER_TUTORIAL_KEY)).toBe("completed");
    // Rien de plus que l'issue du départ n'a été mis en file.
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
  });

  it("lancé depuis l'aide, le tour de l'application ramène à l'accueil et passe par le scan", async () => {
    stubLayout();
    await renderApp({ online: false, hash: "#/aide", account: ACCOUNT });
    fireEvent.click(await screen.findByTestId(`help-tour-start-${DISCOVER_TUTORIAL_KEY}`));
    expect(await screen.findByTestId("home-page")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-title")).toHaveTextContent("Scanner vos cartes");
    await waitFor(() => expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", "stock-scan"));
  });

  it("se lance depuis l'article correspondant", async () => {
    stubLayout();
    await renderApp({ online: false, hash: "#/aide/premiers-pas", account: ACCOUNT });
    fireEvent.click(await screen.findByTestId("help-article-tour"));
    expect(await screen.findByTestId("tour-card")).toHaveAttribute("aria-label", `Tutoriel : ${DISCOVER_TOUR.title}`);
  });

  it("lancer un tutoriel pendant un autre quitte le premier, qui reste « quitté »", async () => {
    stubLayout();
    const app = await renderApp({ online: false, hash: "#/aide", account: ACCOUNT });
    fireEvent.click(await screen.findByTestId(`help-tour-start-${DISCOVER_TUTORIAL_KEY}`));
    await screen.findByTestId("tour-card");
    act(() => void (window.location.hash = "#/aide"));
    fireEvent.click(await screen.findByTestId(`help-tour-start-${ADD_CARD_TUTORIAL_KEY}`));
    await waitFor(() => expect(screen.getByTestId("tour-card")).toHaveAttribute("aria-label", `Tutoriel : ${ADD_CARD_TOUR.title}`));
    await waitFor(async () => expect((await progress(app)).get(DISCOVER_TUTORIAL_KEY)).toBe("dismissed"));
  });
});

describe("tutoriel « Ajouter une carte à sa collection »", () => {
  it("ouvre la feuille d'ajout sans rien enregistrer, et s'arrête avant l'enregistrement", async () => {
    stubLayout();
    const app = await renderApp({ online: false, hash: "#/aide/ma-collection", account: ACCOUNT, catalog: true });
    fireEvent.click(await screen.findByTestId("help-article-tour"));

    // Étape 1 : l'écran de la collection, où le tutoriel va de lui-même.
    await screen.findByTestId("stock-page");
    expect(window.location.hash).toBe("#/collection");
    expect(screen.getByTestId("tour-title")).toHaveTextContent("Votre collection");
    await waitFor(() => expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", "stock-header"));

    // Étape 2 : le bouton d'ajout (les deux boutons portent l'ancrage, le premier visible est choisi).
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", "stock-add"));
    expect(screen.queryByTestId("stock-form-sheet")).not.toBeInTheDocument();

    // Étape 3 : le tutoriel ouvre la feuille (une navigation), la carte à retrouver est en évidence.
    fireEvent.click(screen.getByTestId("tour-next"));
    await screen.findByTestId("stock-form-sheet");
    await waitFor(() => expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", "stock-form-card"));

    // Étapes 4 à 6 : langue, exemplaires, enregistrement.
    for (const target of ["stock-form-language", "stock-form-quantity", "stock-form-submit"]) {
      fireEvent.click(screen.getByTestId("tour-next"));
      await waitFor(() => expect(document.querySelector('[data-tour-active="true"]')).toHaveAttribute("data-tour", target));
    }
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Terminer");
    expect(screen.getByTestId("tour-text")).toHaveTextContent("le tour ne le fera pas à votre place");

    // Fin : issue « terminée », et la feuille reste à l'utilisateur, rien n'est enregistré.
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(screen.queryByTestId("tour-card")).not.toBeInTheDocument());
    expect(screen.getByTestId("stock-form-sheet")).toBeInTheDocument();
    await waitFor(async () => expect(await progress(app)).toEqual(new Map([[ADD_CARD_TUTORIAL_KEY, "completed"]])));
    expect(await recordedTypes(app)).toEqual(["tutorial.record"]);
    expect(await app.runtime.db.stock.count()).toBe(0);
  });

  it("une étape de la feuille dont la feuille est fermée le dit et se passe", async () => {
    stubLayout();
    await renderApp({ online: false, hash: "#/aide/ma-collection", account: ACCOUNT, catalog: true });
    fireEvent.click(await screen.findByTestId("help-article-tour"));
    await screen.findByTestId("stock-page");
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-next"));
    const sheet = await screen.findByTestId("stock-form-sheet");
    // L'utilisateur referme la feuille (bouton « Collection » du retour, ou Échap) : la cible disparaît.
    fireEvent.keyDown(sheet, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("stock-form-sheet")).not.toBeInTheDocument());
    fireEvent.click(screen.getByTestId("tour-next"));
    await waitFor(() => expect(screen.getByTestId("tour-missing")).toHaveTextContent("n'est pas ouverte"), { timeout: 4000 });
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Passer");
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-progress")).toHaveTextContent("5 sur 6");
  });
});

describe("hors ligne", () => {
  it("le tour se déroule sans réseau, puis l'issue part avec la file au retour de la connexion", async () => {
    const app = await openHome({ online: false });
    fireEvent.click(await screen.findByTestId("home-tour-later"));
    await waitFor(async () => expect(await recordedTypes(app)).toEqual(["tutorial.record"]));
    expect(app.server.state.requests).toEqual([]);
    setOnline(true);
    await app.settle();
    expect(await app.runtime.outbox.counts()).toMatchObject({ pending: 0 });
  });
});
