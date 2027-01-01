/**
 * Familles d'opérations, par préfixe du type : chaque miroir ne retire de
 * `settled` que la famille qu'il reflète (`refresh.ts`). Écrit sur le texte du
 * type, pas sur l'union générée, pour exister avant l'entrée des opérations du
 * Lot 7 au contrat.
 *
 * Une opération qui écrit dans deux miroirs (`deck_card.upsert` qui acquiert,
 * Lot 4b) reste un cas à part, traité par `refresh.ts`. Une partie ne touche
 * que le miroir des parties : son bilan de tournoi est calculé par le serveur
 * (miroir des tournois) ou recalculé localement à la projection, jamais lu dans
 * une opération tranchée d'une autre famille.
 */

export type OperationFamily =
  | "stock"
  | "inventory"
  | "deck"
  | "player"
  | "venue"
  | "tournament"
  | "game"
  | "loan"
  | "tutorial"
  | "account"
  | "scan";

const PREFIXES: ReadonlyArray<readonly [string, OperationFamily]> = [
  ["stock.", "stock"],
  ["bundle.", "stock"],
  // Validating a scan adds a copy to the collection.
  ["scan.confirm", "stock"],
  ["scan.", "scan"],
  ["inventory.", "inventory"],
  ["deck_card.", "deck"],
  ["deck.", "deck"],
  ["player.", "player"],
  ["venue.", "venue"],
  ["tournament.", "tournament"],
  ["game.", "game"],
  ["loan.", "loan"],
  ["tutorial.", "tutorial"],
  ["account.", "account"],
];

/** Famille d'un type d'opération, `null` pour un type inconnu. */
export function operationFamily(type: string): OperationFamily | null {
  return PREFIXES.find(([prefix]) => type.startsWith(prefix))?.[1] ?? null;
}

const inFamily = (family: OperationFamily) => (type: string) => operationFamily(type) === family;

export const isStockOperation = inFamily("stock");
export const isInventoryOperation = inFamily("inventory");
export const isDeckOperation = inFamily("deck");
export const isPlayerOperation = inFamily("player");
export const isVenueOperation = inFamily("venue");
export const isTournamentOperation = inFamily("tournament");
export const isGameOperation = inFamily("game");
export const isLoanOperation = inFamily("loan");
export const isTutorialOperation = inFamily("tutorial");
export const isAccountOperation = inFamily("account");
export const isScanOperation = inFamily("scan");
