import type { LocalDeck } from "../../offline/vtes";

/**
 * Décision P12 (Lot 17) : un deck complet (statut `active`, légal et sans proxy) n'affiche plus la
 * mention « proxies autorisés ». L'autorisation reste en base et dans la case du formulaire « Modifier ».
 */
export function showsProxyAllowed(deck: Pick<LocalDeck, "proxyAllowed" | "status">): boolean {
  return deck.proxyAllowed && deck.status !== "active";
}
