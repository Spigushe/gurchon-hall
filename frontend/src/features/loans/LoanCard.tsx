import { useState } from "react";
import { ArrowUUpLeftIcon, ClockCountdownIcon, PencilSimpleIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { plural } from "../../labels";
import { useVtesOffline, isLoanOverdue, type DeckKey, type LocalInventory, type LocalLoan, type LocalLoanLine } from "../../offline/vtes";
import { formatDay, lineCardName, loanTitle, overdueLabel, sourceLabel } from "./loansModel";

/**
 * Un prêt de « Mes prêts » (Lot 14b, C17) : la personne, le sens, les dates, ses
 * lignes (avec leur source pour un prêt sortant et leurs retours), et ses trois
 * gestes : rendre (tant qu'il court), modifier, supprimer (D11, avec confirmation).
 * Un prêt en retard (D9) porte un badge qui se lit sans la couleur : pictogramme et phrase.
 */

export interface LoanCardContext {
  today: string;
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<DeckKey, string>;
  setAbbrev: (id: number) => string;
}

function LineItem({ line, context }: { line: LocalLoanLine; context: LoanCardContext }) {
  const from = sourceLabel(line, context.inventories, context.deckNames);
  return (
    <li className="loan-card__line" data-testid="loan-line" data-card-id={line.cardId} data-outstanding={line.outstanding}>
      <span>
        {line.quantity} × {lineCardName(line)}
      </span>
      <small className="loan-card__line-meta">
        {line.languageCode} · {context.setAbbrev(line.cardSetId)}
        {from !== null && ` · depuis ${from}`}
        {line.returnedQuantity > 0 && ` · ${plural(line.returnedQuantity, "rendu")}`}
      </small>
      {line.returns.length > 0 && (
        <ul className="loan-card__returns" data-testid="loan-line-returns">
          {line.returns.map((item) => (
            <li key={item.returnedOn}>
              {plural(item.quantity, "exemplaire")} rendu{item.quantity > 1 ? "s" : ""} le {formatDay(item.returnedOn)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Delete({ loan, onDone }: { loan: LocalLoan; onDone: () => void }) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const lent = loan.direction === "out";
  return (
    <div data-testid="loan-delete-confirmation">
      <p className="error-text" role="alert">
        {loan.running
          ? lent
            ? "Supprimer ce prêt ? Les cartes qui n'ont pas été rendues redeviennent libres dans la collection."
            : "Supprimer cet emprunt ? Les cartes qui n'ont pas été rendues sortent de la collection."
          : "Supprimer ce prêt rendu ? Son historique disparaît."}
      </p>
      <div className="confirm-row" role="group" aria-label="Confirmer la suppression du prêt">
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="loan-delete-confirm"
          onClick={() => void action.run(() => actions.deleteLoan(loan.key)).then((done) => done && onDone())}
        >
          Confirmer la suppression
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          disabled={action.pending}
          data-testid="loan-delete-keep"
          onClick={onDone}
        >
          Garder
        </button>
      </div>
      {action.error && (
        <p className="error-text" role="alert" data-testid="loan-delete-error">
          {action.error}
        </p>
      )}
    </div>
  );
}

function Status({ loan, today }: { loan: LocalLoan; today: string }) {
  const late = overdueLabel(loan, today);
  return (
    <>
      {late !== null && (
        <span className="loan-badge loan-badge--overdue" data-testid="loan-overdue">
          <WarningIcon size={14} aria-hidden="true" />
          {late}
        </span>
      )}
      {!loan.running && loan.returnedOn !== null && (
        <span className="loan-badge" data-testid="loan-returned">
          Rendu le {formatDay(loan.returnedOn)}
        </span>
      )}
      {loan.pending && (
        <span className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          En attente de synchronisation
        </span>
      )}
    </>
  );
}

export function LoanCard({
  loan,
  personName,
  context,
  onReturn,
  onEdit,
}: {
  loan: LocalLoan;
  personName: string;
  context: LoanCardContext;
  onReturn: () => void;
  onEdit: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li
      className="loan-card"
      data-testid="loan"
      data-loan-key={loan.key}
      data-direction={loan.direction}
      data-running={loan.running}
      data-overdue={isLoanOverdue(loan, context.today)}
    >
      <div className="loan-card__head">
        <span className="loan-card__title" data-testid="loan-title">
          {loanTitle(loan.direction, personName)}
        </span>
        <Status loan={loan} today={context.today} />
      </div>
      <p className="loan-card__meta" data-testid="loan-dates">
        {loan.direction === "out" ? "Prêté" : "Emprunté"} le {formatDay(loan.lentOn)}
        {loan.dueOn !== null && ` · retour prévu le ${formatDay(loan.dueOn)}`}
        {loan.running && ` · ${plural(loan.outstanding, "exemplaire")} à rendre`}
      </p>
      <ul className="loan-card__lines" data-testid="loan-lines">
        {loan.lines.map((line) => (
          <LineItem key={`${line.cardId}|${line.languageCode}|${line.cardSetId}|${line.deckKey ?? line.inventoryKey ?? "-"}`} line={line} context={context} />
        ))}
      </ul>
      {loan.notes && (
        <p className="hint" data-testid="loan-notes">
          {loan.notes}
        </p>
      )}
      {confirming ? (
        <Delete loan={loan} onDone={() => setConfirming(false)} />
      ) : (
        <div className="loan-card__actions">
          {loan.running && (
            <button type="button" className="btn btn-secondary" data-testid="loan-return" onClick={onReturn}>
              <ArrowUUpLeftIcon size={16} aria-hidden="true" />
              {loan.direction === "out" ? "Cartes rendues" : "Rendre"}
            </button>
          )}
          <button type="button" className="btn-text loan-card__action" aria-label={`Modifier le prêt de ${personName}`} data-testid="loan-edit" onClick={onEdit}>
            <PencilSimpleIcon size={18} aria-hidden="true" />
            Modifier
          </button>
          <button
            type="button"
            className="btn-text loan-card__action"
            aria-label={`Supprimer le prêt de ${personName}`}
            data-testid="loan-delete"
            onClick={() => setConfirming(true)}
          >
            <TrashIcon size={18} aria-hidden="true" />
            Supprimer
          </button>
        </div>
      )}
    </li>
  );
}
