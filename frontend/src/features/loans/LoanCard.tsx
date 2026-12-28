import { useState } from "react";
import { ArrowUUpLeftIcon, ClockCountdownIcon, PencilSimpleIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { plural } from "../../labels";
import { useVtesOffline, isLoanOverdue, type DeckKey, type LocalInventory, type LocalLoan, type LocalLoanLine } from "../../offline/vtes";
import { formatDay, lineCardName, loanTitle, overdueLabel, shortNotes, sourceLabel } from "./loansModel";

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

/** L'en-tête discret des colonnes, au bureau : les mêmes que celles du journal, « Échéance » à la place de « Au ». */
export function LoansHead() {
  return (
    <div className="ledger-row ledger-head" aria-hidden="true" data-testid="loans-head">
      <span className="ledger__what">Carte</span>
      <span className="ledger__qty">Reste</span>
      <span className="ledger__who">Qui</span>
      <span className="ledger__from">Du</span>
      <span className="ledger__to">Échéance</span>
      <span className="ledger__notes">Notes</span>
      <span className="ledger__act" />
    </div>
  );
}

interface LineActions {
  onReturn: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function LineItem({
  loan,
  line,
  first,
  personName,
  context,
  actions,
}: {
  loan: LocalLoan;
  line: LocalLoanLine;
  /** Première ligne du prêt : elle porte la personne, les dates, les notes et les gestes (une fois par prêt). */
  first: boolean;
  personName: string;
  context: LoanCardContext;
  actions: LineActions;
}) {
  const from = sourceLabel(line, context.inventories, context.deckNames);
  // Un emprunt qui sert un deck (D19) : « pour le deck », car la carte vient d'ailleurs.
  const serves = loan.direction === "in" && line.deckKey !== null;
  return (
    <li className="ledger-row" data-testid="loan-line" data-card-id={line.cardId} data-outstanding={line.outstanding}>
      <span className="ledger__what">
        {lineCardName(line)}
        <small className="ledger__meta">
          {" "}
          {line.languageCode} · {context.setAbbrev(line.cardSetId)}
          {from !== null && !serves && ` · depuis ${from}`}
          {serves && (
            <span data-testid="loan-line-deck">
              {" · pour le deck « "}
              {context.deckNames.get(line.deckKey as DeckKey) ?? "Deck"}
              {" »"}
            </span>
          )}
        </small>
      </span>
      <span className="ledger__qty" data-testid="loan-line-remaining" title={`${plural(line.outstanding, "exemplaire")} à rendre sur ${line.quantity}`}>
        {line.outstanding} / {line.quantity}
      </span>
      <span className="ledger__who" {...(first ? { "data-testid": "loan-title" } : {})}>
        {first ? loanTitle(loan.direction, personName) : ""}
      </span>
      <span className="ledger__from" {...(first ? { "data-testid": "loan-dates" } : {})}>
        {first ? formatDay(loan.lentOn) : ""}
      </span>
      <span className="ledger__to" {...(first ? { "data-testid": "loan-due" } : {})}>
        {first && (
          <>
            {loan.dueOn !== null && (
              <span className={overdueLabel(loan, context.today) !== null ? "loan-due-date loan-due-date--late" : "loan-due-date"}>
                {formatDay(loan.dueOn)}
              </span>
            )}
            <Status loan={loan} today={context.today} />
          </>
        )}
      </span>
      <span className="ledger__notes hint" {...(first && loan.notes ? { "data-testid": "loan-notes" } : {})} title={first ? (loan.notes ?? undefined) : undefined}>
        {first && loan.notes ? shortNotes(loan.notes) : ""}
      </span>
      <span className="ledger__act">
        {first && (
          <>
            {loan.running && (
              <button
                type="button"
                className="btn-text ledger__btn"
                aria-label={loan.direction === "out" ? `Cartes rendues par ${personName}` : `Rendre les cartes empruntées à ${personName}`}
                title={loan.direction === "out" ? "Cartes rendues" : "Rendre"}
                data-testid="loan-return"
                onClick={actions.onReturn}
              >
                <ArrowUUpLeftIcon size={18} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="btn-text ledger__btn"
              aria-label={`Modifier le prêt de ${personName}`}
              title="Modifier"
              data-testid="loan-edit"
              onClick={actions.onEdit}
            >
              <PencilSimpleIcon size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-text ledger__btn"
              aria-label={`Supprimer le prêt de ${personName}`}
              title="Supprimer"
              data-testid="loan-delete"
              onClick={actions.onDelete}
            >
              <TrashIcon size={18} aria-hidden="true" />
            </button>
          </>
        )}
      </span>
      {line.returns.length > 0 && (
        <ul className="ledger__sub" data-testid="loan-line-returns">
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

/** Supprimer un emprunt qui sert des decks leur remet un proxy (C21) : la phrase qui le dit, vide sinon. */
function refillSentence(loan: LocalLoan, deckNames: ReadonlyMap<DeckKey, string>): string {
  if (loan.direction !== "in" || !loan.running) return "";
  const found = new Map<DeckKey, number>();
  for (const line of loan.lines) {
    if (line.deckKey !== null && line.outstanding > 0) found.set(line.deckKey, (found.get(line.deckKey) ?? 0) + line.outstanding);
  }
  return [...found]
    .map(([deck, count]) => ` Le deck « ${deckNames.get(deck) ?? "Deck"} » retrouve ${plural(count, "proxy", "proxies")}.`)
    .join("");
}

export function LoanDelete({ loan, deckNames, onDone }: { loan: LocalLoan; deckNames: ReadonlyMap<DeckKey, string>; onDone: () => void }) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const lent = loan.direction === "out";
  return (
    <div data-testid="loan-delete-confirmation">
      <p className="error-text" role="alert">
        {loan.running
          ? lent
            ? "Supprimer ce prêt ? Les cartes qui n'ont pas été rendues redeviennent libres dans la collection."
            : `Supprimer cet emprunt ? Les cartes qui n'ont pas été rendues sortent de la collection.${refillSentence(loan, deckNames)}`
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
          En retard
          <span className="sr-only">{late.slice("En retard".length)}</span>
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
      <ul className="ledger-lines" data-testid="loan-lines">
        {loan.lines.map((line, index) => (
          <LineItem
            key={`${line.cardId}|${line.languageCode}|${line.cardSetId}|${line.deckKey ?? line.inventoryKey ?? "-"}`}
            loan={loan}
            line={line}
            first={index === 0}
            personName={personName}
            context={context}
            actions={{ onReturn, onEdit, onDelete: () => setConfirming(true) }}
          />
        ))}
      </ul>
      {confirming && <LoanDelete loan={loan} deckNames={context.deckNames} onDone={() => setConfirming(false)} />}
    </li>
  );
}
