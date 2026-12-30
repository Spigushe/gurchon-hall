import { useEffect, useSyncExternalStore } from "react";

/**
 * Saisies ouvertes (Lot 20) : toute `Sheet`, et les saisies sur place qui se
 * déclarent. Un lien de partie reçu attend qu'il n'y en ait plus, pour ne
 * démonter aucune saisie en passant à Parties.
 */
let openEditors = 0;
const listeners = new Set<() => void>();

function change(delta: number): void {
  openEditors += delta;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getOpenEditors = (): number => openEditors;
export const useOpenEditors = (): number => useSyncExternalStore(subscribe, getOpenEditors);

/** Déclare une saisie ouverte tant que `active` est vrai et le composant monté. */
export function useOpenEditor(active = true): void {
  useEffect(() => {
    if (!active) return;
    change(1);
    return () => change(-1);
  }, [active]);
}
