import { describe, expect, it } from "vitest";
import deArticles from "../../../../src/features/help/articles/de";
import enArticles from "../../../../src/features/help/articles/en";
import esArticles from "../../../../src/features/help/articles/es";
import frArticles from "../../../../src/features/help/articles/fr";
import ptArticles from "../../../../src/features/help/articles/pt-BR";
import deHelp from "../../../../src/i18n/messages/de/help";
import enHelp from "../../../../src/i18n/messages/en/help";
import esHelp from "../../../../src/i18n/messages/es/help";
import frHelp from "../../../../src/i18n/messages/fr/help";
import ptHelp from "../../../../src/i18n/messages/pt-BR/help";
import { parseHash } from "../../../../src/app/routes";
import {
  articleForTutorial,
  articlesOf,
  findArticle,
  HELP_ARTICLES,
  HELP_CATEGORIES,
  parseArticle,
  searchArticles,
} from "../../../../src/features/help/articles";
import { helpImageUrl } from "../../../../src/features/help/helpImages";
import { HELP_TOPICS } from "../../../../src/features/help/helpTopics";
import { parseHelpBlocks, parseHelpInline, plainText } from "../../../../src/features/help/markdownParser";
import { TOURS } from "../../../../src/features/tour/tours";
import { TUTORIAL_KEYS } from "../../../../src/offline/vtes";

const EXPECTED_SLUGS = [
  "premiers-pas",
  "ma-collection",
  "mes-rangements",
  "prets-et-emprunts",
  "scanner-des-cartes",
  "mes-decks",
  "importer-depuis-vdb",
  "enregistrer-une-partie",
  "jouer-sur-master-of-the-night",
  "tournois-et-bilans",
  "synchronisation-et-hors-ligne",
  "compte-et-connexion",
];

/** Ce que l'aide ne décrit pas encore : retardé, hors de cette livraison (V23). */
const FORBIDDEN = [/\bSSO\b/i, /identity/i, /\bArchon\b/i, /\bPostgre/i];

/** Tous les liens d'un article : texte du lien et adresse. */
function linksOf(body: string): Array<{ text: string; href: string }> {
  const texts = parseHelpBlocks(body).flatMap((block) => (block.kind === "list" ? block.items : [block.text]));
  return texts.flatMap((text) =>
    parseHelpInline(text).flatMap((part) => (part.kind === "link" ? [{ text: part.text, href: part.href }] : [])),
  );
}

