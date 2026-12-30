import { useGameLinkQueue } from "./gameLinkStore";

/** Les parties reçues qui attendent la fin de la saisie en cours (Lot 20, P3). */
export function PendingLinkNotice({ received }: { received: boolean }) {
  // La saisie d'une partie reçue est elle-même la tête de la file.
  const waiting = useGameLinkQueue().length - (received ? 1 : 0);
  if (waiting <= 0) return null;
  return (
    <p className="quote-block" role="status" data-testid="game-form-pending-link">
      {waiting === 1
        ? "Partie reçue de Master of the Night : elle s'ouvrira après cette saisie."
        : `${waiting} parties reçues de Master of the Night : elles s'ouvriront après cette saisie.`}
    </p>
  );
}
