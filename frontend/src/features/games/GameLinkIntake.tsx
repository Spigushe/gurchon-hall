import { useEffect } from "react";
import { navigate, parseHash } from "../../app/routes";
import { getOpenEditors, useOpenEditors } from "../../components/openEditors";
import { gameLinkQueryOf } from "./gameLink";
import { isHeadWaiting, receiveGameLink, useGameLinkQueue } from "./gameLinkStore";

/** Ouvre Parties quand un lien attend et qu'aucune saisie n'est ouverte. */
function openPendingLink(): void {
  if (!isHeadWaiting() || getOpenEditors() > 0) return;
  if (parseHash(window.location.hash).name !== "games") navigate({ name: "games" });
}

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Un lien collé hors d'un champ de saisie ; tout autre texte est laissé tel quel. */
function onPaste(event: ClipboardEvent): void {
  if (event.target instanceof Element && event.target.closest(EDITABLE)) return;
  const query = gameLinkQueryOf(event.clipboardData?.getData("text") ?? "");
  if (query === null) return;
  event.preventDefault();
  receiveGameLink(query);
  openPendingLink();
}

/**
 * Les liens de partie, côté coquille (Lot 20, P1 et P3) : collés, ou en attente
 * sans saisie ouverte. Un composant à part, qui ne rend rien : il change à chaque
 * feuille ouverte ou fermée, et un nouveau rendu de la coquille relirait
 * l'adresse que les pages réécrivent en silence (`replaceState`).
 */
export function GameLinkIntake(): null {
  const head = useGameLinkQueue()[0]?.seq;
  const openEditors = useOpenEditors();

  useEffect(openPendingLink, [head, openEditors]);

  useEffect(() => {
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);
  return null;
}
