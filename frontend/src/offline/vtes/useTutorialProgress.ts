import { useCallback } from "react";
import { useLiveQuery } from "../react/useLiveQuery";
import { useVtesOffline } from "./context";
import { readTutorialProgress } from "./reads";
import { shouldProposeDiscovery } from "./tutorials";
import type { TutorialStatus } from "./types";

/**
 * Progression des tutoriels lue dans le miroir local (Lot 19, A9), pour
 * l'accueil guidé et le centre d'aide : aucun appel serveur, même lecture en
 * ligne et hors ligne.
 *
 * ```ts
 * readTutorialProgress(db: VtesOfflineDb): Promise<Map<string, TutorialStatus>>   // reads.ts
 * useTutorialProgress(): Map<string, TutorialStatus> | undefined
 * useShouldProposeDiscovery(): boolean
 * ```
 *
 * Écriture : `useVtesOffline().actions.recordTutorial(tutorialKey, status)`,
 * qui rend l'entrée mise en file, ou `null` quand l'issue n'apporte rien (le
 * tutoriel est déjà à ce statut ou plus avancé). Clés, règle de fusion et
 * helper de proposition : `tutorials.ts`.
 *
 * - la carte est indexée par clé de tutoriel (`DISCOVER_TUTORIAL_KEY`,
 *   `ADD_CARD_TUTORIAL_KEY`) ; un tutoriel **sans issue n'a pas d'entrée** : il
 *   n'a jamais été terminé ni quitté, c'est ce qui le fait proposer ;
 * - le statut est le plus avancé du miroir et de la file (`completed` sur
 *   `dismissed`) : une issue saisie hors ligne se lit tout de suite, un « quitté »
 *   venu d'un autre appareil ne défait pas un « terminé » ;
 * - `undefined` tant que la première lecture n'a pas abouti ; ensuite la valeur
 *   se remet à jour quand la base ou la file change (`liveQuery`) ;
 * - `useShouldProposeDiscovery()` : vrai quand la lecture a abouti et qu'aucune
 *   ligne n'existe pour `DISCOVER_TUTORIAL_KEY`. Faux tant que `undefined`.
 */

export function useTutorialProgress(): Map<string, TutorialStatus> | undefined {
  const { db } = useVtesOffline();
  const querier = useCallback(() => readTutorialProgress(db), [db]);
  return useLiveQuery(querier);
}

export function useShouldProposeDiscovery(): boolean {
  return shouldProposeDiscovery(useTutorialProgress());
}
