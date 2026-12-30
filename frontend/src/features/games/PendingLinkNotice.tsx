import { HourglassMediumIcon } from "@phosphor-icons/react";
import { useWaitingGameLinks } from "./gameLinkStore";
import "./pendingLink.css";

/** Les parties reçues qui attendent la fermeture de la saisie en cours (Lot 20, P3). */
export function PendingLinkNotice() {
  const waiting = useWaitingGameLinks();
  if (waiting === 0) return null;
  const one = waiting === 1;
  return (
    <div className="pending-link" role="status" data-testid="pending-game-link">
      <HourglassMediumIcon size={24} weight="fill" className="pending-link__icon" aria-hidden="true" />
      <div>
        <p className="pending-link__title">
          {one ? "Partie reçue de Master of the Night" : `${waiting} parties reçues de Master of the Night`}
        </p>
        <p className="pending-link__detail">
          {one ? "Elle s'ouvrira après cette saisie." : "Elles s'ouvriront après cette saisie."}
        </p>
      </div>
    </div>
  );
}
