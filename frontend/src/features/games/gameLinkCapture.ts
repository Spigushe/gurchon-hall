/**
 * L'adresse comme source de liens de partie (Lot 20, P1) : un seul écouteur,
 * installé avant le rendu React. Le lien va dans la file et l'adresse reprend sa
 * valeur précédente par `replaceState`, si bien que la page en cours ne bouge pas.
 */
import { isPublicListHash } from "../share/publicListRoute";
import { gameLinkQueryOfHash } from "./gameLink";
import { receiveGameLink } from "./gameLinkStore";

// i18n-ignore: route
const PARTIES = "#/parties";

/** L'adresse à rétablir : la précédente, ou Parties si elle ne mène pas à l'application. */
function restored(previous: string): string {
  if (gameLinkQueryOfHash(previous) !== null || isPublicListHash(previous)) return PARTIES;
  return previous || "#/";
}

function take(hash: string, previous: string): void {
  const query = gameLinkQueryOfHash(hash);
  if (query === null) return;
  receiveGameLink(query);
  // Une navigation a pu suivre : seule l'adresse encore affichée se remplace.
  if (window.location.hash === hash) window.history.replaceState(window.history.state, "", previous);
}

const hashOf = (url: string): string => (url ? new URL(url).hash : "");

/** Traite l'adresse courante puis suit ses changements ; rend le désabonnement. */
export function installGameLinkCapture(): () => void {
  take(window.location.hash, PARTIES);
  const onHashChange = (event: HashChangeEvent) => take(hashOf(event.newURL), restored(hashOf(event.oldURL)));
  window.addEventListener("hashchange", onHashChange);
  return () => window.removeEventListener("hashchange", onHashChange);
}
