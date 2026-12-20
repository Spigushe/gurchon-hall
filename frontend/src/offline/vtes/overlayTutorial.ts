import type { TutorialProgressRow } from "./db";
import { mergeTutorialStatus } from "./tutorials";
import type { OperationOf, TutorialStatus } from "./types";

/**
 * Projection de la progression des tutoriels (Lot 19, A9) : le miroir de
 * `GET /moi/tutoriels`, plus les opérations `tutorial.record` tranchées dont le
 * miroir n'est pas à jour, plus la file. Même patron que les autres surcouches,
 * avec la règle de fusion du serveur (le plus avancé l'emporte) au lieu de la
 * dernière écriture : l'ordre des opérations ne change donc pas le résultat.
 *
 * Le serveur refuse une clé nouvelle au-delà de 100 par compte (`conflict`) :
 * ce plafond reste son affaire, la surcouche ne le rejoue pas. Un refus fait
 * disparaître l'effet de l'opération au prochain calcul, comme pour les autres.
 */

/** Une issue de tutoriel telle que l'UI la lit : miroir + file. */
export interface LocalTutorial {
  key: string;
  status: TutorialStatus;
  /**
   * L'issue ne vient que d'une opération encore en file (le serveur ne l'a pas
   * confirmée). Informatif : `recordTutorial` fusionne aussi le miroir à
   * l'écriture, la ligne se lit alors sans marque d'attente.
   */
  pending: boolean;
}

export type TutorialOperation = OperationOf<"tutorial.record">;

/** Les opérations de la famille `tutorial.` (une seule aujourd'hui). */
export const isTutorialOp = (operation: { type: string }): operation is TutorialOperation =>
  operation.type.startsWith("tutorial.");

export interface TutorialProjector {
  apply(operation: TutorialOperation, pending: boolean): void;
  finish(): Map<string, LocalTutorial>;
}

export function createTutorialProjector(rows: readonly TutorialProgressRow[]): TutorialProjector {
  const tutorials = new Map<string, LocalTutorial>();
  for (const row of rows) {
    tutorials.set(row.tutorialKey, { key: row.tutorialKey, status: row.status, pending: false });
  }
  return {
    apply(operation, pending) {
      const key = operation.tutorial_key;
      const current = tutorials.get(key);
      const status = mergeTutorialStatus(current?.status, operation.data.status);
      // Rien d'avancé : la ligne reste telle qu'elle est, `pending` compris.
      if (current && current.status === status) return;
      tutorials.set(key, { key, status, pending });
    },
    finish: () => tutorials,
  };
}
