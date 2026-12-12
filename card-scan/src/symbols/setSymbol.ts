import type { ImageInput } from "../types.ts";

/**
 * Reconnaissance du symbole d'extension imprimé sur une carte : contrat
 * seulement, rien n'est implémenté.
 *
 * Elle attend les symboles demandés à l'éditeur (roadmap, fiche « Saisir une
 * carte par photo »). Ce n'est pas de l'OCR : on compare une petite zone de la
 * photo à un jeu fermé de modèles, par correspondance de gabarits (OpenCV.js)
 * ou par un petit classifieur. Le résultat viendrait s'ajouter, dans
 * `proposePrintings`, aux signaux du copyright.
 */
export interface SetSymbolMatch {
  /** Code krcg de l'extension. */
  setCode: string;
  /** Ressemblance de 0 à 1. */
  score: number;
}

export interface SetSymbolMatcher {
  match(image: ImageInput): Promise<SetSymbolMatch[]>;
}
