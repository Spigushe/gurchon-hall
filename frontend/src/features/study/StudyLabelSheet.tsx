import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { Sheet, SheetFooter, SheetHeader } from "../../components/Sheet";
import { useGuardedAction } from "../../components/useGuardedAction";
import { t } from "../../i18n";
import { cardLabel, cardSetLabelById } from "../../labels";
import { useLiveQuery } from "../../offline/react";
import { useVtesOffline, type CardRow } from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { CONDITIONS, NOTE_MAX, type StudyLabel } from "./studyModel";

/** A new photo has no card yet; the rest has a starting value. */
export type StudyLabelDraft = Omit<StudyLabel, "card_id"> & { card_id: number | null };

const EMPTY: StudyLabelDraft = { card_id: null, card_set_id: null, language_code: null, conditions: [], note: "" };

/** Says what a photo of the study shows: card, set, language, shooting conditions. */
export function StudyLabelSheet({
  title,
  photo,
  initial = EMPTY,
  onSave,
  onClose,
}: {
  title: string;
  photo: ReactNode;
  initial?: StudyLabelDraft;
  onSave: (label: StudyLabel) => Promise<unknown>;
  onClose: () => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { db } = useVtesOffline();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const [label, setLabel] = useState(initial);
  const [invalid, setInvalid] = useState<string | null>(null);
  const cardId = label.card_id;
  const card = useLiveQuery(
    useCallback(async () => (cardId === null ? undefined : db.cards.get(cardId)), [db, cardId]),
  );

  const change = (changes: Partial<StudyLabelDraft>) => setLabel((current) => ({ ...current, ...changes }));
  const pick = (next: CardRow) => {
    setInvalid(null);
    // A card of a single set gives it; otherwise it remains to be chosen.
    change({ card_id: next.id, card_set_id: next.cardSetIds.length === 1 ? next.cardSetIds[0] : null });
  };

  const save = async () => {
    const { card_id, ...rest } = label;
    if (card_id === null) return setInvalid(t("study.chooseCard"));
    if (await action.run(() => onSave({ ...rest, card_id }))) onClose();
  };

  return (
    <Sheet
      titleId={`${id}-title`}
      titleRef={titleRef}
      onClose={onClose}
      onPrimaryAction={() => void save()}
      data-testid="study-label"
    >
      <SheetHeader title={title} titleId={`${id}-title`} titleRef={titleRef} onClose={onClose} />
      <form
        className="sheet-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {photo}
        <CardPicker onSelect={pick} />
        <p className="chosen-row" data-testid="study-card">
          {card ? t("study.chosenCard", { card: cardLabel(card) }) : t("study.noCard")}
        </p>
        <div className="field">
          <label htmlFor={`${id}-set`}>{t("stock.set")}</label>
          <select
            id={`${id}-set`}
            className="underline-field"
            value={label.card_set_id ?? ""}
            onChange={(event) => change({ card_set_id: event.target.value ? Number(event.target.value) : null })}
            data-testid="study-set"
          >
            <option value="">{t("study.unknown")}</option>
            {card?.cardSetIds.map((setId) => (
              <option key={setId} value={setId}>
                {cardSetLabelById(setId, cardSets.byId)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-language`}>{t("stock.language")}</label>
          <select
            id={`${id}-language`}
            className="underline-field"
            value={label.language_code ?? ""}
            onChange={(event) => change({ language_code: event.target.value || null })}
            data-testid="study-language"
          >
            <option value="">{t("study.unknown")}</option>
            {languages.map(({ code, label: name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="study-conditions">
          <legend>{t("study.conditions")}</legend>
          {CONDITIONS.map(({ code, label: name }) => (
            <label key={code} className="chip">
              <input
                type="checkbox"
                checked={label.conditions.includes(code)}
                onChange={(event) =>
                  change({
                    conditions: event.target.checked
                      ? [...label.conditions, code]
                      : label.conditions.filter((other) => other !== code),
                  })
                }
              />
              {name}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor={`${id}-note`}>{t("study.note")}</label>
          <input
            id={`${id}-note`}
            className="underline-field"
            maxLength={NOTE_MAX}
            value={label.note}
            onChange={(event) => change({ note: event.target.value })}
            data-testid="study-note"
          />
        </div>
        {(invalid ?? action.error) && (
          <p className="error-text" role="alert" data-testid="study-label-error">
            {invalid ?? action.error}
          </p>
        )}
        <SheetFooter
          onCancel={onClose}
          primaryLabel={t("study.save")}
          primaryDisabled={action.pending}
          primaryTestId="study-label-save"
        />
      </form>
    </Sheet>
  );
}
