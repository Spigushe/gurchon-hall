import { useState } from "react";
import { ArrowUUpLeftIcon, ClockCountdownIcon, PencilSimpleIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useVtesOffline, isLoanOverdue, type DeckKey, type LocalInventory, type LocalLoan, type LocalLoanLine } from "../../offline/vtes";
import { formatDay, lineCardName, loanTitle, overdueLabel, shortNotes, sourceLabel } from "./loansModel";
import { t } from "../../i18n";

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
      <span className="ledger__what">{t("loans.headCard")}</span>
      <span className="ledger__qty">{t("loans.headLeft")}</span>
      <span className="ledger__who">{t("loans.headWho")}</span>
      <span className="ledger__from">{t("loans.headFrom")}</span>
      <span className="ledger__to">{t("loans.headDue")}</span>
      <span className="ledger__notes">{t("loans.headNotes")}</span>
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
          {from !== null && !serves && ` · ${t("loans.metaFrom", { source: from })}`}
          {serves && (
            <span data-testid="loan-line-deck">
              {" · "}
              {t("loans.metaForDeck", { name: context.deckNames.get(line.deckKey as DeckKey) ?? t("loans.unnamedDeck") })}
            </span>
          )}
        </small>
      </span>
      <span className="ledger__qty" data-testid="loan-line-remaining" title={t("loans.leftTitle", { count: line.outstanding, total: line.quantity })}>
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
                aria-label={t(loan.direction === "out" ? "loans.returnedByBorrower" : "loans.returnToLender", { person: personName })}
                title={t(loan.direction === "out" ? "loans.cardsReturned" : "loans.return")}
                data-testid="loan-return"
                onClick={actions.onReturn}
              >
                <ArrowUUpLeftIcon size={18} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="btn-text ledger__btn"
              aria-label={t("loans.editLoanOf", { person: personName })}
              title={t("loans.edit")}
              data-testid="loan-edit"
              onClick={actions.onEdit}
            >
              <PencilSimpleIcon size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-text ledger__btn"
              aria-label={t("loans.deleteLoanOf", { person: personName })}
              title={t("loans.delete")}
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
              {t("loans.returnedEntry", { count: item.quantity, day: formatDay(item.returnedOn) })}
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
    .map(([deck, count]) => ` ${t("loans.refill", { name: deckNames.get(deck) ?? t("loans.unnamedDeck"), count })}`)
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
            ? t("loans.deleteOutQuestion")
            : `${t("loans.deleteInQuestion")}${refillSentence(loan, deckNames)}`
          : t("loans.deleteClosedQuestion")}
      </p>
      <div className="confirm-row" role="group" aria-label={t("loans.confirmLoanDeletion")}>
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="loan-delete-confirm"
          onClick={() => void action.run(() => actions.deleteLoan(loan.key)).then((done) => done && onDone())}
        >
          {t("loans.confirmRemoval")}
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          disabled={action.pending}
          data-testid="loan-delete-keep"
          onClick={onDone}
        >
          {t("loans.keep")}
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
          {t("loans.overdue")}
          <span className="sr-only">{` ${t("loans.overdueSinceDetail", { day: formatDay(loan.dueOn ?? "") })}`}</span>
        </span>
      )}
      {!loan.running && loan.returnedOn !== null && (
        <span className="loan-badge" data-testid="loan-returned">
          {t("loans.returnedOn", { day: formatDay(loan.returnedOn) })}
        </span>
      )}
      {loan.pending && (
        <span className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          {t("loans.pendingSync")}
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
