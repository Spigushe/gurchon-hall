import { useMemo, useState } from "react";
import { ArrowLeftIcon, TrashIcon } from "@phosphor-icons/react";
import { LoadingState } from "../../components/Loading";
import type { LocalLoan, LocalPlayer } from "../../offline/vtes";
import { formatDay, lineCardName, journalLoans, JOURNAL_SORT_OPTIONS, resolveSort, lineClosedDay, loanTitle, personName, shortNotes, sourceLabel } from "./loansModel";
import { LoanDelete, type LoanCardContext } from "./LoanCard";
import { loansHref, useLoansHash } from "./loansHash";
import { LoansSortSelect } from "./LoansSortSelect";
import { t } from "../../i18n";

/**
 * Le journal des prêts (Lot 14b, décision de l'utilisateur du 2026-12-23) : les prêts clos,
 * du plus récemment clos au plus ancien, une ligne condensée par ligne de prêt : quoi, combien,
 * qui, de quand, à quand (le dernier retour de la ligne), notes. Consultation ; seule la
 * suppression, avec sa confirmation, reste possible (D11). Pas de réouverture.
 */
function Entry({ loan, who, context }: { loan: LocalLoan; who: string; context: LoanCardContext }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="journal-loan" data-testid="journal-loan" data-loan-key={loan.key} data-direction={loan.direction}>
      <ul className="ledger-lines">
        {loan.lines.map((line, index) => {
          const from = sourceLabel(line, context.inventories, context.deckNames);
          const closed = lineClosedDay(line);
          return (
            <li
              key={`${line.cardId}|${line.languageCode}|${line.cardSetId}|${line.deckKey ?? line.inventoryKey ?? "-"}`}
              className="ledger-row"
              data-testid="journal-row"
              data-card-id={line.cardId}
            >
              <span className="ledger__what" data-testid="journal-card">
                {lineCardName(line)}
                <small className="ledger__meta">
                  {" "}
                  {line.languageCode} · {context.setAbbrev(line.cardSetId)}
                  {from !== null && (
                    <span data-testid="journal-deck">{` · ${t(loan.direction === "in" && line.deckKey !== null ? "loans.metaFor" : "loans.metaFrom", { source: from })}`}</span>
                  )}
                </small>
              </span>
              <span className="ledger__qty" data-testid="journal-qty">
                × {line.quantity}
              </span>
              <span className="ledger__who" data-testid="journal-who">
                {loanTitle(loan.direction, who)}
              </span>
              <span className="ledger__from" data-testid="journal-from">
                {formatDay(loan.lentOn)}
              </span>
              <span className="ledger__to ledger__to--journal" data-testid="journal-to">
                {closed !== null ? formatDay(closed) : ""}
              </span>
              <span className="ledger__notes hint" data-testid="journal-notes" title={loan.notes ?? undefined}>
                {shortNotes(loan.notes)}
              </span>
              <span className="ledger__act">
                {index === 0 && !confirming && (
                  <button
                    type="button"
                    className="btn-text ledger__btn"
                    aria-label={t("loans.deleteFromJournalOf", { person: who })}
                    title={t("loans.deleteFromJournal")}
                    data-testid="journal-delete"
                    onClick={() => setConfirming(true)}
                  >
                    <TrashIcon size={16} aria-hidden="true" />
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {confirming && <LoanDelete loan={loan} deckNames={context.deckNames} onDone={() => setConfirming(false)} />}
    </li>
  );
}

export function LoansJournal({
  loans,
  players,
  context,
}: {
  loans: readonly LocalLoan[] | undefined;
  players: readonly LocalPlayer[] | undefined;
  context: LoanCardContext;
}) {
  const { tri, setTri } = useLoansHash();
  const sort = resolveSort(tri, JOURNAL_SORT_OPTIONS, "closed");
  const closed = useMemo(
    () => (loans ? journalLoans(loans, sort, (loan) => personName(players, loan)) : undefined),
    [loans, sort, players],
  );
  return (
    <section className="loans-journal" data-testid="loans-journal">
      <div className="loans-view__actions">
        <a className="btn btn-secondary" href={loansHref(false)} data-testid="loans-journal-back">
          <ArrowLeftIcon size={16} aria-hidden="true" />
          {t("loans.myLoans")}
        </a>
      </div>
      <div className="loans-titlebar">
        <h3 className="loans-section__title">{t("loans.journalTitle")}</h3>
        <LoansSortSelect options={JOURNAL_SORT_OPTIONS} value={sort} onChange={(key) => setTri(key, key === "closed")} />
      </div>
      <div className="ledger-row ledger-head" aria-hidden="true" data-testid="journal-head">
        <span className="ledger__what">{t("loans.headCard")}</span>
        <span className="ledger__qty">{t("loans.headQty")}</span>
        <span className="ledger__who">{t("loans.headWho")}</span>
        <span className="ledger__from">{t("loans.headFrom")}</span>
        <span className="ledger__to">{t("loans.headTo")}</span>
        <span className="ledger__notes">{t("loans.headNotes")}</span>
        <span className="ledger__act" />
      </div>
      {closed === undefined || players === undefined ? (
        <LoadingState caption={t("loans.journalReading")} />
      ) : closed.length === 0 ? (
        <p className="hint" data-testid="loans-journal-empty">
          {t("loans.journalEmpty")}
        </p>
      ) : (
        <ul className="journal-list">
          {closed.map((loan) => (
            <Entry key={loan.key} loan={loan} who={personName(players, loan)} context={context} />
          ))}
        </ul>
      )}
    </section>
  );
}
