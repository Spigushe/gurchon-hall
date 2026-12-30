/**
 * File des liens de partie reçus (Lot 20, P1 et P3), en mémoire de module comme
 * `listIntent` : elle survit au démontage par `AuthGate`, pas au rechargement.
 * La tête est la partie ouverte, ou la prochaine à ouvrir ; elle ne sort de la
 * file qu'à sa fermeture ou à son enregistrement.
 */
import { useSyncExternalStore } from "react";

export interface QueuedGameLink {
  /** Numéro de réception : la `key` du formulaire. */
  seq: number;
  query: string;
}

let queue: readonly QueuedGameLink[] = [];
/** `GameForm` montés pour autre chose qu'une partie reçue. */
let manualForms = 0;
let lastSeq = 0;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getGameLinkQueue = (): readonly QueuedGameLink[] => queue;
export const getManualGameForms = (): number => manualForms;

/** Ajoute un lien, sauf s'il est déjà en attente ou ouvert. */
export function receiveGameLink(query: string): void {
  if (queue.some((item) => item.query === query)) return;
  lastSeq += 1;
  queue = [...queue, { seq: lastSeq, query }];
  notify();
}

/** Retire la tête, si c'est bien elle. */
export function releaseGameLink(seq: number): void {
  if (queue[0]?.seq !== seq) return;
  queue = queue.slice(1);
  notify();
}

/** Compte un formulaire ouvert ; la fonction rendue le décompte. */
export function registerManualGameForm(): () => void {
  manualForms += 1;
  notify();
  return () => {
    manualForms -= 1;
    notify();
  };
}

export const useGameLinkQueue = (): readonly QueuedGameLink[] => useSyncExternalStore(subscribe, getGameLinkQueue);
export const useManualGameForms = (): number => useSyncExternalStore(subscribe, getManualGameForms);

/** La partie en tête de file, quand aucune saisie ni feuille (`busy`) ne la retient. */
export function useReceivedHead(busy: boolean): QueuedGameLink | undefined {
  const head = useGameLinkQueue()[0];
  const openForms = useManualGameForms();
  return busy || openForms > 0 ? undefined : head;
}

/** Réservé aux tests. */
export function resetGameLinks(): void {
  queue = [];
  manualForms = 0;
  notify();
}
