import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { findArticle, HELP_ARTICLES, HELP_CATEGORIES } from "../../../src/features/help/articles";
import { stubLayout } from "../features/tour/layout";
import { renderApp } from "./harness";

const ACCOUNT = { id: 1, email: "lea@example.org", username: "lea-v", role: "user" as const };

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

describe("centre d'aide : accueil (#/aide)", () => {
  it("s'ouvre hors ligne, sans le moindre appel serveur, avec tous les thèmes et tous les articles", async () => {
    const app = await renderApp({ online: false, hash: "#/aide", account: ACCOUNT });
    expect(await screen.findByTestId("help-page")).toBeInTheDocument();
    expect(screen.getByTestId("help-title")).toHaveTextContent("Aide");
    const categories = screen.getAllByTestId("help-category");
    expect(categories).toHaveLength(HELP_CATEGORIES.length);
    expect(screen.getAllByTestId("help-article-link")).toHaveLength(HELP_ARTICLES.length);
    expect(app.ui.requests).toEqual([]);
    expect(app.server.state.requests).toEqual([]);
  });

  it("propose les trois tours guidés, sans statut tant qu'aucun n'a d'issue", async () => {
    await renderApp({ online: false, hash: "#/aide" });
    const tours = await screen.findByTestId("help-tours");
    expect(within(tours).getByTestId("help-tour-decouvrir-l-application")).toHaveTextContent("Découvrir l'application");
    expect(within(tours).getByTestId("help-tour-ajouter-une-carte")).toHaveTextContent("Ajouter une carte à sa collection");
    expect(within(tours).getByTestId("help-tour-scanner-des-cartes")).toHaveTextContent("Scanner des cartes");
    expect(screen.queryByTestId("help-tour-status-decouvrir-l-application")).not.toBeInTheDocument();
    expect(screen.getByTestId("help-tour-start-decouvrir-l-application")).toHaveTextContent("Lancer le tour guidé");
  });

  it("cherche dans les titres et les contenus, casse et accents ignorés", async () => {
    await renderApp({ online: false, hash: "#/aide" });
    const search = await screen.findByTestId("help-search");
    fireEvent.change(search, { target: { value: "BOITE" } });
    const results = await screen.findByTestId("help-results");
    expect(within(results).getByText("Mes rangements")).toBeInTheDocument();
    expect(screen.getByTestId("help-results-count")).toHaveTextContent(/article(s)? trouvé/);
    expect(screen.queryByTestId("help-category")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "zzzintrouvable" } });
    expect(screen.getByTestId("help-results-count")).toHaveTextContent("Aucun article ne correspond à « zzzintrouvable ».");

    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getAllByTestId("help-category")).toHaveLength(HELP_CATEGORIES.length);
  });
});

