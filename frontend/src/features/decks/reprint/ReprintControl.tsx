import { useId } from "react";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react";
import { useGuardedAction } from "../../../components/useGuardedAction";
import {
  useReprintChoices,
  useVtesOffline,
  type DeckKey,
  type LocalDeckCard,
  type Printing,
  type ReprintChoices,
  type ReprintOwned,
  type ReprintPart,
} from "../../../offline/vtes";
import { InlineEditorHold } from "../../games/InlineEditorHold";
import {
  REPRINT_BUTTON_TEXT,
  REPRINT_CANCEL,
  REPRINT_CHOOSE_PART,
  REPRINT_CHOOSE_PRINTING,
  REPRINT_COUNT_LABEL,
  REPRINT_EXTENSION_LABEL,
  REPRINT_EXTENSION_PLACEHOLDER,
  REPRINT_LANGUAGE_PLACEHOLDER,
  REPRINT_LANGUAGE_LABEL,
  REPRINT_LOADING,
  REPRINT_OTHERS_LEGEND,
  REPRINT_OWNED_LEGEND,
  REPRINT_PART_LABELS,
  REPRINT_PART_LEGEND,
  REPRINT_SOURCES_LEGEND,
  REPRINT_SUBMIT,
  emptyChoicesLabel,
  missingSourcesLabel,
  ownedOptionLabel,
  recapLabel,
  reprintButtonLabel,
  transferHint,
} from "./reprintLabels";
import { groupByExtension, heldParts, samePrinting, toTransfers } from "./reprintModel";
import { useReprintDraft, type ReprintView } from "./useReprintDraft";
import { t } from "../../../i18n/translate";

type SetLabel = (cardSetId: number) => string;

/** Le bouton compact de la ligne langue × extension (D12) : replie ou déplie le contrôle sous la ligne. */
export function ReprintToggle({
  who,
  open,
  panelId,
  onToggle,
}: {
  who: string;
  open: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="chip-action chip-action--neutral deck-card-reprint__toggle"
      aria-label={reprintButtonLabel(who)}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      data-testid="deck-card-reprint-toggle"
      onClick={onToggle}
    >
      <ArrowsLeftRightIcon size={16} aria-hidden="true" />
      {REPRINT_BUTTON_TEXT}
    </button>
  );
}

