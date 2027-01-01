import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  CardsIcon,
  HouseIcon,
  MagnifyingGlassIcon,
  QuestionIcon,
  StackIcon,
  TrophyIcon,
  WarningCircleIcon,
  WifiSlashIcon,
} from "@phosphor-icons/react";
import { Link } from "./app/Link";
import { navigate, useRoute, type Route } from "./app/routes";
import { Kbd } from "./components/Kbd";
import { ShortcutsLegend } from "./components/ShortcutsLegend";
import { useIsDesktop } from "./components/useIsDesktop";
import { useKeyboardShortcuts, type ShortcutBinding } from "./components/useKeyboardShortcuts";
import { GlobalSearchField } from "./features/search/GlobalSearchField";
import { focusSearch } from "./features/search/globalSearch";
import { AccountMenu } from "./features/auth/AccountMenu";
import { ReconnectBanner } from "./features/auth/ReconnectBanner";
import { CatalogProvider } from "./features/catalog/CatalogProvider";
import { CopiedVdbLinkIntake } from "./features/decks/vdb/CopiedVdbLinkIntake";
import { GameLinkIntake } from "./features/games/GameLinkIntake";
import { AppUpdateDialog } from "./features/sync/AppUpdateDialog";
import { SyncStatusBar } from "./features/sync/SyncStatusBar";
import { ScanSharingNotice } from "./features/scan/ScanSharingNotice";
import { ScansProvider } from "./features/scan/ScansProvider";
import { TourProvider } from "./features/tour/TourProvider";
import { useTour } from "./features/tour/TourContext";
import { t } from "./i18n";
import { useConnectivity, useSyncStatus } from "./offline/react";

// Composants de page chargés à la demande (un chunk par route), plutôt qu'en
// import statique : le bundle initial n'embarque alors que la coquille
// (`App`, nav, offline) et charge la page voulue au premier affichage de sa
// route. Le service worker précache malgré tout chaque chunk en entier dès
// l'installation (`vite.config.ts`, `globPatterns` porte sur tous les `.js`
// de `dist/`, qu'ils viennent d'un `import()` dynamique ou non) : l'app shell
// reste utilisable hors ligne sans dépendre d'un chunk encore jamais chargé
// en ligne. Exports nommés (pas de `export default`) : chaque fabrique
// explicite le nom affiché par React DevTools / les messages d'erreur.
const HomePage = lazy(() => import("./features/home/HomePage").then((m) => ({ default: m.HomePage })));
const StockPage = lazy(() => import("./features/stock/StockPage").then((m) => ({ default: m.StockPage })));
const DecksPage = lazy(() => import("./features/decks/DecksPage").then((m) => ({ default: m.DecksPage })));
const DeckDetailPage = lazy(() =>
  import("./features/decks/DeckDetailPage").then((m) => ({ default: m.DeckDetailPage })),
);
const GamesPage = lazy(() => import("./features/games/GamesPage").then((m) => ({ default: m.GamesPage })));
const GameDetailPage = lazy(() =>
  import("./features/games/GameDetailPage").then((m) => ({ default: m.GameDetailPage })),
);
const TournamentsPage = lazy(() =>
  import("./features/games/TournamentsPage").then((m) => ({ default: m.TournamentsPage })),
);
const TournamentDetailPage = lazy(() =>
  import("./features/games/TournamentDetailPage").then((m) => ({ default: m.TournamentDetailPage })),
);
const TournamentReportPage = lazy(() =>
  import("./features/report/TournamentReportPage").then((m) => ({ default: m.TournamentReportPage })),
);
const DeckChecklistPage = lazy(() =>
  import("./features/decks/checklist/DeckChecklistPage").then((m) => ({ default: m.DeckChecklistPage })),
);
const BilanPage = lazy(() => import("./features/analysis/BilanPage").then((m) => ({ default: m.BilanPage })));
const DeckVersionPage = lazy(() =>
  import("./features/decks/DeckVersionPage").then((m) => ({ default: m.DeckVersionPage })),
);
const ComparePage = lazy(() => import("./features/share/ComparePage").then((m) => ({ default: m.ComparePage })));
const NotebookPage = lazy(() => import("./features/games/NotebookPage").then((m) => ({ default: m.NotebookPage })));
const SyncPage = lazy(() => import("./features/sync/SyncPage").then((m) => ({ default: m.SyncPage })));
const SearchPage = lazy(() => import("./features/search/SearchPage").then((m) => ({ default: m.SearchPage })));
const AccountPage = lazy(() => import("./features/auth/AccountPage").then((m) => ({ default: m.AccountPage })));
const StudyPage = lazy(() => import("./features/study/StudyPage").then((m) => ({ default: m.StudyPage })));
const HelpPage = lazy(() => import("./features/help/HelpPage").then((m) => ({ default: m.HelpPage })));

