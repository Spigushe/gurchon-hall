import { createContext, useContext } from "react";

export interface TourContextValue {
  /** Clé du tutoriel en cours, `null` sans tutoriel. */
  activeKey: string | null;
  /** Lance un tutoriel à sa première étape, à la demande. Sans effet pour une clé inconnue. */
  start: (key: string) => void;
}

/** Sans fournisseur (un écran monté seul), rien ne se lance : le tutoriel est un bonus, jamais un prérequis. */
export const TourContext = createContext<TourContextValue>({ activeKey: null, start: () => {} });

export function useTour(): TourContextValue {
  return useContext(TourContext);
}