function PartChoice({ parts, value, onChoose }: { parts: ReprintPart[]; value: ReprintPart | null; onChoose: (part: ReprintPart) => void }) {
  return (
    <fieldset className="deck-card-reprint__group">
      <legend className="deck-card-detail__kicker">{REPRINT_PART_LEGEND}</legend>
      <div className="deck-card-reprint__options">
        {parts.map((part) => (
          <button
            key={part}
            type="button"
            className="chip-action chip-action--neutral deck-card-reprint__option"
            aria-pressed={value === part}
            data-testid="deck-card-reprint-part"
            data-part={part}
            onClick={() => onChoose(part)}
          >
            {REPRINT_PART_LABELS[part]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function OwnedOptions({
  owned,
  target,
  setLabel,
  onChoose,
}: {
  owned: ReprintOwned[];
  target: Printing | null;
  setLabel: SetLabel;
  onChoose: (printing: Printing) => void;
}) {
  if (owned.length === 0) return null;
  return (
    <fieldset className="deck-card-reprint__group">
      <legend className="deck-card-detail__kicker">{REPRINT_OWNED_LEGEND}</legend>
      <div className="deck-card-reprint__options">
        {owned.map((item) => (
          <button
            key={`${item.languageCode}|${item.cardSetId}`}
            type="button"
            className="chip-action chip-action--neutral deck-card-reprint__option"
            aria-pressed={target !== null && samePrinting(item, target)}
            data-testid="deck-card-reprint-owned"
            data-language={item.languageCode}
            data-card-set-id={item.cardSetId}
            data-free={item.free}
            onClick={() => onChoose({ languageCode: item.languageCode, cardSetId: item.cardSetId })}
          >
            {ownedOptionLabel(item.languageCode, setLabel(item.cardSetId), item.free)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Toutes les autres impressions : une extension, puis une langue de cette extension (une dizaine de chaque au plus).
 * L'extension part de celle de la ligne (2026-12-13) : pour ne changer que la langue, on choisit la langue, sans
 * rechercher l'extension dans la liste.
 */
function OtherOptions({
  others,
  line,
  target,
  setLabel,
  onChoose,
}: {
  others: Printing[];
  line: Printing;
  target: Printing | null;
  setLabel: SetLabel;
  onChoose: (printing: Printing) => void;
}) {
  const id = useId();
  if (others.length === 0) return null;
  const groups = groupByExtension(others);
  const chosen = target && others.some((item) => samePrinting(item, target)) ? target : null;
  const group = groups.find((item) => item.cardSetId === (chosen ? chosen.cardSetId : line.cardSetId));
  const pickExtension = (value: string) => {
    const next = groups.find((item) => String(item.cardSetId) === value);
    if (next) onChoose({ cardSetId: next.cardSetId, languageCode: next.languages[0] });
  };
  return (
    <fieldset className="deck-card-reprint__group">
      <legend className="deck-card-detail__kicker">{REPRINT_OTHERS_LEGEND}</legend>
      <div className="deck-card-reprint__selects">
        <div className="field">
          <label htmlFor={`${id}-ext`}>{REPRINT_EXTENSION_LABEL}</label>
          <select
            id={`${id}-ext`}
            className="underline-field"
            value={group ? String(group.cardSetId) : ""}
            data-testid="deck-card-reprint-extension"
            onChange={(event) => pickExtension(event.target.value)}
          >
            <option value="" disabled>
              {REPRINT_EXTENSION_PLACEHOLDER}
            </option>
            {groups.map((item) => (
              <option key={item.cardSetId} value={String(item.cardSetId)}>
                {setLabel(item.cardSetId)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-lang`}>{REPRINT_LANGUAGE_LABEL}</label>
          <select
            id={`${id}-lang`}
            className="underline-field"
            value={chosen?.languageCode ?? ""}
            disabled={!group}
            data-testid="deck-card-reprint-language"
            onChange={(event) => group && onChoose({ cardSetId: group.cardSetId, languageCode: event.target.value })}
          >
            {!chosen && (
              <option value="" disabled>
                {group ? REPRINT_LANGUAGE_PLACEHOLDER : ""}
              </option>
            )}
            {group?.languages.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}

function CountStepper({ who, view, onChange }: { who: string; view: ReprintView; onChange: (value: number) => void }) {
  return (
    <div className="deck-card-reprint__count">
      <span className="deck-card-detail__kicker">{REPRINT_COUNT_LABEL}</span>
      <div className="stepper stepper--row" role="group" aria-label={t("decks.howManyFor", { card: who })}>
        <button
          type="button"
          className="stepper__btn"
          aria-label={t("decks.removeOneToChange", { card: who })}
          data-testid="deck-card-reprint-minus"
          disabled={view.count <= 1}
          onClick={() => onChange(view.count - 1)}
        >
          −
        </button>
        <span className="stepper__value" data-testid="deck-card-reprint-count">
          {view.count}
        </span>
        <button
          type="button"
          className="stepper__btn stepper__btn--accent"
          aria-label={t("decks.addOneToChange", { card: who })}
          data-testid="deck-card-reprint-plus"
          disabled={view.count >= view.bound}
          onClick={() => onChange(view.count + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** D10 : l'utilisateur choisit d'où viennent les exemplaires que le rangement du deck n'a pas. */
function SourcePicker({
  owned,
  view,
  onAdjust,
}: {
  owned: ReprintOwned;
  view: ReprintView;
  onAdjust: (key: string, delta: 1 | -1, available: number) => void;
}) {
  return (
    <fieldset className="deck-card-reprint__group" data-testid="deck-card-reprint-sources">
      <legend className="deck-card-detail__kicker">{REPRINT_SOURCES_LEGEND}</legend>
      <p className="hint">{transferHint(owned.freeInDeck, view.need)}</p>
      <ul className="deck-card-reprint__sources">
        {owned.elsewhere.map((source) => {
          const picked = view.picks[source.inventoryKey] ?? 0;
          return (
            <li key={source.inventoryKey} className="deck-card-reprint__source" data-testid="deck-card-reprint-source" data-inventory-key={source.inventoryKey}>
              <span className="deck-card-detail__label">
                {source.inventoryName} · {t("decks.freeCount", { count: source.available })}
              </span>
              <span className="stepper stepper--row" role="group" aria-label={t("decks.copiesTakenFrom", { name: source.inventoryName })}>
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label={t("decks.takeOneLessFrom", { name: source.inventoryName })}
                  data-testid="deck-card-reprint-source-minus"
                  disabled={picked <= 0}
                  onClick={() => onAdjust(source.inventoryKey, -1, source.available)}
                >
                  −
                </button>
                <span className="stepper__value" data-testid="deck-card-reprint-source-count">
                  {picked}
                </span>
                <button
                  type="button"
                  className="stepper__btn stepper__btn--accent"
                  aria-label={t("decks.takeOneMoreFrom", { name: source.inventoryName })}
                  data-testid="deck-card-reprint-source-plus"
                  disabled={picked >= source.available || view.picked >= view.need}
                  onClick={() => onAdjust(source.inventoryKey, 1, source.available)}
                >
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** La phrase d'état : ce qui manque pour valider, ou ce qui va se passer. */
function statusText(view: ReprintView, setLabel: SetLabel, owned: ReprintOwned | undefined): { text: string; ready: boolean } {
  if (!view.part) return { text: REPRINT_CHOOSE_PART, ready: false };
  if (!view.target) return { text: REPRINT_CHOOSE_PRINTING, ready: false };
  if (view.picked < view.need) return { text: missingSourcesLabel(view.need - view.picked), ready: false };
  const names = new Map((owned?.elsewhere ?? []).map((source) => [source.inventoryKey as string, source.inventoryName]));
  const taken = toTransfers(view.picks).map(({ source, quantity }) => ({ name: names.get(source as string) ?? t("decks.aStorage"), quantity }));
  const printing = `${view.target.languageCode} · ${setLabel(view.target.cardSetId)}`;
  return { text: recapLabel(view.part, view.count, printing, taken), ready: true };
}

function ReprintForm({
  deckKey,
  line,
  who,
  choices,
  setLabel,
  busy,
  onClose,
}: {
  deckKey: DeckKey;
  line: LocalDeckCard;
  who: string;
  choices: ReprintChoices;
  setLabel: SetLabel;
  busy: boolean;
  onClose: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const draft = useReprintDraft(line, choices);
  const { view } = draft;
  const label = (printing: Printing) => `${printing.languageCode} · ${setLabel(printing.cardSetId)}`;
  const choose = (printing: Printing) => draft.chooseTarget(printing, label(printing));
  const status = statusText(view, setLabel, view.owned);
  const hasChoices = choices.owned.length > 0 || (view.part === "proxy" && choices.others.length > 0);
  // D16 : rien à proposer, le panneau n'a que l'explication et « Annuler ».
  const nothingToOffer = view.part !== null && !hasChoices;

  const submit = async () => {
    if (!view.part || !view.target) return;
    const ok = await action.run(() =>
      actions.reprintDeckCard(deckKey, {
        line: { cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId },
        target: view.target as Printing,
        part: view.part as ReprintPart,
        count: view.count,
        transfers: view.part === "real" ? toTransfers(view.picks) : undefined,
      }),
    );
    if (ok) onClose();
  };

  return (
    <>
      {view.askPart && <PartChoice parts={heldParts(line)} value={view.part} onChoose={draft.choosePart} />}
      {view.part && (
        <>
          <OwnedOptions owned={choices.owned} target={view.target} setLabel={setLabel} onChoose={choose} />
          {view.part === "proxy" && <OtherOptions others={choices.others} line={line} target={view.target} setLabel={setLabel} onChoose={choose} />}
          {!hasChoices && (
            <p className="hint" data-testid="deck-card-reprint-empty">
              {emptyChoicesLabel(view.part, line.proxyQuantity > 0)}
            </p>
          )}
          {view.target && <CountStepper who={who} view={view} onChange={draft.setCount} />}
          {view.notice && (
            <p className="hint" role="status" data-testid="deck-card-reprint-notice">
              {view.notice}
            </p>
          )}
          {view.target && view.owned && view.need > 0 && <SourcePicker owned={view.owned} view={view} onAdjust={draft.adjust} />}
        </>
      )}
      {!nothingToOffer && (
        <p className="hint" data-testid="deck-card-reprint-status" data-ready={status.ready}>
          {status.text}
        </p>
      )}
      <div className="confirm-row">
        {!nothingToOffer && (
          <button
            type="button"
            className="chip-action chip-action--accent"
            disabled={!status.ready || busy || action.pending}
            data-testid="deck-card-reprint-submit"
            onClick={() => void submit()}
          >
            {REPRINT_SUBMIT}
          </button>
        )}
        <button type="button" className="chip-action chip-action--neutral" data-testid="deck-card-reprint-cancel" onClick={onClose}>
          {REPRINT_CANCEL}
        </button>
      </div>
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-card-reprint-error">
          {action.error}
        </p>
      )}
    </>
  );
}

/** Le contrôle déplié sous la ligne (D8, D12) : sans feuille ni modale, une part à la fois. */
export function ReprintPanel({
  id,
  deckKey,
  line,
  who,
  setLabel,
  busy,
  onClose,
}: {
  id: string;
  deckKey: DeckKey;
  line: LocalDeckCard;
  who: string;
  setLabel: SetLabel;
  busy: boolean;
  onClose: () => void;
}) {
  const choices = useReprintChoices(deckKey, { cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId });
  return (
    <div className="deck-card-reprint" id={id} data-testid="deck-card-reprint-panel">
      <InlineEditorHold />
      {choices === undefined ? (
        <p className="hint">{REPRINT_LOADING}</p>
      ) : (
        <ReprintForm deckKey={deckKey} line={line} who={who} choices={choices} setLabel={setLabel} busy={busy} onClose={onClose} />
      )}
    </div>
  );
}