const ReleaseJournalPage = lazy(() =>
  import("./features/sync/ReleaseJournalPage").then((m) => ({ default: m.ReleaseJournalPage })),
);

// Préchauffe les quatre autres chunks de page dès l'évaluation de ce module
// (en parallèle du tout premier rendu, pas après lui) : un `import()` d'un
// spécificateur déjà résolu ne refait jamais de requête réseau, il rend
// aussitôt le module déjà en cache du graphe de modules du navigateur. Ce
// préchauffement s'exécute pendant que l'app est forcément en ligne (son tout
// premier instant de vie) ; sans lui, une navigation vers une route jamais
// visitée, juste après une coupure réseau survenue tôt, resterait bloquée sur
// le fallback de `<Suspense>` : la toute première page chargée par un
// navigateur n'est **jamais** contrôlée par son service worker (seules les
// visites suivantes le sont, cf. spec Service Worker), donc rien ne peut
// servir ce chunk depuis le precache tant que ce contrôle n'a pas eu lieu, et
// couper le réseau avant cet instant ne laisse alors plus aucune source pour
// le récupérer. Régression trouvée en vérifiant ce lot avec le vrai back
// (`tests/e2e-real/acquisition.spec.ts`, qui coupe le réseau juste après le
// premier chargement) : les quatre projets Playwright sans ce préchauffement
// échouaient sur la première navigation suivant la coupure. Échecs ignorés
// ici (`.catch(() => {})`) : un `import()` resté sans réseau du tout (app
// ouverte hors ligne dès le départ) laisse `React.lazy` échouer à la
// navigation réelle — ce rejet est définitif pour la durée de vie du module
// (`React.lazy` mémorise la promesse, il ne la relance pas de lui-même), d'où
// le filet `RouteErrorBoundary` ci-dessous plutôt qu'un simple pari sur un
// nouvel essai inexistant.
for (const importRoute of [
  () => import("./features/home/HomePage"),
  () => import("./features/stock/StockPage"),
  () => import("./features/decks/DecksPage"),
  () => import("./features/decks/DeckDetailPage"),
  () => import("./features/games/GamesPage"),
  () => import("./features/games/GameDetailPage"),
  () => import("./features/games/TournamentsPage"),
  () => import("./features/games/TournamentDetailPage"),
  () => import("./features/report/TournamentReportPage"),
  () => import("./features/games/NotebookPage"),
  () => import("./features/analysis/BilanPage"),
  () => import("./features/decks/DeckVersionPage"),
  () => import("./features/decks/checklist/DeckChecklistPage"),
  () => import("./features/share/ComparePage"),
  () => import("./features/sync/SyncPage"),
  () => import("./features/search/SearchPage"),
  () => import("./features/auth/AccountPage"),
  () => import("./features/help/HelpPage"),
  () => import("./features/study/StudyPage"),
  () => import("./features/sync/ReleaseJournalPage"),
]) {
  importRoute().catch(() => {});
}

