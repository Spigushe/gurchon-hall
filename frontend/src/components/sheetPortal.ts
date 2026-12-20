/**
 * Marque un conteneur de portail de `Sheet`, pour ne jamais se rendre lui-même inerte
 * quand une feuille du bureau rend le reste de l'application `inert`. Séparé de
 * `Sheet.tsx` pour la carte des tutoriels (Lot 19), qui doit rester utilisable sous une
 * feuille ouverte.
 */
export const PORTAL_MARKER_ATTR = "data-sheet-portal";
