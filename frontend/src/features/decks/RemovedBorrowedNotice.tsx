import { WarningIcon, XIcon } from "@phosphor-icons/react";
import { removedBorrowedNotice, type RemovedBorrowed } from "../loans/loansModel";
import { t } from "../../i18n/translate";

export type { RemovedBorrowed };

/** Le texte d'un avis de C23, ce qui quitte le deck en gras : « **1 carte empruntée quitte** le deck : … ». */
export function LeavingText({ text }: { text: string }) {
  // The bold part stops before "the deck", as each language writes it in the loan notices.
  const cut = text.indexOf(t("decks.leavingDeckBreak"));
  if (cut <= 0) return <>{text}</>;
  return (
    <>
      <strong>{text.slice(0, cut)}</strong>
      {text.slice(cut)}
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
      <button type="button" className="btn-text deck-card-notice__close" aria-label={t("decks.closeNotice")} data-testid="deck-removed-borrowed-close" onClick={onClose}>
        <XIcon size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
