import { HourglassMediumIcon } from "@phosphor-icons/react";
import { useWaitingGameLinks } from "./gameLinkStore";
import "./pendingLink.css";
import { t } from "../../i18n/translate";

/** Les parties reçues qui attendent la fermeture de la saisie en cours (Lot 20, P3). */
export function PendingLinkNotice() {
  const waiting = useWaitingGameLinks();
  if (waiting === 0) return null;
  return (
    <div className="pending-link" role="status" data-testid="pending-game-link">
      <HourglassMediumIcon size={24} weight="fill" className="pending-link__icon" aria-hidden="true" />
      <div>
        <p className="pending-link__title">
          {t("games.receivedWaiting", { count: waiting })}
        </p>
        <p className="pending-link__detail">
          {t("games.receivedWaitingDetail", { count: waiting })}
        </p>
      </div>
    </div>
  );
}
