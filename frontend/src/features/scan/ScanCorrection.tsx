import { useId, useRef, useState, type FormEvent } from "react";
import { LanguageChips } from "../../components/LanguageChips";
import { Sheet, SheetFooter, SheetHeader } from "../../components/Sheet";
import { useGuardedAction } from "../../components/useGuardedAction";
import { t } from "../../i18n";
import { cardLabel, cardSetLabelById } from "../../labels";
import { useVtesOffline, type CardRow, type ScanRow } from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { InventoryField } from "../stock/InventoryField";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import type { InventoryChoice } from "../stock/useInventoryChoice";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { ContactQuestion } from "./ContactQuestion";
import { ScanPhoto } from "./ScanPhoto";
import { DEFAULT_SCAN_LANGUAGE, allWrong, draftFor, type ScanDraft } from "./scanDraft";
import { useScanCards } from "./useScans";
import { useScanSharing } from "./useScanSharing";

/**
 * Corrects a scan with the photo in sight: card, language, set. Saving confirms the scan, one
 * copy joins the collection. If nothing of the reading was right and the photo joins the study, the
 * person is first asked whether they can be contacted about it.
 */
export function ScanCorrection({
  scan,
  destination,
  onClose,
}: {
  scan: ScanRow;
  destination: InventoryChoice;
  onClose: () => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { actions } = useVtesOffline();
  const proposed = useScanCards(scan);
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const [edited, setEdited] = useState<ScanDraft | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const sharing = useScanSharing().answer === true;

  const codes = languages.map((language) => language.code);
  const first = proposed?.at(0);
  const shown = first ? draftFor(first, scan, codes) : null;
  const draft: ScanDraft = edited ?? shown ?? { card: null, languageCode: DEFAULT_SCAN_LANGUAGE, cardSetId: null };
  const { card, cardSetId } = draft;

  const pick = (next: CardRow) => {
    setInvalid(null);
    // A language already chosen stays; the set depends on the card.
    const fresh = draftFor(next, scan, codes);
    setEdited({ ...fresh, languageCode: edited?.languageCode ?? fresh.languageCode });
  };

  const save = async (contact?: boolean) => {
    if (!card || cardSetId === null) return setInvalid(t("scan.chooseACard"));
    setInvalid(null);
    if (contact === undefined && sharing && scan.keptIfCorrected && allWrong(shown, draft)) return setAsking(true);
    setAsking(false);
    const answer = { cardId: card.id, languageCode: draft.languageCode, cardSetId, inventory: destination.arg, contact };
    if (await action.run(() => actions.confirmScan(scan.id, answer))) onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save();
  };

  return (
    <Sheet
      titleId={`${id}-title`}
      titleRef={titleRef}
      onClose={onClose}
      onPrimaryAction={() => void save()}
      variant="pushed"
      data-testid="scan-correction"
    >
      <SheetHeader title={t("scan.correctTitle")} titleId={`${id}-title`} titleRef={titleRef} onClose={onClose} />
      <form className="sheet-form" onSubmit={onSubmit} noValidate>
        <ScanPhoto scan={scan} className="scan-correction__photo" />

        {proposed !== undefined && proposed.length > 0 && (
          <fieldset className="language-chips" data-testid="scan-candidates">
            <legend>{t("scan.proposedCards")}</legend>
            <div className="language-chips__row">
              {proposed.map((candidate) => (
                <label key={candidate.id} className="chip">
                  <input
                    type="radio"
                    name={`${id}-card`}
                    checked={card?.id === candidate.id}
                    onChange={() => pick(candidate)}
                  />
                  {cardLabel(candidate)}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <CardPicker onSelect={pick} />
        <p className="chosen-row" data-testid="scan-chosen">
          {card ? t("scan.chosenCard", { card: cardLabel(card) }) : t("scan.noCardChosen")}
        </p>

        <div className="field">
          <LanguageChips
            legend={t("stock.language")}
            value={draft.languageCode}
            onChange={(languageCode) => setEdited({ ...draft, languageCode })}
            options={languages}
          />
        </div>

        {card && (
          <div className="field">
            <label htmlFor={`${id}-set`}>{t("stock.set")}</label>
            <select
              id={`${id}-set`}
              className="underline-field"
              value={cardSetId ?? undefined}
              onChange={(event) => setEdited({ ...draft, cardSetId: Number(event.target.value) })}
              data-testid="scan-card-set"
            >
              {card.cardSetIds.map((setId) => (
                <option key={setId} value={setId}>
                  {cardSetLabelById(setId, cardSets.byId)}
                </option>
              ))}
            </select>
          </div>
        )}

        <InventoryField choice={destination} testId="scan-correction-inventory" />

        {(invalid ?? action.error) && (
          <p className="error-text" role="alert" data-testid="scan-correction-error">
            {invalid ?? action.error}
          </p>
        )}
        <SheetFooter
          onCancel={onClose}
          primaryLabel={t("scan.addToCollection")}
          primaryDisabled={action.pending}
          primaryTestId="scan-correction-save"
        />
      </form>
      {asking && <ContactQuestion onAnswer={(contact) => void save(contact)} onClose={() => setAsking(false)} />}
    </Sheet>
  );
}
