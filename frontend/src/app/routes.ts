import { useSyncExternalStore } from "react";
import type { DeckKey, GameKey, InventoryKey, ResourceKey } from "../offline/vtes";
import { gameLinkQueryOfHash } from "../features/games/gameLink";
import { SHARE_TOKEN_PATTERN } from "../features/share/publicListRoute";

/**
 * Routage à hash (`#/collection`, `#/decks`, `#/decks/<clé>`).
 *
 * Le hash n'est jamais envoyé au serveur : une route cliente ne peut donc pas
 * entrer en collision avec une ressource de l'API (`/decks`, `/stock`…), que le
 * service worker exclut du fallback de navigation (`offline/apiRoutes.ts`).
 * Rechargée hors ligne, l'adresse `/#/decks` retombe sur `/`, servi par le
 * precache, puis le routeur lit le hash.
 *
 * Intention d'ouverture (Lot 5c, étape 5) : les raccourcis de l'Atelier
 * (« Nouveau deck », « Ajouter une carte », « Verser un produit ») ouvrent la
 * feuille annoncée à l'arrivée sur l'écran. L'intention voyage dans la query du
 * hash (`#/collection?action=ajouter`), donc jamais jusqu'au serveur ni dans le
 * chemin. Elle est **consommée une fois** : la page l'applique puis la retire de
 * l'adresse avec `consumeIntent` (`history.replaceState`, qui remplace l'entrée
 * courante sans en ajouter ni émettre `hashchange`). Un rechargement ou un
 * retour arrière retombe donc sur l'adresse nue, sans rouvrir la feuille.
 */
export type StockIntent = "add" | "bundle";
/**
 * Filtre par rangement de la Collection (Lot 14, D1) : `#/collection?rangement=<id>`
 * (un rangement du serveur, `<id>` numérique, « Non rangé » compris),
 * `rangement=ref:<uuid>` pour un rangement créé hors ligne, `rangement=decks` pour
 * « Dans un deck », `rangement=prets` pour « Mes prêts » (Lot 14b, D8 : le rangement
 * fictif des prêts, valeur interne `"loans"`). Contrairement à l'intention, il reste
 * dans l'adresse : un lien et le retour arrière le gardent.
 */
// `rangement=a-valider`, "scans" inside: “Scans to review” (Lot 22), the scanned cards.
export type StockInventoryParam = InventoryKey | "decks" | "loans" | "scans";
/**
 * `duplicate` et `compare` (Lot 13, D5, A8, A9) portent une liste partagée dans
 * l'adresse (`liste=<jeton>`, `revision=<écarts bruts>`), voir `SharedListRef`.
 */
export type DecksIntent = "new" | "import" | "duplicate" | "compare";
/** Liste partagée visée par une intention ou par l'écran de comparaison ; `revision` brute, jamais décodée ici (A10). */
export interface SharedListRef {
  token: string;
  revision: string | null;
}
export type GamesIntent = "new";
/**
 * Onglet de la liste des decks : `played` (non archivés, actifs et brouillons,
 * l'onglet par défaut), `active`, `draft`, `archived`, `all`. Contrairement à
 * l'intention, il reste dans l'adresse (`#/decks?filtre=actifs`) : un retour
 * arrière depuis un deck retrouve l'onglet, et l'Atelier peut viser le sien.
 */
export type DecksFilter = "played" | "active" | "draft" | "archived" | "all";

export type Route =
  | { name: "home" }
  | { name: "stock"; intent?: StockIntent; inventory?: StockInventoryParam }
  | { name: "decks"; intent?: DecksIntent; filter?: DecksFilter; list?: SharedListRef }
  | { name: "deck"; key: DeckKey }
  | { name: "deckChecklist"; key: DeckKey }
  | ({ name: "compare"; key: DeckKey } & SharedListRef)
  | { name: "deckVersion"; key: DeckKey; number: number }
  | { name: "games"; intent?: GamesIntent }
  | { name: "game"; key: GameKey }
  | { name: "tournaments" }
  | { name: "tournament"; key: ResourceKey }
  | { name: "tournamentReport"; key: ResourceKey }
  | { name: "bilan"; deck?: DeckKey }
  | { name: "notebook" }
  | { name: "sync" }
  | { name: "account" }
  /** Study set of the card scan (Lot 22), for testers and administrators. */
  | { name: "study" }
  /** Centre d'aide (Lot 19, D2) : `#/aide`, ou `#/aide/<article>`. Un article inconnu reste une route valide, la page dit « Article introuvable ». */
  | { name: "help"; article?: string }
  | { name: "releases" }
  | { name: "search"; q?: string; deck?: DeckKey }
  | { name: "not-found" };

