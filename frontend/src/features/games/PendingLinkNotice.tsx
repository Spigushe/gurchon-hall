import { useWaitingGameLinks } from "./gameLinkStore";

/** Les parties reçues qui attendent la fermeture de la saisie en cours (Lot 20, P3). */
export function PendingLinkNotice() {
  const waiting = useWaitingGameLinks();
  if (waiting === 0) return null;
  return (
    <p className="quote-block" role="status" data-testid="pending-game-link">
      {waiting === 1
        ? "Partie reçue de Master of the Night : elle s'ouvrira après cette saisie."
        : `${waiting} parties reçues de Master of the Night : elles s'ouvriront après cette saisie.`}
    </p>
  );
}
