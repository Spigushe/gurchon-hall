import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Pill } from "../../components/Pill";
import { Sheet, SheetFooter } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { plural } from "../../labels";
import { todayLocal, useLocalDecks, useVtesOffline, type LocalLoan } from "../../offline/vtes";
import { MobileTitle, SheetHeading } from "../stock/StockFormParts";
import { lineCardName } from "./loansModel";
import { keyOf, proxiesReturned, returnLinesOf, returnProblems } from "./loanReturnModel";

/**
 * Rendre tout ou partie d'un prêt (Lot 14b, D6) : une quantité par ligne qui court,
 * toutes les cartes restantes par défaut, et le jour du retour, le jour même par
 * défaut et modifiable. L'écriture est un delta (`returnLoan`) : deux retours saisis
 * sur deux appareils s'additionnent.
 */

export function LoanReturnSheet({ loan, personName, onClose }: { loan: LocalLoan; personName: string; onClose: () => void }) {
  const { actions } = useVtesOffline();
  const isDesktop = useIsDesktop();
  const action = useGuardedAction();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const running = useMemo(() => loan.lines.filter((line) => line.outstanding > 0), [loan]);
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(
    () => new Map(running.map((line) => [keyOf(line), line.outstanding] as const)),
  );
  const [day, setDay] = useState(() => todayLocal());
  const [problems, setProblems] = useState<string[]>([]);
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const outgoing = loan.direction === "out";
  const decks = useLocalDecks({ state: "all" });
  // D19 : rendre une carte qui sert un deck y remet un proxy (C21).
  const refilled = useMemo(() => proxiesReturned(loan, counts), [loan, counts]);
  const title = outgoing ? "Cartes rendues" : "Rendre les cartes";

  const submit = async () => {
    const found = returnProblems(loan, day, total);
    setProblems(found);
    if (found.length > 0) return;
    const done = await action.run(() => actions.returnLoan(loan.key, { returnedOn: day, lines: returnLinesOf(loan, counts) }));
    if (done) onClose();
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };
  const label = `Enregistrer le retour de ${plural(total, "carte")}`;

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} variant="pushed" onPrimaryAction={() => void submit()} data-testid="loan-return-sheet">
      <SheetHeading
        isDesktop={isDesktop}
        kicker={outgoing ? `Prêt à ${personName}` : `Emprunt à ${personName}`}
        title={title}
        backLabel="Mes prêts"
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      <form onSubmit={onSubmit} noValidate className="sheet-form" aria-label={title} data-testid="loan-return-form">
        {!isDesktop && (
          <MobileTitle kicker={outgoing ? `Prêt à ${personName}` : `Emprunt à ${personName}`} title={title} titleId={titleId} titleRef={titleRef} />
        )}
        <div className="field">
          <label htmlFor={`${formId}-day`}>Jour du retour</label>
          <input
            id={`${formId}-day`}
            type="date"
            className="underline-field"
            value={day}
            min={loan.lentOn}
            data-testid="loan-return-day"
            onChange={(event) => setDay(event.target.value)}
          />
        </div>
        <ul className="loan-return-lines" data-testid="loan-return-lines">
          {running.map((line) => (
            <li key={keyOf(line)} className="loan-return-line" data-testid="loan-return-line" data-card-id={line.cardId}>
              <span>
                <span className="loan-line-edit__name">{lineCardName(line)}</span>
                <small className="loan-line-edit__meta">
                  {line.languageCode} · {plural(line.outstanding, "exemplaire")} à rendre sur {line.quantity}
                </small>
              </span>
              <Stepper
                label={`Rendus : ${lineCardName(line)} (${line.languageCode})`}
                value={counts.get(keyOf(line)) ?? 0}
                min={0}
                max={line.outstanding}
                variant="row"
                onChange={(next) => setCounts((current) => new Map(current).set(keyOf(line), next))}
              />
            </li>
          ))}
        </ul>
        {refilled.length > 0 && (
          <ul className="hint loan-return-refill" data-testid="loan-return-refill">
            {refilled.map(({ deck, count }) => (
              <li key={deck}>
                Le deck « {decks?.find((item) => item.key === deck)?.name ?? "Deck"} » retrouve {plural(count, "proxy", "proxies")}.
              </li>
            ))}
          </ul>
        )}
        {problems.length > 0 && (
          <ul className="error-text loan-form__problems" role="alert" data-testid="loan-return-problems">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
        {action.error && (
          <p className="error-text" role="alert" data-testid="loan-return-error">
            {action.error}
          </p>
        )}
        {isDesktop ? (
          <SheetFooter onCancel={onClose} primaryLabel={label} primaryDisabled={action.pending} primaryTestId="loan-return-submit" />
        ) : (
          <div className="sheet-form__footer">
            <Pill type="submit" disabled={action.pending} data-testid="loan-return-submit">
              {label}
            </Pill>
            <p className="floating-hint">Enregistré sur cet appareil, envoyé au prochain réseau</p>
          </div>
        )}
      </form>
    </Sheet>
  );
}