const DECK_KEY = /^(?:id:\d+|ref:[A-Za-z0-9-]+)$/;
/** Même forme de clé pour une partie ou un tournoi (`id:<n>` ou `ref:<uuid>`). */
const RESOURCE_KEY = DECK_KEY;

const STOCK_ACTIONS: Record<string, StockIntent> = { ajouter: "add", verser: "bundle" };
const STOCK_ACTION_PARAMS: Record<StockIntent, string> = { add: "ajouter", bundle: "verser" }; // i18n-ignore: URL parameter values
const DECKS_ACTIONS: Record<string, DecksIntent> = {
  nouveau: "new",
  importer: "import",
  dupliquer: "duplicate",
  comparer: "compare",
};
const DECKS_ACTION_PARAMS: Record<DecksIntent, string> = {
  new: "nouveau",
  import: "importer",
  duplicate: "dupliquer",
  compare: "comparer",
};
const GAMES_ACTIONS: Record<string, GamesIntent> = { nouvelle: "new" };
/** `played`, l'onglet par défaut, n'a pas de paramètre : `#/decks` nu. */
const DECKS_FILTERS: Record<string, Exclude<DecksFilter, "played">> = {
  actifs: "active",
  brouillons: "draft",
  archives: "archived",
  tous: "all",
};
const DECKS_FILTER_PARAMS: Record<Exclude<DecksFilter, "played">, string> = {
  active: "actifs",
  draft: "brouillons",
  archived: "archives",
  all: "tous",
};

const INVENTORY_PARAM = /^(?:\d+|ref:[A-Za-z0-9-]+|decks|prets|a-valider)$/;

/** Le rangement filtré d'un hash de Collection ; `undefined` sans paramètre valide. */
function inventoryParamOf(hash: string): StockInventoryParam | undefined {
  const value = new URLSearchParams(hash.split("?")[1] ?? "").get("rangement");
  if (value === null || !INVENTORY_PARAM.test(value)) return undefined;
  if (value === "prets") return "loans";
  if (value === "a-valider") return "scans";
  return (/^\d+$/.test(value) ? `id:${Number(value)}` : value) as StockInventoryParam;
}

/** Route de la Collection : intention d'ouverture et rangement filtré, chacun facultatif. */
function stockRoute(hash: string): Route {
  const route: Route & { name: "stock" } = { name: "stock" };
  const intent = actionOf(hash, STOCK_ACTIONS);
  const inventory = inventoryParamOf(hash);
  if (intent) route.intent = intent;
  if (inventory) route.inventory = inventory;
  return route;
}

function stockHref(route: Route & { name: "stock" }): string {
  const params: string[] = [];
  if (route.inventory === "loans") params.push("rangement=prets");
  else if (route.inventory === "scans") params.push("rangement=a-valider");
  else if (route.inventory) params.push(`rangement=${route.inventory.replace(/^id:/, "")}`);
  if (route.intent) params.push(`action=${STOCK_ACTION_PARAMS[route.intent]}`);
  return params.length > 0 ? `#/collection?${params.join("&")}` : "#/collection";
}

/** Valeur du paramètre `param` du hash, `null` s'il est absent ou inconnu de la table. */
function actionOf<T>(hash: string, table: Record<string, T>, param = "action"): T | null {
  const query = hash.split("?")[1];
  const value = query ? new URLSearchParams(query).get(param) : null;
  return value !== null && Object.hasOwn(table, value) ? table[value] : null;
}

/**
 * Valeur **brute** d'un paramètre de la query du hash (coupée seulement à `&`,
 * jamais décodée) : la révision d'une liste partagée contient des `=` et des `;`
 * que `URLSearchParams` n'a pas à retoucher (Lot 13, C1, A10).
 */
function rawParam(query: string, name: string): string | null {
  for (const part of query.split("&")) {
    if (part.startsWith(`${name}=`)) return part.slice(name.length + 1) || null;
  }
  return null;
}

