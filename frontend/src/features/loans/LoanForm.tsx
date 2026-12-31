import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { cardSetLabelById } from "../../labels";
import { LoadingState } from "../../components/Loading";
import { Pill } from "../../components/Pill";
import { RefusalMessage } from "../../components/RefusalMessage";
import { Sheet, SheetFooter } from "../../components/Sheet";
import { useIsDesktop } from "../../components/useIsDesktop";
import {
  todayLocal,
  useLocalDeckCardsByDeck,
  useLocalDecks,
  useLocalInventories,
  useLocalPlayers,
  type LoanDirection,
  type LocalLoan,
  type LocalPlayer,
} from "../../offline/vtes";
import { MobileTitle, SheetHeading } from "../stock/StockFormParts";
import { BorrowPicker, LendablePicker } from "./LoanAddLines";
import { DatesFields, LoanNotesField, PersonField } from "./LoanFormFields";
import { LoanLinesField } from "./LoanLinesField";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { deckOffers, heldInDeck, setLineDeck } from "./borrowDeckModel";
import type { DeckChoice } from "./LoanLinesField";
import { blankDraft, draftOf, type LoanDraft, type LoanPrefill } from "./loanFormModel";
import { ownOutstandingOf } from "./lendableModel";
import { useLoanSubmit } from "./useLoanSubmit";
import { t } from "../../i18n";

/**
 * Saisie et modification d'un prêt (Lot 14b, D1, D3 à D6) : le sens (fixé à la
 * création, C1), la personne du carnet avec création à la volée, les dates, les
 * notes et les lignes. Tout s'écrit par la file hors ligne ; les refus de saisie
 * (`LoanRefusedError`, `LentDeckError`) s'affichent sous le formulaire.
 */
export function LoanForm({
  direction,
  loan,
  prefill,
  backLabel = t("loans.myLoans"),
  onClose,
}: {
  /** Le sens d'un prêt neuf ; ignoré en modification (celui du prêt). */
  direction: LoanDirection;
  loan?: LocalLoan;
  /** Une carte déjà dans le brouillon : depuis sa fiche (D17) ou la ligne d'un deck (D19). */
  prefill?: LoanPrefill;
  /** Où ramène la flèche de retour : « Mes prêts », ou la fiche d'où la saisie est ouverte. */
  backLabel?: string;
  onClose: () => void;
}) {
  const players = useLocalPlayers();
  const loadingId = useId();
  const loadingRef = useRef<HTMLHeadingElement>(null);
  if (!players) {
    return (
      <Sheet titleId={loadingId} titleRef={loadingRef} onClose={onClose} variant="pushed" data-testid="loan-form-sheet">
        <h2 id={loadingId} ref={loadingRef} tabIndex={-1} className="sheet__title">
          {t("loans.loan")}
        </h2>
        <LoadingState caption={t("loans.notebookReading")} />
      </Sheet>
    );
  }
  return <LoanFormBody direction={direction} loan={loan} prefill={prefill} backLabel={backLabel} players={players} onClose={onClose} />;
}

