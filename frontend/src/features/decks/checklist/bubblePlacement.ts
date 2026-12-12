/**
 * Placement de la bulle des rangements d'une ligne de la checklist : à gauche du groupe de cases
 * colorées, centrée sur la ligne, avec un petit écart. Elle peut recouvrir le nom de la carte mais
 * jamais les cases de la ligne ni celles des lignes voisines. La bulle est en `position: fixed`
 * (`top` et `right` posés, `transform: translateY(-50%)` dans la feuille de style), donc sans effet
 * sur la mise en page des colonnes.
 */

export const BUBBLE_GAP = 6;
export const BUBBLE_EDGE = 8;
export const BUBBLE_MAX_WIDTH = 300;
export const BUBBLE_MIN_WIDTH = 96;

export interface GroupRect {
  top: number;
  bottom: number;
  left: number;
}

export interface BubblePlace {
  /** Ordonnée du centre de la bulle (la feuille de style la centre par `translateY(-50%)`). */
  top: number;
  /** Distance du bord droit de la bulle au bord droit de la fenêtre. */
  right: number;
  maxWidth: number;
}

export function placeBubble(group: GroupRect, viewportWidth: number): BubblePlace {
  const edge = group.left - BUBBLE_GAP;
  const available = edge - BUBBLE_EDGE;
  const maxWidth = Math.max(BUBBLE_MIN_WIDTH, Math.min(BUBBLE_MAX_WIDTH, available, viewportWidth - 2 * BUBBLE_EDGE));
  // Si la place manque même pour la largeur minimale, la bulle reste dans la fenêtre (elle frôle alors le groupe).
  const rightEdge = Math.max(edge, BUBBLE_EDGE + maxWidth);
  return { top: (group.top + group.bottom) / 2, right: Math.max(0, viewportWidth - rightEdge), maxWidth };
}
