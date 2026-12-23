import { WarningIcon, XIcon } from "@phosphor-icons/react";
import { removedBorrowedNotice, type RemovedBorrowed } from "../loans/loansModel";

export type { RemovedBorrowed };

/** Le texte d'un avis de C23, ce qui quitte le deck en gras : « **1 carte empruntée quitte** le deck : … ». */
export function LeavingText({ text }: { text: string }) {
  const match = /^(.+?)( le deck.*)$/.exec(text);
  if (!match) return <>{text}</>;
  return (
    <>
      <strong>{match[1]}</strong>
      {match[2]}
    </>
  );
}

/**
 * Avis de tête de composition (C23) : une ligne retirée du deck tenait des cartes empruntées, qui
 * restent dans « Mes prêts ». Reste jusqu'à la prochaine écriture de ligne ou jusqu'à sa fermeture ;
 * état local de l'interface, rien n'est conservé.
 */
export function RemovedBorrowedNotice({ removed, onClose }: { removed: RemovedBorrowed; onClose: () => void }) {
  return (
    <div className="deck-card-notice deck-card-notice--head" role="status" data-testid="deck-removed-borrowed-notice">
      <WarningIcon size={20} weight="fill" aria-hidden="true" className="deck-card-notice__icon" />
      <span className="deck-card-notice__text">
        <LeavingText text={removedBorrowedNotice(removed)} />
      </span>
      <button type="button" className="btn-text deck-card-notice__close" aria-label="Fermer l'avis" data-testid="deck-removed-borrowed-close" onClick={onClose}>
        <XIcon size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
