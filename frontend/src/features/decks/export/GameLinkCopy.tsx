import { useState } from "react";
import { CopyIcon } from "@phosphor-icons/react";
import type { LocalDeck, LocalDeckCard } from "../../../offline/vtes";
import { useImportCardIndex } from "../vdb/useImportCardIndex";
import { browserClipboard, copyText, type CopyOutcome } from "./exportFile";
import { gameDeckLink } from "./gameDeckLink";

/** Pourquoi le bouton est grisé. */
function unavailableReason(deck: LocalDeck, lines: readonly LocalDeckCard[] | undefined): string {
  if (deck.id === null) return "Disponible après synchronisation.";
  if (lines?.length === 0) return "Le deck est vide.";
  return "Le catalogue des cartes n'est pas encore complet sur cet appareil.";
}

/** « Copier pour Master of the Night » (Lot 20, P8), avec le repli de `copyText`. */
export function GameLinkCopy({ deck, lines }: { deck: LocalDeck; lines: readonly LocalDeckCard[] | undefined }) {
  const { index } = useImportCardIndex();
  const [outcome, setOutcome] = useState<CopyOutcome | null>(null);
  const link = gameDeckLink(
    window.location.origin,
    window.location.pathname,
    deck,
    lines ?? [],
    (cardId) => index?.byId.get(cardId)?.veknId,
  );
  const loading = lines === undefined || index === null;

  return (
    <>
      <div className="confirm-row">
        <button
          type="button"
          className="btn btn-secondary"
          data-testid="deck-export-game-link"
          disabled={link === null}
          onClick={async () => {
            if (link !== null) setOutcome(await copyText(link, browserClipboard()));
          }}
        >
          <CopyIcon size={16} />
          Copier pour Master of the Night
        </button>
      </div>
      {link === null && !loading && (
        <p className="hint" data-testid="deck-export-game-link-reason">
          {unavailableReason(deck, lines)}
        </p>
      )}
      {outcome === "fallback" && link !== null && (
        <input
          type="text"
          className="underline-field"
          aria-label="Lien pour Master of the Night"
          value={link}
          readOnly
          autoFocus
          onFocus={(event) => event.target.select()}
          data-testid="deck-export-game-link-text"
        />
      )}
      <p className="hint" aria-live="polite" data-testid="deck-export-game-link-outcome">
        {outcome === "copied" && "Lien copié dans le presse-papiers."}
        {outcome === "fallback" && "Copie automatique impossible : copiez le lien à la main."}
      </p>
    </>
  );
}