/** La liste partagée d'un hash (`liste=<jeton>` valide, `revision` brute) ; `null` sans jeton valide. */
function listOf(query: string): SharedListRef | null {
  const token = rawParam(query, "liste");
  if (token === null || !SHARE_TOKEN_PATTERN.test(token)) return null;
  return { token, revision: rawParam(query, "revision") };
}

const LIST_INTENTS: readonly DecksIntent[] = ["duplicate", "compare"];

/**
 * Liste des decks : intention d'ouverture (`action`) et onglet (`filtre`), chacun
 * facultatif. Une intention de liste partagée sans jeton valide est ignorée.
 */
function decksRoute(hash: string): Route {
  const route: Route & { name: "decks" } = { name: "decks" };
  const intent = actionOf(hash, DECKS_ACTIONS);
  const filter = actionOf(hash, DECKS_FILTERS, "filtre");
  const list = listOf(hash.split("?")[1] ?? "");
  if (intent && LIST_INTENTS.includes(intent)) {
    if (list) {
      route.intent = intent;
      route.list = list;
    }
  } else if (intent) route.intent = intent;
  if (filter) route.filter = filter;
  return route;
}

function decksHref(route: Route & { name: "decks" }): string {
  const params: string[] = [];
  if (route.filter && route.filter !== "played") params.push(`filtre=${DECKS_FILTER_PARAMS[route.filter]}`);
  if (route.intent) params.push(`action=${DECKS_ACTION_PARAMS[route.intent]}`);
  if (route.intent && route.list) params.push(...listParams(route.list));
  return params.length > 0 ? `#/decks?${params.join("&")}` : "#/decks";
}

function listParams(list: SharedListRef): string[] {
  return list.revision === null ? [`liste=${list.token}`] : [`liste=${list.token}`, `revision=${list.revision}`];
}

/**
 * Clé de ressource dans l'adresse : `#/decks/id:1` plutôt que `#/decks/id%3A1`.
 * Les deux-points sont permis tels quels dans un fragment ; tout autre caractère
 * réservé reste encodé. La lecture décode toujours, si bien qu'un ancien lien en
 * `%3A` s'ouvre encore.
 */
function keySegment(key: string): string {
  return encodeURIComponent(key).replace(/%3A/gi, ":");
}