describe("les articles livrés", () => {
  it("sont les neuf du plan, celui des prêts, celui de Master of the Night et celui du scan, un fichier chacun", () => {
    expect(HELP_ARTICLES.map((article) => article.slug).sort()).toEqual([...EXPECTED_SLUGS].sort());
  });

  it.each(HELP_ARTICLES.map((article) => [article.slug, article] as const))("%s : titre, résumé, catégorie et corps", (_slug, article) => {
    expect(article.title.trim()).not.toBe("");
    expect(article.summary.trim()).not.toBe("");
    expect(article.summary.length).toBeLessThanOrEqual(140);
    expect(HELP_CATEGORIES).toContain(article.category);
    expect(article.body.trim().length).toBeGreaterThan(200);
    expect(article.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it.each(HELP_ARTICLES.map((article) => [article.slug, article] as const))("%s : ne parle ni de SSO ni d'identity", (_slug, article) => {
    const text = `${article.title}\n${article.summary}\n${article.body}`;
    for (const word of FORBIDDEN) expect(text).not.toMatch(word);
  });

  it.each(HELP_ARTICLES.map((article) => [article.slug, article] as const))("%s : liens valides", (_slug, article) => {
    for (const { href } of linksOf(article.body)) {
      expect(href.startsWith("#/")).toBe(true);
      const route = parseHash(href);
      expect(route.name).not.toBe("not-found");
      if (route.name === "help") expect(findArticle(route.article)).toBeDefined();
    }
  });

  it("n'ont que des images qui existent", () => {
    const files = HELP_ARTICLES.flatMap((article) =>
      parseHelpBlocks(article.body).flatMap((block) => (block.kind === "image" ? [block.file] : [])),
    );
    expect(files).toEqual(["partager-copier-pour-le-jeu.png", "master-of-the-night-envoyer.png"]);
    for (const file of files) expect(helpImageUrl(file)).toBeTruthy();
    // Une image mal écrite resterait en texte dans la page.
    for (const article of HELP_ARTICLES) expect(plainText(article.body)).not.toContain("![");
  });

  it("ne dupliquent pas de rang dans une catégorie", () => {
    for (const category of HELP_CATEGORIES) {
      const orders = articlesOf(category).map((article) => article.order);
      expect(new Set(orders).size).toBe(orders.length);
    }
    expect(HELP_ARTICLES.map((article) => article.order)).toEqual([...HELP_ARTICLES.map((article) => article.order)].sort((a, b) => a - b));
  });

  it("n'ont pour tutoriel qu'un parcours que l'application connaît", () => {
    for (const article of HELP_ARTICLES) {
      if (article.tutorial !== null) {
        expect(TUTORIAL_KEYS as readonly string[]).toContain(article.tutorial);
        expect(TOURS[article.tutorial]).toBeDefined();
      }
    }
    // Chaque tutoriel a son article, celui que la page d'aide propose de lire.
    for (const tour of Object.values(TOURS)) expect(findArticle(tour.article)).toBeDefined();
    expect(articleForTutorial("decouvrir-l-application")?.slug).toBe("premiers-pas");
    expect(articleForTutorial("ajouter-une-carte")?.slug).toBe("ma-collection");
    expect(articleForTutorial("scanner-des-cartes")?.slug).toBe("scanner-des-cartes");
  });

  it("répondent aux liens contextuels des écrans", () => {
    for (const topic of Object.values(HELP_TOPICS)) {
      expect(findArticle(topic.article)?.title).toBe(topic.title);
    }
  });
});

describe.each([
  ["en", enArticles, enHelp],
  ["fr", frArticles, frHelp],
  ["es", esArticles, esHelp],
  ["de", deArticles, deHelp],
  ["pt-BR", ptArticles, ptHelp],
] as const)("articles in %s", (_locale, files, messages) => {
  const parse = (source: Record<string, string>) =>
    Object.entries(source)
      .map(([path, raw]) => parseArticle(/([^/]+)\.md$/.exec(path)?.[1] ?? path, raw))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  const articles = parse(files);
  const metadata = (list: typeof articles) =>
    list.map(({ slug, category, order, tutorial }) => ({ slug, category, order, tutorial }));

  it("has the same slugs, categories, ranks and tutorials as English", () => {
    expect(articles.map((article) => article.slug)).toEqual([...EXPECTED_SLUGS].sort());
    expect(metadata(articles)).toEqual(metadata(parse(enArticles)));
  });

  it.each(articles.map((article) => [article.slug, article] as const))("%s: content and links", (_slug, article) => {
    expect(article.title.trim()).not.toBe("");
    expect(article.summary.trim()).not.toBe("");
    expect(article.summary.length).toBeLessThanOrEqual(140);
    expect(HELP_CATEGORIES).toContain(article.category);
    expect(article.body.trim().length).toBeGreaterThan(200);
    const text = `${article.title}\n${article.summary}\n${article.body}`;
    for (const word of FORBIDDEN) expect(text).not.toMatch(word);
    for (const { href } of linksOf(article.body)) {
      const route = parseHash(href);
      expect(href.startsWith("#/")).toBe(true);
      expect(route.name).not.toBe("not-found");
      if (route.name === "help") expect(findArticle(route.article)).toBeDefined();
    }
  });

  it("shows the same images as English, all of them existing", () => {
    const files = articles.flatMap((article) =>
      parseHelpBlocks(article.body).flatMap((block) => (block.kind === "image" ? [block.file] : [])),
    );
    expect(files).toEqual(["partager-copier-pour-le-jeu.png", "master-of-the-night-envoyer.png"]);
    for (const file of files) expect(helpImageUrl(file)).toBeTruthy();
    for (const article of articles) expect(plainText(article.body)).not.toContain("![");
  });

  it("matches the titles of the contextual help links", () => {
    const titles = {
      start: messages.topicStart,
      collection: messages.topicCollection,
      loans: messages.topicLoans,
      scan: messages.topicScan,
      decks: messages.topicDecks,
      sync: messages.topicSync,
    };
    for (const [key, topic] of Object.entries(HELP_TOPICS)) {
      expect(articles.find((article) => article.slug === topic.article)?.title).toBe(titles[key as keyof typeof titles]);
    }
  });
});

describe("lecture d'un fichier", () => {
  it("laisse vide un champ absent plutôt que de deviner", () => {
    const article = parseArticle("x", "---\ntitle: Seul\n---\nCorps");
    expect(article).toMatchObject({ title: "Seul", summary: "", category: "", order: 999, tutorial: null });
  });

  it("lit le tutoriel lié", () => {
    expect(parseArticle("x", "---\ntitle: T\ntutorial: ajouter-une-carte\n---\n").tutorial).toBe("ajouter-une-carte");
  });
});

describe("recherche", () => {
  it("ne trouve rien pour une saisie vide", () => {
    expect(searchArticles("")).toEqual([]);
    expect(searchArticles("   ")).toEqual([]);
  });

  it("ignore la casse et les accents", () => {
    const slugs = (query: string) => searchArticles(query).map((article) => article.slug);
    expect(slugs("SYNCHRONISATION")).toContain("synchronisation-et-hors-ligne");
    expect(slugs("boite")).toContain("mes-rangements");
    expect(slugs("boîte")).toEqual(slugs("BOITE"));
  });

  it("range le titre avant le contenu", () => {
    expect(searchArticles("collection")[0].slug).toBe("ma-collection");
  });

  it("cherche dans les contenus, tous les mots exigés", () => {
    expect(searchArticles("proxy").map((article) => article.slug)).toContain("mes-decks");
    expect(searchArticles("proxy checklist").map((article) => article.slug)).toContain("mes-decks");
    expect(searchArticles("proxy zzzinconnu")).toEqual([]);
  });
});