describe("centre d'aide : un article (#/aide/<article>)", () => {
  it("affiche titre, résumé, corps et articles de la même catégorie", async () => {
    await renderApp({ online: false, hash: "#/aide/ma-collection" });
    const article = findArticle("ma-collection")!;
    expect(await screen.findByTestId("help-article-title")).toHaveTextContent(article.title);
    expect(screen.getByTestId("help-article")).toHaveTextContent(article.summary);
    expect(screen.getByTestId("help-article-body")).toHaveTextContent("Ajouter une carte");
    const related = screen.getByTestId("help-related");
    expect(within(related).getByText("Mes rangements")).toBeInTheDocument();
    expect(within(related).queryByText("Ma collection")).not.toBeInTheDocument();
    expect(screen.getByTestId("help-back")).toHaveAttribute("href", "#/aide");
  });

  it("suit un lien interne d'un article à l'autre", async () => {
    await renderApp({ online: false, hash: "#/aide/premiers-pas" });
    await screen.findByTestId("help-article-title");
    const link = within(screen.getByTestId("help-article-body")).getByRole("link", { name: "Ma collection" });
    expect(link).toHaveAttribute("href", "#/aide/ma-collection");
    fireEvent.click(link);
    // Le clic sur une ancre ne navigue pas sous jsdom : l'adresse change comme le ferait le navigateur.
    act(() => {
      window.location.hash = "#/aide/ma-collection";
    });
    await waitFor(() => expect(screen.getByTestId("help-article-title")).toHaveTextContent("Ma collection"));
  });

  it("dit « Article introuvable » pour une adresse inconnue, avec un retour à l'aide", async () => {
    await renderApp({ online: false, hash: "#/aide/n-existe-pas" });
    const missing = await screen.findByTestId("help-not-found");
    expect(missing).toHaveTextContent("Article introuvable");
    expect(missing).toHaveTextContent("n-existe-pas");
    expect(screen.getByTestId("help-not-found-back")).toHaveAttribute("href", "#/aide");
    expect(screen.queryByTestId("help-article")).not.toBeInTheDocument();
  });

  it("montre l'image d'un article, avec sa description", async () => {
    await renderApp({ hash: "#/aide/jouer-sur-master-of-the-night" });
    const image = await screen.findByRole("img", { name: /^Menu Plus de Master of the Night/ });
    expect(image).toHaveAttribute("src", expect.stringContaining("master-of-the-night-envoyer"));
  });

  it("n'injecte jamais de HTML venu du texte d'un article", async () => {
    await renderApp({ online: false, hash: "#/aide/mes-decks" });
    const body = await screen.findByTestId("help-article-body");
    expect(body.querySelector("script, iframe, img, style")).toBeNull();
    for (const link of body.querySelectorAll("a")) {
      expect(link.getAttribute("href")).toMatch(/^(#\/|https:\/\/)/);
    }
  });

  it("propose de lancer le tour guidé lié à l'article", async () => {
    await renderApp({ online: false, hash: "#/aide/ma-collection" });
    expect(await screen.findByTestId("help-article-tour")).toHaveTextContent("Lancer le tour guidé");
    expect(screen.getByTestId("help-article-tour-box")).toHaveTextContent("Ajouter une carte à sa collection");
  });

  it("n'offre pas de tour guidé sur un article qui n'en a pas", async () => {
    await renderApp({ online: false, hash: "#/aide/mes-decks" });
    await screen.findByTestId("help-article-title");
    expect(screen.queryByTestId("help-article-tour")).not.toBeInTheDocument();
  });
});

describe("centre d'aide : dispositions", () => {
  it("au bureau, un sommaire accompagne l'article ouvert", async () => {
    setViewportWidth(1440);
    try {
      await renderApp({ online: false, hash: "#/aide/mes-decks" });
      const toc = await screen.findByTestId("help-toc");
      expect(within(toc).getByRole("link", { name: "Mes decks" })).toHaveAttribute("aria-current", "page");
      expect(within(toc).getAllByRole("link")).toHaveLength(HELP_ARTICLES.length + 1);
    } finally {
      setViewportWidth(1024);
    }
  });

  it("au téléphone, pas de sommaire : l'accueil de l'aide en tient lieu", async () => {
    setViewportWidth(390);
    try {
      await renderApp({ online: false, hash: "#/aide" });
      await screen.findByTestId("help-page");
      expect(screen.queryByTestId("help-toc")).not.toBeInTheDocument();
    } finally {
      setViewportWidth(1024);
    }
  });
});

describe("entrées vers l'aide", () => {
  it("l'icône de la coquille ouvre l'aide au téléphone", async () => {
    setViewportWidth(390);
    try {
      await renderApp({ online: false, hash: "", account: ACCOUNT });
      expect(await screen.findByTestId("shell-help")).toHaveAttribute("href", "#/aide");
      expect(screen.getByTestId("shell-help")).toHaveAccessibleName("Aide");
    } finally {
      setViewportWidth(1024);
    }
  });

  it("l'icône de la barre haute ouvre l'aide au bureau", async () => {
    await renderApp({ online: false, hash: "", account: ACCOUNT });
    expect(await screen.findByTestId("topbar-help")).toHaveAttribute("href", "#/aide");
  });

  it("l'icône est l'élément courant sur l'aide", async () => {
    await renderApp({ online: false, hash: "#/aide" });
    expect(await screen.findByTestId("topbar-help")).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["#/collection", "help-link-stock", "#/aide/ma-collection"],
    ["#/collection?rangement=a-valider", "help-link-scans", "#/aide/scanner-des-cartes"],
    ["#/decks", "help-link-decks", "#/aide/mes-decks"],
    ["#/synchronisation", "help-link-sync", "#/aide/synchronisation-et-hors-ligne"],
  ])("%s : lien contextuel vers l'article", async (hash, testId, href) => {
    await renderApp({ online: false, hash, account: ACCOUNT });
    const link = await screen.findByTestId(testId);
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveTextContent("Aide");
  });

  it("l'accueil n'a plus de lien « Aide » sous le titre : il est dans le menu du compte, au-dessus de « Raccourcis »", async () => {
    await renderApp({ online: false, hash: "", account: ACCOUNT });
    await screen.findByTestId("home-page");
    expect(screen.queryByTestId("help-link-home")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTestId("account-menu-toggle"));
    const help = screen.getByTestId("account-menu-help");
    expect(help).toHaveAttribute("href", "#/aide");
    expect(help).toHaveTextContent("Aide");
    const shortcuts = screen.getByTestId("account-menu-shortcuts");
    expect(help.compareDocumentPosition(shortcuts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(help);
    expect(screen.queryByTestId("account-menu-panel")).not.toBeInTheDocument();
    expect(await screen.findByTestId("help-page")).toBeInTheDocument();
  });

  it("les ancrages des deux tutoriels existent dans l'interface", async () => {
    stubLayout();
    await renderApp({ online: false, hash: "", account: ACCOUNT });
    await screen.findByTestId("home-page");
    await screen.findByTestId("account-menu");
    for (const name of ["nav-stock", "nav-decks", "nav-games", "nav-search", "account-menu", "help-link"]) {
      expect(document.querySelector(`[data-tour="${name}"]`), name).not.toBeNull();
    }
  });
});
