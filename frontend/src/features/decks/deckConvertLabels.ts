/** Libellés du bouton « Ajouter à ma collection » du détail d'une carte (lot Import VDB, P6), sans React. */

/** « 1 proxy devient une carte possédée, ajoutée à votre collection » : l'aide du bouton (lot Import VDB, P6). */
export function convertHelp(count: number): string {
  return count > 1
    ? `${count} proxies deviennent des cartes possédées, ajoutées à votre collection`
    : "1 proxy devient une carte possédée, ajoutée à votre collection";
}

/** La garde du bouton : la carte a déjà des exemplaires libres, que « Ajouter un exemplaire du stock » utilise sans rien ajouter. */
export function convertGuard(free: number): string {
  return `Vous en avez déjà ${free} ${free > 1 ? "libres" : "libre"} en collection : Ajouter un exemplaire du stock ${free > 1 ? "les utilise" : "l'utilise"} sans rien ajouter`;
}
