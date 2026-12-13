/** Libellés de « Remplacer des proxies » du détail d'une carte (lot Import VDB, P6 ; refonte D15 du Lot 18), sans React. */

/** La pilule repliée : « Remplacer des proxies · 3 ». */
export const replaceToggleLabel = (proxies: number): string => `Remplacer des proxies · ${proxies}`;

export const REPLACE_STOCK_HEADING = "Depuis votre collection";

export const REPLACE_ACQUIRED_HEADING = "Cartes nouvellement acquises";

export const REPLACE_CANCEL = "Annuler";

/** La pilule de confirmation : « Confirmer · 2 ». */
export const confirmConvertLabel = (total: number): string => `Confirmer · ${total}`;

/** La phrase de récapitulatif tant que rien n'est réglé. */
export const CONVERT_IDLE = "Réglez le nombre de proxies que vous venez d'acquérir, par impression.";

/** « 1 proxy devient une carte possédée, ajoutée à votre collection » : l'aide du bouton (lot Import VDB, P6). */
export function convertHelp(count: number): string {
  if (count < 1) return CONVERT_IDLE;
  return count > 1
    ? `${count} proxies deviennent des cartes possédées, ajoutées à votre collection`
    : "1 proxy devient une carte possédée, ajoutée à votre collection";
}

/** Titre des boutons d'exemplaires du stock dans le détail d'une carte sans proxy : ils ajoutent une carte au deck. */
export const STOCK_ADD_KICKER = "Ajouter un exemplaire du stock";

/** Le même titre quand la carte joue des proxies : chaque bouton remplace un proxy (2026-12-10). */
export const STOCK_REPLACE_KICKER = "Remplacer un proxy par un exemplaire du stock";

/**
 * La garde du bouton : la carte a déjà des exemplaires libres, à prendre au stock plutôt qu'à ajouter.
 * Formulation de la relecture V16 (2026-12-12), qui ne cite plus la rubrique du dessus.
 */
export function convertGuard(free: number): string {
  return free > 1
    ? `Vous avez ${free} exemplaires disponibles en collection, prenez-en au stock directement`
    : "Vous avez 1 exemplaire disponible en collection, prenez-en au stock directement";
}
