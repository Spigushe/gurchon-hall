/** Libellés du bouton « Ajouter à ma collection » du détail d'une carte (lot Import VDB, P6), sans React. */

/** « 1 proxy devient une carte possédée, ajoutée à votre collection » : l'aide du bouton (lot Import VDB, P6). */
export function convertHelp(count: number): string {
  return count > 1
    ? `${count} proxies deviennent des cartes possédées, ajoutées à votre collection`
    : "1 proxy devient une carte possédée, ajoutée à votre collection";
}

/** Titre des boutons d'exemplaires du stock dans le détail d'une carte sans proxy : ils ajoutent une carte au deck. */
export const STOCK_ADD_KICKER = "Ajouter un exemplaire du stock";

/** Le même titre quand la carte joue des proxies : chaque bouton remplace un proxy (2026-12-10). */
export const STOCK_REPLACE_KICKER = "Remplacer un proxy par un exemplaire du stock";

/** La garde du bouton : la carte a déjà des exemplaires libres, que « Remplacer un proxy par un exemplaire du stock » utilise sans rien ajouter. */
export function convertGuard(free: number): string {
  return `Vous en avez déjà ${free} ${free > 1 ? "libres" : "libre"} en collection : ${STOCK_REPLACE_KICKER} ${free > 1 ? "les utilise" : "l'utilise"} sans rien ajouter`;
}