/** Les onglets de premier niveau, partagés par `TabBar` et `TopBar`. */
type NavKey = "home" | "stock" | "decks" | "games" | "search";

/**
 * Route active par onglet. Factorisée pour que `TabBar` (< 1024px) et
 * `TopBar` (≥ 1024px) lisent la même logique plutôt que de la dupliquer
 * (`docs/lots/05bis-design-bureau/plan.md`, étape 1). Synchronisation n'est plus un
 * onglet depuis le Lot 12 (A11) : elle s'ouvre depuis l'écran Compte, et sur
 * `#/synchronisation` comme sur `#/compte`, aucun onglet n'est surligné, aux
 * deux largeurs.
 */
function navActive(route: Route): Record<NavKey, boolean> {
  return {
    home: route.name === "home",
    stock: route.name === "stock",
    decks:
      route.name === "decks" ||
      route.name === "deck" ||
      route.name === "deckVersion" ||
      route.name === "deckChecklist" ||
      route.name === "compare",
    // Parties : actif sur toutes les routes parties, tournois et carnet.
    games:
      route.name === "games" ||
      route.name === "game" ||
      route.name === "tournaments" ||
      route.name === "tournament" ||
      route.name === "tournamentReport" ||
      route.name === "bilan" ||
      route.name === "notebook",
    search: route.name === "search",
  };
}

/**
 * Fallback de `<Suspense>` pendant le chargement du chunk d'une page
 * (`React.lazy`, ci-dessus). Chaque chunk est précaché par le service worker
 * au même titre que le reste de l'app shell (`vite.config.ts`, `globPatterns`
 * couvre tous les `.js` de `dist/`) : passé le tout premier chargement en
 * ligne, l'affichage est quasi instantané depuis le cache. On garde donc un
 * indicateur minimal plutôt que le squelette complet de `LoadingState` (pensé
 * pour une lecture IndexedDB qui prend un instant perceptible, `docs/lots/05-design-mobile/decisions.md`) :
 * un squelette détaillé pour un chargement qui dure quelques millisecondes
 * ferait plus de bruit visuel qu'il n'aiderait. `data-testid="route-loading"`
 * sert de repère stable au banc d'essai vitest (`tests/unit/ui/harness.tsx`)
 * pour attendre la fin du chargement du chunk sans connaître la page ciblée.
 */
function RouteLoading() {
  return (
    <div className="loading-state" aria-busy="true" aria-label={t("common.loadingPage")} data-testid="route-loading">
      <p className="loading-caption">{t("common.loading")}</p>
    </div>
  );
}

/**
 * Filet pour l'échec d'un chunk de route (`React.lazy`, ci-dessus). Le
 * préchauffement couvre le cas normal, mais pas celui où l'app s'ouvre déjà
 * hors ligne (ou perd le réseau avant que le préchauffement n'ait eu le temps
 * d'aboutir) et où l'utilisateur navigue vers une route jamais chargée : la
 * promesse d'`import()` rejette, et `React.lazy` la **mémorise** — elle ne se
 * relance pas d'elle-même à la navigation suivante, contrairement à ce
 * qu'on pourrait attendre. Sans `ErrorBoundary` (aucune n'existait avant ce
 * lot), ce rejet remonte jusqu'à React et démonte tout l'arbre : écran blanc,
 * y compris la coquille hors-ligne que ce lot est censé garantir (CLAUDE.md
 * §3). Ce composant garde donc un message actionnable, local à la zone de
 * contenu, plutôt que de laisser l'erreur se propager ; recharger relance
 * l'évaluation du module et retente les cinq chunks depuis zéro.
 */