function decodeKey(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/**
 * Route Chercher (Lot Chercher) : `q` (texte cherché) et `deck` (deck cible, P12,
 * lu ici mais exploité plus tard) voyagent dans la query du hash. Un `q` vide et
 * un `deck` de forme invalide sont ignorés.
 */
function searchRoute(hash: string): Route {
  const query = hash.split("?")[1];
  const params = new URLSearchParams(query ?? "");
  const q = params.get("q")?.trim();
  const deck = params.get("deck");
  const route: Route & { name: "search" } = { name: "search" };
  if (q) route.q = q;
  if (deck !== null && DECK_KEY.test(deck)) route.deck = deck as DeckKey;
  return route;
}

/** Bilan (Lot 8) : `deck` (filtre sur un deck, « Voir dans le bilan ») voyage dans la query. */
function bilanRoute(hash: string): Route {
  const deck = new URLSearchParams(hash.split("?")[1] ?? "").get("deck");
  return deck !== null && DECK_KEY.test(deck) ? { name: "bilan", deck: deck as DeckKey } : { name: "bilan" };
}

/** Centre d'aide (Lot 19, D2) : `#/aide` ou `#/aide/<article>`, l'article n'étant pas vérifié ici. */
function helpRoute(path: string): Route | null {
  const match = /^\/aide(?:\/([^/]+))?$/.exec(path);
  if (!match) return null;
  return match[1] === undefined ? { name: "help" } : { name: "help", article: decodeKey(match[1]) ?? match[1] };
}

/** Checklist d'assemblage d'un deck (Lot 17, P6) : `#/decks/<clé>/checklist`. */
function checklistRoute(path: string): Route | null {
  const match = /^\/decks\/(.+)\/checklist$/.exec(path);
  if (!match) return null;
  const key = decodeKey(match[1]);
  return key !== null && DECK_KEY.test(key) ? { name: "deckChecklist", key: key as DeckKey } : null;
}

/** Liste d'une version jouée (Lot 8) : `#/decks/<clé>/versions/<n>`. */
function deckVersionRoute(path: string): Route | null {
  const match = /^\/decks\/(.+)\/versions\/(\d+)$/.exec(path);
  if (!match) return null;
  const key = decodeKey(match[1]);
  const number = Number(match[2]);
  if (key === null || !DECK_KEY.test(key) || number < 1) return null;
  return { name: "deckVersion", key: key as DeckKey, number };
}

/** Écran de comparaison (Lot 13, D5, A9) : `#/decks/<clé>/comparer/<jeton>[?revision=…]`. */
function compareRoute(path: string, hash: string): Route | null {
  const match = /^\/decks\/(.+)\/comparer\/([^/]+)$/.exec(path);
  if (!match) return null;
  const key = decodeKey(match[1]);
  if (key === null || !DECK_KEY.test(key) || !SHARE_TOKEN_PATTERN.test(match[2])) return null;
  return { name: "compare", key: key as DeckKey, token: match[2], revision: rawParam(hash.split("?")[1] ?? "", "revision") };
}

/** The screens whose address carries neither key nor parameter. */
const FIXED_ROUTES = new Map<string, Route>([
  ["/tournois", { name: "tournaments" }],
  ["/carnet", { name: "notebook" }],
  ["/synchronisation", { name: "sync" }],
  ["/compte", { name: "account" }],
  ["/compte/versions", { name: "releases" }],
  ["/etude", { name: "study" }],
]);

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?")[0].replace(/\/+$/, "");
  if (path === "" || path === "/") return { name: "home" };
  if (path === "/collection") return stockRoute(hash);
  if (path === "/decks") return decksRoute(hash);
  if (path === "/parties") { // i18n-ignore: URL paths, identical in every language
    const intent = actionOf(hash, GAMES_ACTIONS);
    return intent ? { name: "games", intent } : { name: "games" };
  }
  const fixed = FIXED_ROUTES.get(path);
  if (fixed) return fixed;
  if (path === "/chercher") return searchRoute(hash); // i18n-ignore: URL path
  if (path === "/bilan") return bilanRoute(hash);
  const help = helpRoute(path);
  if (help) return help;
  const checklist = checklistRoute(path);
  if (checklist) return checklist;
  const version = deckVersionRoute(path);
  if (version) return version;
  const compare = compareRoute(path, hash);
  if (compare) return compare;
  const match = /^\/decks\/(.+)$/.exec(path);
  if (match) {
    const key = decodeKey(match[1]);
    if (key !== null && DECK_KEY.test(key)) return { name: "deck", key: key as DeckKey };
  }
  const gameMatch = /^\/parties\/(.+)$/.exec(path);
  if (gameMatch) {
    const key = decodeKey(gameMatch[1]);
    if (key !== null && RESOURCE_KEY.test(key)) return { name: "game", key: key as GameKey };
  }
  const reportMatch = /^\/tournois\/(.+)\/compte-rendu$/.exec(path);
  if (reportMatch) {
    const key = decodeKey(reportMatch[1]);
    if (key !== null && RESOURCE_KEY.test(key)) return { name: "tournamentReport", key: key as ResourceKey };
  }
  const tournamentMatch = /^\/tournois\/(.+)$/.exec(path);
  if (tournamentMatch) {
    const key = decodeKey(tournamentMatch[1]);
    if (key !== null && RESOURCE_KEY.test(key)) return { name: "tournament", key: key as ResourceKey };
  }
  return { name: "not-found" };
}

