import { WarningIcon, XIcon } from "@phosphor-icons/react";
import { removedBorrowedNotice, type RemovedBorrowed } from "../loans/loansModel";

export type { RemovedBorrowed };

/**
 * Avis de tête de composition (C23) : une ligne retirée du deck tenait des cartes empruntées, qui
 * restent dans « Mes prêts ». Reste jusqu'à la prochaine écriture de ligne ou jusqu'à sa fermeture ;
 * état local de l'interface, rien n'est conservé.
 */
export function RemovedBorrowedNotice({ removed, onClose }: { removed: RemovedBorrowed; onClose: () => void }) {
  return (
    <div className="deck-card-notice deck-card-notice--head" role="status" data-testid="deck-removed-borrowed-notice">
      <WarningIcon size={16} aria-hidden="true" className="deck-card-notice__icon" />
      <span className="deck-card-notice__text">{removedBorrowedNotice(removed)}</span>
      <button type="button" className="btn-text deck-card-notice__close" aria-label="Fermer l'avis" data-testid="deck-removed-borrowed-close" onClick={onClose}>
        <XIcon size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