class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state: { failed: boolean } = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="page" data-testid="route-load-error">
          <p className="error-text" role="alert">
            {t("common.pageLoadError")}
          </p>
          <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>
            {t("common.reload")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <HomePage />;
    case "stock":
      return <StockPage intent={route.intent} inventory={route.inventory} />;
    case "decks":
      return <DecksPage intent={route.intent} filter={route.filter} list={route.list} />;
    case "deck":
      return <DeckDetailPage key={route.key} deckKey={route.key} />;
    case "deckChecklist":
      return <DeckChecklistPage key={route.key} deckKey={route.key} />;
    case "games":
      return <GamesPage intent={route.intent} />;
    case "game":
      return <GameDetailPage key={route.key} gameKey={route.key} />;
    case "tournaments":
      return <TournamentsPage />;
    case "tournament":
      return <TournamentDetailPage key={route.key} tournamentKey={route.key} />;
    case "tournamentReport":
      return <TournamentReportPage key={route.key} tournamentKey={route.key} />;
    case "bilan":
      // Le deck de l'adresse n'est lu qu'au montage ; une clé le remonte quand on vient d'un autre deck.
      return <BilanPage key={route.deck ?? "all"} initialDeck={route.deck ?? null} />;
    case "deckVersion":
      return <DeckVersionPage key={`${route.key}/${route.number}`} deckKey={route.key} number={route.number} />;
    case "compare":
      return <ComparePage key={`${route.key}/${route.token}/${route.revision ?? ""}`} deckKey={route.key} token={route.token} revision={route.revision} />;
    case "notebook":
      return <NotebookPage />;
    case "sync":
      return <SyncPage />;
    case "account":
      return <AccountPage />;
    case "study":
      return <StudyPage />;
    case "help":
      return <HelpPage article={route.article} />;
    case "releases":
      return <ReleaseJournalPage />;
    case "search":
      // Pas de `key` sur le deck : la page réécrit elle-même `q` et `deck` dans l'adresse
      // (`replaceState`), et `useRoute` relit l'adresse à chaque rendu. Une clé tirée du
      // deck remonterait la page, filtres perdus, dès qu'on choisit ou retire le deck cible.
      // `q` et `deck` ne sont lus qu'au montage.
      return <SearchPage initialQuery={route.q} deck={route.deck} />;
    case "not-found":
      return (
        <div className="page" data-testid="not-found">
          <h2 className="not-found__title">{t("common.notFoundTitle")}</h2>
          <p className="not-found__body">{t("common.notFoundBody")}</p>
          <p>
            <Link to={{ name: "home" }} className="btn-ghost">
              {t("common.backHome")}
            </Link>
          </p>
        </div>
      );
  }
}

/** Tab bar fixe en bas (< 1024px) : Accueil, Collection, Decks, Parties, Chercher. */
function TabBar({ route }: { route: Route }) {
  const status = useSyncStatus();
  const active = navActive(route);
  const rejectedLabel = t("common.rejectedOperations", { count: status.rejected });

  return (
    <nav aria-label={t("common.mainNavigation")} className="tabbar">
      <Link
        to={{ name: "home" }}
        current={active.home}
        className="tabbar__item"
        data-testid="nav-home"
      >
        <HouseIcon size={22} weight={active.home ? "fill" : "regular"} />
        <span>{t("common.navHome")}</span>
        {status.rejected > 0 && <span className="tabbar__badge" aria-label={rejectedLabel} />}
      </Link>
      <Link to={{ name: "stock" }} current={active.stock} className="tabbar__item" data-testid="nav-stock" data-tour="nav-stock">
        <StackIcon size={22} weight={active.stock ? "fill" : "regular"} />
        <span>{t("common.navCollection")}</span>
      </Link>
      <Link to={{ name: "decks" }} current={active.decks} className="tabbar__item" data-testid="nav-decks" data-tour="nav-decks">
        <CardsIcon size={22} weight={active.decks ? "fill" : "regular"} />
        <span>{t("common.navDecks")}</span>
      </Link>
      <Link to={{ name: "games" }} current={active.games} className="tabbar__item" data-testid="nav-games" data-tour="nav-games">
        <TrophyIcon size={22} weight={active.games ? "fill" : "regular"} />
        <span>{t("common.navGames")}</span>
      </Link>
      <Link to={{ name: "search" }} current={active.search} className="tabbar__item" data-testid="nav-search" data-tour="nav-search">
        <MagnifyingGlassIcon size={22} weight={active.search ? "fill" : "regular"} />
        <span>{t("common.navSearch")}</span>
      </Link>
    </nav>
  );
}