export function hrefFor(route: Route): string {
  switch (route.name) {
    case "home":
      return "#/";
    case "stock":
      return stockHref(route);
    case "decks":
      return decksHref(route);
    case "deck":
      return `#/decks/${keySegment(route.key)}`;
    case "deckChecklist":
      return `#/decks/${keySegment(route.key)}/checklist`;
    case "deckVersion":
      return `#/decks/${keySegment(route.key)}/versions/${route.number}`;
    case "compare":
      return `#/decks/${keySegment(route.key)}/comparer/${route.token}${route.revision === null ? "" : `?revision=${route.revision}`}`;
    case "games":
      return route.intent ? "#/parties?action=nouvelle" : "#/parties"; // i18n-ignore: URL paths
    case "game":
      return `#/parties/${keySegment(route.key)}`; // i18n-ignore: URL path
    case "tournaments":
      return "#/tournois";
    case "tournament":
      return `#/tournois/${keySegment(route.key)}`;
    case "tournamentReport":
      return `#/tournois/${keySegment(route.key)}/compte-rendu`;
    case "bilan":
      return route.deck ? `#/bilan?deck=${keySegment(route.deck)}` : "#/bilan";
    case "notebook":
      return "#/carnet";
    case "sync":
      return "#/synchronisation";
    case "study":
      return "#/etude";
    case "account":
      return "#/compte";
    case "help":
      return route.article ? `#/aide/${encodeURIComponent(route.article)}` : "#/aide";
    case "releases":
      return "#/compte/versions";
    case "search": {
      const params = new URLSearchParams();
      if (route.q) params.set("q", route.q);
      if (route.deck) params.set("deck", route.deck);
      // Mêmes deux-points lisibles dans `deck=id:4` (et dans le texte cherché).
      const query = params.toString().replace(/%3A/gi, ":");
      return query ? `#/chercher?${query}` : "#/chercher"; // i18n-ignore: URL paths
    }
    case "not-found":
      return "#/";
  }
}

/**
 * Réécrit le texte cherché dans l'adresse de Chercher, sans entrée d'historique
 * ni `hashchange` (même mécanique que `consumeIntent`) : une frappe ne crée pas
 * d'étape de retour arrière et ne relance pas le routeur. Le deck cible est conservé.
 */
export function replaceSearchQuery(q: string, deck?: DeckKey): void {
  const next = hrefFor({ name: "search", q: q.trim(), deck });
  if (window.location.hash !== next) window.history.replaceState(window.history.state, "", next);
}

export function navigate(route: Route): void {
  window.location.hash = hrefFor(route);
}

/** La route sans son intention : l'onglet des decks et le rangement de la Collection restent. */
function bareRoute(route: Route & { name: "stock" | "decks" | "games" }): Route {
  if (route.name === "decks") return { name: "decks", filter: route.filter };
  if (route.name === "stock") return { name: "stock", inventory: route.inventory };
  return { name: route.name };
}

/**
 * Retire l'intention d'ouverture de l'adresse courante, une fois appliquée.
 * `replaceState` n'ajoute pas d'entrée d'historique et n'émet pas `hashchange` :
 * le retour arrière ne repasse pas par l'adresse à intention, et la route déjà
 * rendue ne change pas sous les pieds de la page.
 */
export function consumeIntent(route: Route): void {
  if (route.name !== "stock" && route.name !== "decks" && route.name !== "games") return;
  if (!route.intent) return;
  // L'onglet des decks n'est pas une intention : il reste dans l'adresse.
  const bare = hrefFor(bareRoute(route));
  if (window.location.hash !== bare) window.history.replaceState(window.history.state, "", bare);
}

/**
 * Réécrit le rangement filtré de la Collection dans l'adresse, sans entrée
 * d'historique ni `hashchange` (même mécanique que `replaceDecksFilter`) : changer
 * de filtre ne crée pas d'étape de retour arrière, mais ouvrir une carte puis
 * revenir le retrouve. `undefined` : toute la collection.
 */
export function replaceStockInventory(inventory: StockInventoryParam | undefined): void {
  const next = hrefFor({ name: "stock", inventory });
  if (window.location.hash !== next) window.history.replaceState(window.history.state, "", next);
}

/**
 * Réécrit l'onglet des decks dans l'adresse, sans entrée d'historique ni
 * `hashchange` (même mécanique que `replaceSearchQuery`) : changer d'onglet ne
 * crée pas d'étape de retour arrière, mais ouvrir un deck puis revenir le retrouve.
 */
export function replaceDecksFilter(filter: DecksFilter): void {
  const next = hrefFor({ name: "decks", filter });
  if (window.location.hash !== next) window.history.replaceState(window.history.state, "", next);
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/**
 * Un lien de partie (Lot 20) n'est jamais une adresse de page : `gameLinkCapture`
 * le range en file et rétablit l'adresse précédente. Un rendu qui tombe entre le
 * changement de hash et son événement garde donc la page en cours, sans quoi une
 * saisie ouverte serait démontée.
 */
let pageHash = "";
function getHash(): string {
  const hash = window.location.hash;
  if (gameLinkQueryOfHash(hash) === null) pageHash = hash;
  return pageHash;
}

/** La route courante ; se met à jour à chaque changement du hash. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  return parseHash(hash);
}