function LoanFormBody({
  direction,
  loan,
  prefill,
  backLabel,
  players,
  onClose,
}: {
  direction: LoanDirection;
  loan?: LocalLoan;
  prefill?: LoanPrefill;
  backLabel: string;
  players: LocalPlayer[];
  onClose: () => void;
}) {
  const isDesktop = useIsDesktop();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inventories = useLocalInventories();
  const decks = useLocalDecks({ state: "all" });
  const deckCards = useLocalDeckCardsByDeck();
  const cardSets = useCardSetOptions();
  // D37 : le prêt d'où le brouillon part, gardé tel quel ; `loan` suit la projection pendant la saisie.
  const [origin] = useState(loan);
  const [draft, setDraft] = useState<LoanDraft>(() =>
    origin
      ? draftOf(origin, players.find((player) => player.key === origin.playerKey || player.aliases.includes(origin.playerKey))?.name ?? "")
      : blankDraft(direction, todayLocal(), prefill),
  );
  const own = useMemo(() => ownOutstandingOf(loan), [loan]);
  const deckNames = useMemo(() => new Map((decks ?? []).map((deck) => [deck.key, deck.name] as const)), [decks]);
  const submission = useLoanSubmit(loan, players, onClose, origin);
  const change = (changes: Partial<LoanDraft>) => setDraft((current) => ({ ...current, ...changes }));

  const outgoing = draft.direction === "out";
  // D19 : un emprunt peut servir un deck, dont des proxies prennent la place de la carte.
  const deckChoice = useMemo<DeckChoice | undefined>(
    () =>
      outgoing || !decks || !deckCards
        ? undefined
        : {
            offersFor: (line) =>
              deckOffers(decks, deckCards, line, line.quantity, (deck) => heldInDeck(loan, deck, line)),
            deckName: (key) => deckNames.get(key) ?? t("loans.unnamedDeck"),
            setLabel: (id) => cardSetLabelById(id, cardSets.byId),
            onDeck: (uid, deck) => setDraft((current) => ({ ...current, lines: setLineDeck(current.lines, uid, deck) })),
          },
    [outgoing, decks, deckCards, loan, deckNames, cardSets.byId],
  );
  const title = loan ? t("loans.editLoan") : outgoing ? t("loans.lendCards") : t("loans.borrowCards");
  const submitLabel = outgoing ? t("loans.saveLoan") : t("loans.saveBorrowing");
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submission.submit(draft);
  };

  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={onClose}
      variant="pushed"
      onPrimaryAction={() => void submission.submit(draft)}
      data-testid="loan-form-sheet"
    >
      <SheetHeading
        isDesktop={isDesktop}
        title={title}
        backLabel={backLabel}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onClose}
      />
      <form onSubmit={onSubmit} noValidate className="sheet-form" aria-label={title} data-testid="loan-form" data-direction={draft.direction}>
        {!isDesktop && <MobileTitle title={title} titleId={titleId} titleRef={titleRef} />}

        <PersonField draft={draft} players={players} onChange={change} />
        <DatesFields lentOn={draft.lentOn} dueOn={draft.dueOn} onChange={change} />

        <div className="loan-form__lines">
          <h3 className="loan-form__heading">{outgoing ? t("loans.lentCards") : t("loans.borrowedCards")}</h3>
          <LoanLinesField
            lines={draft.lines}
            inventories={inventories ?? []}
            deckNames={deckNames}
            deckChoice={deckChoice}
            onChange={(lines) => change({ lines })}
          />
          {outgoing ? (
            <LendablePicker lines={draft.lines} own={own} onChange={(lines) => change({ lines })} />
          ) : (
            <BorrowPicker lines={draft.lines} onChange={(lines) => change({ lines })} />
          )}
        </div>

        <LoanNotesField value={draft.notes} onChange={(notes) => change({ notes })} />

        {submission.problems.length > 0 && (
          <ul className="error-text loan-form__problems" role="alert" data-testid="loan-form-problems">
            {submission.problems.map((problem) => (
              <li key={problem}>
                <RefusalMessage message={problem} />
              </li>
            ))}
          </ul>
        )}
        {submission.error && (
          <p className="error-text" role="alert" data-testid="loan-form-error">
            <RefusalMessage message={submission.error} />
          </p>
        )}

        {isDesktop ? (
          <SheetFooter onCancel={onClose} primaryLabel={submitLabel} primaryDisabled={submission.pending} primaryTestId="loan-form-submit" />
        ) : (
          <div className="sheet-form__footer">
            <Pill type="submit" disabled={submission.pending} data-testid="loan-form-submit">
              {submitLabel}
            </Pill>
            <p className="floating-hint">{t("loans.savedLocally")}</p>
          </div>
        )}
      </form>
    </Sheet>
  );
}