const TOP_NAV_ITEMS: Array<{
  key: NavKey;
  route: Route;
  label: string;
  /** Seconde touche du chord `G` + …, réutilisée telle quelle par `NAV_SHORTCUT_BINDINGS`. */
  chordKey: string;
  testId: string;
}> = [
  { key: "home", route: { name: "home" }, label: t("common.navHome"), chordKey: "a", testId: "topnav-home" },
  { key: "stock", route: { name: "stock" }, label: t("common.navCollection"), chordKey: "c", testId: "topnav-stock" },
  { key: "decks", route: { name: "decks" }, label: t("common.navDecks"), chordKey: "d", testId: "topnav-decks" },
  { key: "games", route: { name: "games" }, label: t("common.navGames"), chordKey: "p", testId: "topnav-games" },
];

/**
 * Raccourcis de navigation `G` puis `A/C/D/P/S` (handoff bureau, § « Style kbd »), seul
 * comportement de raccourci câblé de bout en bout à l'étape 2 du Lot 5bis
 * (`docs/lots/05bis-design-bureau/plan.md`) : c'est le seul dont la cible (une route existante)
 * est déjà livrée. `/`, `N`, `V`, `?`, `⌘↵`/`Ctrl↵` restent non câblés (voir `App`
 * ci-dessous) ; `Échap` reste porté localement par `Sheet.tsx`, pas ici (idem).
 *
 * Table dérivée de `TOP_NAV_ITEMS` plutôt que dupliquée : le libellé affiché dans
 * `TopBar` (`Kbd`) et le comportement réel restent la même source. `G S` ouvre
 * toujours Synchronisation, sortie de la barre au Lot 12 (A11) mais gardée au
 * clavier.
 */
const NAV_SHORTCUT_BINDINGS: ShortcutBinding[] = [
  ...TOP_NAV_ITEMS.map((item) => ({
    keys: ["g", item.chordKey],
    onTrigger: () => navigate(item.route),
    legend: item.label,
  })),
  { keys: ["g", "s"], onTrigger: () => navigate({ name: "sync" }), legend: t("common.navSync") },
];

/**
 * Entrée « Aide » de la coquille (Lot 19, D2, I1) : une icône vers `#/aide`, dans
 * `.shell-bar` au téléphone et dans la barre haute au bureau. Sans libellé visible,
 * pour ne pas charger la barre ; `aria-label` et `title` la nomment. Elle porte
 * l'ancrage `data-tour="help-link"` du tutoriel « Découvrir l'application ».
 */
function HelpEntry({ current, testId }: { current: boolean; testId: string }) {
  return (
    <Link
      to={{ name: "help" }}
      current={current}
      className="help-entry"
      aria-label={t("common.help")}
      title={t("common.help")}
      data-testid={testId}
      data-tour="help-link"
    >
      <QuestionIcon size={18} weight={current ? "fill" : "regular"} aria-hidden="true" />
    </Link>
  );
}

/**
 * État du réseau, `role="status"` : unique dans le DOM (les e2e et
 * `App.test.tsx` en dépendent). `App` le rend dans la barre haute au bureau,
 * dans `.shell-bar` au mobile, jamais aux deux endroits.
 */
function NetworkStatus({ online }: { online: boolean }) {
  return (
    <p className="shell-bar__status" role="status" data-online={online}>
      {!online && <WifiSlashIcon size={14} weight="fill" />}
      {online ? t("common.online") : t("common.offline")}
    </p>
  );
}

