import { t } from "../../i18n";
import type { TourStep } from "./tours";

/**
 * Repérage de la cible d'une étape de tutoriel (Lot 19, I5) : par son ancrage
 * `data-tour`, jamais par une classe CSS. Le même nom peut être posé sur deux
 * éléments (le bouton du téléphone et celui du bureau, dont CSS masque l'un) :
 * la cible est le premier élément **visible**.
 */

/** Délai laissé à une cible pour apparaître (page qui se charge, feuille qui s'ouvre) avant de la dire absente. */
export const TARGET_WAIT_MS = 600;

/** Vrai si l'élément occupe de la place à l'écran : ni `display: none` (lui ou un ancêtre), ni `visibility: hidden`. */
export function isRendered(element: Element): boolean {
  if (element.getClientRects().length === 0) return false;
  return window.getComputedStyle(element).visibility !== "hidden";
}

/** Le premier élément visible portant cet ancrage, `null` s'il n'y en a pas. */
export function findTourTarget(name: string): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    if (isRendered(element)) return element;
  }
  return null;
}

/**
 * Où poser la carte pour qu'elle ne couvre pas la cible : en haut quand la cible
 * est dans la moitié basse de l'écran (boutons de pied de feuille), en bas sinon ;
 * au bureau, du côté opposé à la cible. The tab bar of the phone is the exception:
 * a card at the bottom already stands above it, next to the tab it talks about.
 */
export interface TourPlacement {
  vertical: "top" | "bottom";
  horizontal: "left" | "right";
}

/** Set on the tab bar, whose tabs a card at the bottom never covers. */
const TOUR_BAR_ATTR = "data-tour-bar";

export function placementFor(element: Element): TourPlacement {
  const rect = element.getBoundingClientRect();
  const centerY = rect.top + rect.height / 2;
  const centerX = rect.left + rect.width / 2;
  return {
    vertical: centerY > window.innerHeight / 2 && !element.closest(`[${TOUR_BAR_ATTR}]`) ? "top" : "bottom",
    horizontal: centerX > window.innerWidth / 2 ? "left" : "right",
  };
}

/** Attribut posé sur la cible de l'étape courante ; `index.css` en fait l'anneau de mise en évidence. */
export const TOUR_ACTIVE_ATTR = "data-tour-active";

/** Le texte lu par le lecteur d'écran à chaque changement d'étape. */
export function announcementFor(step: TourStep, index: number, total: number, missingText: string | null): string {
  const announcement = t("tour.announcement", { index: index + 1, total, title: step.title });
  return missingText ? `${announcement} ${missingText}` : announcement;
}
