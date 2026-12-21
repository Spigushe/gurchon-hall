import { useMemo, useState } from "react";
import { ArrowsLeftRightIcon, FoldersIcon, HandArrowUpIcon, HandArrowDownIcon } from "@phosphor-icons/react";
import { LoadingState } from "../../components/Loading";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useLocalDecks, useLocalInventories, useLocalLoans, useLocalPlayers, todayLocal, type LoanDirection, type LocalLoan } from "../../offline/vtes";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { LoanCard, type LoanCardContext } from "./LoanCard";
import { LoanForm } from "./LoanForm";
import { LoanReturnSheet } from "./LoanReturnSheet";
import { DIRECTION_TITLES, groupLoans, loanTotals, personName, totalsLabel, type LoanGroup } from "./loansModel";
import "./loans.css";

type OpenSheet = { name: "create"; direction: LoanDirection } | { name: "edit"; loan: LocalLoan } | { name: "return"; loan: LocalLoan };

/**
 * « Mes prêts » (Lot 14b, D8) : le rangement fictif de la Collection qui réunit
 * ce qu'on a prêté et ce qu'on nous a prêté. Prêts sortants puis emprunts ; dans
 * chaque sens, ceux qui courent (en retard d'abord, puis par date de retour
 * prévue, sans date à la fin) puis les rendus (C17). Lecture et écritures par la
 * couche hors ligne, sans appel réseau.
 */
export function LoansView({ onOpenInventories }: { onOpenInventories: () => void }) {
  const isDesktop = useIsDesktop();
  const loans = useLocalLoans();
  const players = useLocalPlayers();
  const inventories = useLocalInventories();
  const decks = useLocalDecks({ state: "all" });
  const cardSets = useCardSetOptions();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const today = todayLocal();

  const context = useMemo<LoanCardContext>(
    () => ({
      today,
      inventories: inventories ?? [],
      deckNames: new Map((decks ?? []).map((deck) => [deck.key, deck.name] as const)),
      setAbbrev: (id) => cardSets.byId.get(id)?.abbrev ?? `ext. ${id}`,
    }),
    [today, inventories, decks, cardSets.byId],
  );
  const groups = useMemo(() => (loans ? groupLoans(loans, today) : []), [loans, today]);
  const totals = useMemo(() => (loans ? loanTotals(loans, today) : null), [loans, today]);
  const name = (loan: LocalLoan) => personName(players, loan);

  return (
    <div data-testid="loans-view" className="loans-view">
      <div className="stock-header">
        <div>
          <h2 className="page-title">Collection</h2>
          <p className="page-meta" data-testid="loans-summary">
            <ArrowsLeftRightIcon size={16} aria-hidden="true" className="loans-view__icon" /> Mes prêts
            {totals !== null && ` · ${totalsLabel(totals)}`}
          </p>
        </div>
      </div>

      <div className="loans-view__actions">
        <button type="button" className="btn btn-primary" data-testid="loan-new-out" onClick={() => setSheet({ name: "create", direction: "out" })}>
          <HandArrowUpIcon size={18} aria-hidden="true" />
          Prêter des cartes
        </button>
        <button type="button" className="btn btn-secondary" data-testid="loan-new-in" onClick={() => setSheet({ name: "create", direction: "in" })}>
          <HandArrowDownIcon size={18} aria-hidden="true" />
          Emprunter des cartes
        </button>
        <button
          type="button"
          className={isDesktop ? "btn btn-secondary" : "round-btn round-btn--flat"}
          aria-label="Rangements"
          data-testid="loans-inventories-open"
          onClick={onOpenInventories}
        >
          <FoldersIcon size={isDesktop ? 16 : 22} />
          {isDesktop && "Rangements"}
        </button>
      </div>

      {loans === undefined || players === undefined ? (
        <LoadingState caption="Lecture des prêts…" />
      ) : groups.length === 0 ? (
        <div className="notice-block" data-testid="loans-empty">
          <p className="notice-block__title">Aucun prêt</p>
          <p>Prêtez des cartes à quelqu'un du carnet, ou notez celles qu'on vous prête : elles restent ici jusqu'à leur retour.</p>
        </div>
      ) : (
        groups.map((group) => (
          <DirectionSection key={group.direction} group={group} name={name} context={context} onSheet={setSheet} />
        ))
      )}

      {sheet?.name === "create" && <LoanForm direction={sheet.direction} onClose={() => setSheet(null)} />}
      {sheet?.name === "edit" && <LoanForm direction={sheet.loan.direction} loan={sheet.loan} onClose={() => setSheet(null)} />}
      {sheet?.name === "return" && <LoanReturnSheet loan={sheet.loan} personName={name(sheet.loan)} onClose={() => setSheet(null)} />}
    </div>
  );
}

function DirectionSection({
  group,
  name,
  context,
  onSheet,
}: {
  group: LoanGroup;
  name: (loan: LocalLoan) => string;
  context: LoanCardContext;
  onSheet: (sheet: OpenSheet) => void;
}) {
  const render = (loan: LocalLoan) => (
    <LoanCard
      key={loan.key}
      loan={loan}
      personName={name(loan)}
      context={context}
      onReturn={() => onSheet({ name: "return", loan })}
      onEdit={() => onSheet({ name: "edit", loan })}
    />
  );
  return (
    <section className="loans-section" data-testid="loans-section" data-direction={group.direction}>
      <h3 className="loans-section__title">{DIRECTION_TITLES[group.direction]}</h3>
      {group.running.length > 0 && (
        <ul className="loans-list" data-testid="loans-running">
          {group.running.map(render)}
        </ul>
      )}
      {group.returned.length > 0 && (
        <>
          <h4 className="loans-section__sub">Rendus</h4>
          <ul className="loans-list loans-list--returned" data-testid="loans-returned">
            {group.returned.map(render)}
          </ul>
        </>
      )}
    </section>
  );
}
