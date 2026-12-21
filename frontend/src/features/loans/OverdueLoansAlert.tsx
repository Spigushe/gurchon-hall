import { WarningIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { plural } from "../../labels";
import { useLocalPlayers, useOverdueLoans } from "../../offline/vtes";
import { formatDay, loanTitle, personName } from "./loansModel";
import "./loans.css";

/** Prêts cités sur l'accueil avant « et N autres » : l'accueil signale, « Mes prêts » détaille. */
const SHOWN = 3;

/**
 * Le signalement des retards sur l'accueil (Lot 14b, D9) : un prêt dont la date de
 * retour prévue, facultative, est passée et dont des cartes sont encore dehors. Le
 * retard se juge à la date locale de l'appareil, sur la file comprise. Un seul
 * lien vers « Mes prêts » ; rien quand aucun prêt n'est en retard.
 */
export function OverdueLoansAlert() {
  const overdue = useOverdueLoans();
  const players = useLocalPlayers();
  if (overdue === undefined || overdue.length === 0) return null;
  const rest = overdue.length - SHOWN;
  return (
    <Link to={{ name: "stock", inventory: "loans" }} className="home-loans" data-testid="home-loans-overdue">
      <span className="home-loans__title">
        <WarningIcon size={18} aria-hidden="true" />
        {plural(overdue.length, "prêt en retard", "prêts en retard")}
      </span>
      {overdue.slice(0, SHOWN).map((loan) => (
        <span key={loan.key} className="home-loans__line" data-testid="home-loans-overdue-line">
          {loanTitle(loan.direction, personName(players, loan))} : retour prévu le {formatDay(loan.dueOn ?? "")}
        </span>
      ))}
      {rest > 0 && <span className="home-loans__line">et {plural(rest, "autre")}</span>}
    </Link>
  );
}
