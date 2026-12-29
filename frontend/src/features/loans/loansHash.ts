import { useCallback, useSyncExternalStore } from "react";
import type { LoanSortKey } from "./loansModel";

/**
 * L'état de la vue des prêts dans l'adresse (`#/collection?rangement=prets[&vue=journal][&tri=…]`) :
 * la vue (« Mes prêts » ou son journal) et le tri choisi, qui survivent à un rechargement. Le
 * routeur ignore ces paramètres ; changer le tri remplace l'entrée d'historique sans `hashchange`
 * (même mécanique que `replaceDecksFilter`), d'où l'événement local.
 */
const EVENT = "vtes-loans-hash";
const BASE = "#/collection?rangement=prets";

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener(EVENT, listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener(EVENT, listener);
  };
}

const read = () => window.location.hash;

export function loansHref(journal: boolean, tri?: LoanSortKey | null): string {
  return `${BASE}${journal ? "&vue=journal" : ""}${tri ? `&tri=${tri}` : ""}`;
}

export interface LoansHash {
  journal: boolean;
  /** La valeur brute de `tri`, à valider contre les options de la vue. */
  tri: string | null;
  setTri: (key: LoanSortKey, isDefault: boolean) => void;
}

export function useLoansHash(): LoansHash {
  const hash = useSyncExternalStore(subscribe, read, read);
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const params = new URLSearchParams(query);
  const setTri = useCallback((key: LoanSortKey, isDefault: boolean) => {
    const current = new URLSearchParams(window.location.hash.slice(window.location.hash.indexOf("?") + 1));
    const next = loansHref(current.get("vue") === "journal", isDefault ? null : key);
    if (window.location.hash !== next) window.history.replaceState(window.history.state, "", next);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { journal: params.get("vue") === "journal", tri: params.get("tri"), setTri };
}
