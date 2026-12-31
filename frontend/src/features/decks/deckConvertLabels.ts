/** Libellés de « Remplacer des proxies » du détail d'une carte (lot Import VDB, P6 ; refonte D15 du Lot 18), sans React. */

import { t } from "../../i18n/translate";

/** La pilule repliée : « Remplacer des proxies · 3 ». */
export const replaceToggleLabel = (proxies: number): string => t("decks.replaceProxiesToggle", { total: proxies });

export const REPLACE_STOCK_HEADING = t("decks.fromYourCollection");

export const REPLACE_ACQUIRED_HEADING = t("decks.newlyAcquired");

export const REPLACE_CANCEL = t("decks.cancel");

/** La pilule de confirmation : « Confirmer · 2 ». */
export const confirmConvertLabel = (total: number): string => t("decks.confirmConvert", { total });

/** La phrase de récapitulatif tant que rien n'est réglé. */
export const CONVERT_IDLE = t("decks.convertIdle");

/** « 1 proxy devient une carte possédée, ajoutée à votre collection » : l'aide du bouton (lot Import VDB, P6). */
export function convertHelp(count: number): string {
  if (count < 1) return CONVERT_IDLE;
  return t("decks.convertHelp", { count });
}

/** Titre des boutons d'exemplaires du stock dans le détail d'une carte sans proxy : ils ajoutent une carte au deck. */
export const STOCK_ADD_KICKER = t("decks.stockAddKicker");

/** Le même titre quand la carte joue des proxies : chaque bouton remplace un proxy (2026-12-10). */
export const STOCK_REPLACE_KICKER = t("decks.stockReplaceKicker");

/**
 * La garde du bouton : la carte a déjà des exemplaires libres, à prendre au stock plutôt qu'à ajouter.
 * Formulation de la relecture V16 (2026-12-12), qui ne cite plus la rubrique du dessus.
 */
export function convertGuard(free: number): string {
  return t("decks.convertGuard", { count: free });
}
