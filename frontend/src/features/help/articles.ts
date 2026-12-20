import { foldText } from "../../offline/core";
import { plainText, splitFrontmatter } from "./markdownParser";

/**
 * Les articles du centre d'aide (Lot 19, D1, I2) : des fichiers Markdown de
 * `articles/`, versionnés dans le dépôt et embarqués dans le chunk de la page
 * d'aide (`import.meta.glob` avec `?raw`, à la construction). Le service worker
 * précache ce chunk comme les autres : l'aide se lit hors ligne, sans source
 * éditoriale en double. Le nom du fichier est l'identifiant de l'article, donc la
 * fin de son adresse (`#/aide/<article>`).
 */

export interface HelpArticle {
  /** Nom du fichier sans extension : fin de l'adresse. */
  slug: string;
  title: string;
  summary: string;
  category: string;
  /** Rang dans l'aide (accueil et listes). */
  order: number;
  /** Clé du tutoriel que l'article peut lancer, s'il y en a un. */
  tutorial: string | null;
  /** Corps Markdown, sans l'en-tête. */
  body: string;
}

/** Les catégories, dans l'ordre de l'accueil de l'aide. */
export const HELP_CATEGORIES = [
  "Démarrer",
  "Collection",
  "Decks",
  "Parties et tournois",
  "Compte et appareil",
] as const;

/** Un article lu depuis son fichier ; un champ absent reste vide (le test de contenu le signale). */
export function parseArticle(slug: string, raw: string): HelpArticle {
  const { meta, body } = splitFrontmatter(raw);
  const order = Number(meta.order);
  return {
    slug,
    title: meta.title ?? "",
    summary: meta.summary ?? "",
    category: meta.category ?? "",
    order: Number.isFinite(order) ? order : 999,
    tutorial: meta.tutorial ? meta.tutorial : null,
    body,
  };
}

const FILES = import.meta.glob("./articles/*.md", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

/** Tous les articles, dans l'ordre de l'aide. */
export const HELP_ARTICLES: readonly HelpArticle[] = Object.entries(FILES)
  .map(([path, raw]) => parseArticle(/([^/]+)\.md$/.exec(path)?.[1] ?? path, raw))
  .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));

export function findArticle(slug: string | undefined): HelpArticle | undefined {
  return slug === undefined ? undefined : HELP_ARTICLES.find((article) => article.slug === slug);
}

/** Les articles d'une catégorie, dans l'ordre de l'aide. */
export function articlesOf(category: string): HelpArticle[] {
  return HELP_ARTICLES.filter((article) => article.category === category);
}

/** L'article qui lance ce tutoriel, s'il y en a un. */
export function articleForTutorial(tutorialKey: string): HelpArticle | undefined {
  return HELP_ARTICLES.find((article) => article.tutorial === tutorialKey);
}

interface Indexed {
  article: HelpArticle;
  title: string;
  summary: string;
  body: string;
}

let index: Indexed[] | null = null;

function searchIndex(): Indexed[] {
  index ??= HELP_ARTICLES.map((article) => ({
    article,
    title: foldText(article.title),
    summary: foldText(article.summary),
    body: foldText(plainText(article.body)),
  }));
  return index;
}

/**
 * Recherche dans les titres, les résumés et les contenus, casse et accents
 * ignorés (`foldText`, comme le reste de l'application). Chaque mot saisi doit
 * se trouver quelque part dans l'article ; le titre passe avant le résumé, puis
 * le contenu. Une saisie vide ne trouve rien : l'accueil montre alors les thèmes.
 */
export function searchArticles(query: string): HelpArticle[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: Array<{ article: HelpArticle; score: number }> = [];
  for (const entry of searchIndex()) {
    let score = 0;
    let matches = true;
    for (const word of words) {
      if (entry.title.includes(word)) score += 3;
      else if (entry.summary.includes(word)) score += 2;
      else if (entry.body.includes(word)) score += 1;
      else matches = false;
    }
    if (matches) scored.push({ article: entry.article, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.article.order - b.article.order).map((entry) => entry.article);
}
