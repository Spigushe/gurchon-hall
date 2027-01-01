import { t } from "../../i18n";
import type { TutorialStatus } from "./types";

/**
 * Progression des tutoriels : clés, règle de fusion et proposition du premier
 * lancement (Lot 19, D3, D4, A2 à A5, A9). Fonctions pures, partagées par la
 * surcouche (`overlayTutorial.ts`), l'écriture (`recordTutorial`, `runtime.ts`)
 * et la lecture (`useTutorialProgress.ts`).
 *
 * ```ts
 * DISCOVER_TUTORIAL_KEY: "decouvrir-l-application"
 * ADD_CARD_TUTORIAL_KEY: "ajouter-une-carte"
 * SCAN_TUTORIAL_KEY: "scanner-des-cartes"
 * TUTORIAL_KEYS: readonly [DISCOVER_TUTORIAL_KEY, ADD_CARD_TUTORIAL_KEY, SCAN_TUTORIAL_KEY]
 * TUTORIAL_TITLES: Readonly<Record<string, string>>        // libellé traduit d'une clé connue
 * TUTORIAL_STATUS_RANK: Record<TutorialStatus, number>   // dismissed 1, completed 2
 * mergeTutorialStatus(current: TutorialStatus | undefined, incoming: TutorialStatus): TutorialStatus
 * shouldProposeDiscovery(progress: ReadonlyMap<string, TutorialStatus> | undefined): boolean
 * ```
 *
 * - Une clé, une fois publiée, ne change plus (A5) : la renommer ferait
 *   reproposer le tutoriel à tous les comptes. Le serveur n'énumère pas les
 *   tutoriels, il exige seulement `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 caractères au
 *   plus ;
 * - `mergeTutorialStatus` est la règle du serveur (A4) : **le plus avancé
 *   l'emporte**, `completed` sur `dismissed`, jamais de régression. Elle est
 *   idempotente, commutative et associative : l'ordre dans lequel les appareils
 *   synchronisent ne change pas l'état final. Aucune horloge n'est comparée ;
 * - `shouldProposeDiscovery` dit si l'accueil guidé propose « Découvrir
 *   l'application » (D3) : aucune ligne pour `DISCOVER_TUTORIAL_KEY`, quel que
 *   soit son statut (un tutoriel quitté ne se repropose pas). `false` tant que
 *   la progression n'a pas été lue (`undefined`), pour ne pas faire clignoter la
 *   proposition. Avant le premier rafraîchissement d'un appareil neuf, hors
 *   ligne, le miroir est vide et la proposition peut s'afficher une fois de
 *   trop ; elle ne lance rien (A9).
 */

export const DISCOVER_TUTORIAL_KEY = "decouvrir-l-application";
export const ADD_CARD_TUTORIAL_KEY = "ajouter-une-carte";
/** Lot 22. */
export const SCAN_TUTORIAL_KEY = "scanner-des-cartes";

/**
 * La mise en route de l'accueil, masquée par le joueur (Lot 15, D12). Ce n'est pas un tutoriel :
 * la clé réemploie la progression par compte (`tutorial.record`, statut `dismissed`), sans donnée
 * ni type `/sync` nouveaux. Hors de `TUTORIAL_KEYS`, que la page d'aide liste.
 */
export const ONBOARDING_HIDDEN_KEY = "mise-en-route";

/** Les tutoriels que ce client connaît. */
export const TUTORIAL_KEYS = [DISCOVER_TUTORIAL_KEY, ADD_CARD_TUTORIAL_KEY, SCAN_TUTORIAL_KEY] as const;

/** Libellés des tutoriels (D3), pour la file d'attente ; une clé inconnue de ce client se lit par sa clé. */
export const TUTORIAL_TITLES: Readonly<Record<string, string>> = {
  [DISCOVER_TUTORIAL_KEY]: t("offline.tutorialDiscover"),
  [ADD_CARD_TUTORIAL_KEY]: t("offline.tutorialAddCard"),
  [SCAN_TUTORIAL_KEY]: t("offline.tutorialScan"),
};

/** Rang de chaque statut : la progression ne fait que monter (A4). */
export const TUTORIAL_STATUS_RANK: Readonly<Record<TutorialStatus, number>> = {
  dismissed: 1,
  completed: 2,
};

/** Le statut le plus avancé des deux ; `current` absent : `incoming`. */
export function mergeTutorialStatus(
  current: TutorialStatus | undefined,
  incoming: TutorialStatus,
): TutorialStatus {
  if (current === undefined) return incoming;
  return TUTORIAL_STATUS_RANK[incoming] > TUTORIAL_STATUS_RANK[current] ? incoming : current;
}

export function shouldProposeDiscovery(
  progress: ReadonlyMap<string, TutorialStatus> | undefined,
): boolean {
  return progress !== undefined && !progress.has(DISCOVER_TUTORIAL_KEY);
}