/**
 * Barre haute bureau (≥ 1024px, `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`) :
 * remplace visuellement la barre d'onglets basse (masquée par la media query
 * de `index.css`). Les deux composants restent montés en permanence — c'est
 * le CSS qui tranche laquelle s'affiche, pas React — pour ne pas dépendre
 * d'une lecture de largeur de fenêtre ici ; leurs `data-testid` ne se
 * recouvrent jamais (`nav-*` pour la tab bar, `topnav-*` ici) pour rester
 * distinguables par les tests indépendamment de ce que CSS masque.
 *
 * Les kbd affichés restent un gabarit visuel porté par ce composant ; l'écoute des
 * touches (`G` puis `A/C/D/P/S`) est câblée dans `App` via `useKeyboardShortcuts`
 * (étape 2 du Lot 5bis, `docs/lots/05bis-design-bureau/plan.md`), pas ici, pour que la
 * navigation clavier fonctionne quel que soit l'écran affiché et pas seulement quand
 * `TopBar` a le focus. Le champ de recherche global, retiré au Lot 5c faute
 * de cible, revient avec Chercher (D3) : `GlobalSearchField`.
 */
function TopBar({
  route,
  online,
  isDesktop,
  onShowShortcuts,
}: {
  route: Route;
  online: boolean;
  isDesktop: boolean;
  onShowShortcuts: () => void;
}) {
  const status = useSyncStatus();
  const active = navActive(route);

  const problems: string[] = [];
  if (status.rejected > 0) problems.push(t("common.rejectedCount", { count: status.rejected }));
  if (!status.online && status.pending > 0) problems.push(t("common.offlineLower"));
  else if (status.lastError) problems.push(t("common.serverUnreachableLower"));
  const hasProblem = problems.length > 0;

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <Link to={{ name: "home" }} className="topbar__brand">
          {/* i18n-ignore: product name */}
          <span className="topbar__brand-name">Gurchon Hall</span>
          {/* i18n-ignore: game name */}
          <span className="topbar__brand-kicker">VTES</span>
        </Link>

        {/* Les deux barres restent montées ensemble (CSS seul tranche laquelle
            s'affiche) : un libellé distinct de celui de `TabBar` évite deux
            repères de navigation au même nom pour les lecteurs d'écran et les
            tests, même si `display: none` retire déjà l'une des deux de
            l'arbre d'accessibilité dans un vrai navigateur. */}
        <nav aria-label={t("common.topNavigation")} className="topbar__nav">
          {TOP_NAV_ITEMS.map((item) => (
            <Link
              key={item.key}
              to={item.route}
              current={active[item.key]}
              className="topbar__tab"
              data-testid={item.testId}
              data-tour={`nav-${item.key}`}
              aria-keyshortcuts={`g ${item.chordKey}`}
            >
              {item.label}
              <Kbd>{`G ${item.chordKey.toUpperCase()}`}</Kbd>
            </Link>
          ))}
        </nav>

        <div className="topbar__actions">
          {hasProblem && (
            <Link to={{ name: "sync" }} className="topbar__alert" data-testid="topbar-sync-alert">
              <WarningCircleIcon size={14} weight="fill" />
              {problems.join(" · ")}
            </Link>
          )}
          {/* Champ global (lot Chercher, D3, P8) : il ouvre Chercher avec le texte saisi ;
              sur Chercher, il désigne le champ de la page. */}
          <GlobalSearchField onSearchPage={route.name === "search"} />
          {/* Lot 12, écart 2 du handoff (d36) : l'état du réseau puis le menu du
              compte remontent ici, et `.shell-bar` disparaît au bureau. */}
          {isDesktop && (
            <>
              <HelpEntry current={route.name === "help"} testId="topbar-help" />
              <NetworkStatus online={online} />
              <AccountMenu variant="menu" current={route.name === "account" || route.name === "releases"} onShowShortcuts={onShowShortcuts} />
            </>
          )}
        </div>
      </div>
    </header>
  );
}

