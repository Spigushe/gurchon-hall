/**
 * File des liens de partie reçus (Lot 20, P1 et P3). En mémoire de module, elle
 * survit au démontage par `AuthGate` ; copiée dans `sessionStorage`, au
 * rechargement de l'onglet. La tête est la partie ouverte, ou la prochaine à
 * ouvrir ; elle ne sort de la file qu'à sa fermeture ou à son enregistrement.
 */
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { useOpenEditors } from "../../components/openEditors";

export interface QueuedGameLink {
  /** Numéro de réception : la `key` du formulaire. */
  seq: number;
  query: string;
}

const STORAGE_KEY = "gurchon-hall:game-links";

function readStored(): QueuedGameLink[] {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((query) => typeof query === "string").map((query, index) => ({ seq: index + 1, query }));
  } catch {
    return [];
  }
}

let queue: readonly QueuedGameLink[] = readStored();
let lastSeq = queue.length;
/** Dernière partie montrée au joueur : on ne le ramène pas de force vers elle. */
let shownSeq = 0;
const listeners = new Set<() => void>();

function update(next: readonly QueuedGameLink[]): void {
  queue = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(queue.map((item) => item.query)));
  } catch {
    // Sans stockage, la file ne survit pas au rechargement.
  }
  notify();
}

const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getWaiting = (): number => queue.filter((item) => item.seq !== shownSeq).length;

export const getGameLinkQueue = (): readonly QueuedGameLink[] => queue;
/** La tête attend encore d'être montrée. */
export const isHeadWaiting = (): boolean => queue.length > 0 && queue[0].seq !== shownSeq;

/** Ajoute un lien, sauf s'il est déjà en attente ou ouvert. */
export function receiveGameLink(query: string): void {
  if (queue.some((item) => item.query === query)) return;
  lastSeq += 1;
  update([...queue, { seq: lastSeq, query }]);
}

/** Retire la tête, si c'est bien elle. */
export function releaseGameLink(seq: number): void {
  if (queue[0]?.seq === seq) update(queue.slice(1));
}

export const useGameLinkQueue = (): readonly QueuedGameLink[] => useSyncExternalStore(subscribe, getGameLinkQueue);
/** Parties reçues qui attendent, sans celle qui est ouverte. */
export const useWaitingGameLinks = (): number => useSyncExternalStore(subscribe, getWaiting);

/**
 * La partie en tête de file. Elle s'ouvre quand aucune saisie (`busy`, ou toute
 * autre feuille) ne la retient, puis reste ouverte malgré ses propres feuilles.
 */
export function useReceivedHead(busy: boolean): QueuedGameLink | undefined {
  const head = useGameLinkQueue()[0];
  const free = useOpenEditors() === 0 && !busy;
  const [openedSeq, setOpenedSeq] = useState(0);
  if (head && free && openedSeq !== head.seq) setOpenedSeq(head.seq);
  const opened = head !== undefined && openedSeq === head.seq ? head : undefined;
  const seq = opened?.seq;
  useLayoutEffect(() => {
    if (seq === undefined) return;
    shownSeq = seq;
    notify();
  }, [seq]);
  return opened;
}

/** Réservé aux tests. */
export function resetGameLinks(): void {
  shownSeq = 0;
  update([]);
}
