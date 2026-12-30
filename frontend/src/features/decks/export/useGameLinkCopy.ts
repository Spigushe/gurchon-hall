import { useState } from "react";
import type { DeckKey } from "../../../offline/vtes";
import { browserClipboard, copyText, type CopyOutcome } from "./exportFile";

export interface GameLinkResult {
  deckKey: DeckKey;
  link: string;
  outcome: CopyOutcome;
}

/**
 * La dernière copie vers Master of the Night, tenue par la page : elle survit à
 * la fermeture du menu « Partager », d'où part la copie.
 */
export function useGameLinkCopy(deckKey: DeckKey) {
  const [result, setResult] = useState<GameLinkResult | null>(null);
  return {
    result: result?.deckKey === deckKey ? result : null,
    // Appelée dans le geste de l'utilisateur : `copyText` écrit avant de rendre la main.
    copy: (link: string) => void copyText(link, browserClipboard()).then((outcome) => setResult({ deckKey, link, outcome })),
    clear: () => setResult(null),
  };
}