const openDialog = () => document.querySelector('[role="dialog"]') !== null;

const SLASH_BINDING = (onSearchPage: boolean): ShortcutBinding => ({
  keys: ["/"],
  onTrigger: () => focusSearch(onSearchPage),
  ignoreTarget: openDialog,
  legend: t("common.shortcutSearch"),
});

/**
 * Coquille de l'application. Doit être rendue sous `<VtesOfflineProvider>` :
 * tout ce qu'elle affiche vient d'IndexedDB (lectures locales), et toute
 * saisie passe par la file d'écritures. Aucune route n'attend le réseau.
 */
function AppShell() {
  const online = useConnectivity();
  const { activeKey: tourKey } = useTour();
  const route = useRoute();
  const isDesktop = useIsDesktop();
  const mainRef = useRef<HTMLElement>(null);

  // Raccourcis globaux (handoff bureau, § « Style kbd ») : seule la navigation
  // `G` puis `A/C/D/P/S` est câblée à l'étape 2 du Lot 5bis. Le reste de la liste du
  // handoff est explicitement laissé de côté ici, pas oublié :
  //  - `Échap` et `⌘↵`/`Ctrl↵` restent gérés **localement** par chaque instance de
  //    `Sheet` (décidé à l'étape 3, `docs/lots/05bis-design-bureau/plan.md`) : chaque feuille
  //    connaît déjà son `onClose` (et, pour `⌘↵`, son éventuelle action primaire) par
  //    ses props, alors qu'`App.tsx` ne sait pas quelles feuilles sont ouvertes — un
  //    registre global ici demanderait de faire remonter cet état sans bénéfice
  //    mesurable. `Sheet.tsx` n'a plus son propre écouteur `keydown` maison depuis
  //    cette étape : il appelle `useKeyboardShortcuts` comme ici, une instance par
  //    feuille ouverte, coexistant sans conflit avec celle-ci (voir le hook) ;
  //  - `?` (aide) : laissé de côté au Lot 5bis, câblé au Lot 12 (P8) ci-dessous ;
  //  - `/` (focus recherche), `N` (nouveau), `V` (verser un produit) : leurs cibles
  //    (champ de recherche fonctionnel, panneaux bureau concrets) arrivent aux étapes
  //    7, 9, 10 du Lot 5bis (`docs/lots/05bis-design-bureau/plan.md`).
  useKeyboardShortcuts(NAV_SHORTCUT_BINDINGS, { scope: "global" });

  // `/` (lot Chercher, D3, P8) : un seul à la fois. Il focalise le champ global, ou
  // celui de la page sur Chercher ; inerte dans un champ (comportement par défaut du
  // hook) et tant qu'une feuille est ouverte. Coupé sur le deckbuilder, où `/` reste
  // au picker (`AddDeckCardForm`).
  useKeyboardShortcuts([SLASH_BINDING(route.name === "search")], { enabled: route.name !== "deck", scope: "global" });

  // `?` (Lot 12, P8) : la légende des raccourcis, au bureau seulement (un
  // téléphone n'a pas de clavier, verdict du Lot 5c). Inerte dans un champ et
  // tant qu'une feuille est ouverte ; la légende ouverte se ferme par `?` ou
  // Échap. Passer sous 1024 px la referme.
  const [legendOpen, setLegendOpen] = useState(false);
  useKeyboardShortcuts(
    [{ keys: ["?"], onTrigger: () => setLegendOpen(true), ignoreTarget: openDialog, legend: t("common.shortcutLegend") }],
    { enabled: isDesktop, scope: "global" },
  );

  // Après une navigation, le focus va au contenu : sans cela, un utilisateur au
  // clavier ou au lecteur d'écran reste sur le lien qu'il vient d'activer.
  const routeId =
    route.name === "deck" || route.name === "deckChecklist" || route.name === "game" || route.name === "tournament" || route.name === "tournamentReport"
      ? `${route.name}:${route.key}`
      : route.name === "help"
        ? `help:${route.article ?? ""}`
        : route.name;
  const previousId = useRef(routeId);
  useEffect(() => {
    if (previousId.current !== routeId) {
      previousId.current = routeId;
      // Un tutoriel en cours garde le focus sur sa carte : c'est elle que le clavier et le lecteur d'écran suivent.
      if (tourKey === null) mainRef.current?.focus();
    }
  }, [routeId, tourKey]);

  return (
    <CatalogProvider>
      <GameLinkIntake />
      <CopiedVdbLinkIntake />
      <div className="app-shell">
        <a
          className="skip-link"
          href="#contenu"
          onClick={(e) => {
            e.preventDefault();
            mainRef.current?.focus();
          }}
        >
          {t("common.skipToContent")}
        </a>

        <TopBar route={route} online={online} isDesktop={isDesktop} onShowShortcuts={() => setLegendOpen(true)} />

        {/* Sous 1024px, seule barre de chrome au-dessus du contenu : marque, nom du
            compte (entrée vers l'écran Compte) et état du réseau. À partir de 1024px,
            la barre haute porte la marque, l'état du réseau et le menu du compte
            (Lot 12, écart 2), et index.css masque `.shell-bar` ; le titre y reste pour
            les e2e mobiles qui le cherchent par son rôle. */}
        <div className="shell-bar">
          {/* Le titre reste un `<h1>` (les e2e le cherchent par son rôle) ; le lien
              à l'intérieur ramène à l'Atelier, comme `.topbar__brand` au bureau. */}
          <h1 className="shell-bar__brand">
            <Link to={{ name: "home" }} className="shell-bar__brand-link" data-testid="shell-brand-home" /* i18n-ignore: product name */>
              Gurchon Hall
            </Link>
          </h1>
          {!isDesktop && (
            <div className="shell-bar__end">
              <HelpEntry current={route.name === "help"} testId="shell-help" />
              <AccountMenu variant="bar" current={route.name === "account" || route.name === "releases"} />
              <NetworkStatus online={online} />
            </div>
          )}
        </div>

        {/* Bandeau de la coquille, dans la colonne de la page, masqué par CSS
            quand il ne s'affiche pas (`:empty`) : la reconnexion (Lot 6),
            visible sur toutes les pages, pas bloquante (la file peut rester
            utilisable hors ligne pendant ce temps, P3), rendue seulement si le
            moteur est en pause faute d'authentification. La nouvelle version,
            en bandeau ici jusqu'au 2026-12-09, est désormais une popup (plus bas). */}
        <div className="shell-banners">
          <ReconnectBanner />
        </div>

        {/* Toujours monté (identifiant unique dans le DOM), visuellement masqué :
            l'état de synchronisation détaillé vit sur la page dédiée
            (`#/synchronisation`), ouverte depuis l'écran Compte (Lot 12, A11). */}
        <div className="sr-only">
          <SyncStatusBar />
        </div>

        <main id="contenu" ref={mainRef} tabIndex={-1}>
          <RouteErrorBoundary>
            <Suspense fallback={<RouteLoading />}>
              <ScansProvider>
                <Page route={route} />
              </ScansProvider>
            </Suspense>
          </RouteErrorBoundary>
        </main>

        <TabBar route={route} />
      </div>
      {legendOpen && isDesktop && <ShortcutsLegend route={route} onClose={() => setLegendOpen(false)} />}
      {/* Popup « nouvelle version » (Lot 12, P5) : les notes de la release qui
          attend, puis « Mettre à jour ». */}
      <AppUpdateDialog />
      <ScanSharingNotice />
    </CatalogProvider>
  );
}

/** La coquille, sous le fournisseur du tutoriel en cours (Lot 19) : sa carte se pose à côté de la page. */
function App() {
  return (
    <TourProvider>
      <AppShell />
    </TourProvider>
  );
}

export default App;
