import { useEffect, useId, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { useIsDesktop } from "../../components/useIsDesktop";
import { plural } from "../../labels";
import { useTutorialProgress, type TutorialStatus } from "../../offline/vtes";
import { useTour } from "../tour/TourContext";
import { TOURS, TOUR_LIST, type TourDefinition } from "../tour/tours";
import { HelpMarkdown } from "./HelpMarkdown";
import { articlesOf, findArticle, HELP_ARTICLES, HELP_CATEGORIES, searchArticles, type HelpArticle } from "./articles";

const TOUR_STATUS_LABELS: Record<TutorialStatus, string> = {
  completed: "Terminé",
  dismissed: "Quitté avant la fin",
};

/** Une ligne de liste : titre et résumé d'un article, lien vers sa page. */
function ArticleRow({ article, showCategory = false }: { article: HelpArticle; showCategory?: boolean }) {
  return (
    <li className="row">
      <Link to={{ name: "help", article: article.slug }} className="row__link help-row" data-testid="help-article-link">
        <span>
          {showCategory && <span className="kicker help-row__category">{article.category}</span>}
          <span className="row__name">{article.title}</span>
          <span className="row__meta help-row__summary">{article.summary}</span>
        </span>
      </Link>
    </li>
  );
}

/** Lance un tutoriel à la demande ; un tutoriel déjà terminé ou quitté se relance (D5), sans rien effacer. */
function TourStartButton({ tour, status, testId }: { tour: TourDefinition; status: TutorialStatus | undefined; testId: string }) {
  const { start } = useTour();
  return (
    <button type="button" className="btn btn-secondary" data-testid={testId} onClick={() => start(tour.key)}>
      {status === undefined ? "Lancer le tour guidé" : "Relancer le tour guidé"}
    </button>
  );
}

function ToursSection() {
  const progress = useTutorialProgress();
  return (
    <section aria-labelledby="help-tours-title" data-testid="help-tours">
      <h3 id="help-tours-title" className="kicker">
        Tours guidés
      </h3>
      <p className="hint">Des étapes courtes qui montrent l'écran. Elles n'enregistrent rien et se quittent à tout moment.</p>
      <ul className="list">
        {TOUR_LIST.map((tour) => {
          const status = progress?.get(tour.key);
          return (
            <li key={tour.key} className="row help-tour" data-testid={`help-tour-${tour.key}`}>
              <span className="row__name">{tour.title}</span>
              <span className="row__meta">{tour.summary}</span>
              {status !== undefined && (
                <span className="row__meta" data-testid={`help-tour-status-${tour.key}`}>
                  {TOUR_STATUS_LABELS[status]}
                </span>
              )}
              <div className="help-tour__actions">
                <TourStartButton tour={tour} status={status} testId={`help-tour-start-${tour.key}`} />
                <Link to={{ name: "help", article: tour.article }} className="btn-text">
                  Lire l'article
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HelpSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="search-field" data-testid="help-search-field">
      <MagnifyingGlassIcon size={18} className="search-field__icon" aria-hidden="true" />
      <label htmlFor={id} className="sr-only">
        Chercher dans l'aide
      </label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        placeholder="Chercher dans l'aide"
        data-testid="help-search"
      />
    </div>
  );
}

function SearchResults({ query }: { query: string }) {
  const results = searchArticles(query);
  return (
    <section aria-label="Résultats de la recherche" data-testid="help-results">
      <p className="hint" role="status" data-testid="help-results-count">
        {results.length === 0
          ? `Aucun article ne correspond à « ${query.trim()} ».`
          : plural(results.length, "article trouvé", "articles trouvés")}
      </p>
      {results.length > 0 && (
        <ul className="list">
          {results.map((article) => (
            <ArticleRow key={article.slug} article={article} showCategory />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Accueil de l'aide : recherche, articles par thème, tours guidés. */
function HelpHome() {
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  return (
    <>
      <HelpSearch value={query} onChange={setQuery} />
      {searching ? (
        <SearchResults query={query} />
      ) : (
        <>
          {HELP_CATEGORIES.map((category) => {
            const articles = articlesOf(category);
            if (articles.length === 0) return null;
            return (
              <section key={category} aria-label={category} data-testid="help-category">
                <h3 className="kicker">{category}</h3>
                <ul className="list">
                  {articles.map((article) => (
                    <ArticleRow key={article.slug} article={article} />
                  ))}
                </ul>
              </section>
            );
          })}
          <ToursSection />
        </>
      )}
    </>
  );
}

/** Un article : fil d'Ariane, titre, résumé, lancement du tour guidé lié, corps, articles de la même catégorie. */
function HelpArticleView({ article }: { article: HelpArticle }) {
  const progress = useTutorialProgress();
  const tour = article.tutorial ? TOURS[article.tutorial] : undefined;
  const related = articlesOf(article.category).filter((candidate) => candidate.slug !== article.slug);
  return (
    <article data-testid="help-article" data-article={article.slug}>
      <p className="kicker help-crumbs">
        <Link to={{ name: "help" }} className="btn-text" data-testid="help-back">
          ← Aide
        </Link>
        {" · "}
        {article.category}
      </p>
      <h2 className="page-title" data-testid="help-article-title">
        {article.title}
      </h2>
      <p className="page-meta">{article.summary}</p>
      {tour && (
        <div className="help-article-tour" data-testid="help-article-tour-box">
          <p className="row__name">{tour.title}</p>
          <p className="row__meta">{tour.summary}</p>
          <TourStartButton tour={tour} status={progress?.get(tour.key)} testId="help-article-tour" />
        </div>
      )}
      <HelpMarkdown body={article.body} />
      {related.length > 0 && (
        <section aria-labelledby="help-related-title" data-testid="help-related">
          <h3 id="help-related-title" className="kicker">
            Dans la même catégorie
          </h3>
          <ul className="list">
            {related.map((candidate) => (
              <ArticleRow key={candidate.slug} article={candidate} />
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function ArticleNotFound({ slug }: { slug: string }) {
  return (
    <div data-testid="help-not-found">
      <h2 className="not-found__title">Article introuvable</h2>
      <p className="not-found__body">Aucun article de l'aide ne répond à l'adresse « {slug} ».</p>
      <p>
        <Link to={{ name: "help" }} className="btn-ghost" data-testid="help-not-found-back">
          Retour à l'aide →
        </Link>
      </p>
    </div>
  );
}

/** Sommaire du bureau : les thèmes et leurs articles, l'article ouvert marqué. */
function HelpToc({ current }: { current: string | undefined }) {
  return (
    <nav aria-label="Sommaire de l'aide" className="help-toc" data-testid="help-toc">
      <Link to={{ name: "help" }} className="help-toc__home" current={current === undefined} data-testid="help-toc-home">
        Toutes les rubriques
      </Link>
      {HELP_CATEGORIES.map((category) => (
        <div key={category}>
          <p className="kicker">{category}</p>
          <ul className="help-toc__list">
            {articlesOf(category).map((article) => (
              <li key={article.slug}>
                <Link to={{ name: "help", article: article.slug }} className="help-toc__link" current={current === article.slug}>
                  {article.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Centre d'aide (Lot 19, D1, D2) : `#/aide` (recherche, thèmes, tours guidés) et
 * `#/aide/<article>`. Les articles sont dans l'application (`articles/`), la page
 * ne fait aucun appel serveur et se lit hors ligne. Au bureau, un sommaire
 * accompagne la page ; au téléphone, l'accueil de l'aide fait le sommaire.
 */
export function HelpPage({ article }: { article?: string }) {
  const isDesktop = useIsDesktop();
  const found = findArticle(article);

  // Une adresse d'article vers une autre ne remonte pas la page toute seule.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [article]);

  const content =
    article === undefined ? (
      <HelpHome />
    ) : found ? (
      <HelpArticleView article={found} />
    ) : (
      <ArticleNotFound slug={article} />
    );

  return (
    <div className="page help-page" data-testid="help-page">
      {/* Sur un article, son titre est celui de la page. */}
      {article === undefined && (
        <div>
          <h2 className="page-title" data-testid="help-title">
            Aide
          </h2>
          <p className="page-meta">{plural(HELP_ARTICLES.length, "article")} · lisibles sans réseau</p>
        </div>
      )}
      {isDesktop ? (
        <div className="help-grid">
          <HelpToc current={article} />
          <div className="help-main">{content}</div>
        </div>
      ) : (
        content
      )}
    </div>
  );
}
