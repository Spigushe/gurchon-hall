import { TrashIcon } from "@phosphor-icons/react";
import { Stepper } from "../../components/Stepper";
import type { DeckKey, LocalInventory } from "../../offline/vtes";
import { planLabel, type DeckOffer } from "./borrowDeckModel";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import type { DraftLine, DraftReturn } from "./loanFormModel";
import { sourceLabel } from "./loansModel";
import { t } from "../../i18n";

/**
 * Les lignes du brouillon d'un prêt : une impression et sa quantité, la source
 * d'un prêt sortant, et, en modification, les retours déjà saisis (D6 : on les
 * corrige ici, la liste complète remplaçant celle du prêt).
 */

function ReturnRow({
  line,
  item,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  item: DraftReturn;
  onChange: (next: DraftReturn) => void;
  onRemove: () => void;
}) {
  return (
    <li className="loan-return-edit" data-testid="loan-form-return">
      <input
        type="date"
        className="underline-field"
        value={item.returnedOn}
        aria-label={t("loans.returnDayOf", { card: line.cardName })}
        data-testid="loan-form-return-day"
        onChange={(event) => onChange({ ...item, returnedOn: event.target.value })}
      />
      <Stepper
        label={t("loans.copiesReturned")}
        labelDetail={line.cardName}
        value={item.quantity}
        min={1}
        max={line.quantity}
        variant="row"
        onChange={(quantity) => onChange({ ...item, quantity })}
      />
      <button
        type="button"
        className="btn-text"
        aria-label={t("loans.removeReturnOf", { card: line.cardName })}
        data-testid="loan-form-return-remove"
        onClick={onRemove}
      >
        <TrashIcon size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

function LineRow({
  line,
  inventories,
  deckNames,
  setLabel,
  deckChoice,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<DeckKey, string>;
  setLabel: string;
  /** Emprunt : le choix du deck que la carte sert (D19) ; absent pour un prêt sortant. */
  deckChoice?: DeckChoice;
  onChange: (next: DraftLine) => void;
  onRemove: () => void;
}) {
  const from =
    line.source === null || deckChoice
      ? null
      : sourceLabel(
          { inventoryKey: line.source.kind === "inventory" ? line.source.key : null, deckKey: line.source.kind === "deck" ? line.source.key : null },
          inventories,
          deckNames,
        );
  return (
    <li className="loan-line-edit" data-testid="loan-form-line" data-card-id={line.cardId} data-language={line.languageCode}>
      <div className="loan-line-edit__head">
        <span>
          <span className="loan-line-edit__name">{line.cardName}</span>
          <small className="loan-line-edit__meta">
            {line.languageCode} · {setLabel}
            {from !== null && ` · ${t("loans.metaFrom", { source: from })}`}
          </small>
        </span>
        <button
          type="button"
          className="btn-text"
          aria-label={t("loans.removeFromLoan", { card: line.cardName })}
          data-testid="loan-form-line-remove"
          onClick={onRemove}
        >
          <TrashIcon size={18} aria-hidden="true" />
        </button>
      </div>
      <Stepper
        label={t("loans.copiesLabel")}
        labelDetail={`${line.cardName} (${line.languageCode})`}
        value={line.quantity}
        min={1}
        variant="row"
        onChange={(quantity) => onChange({ ...line, quantity })}
      />
      {deckChoice && <DeckSelect line={line} choice={deckChoice} />}
      {line.returns.length > 0 && (
        <ul className="loan-return-edits" data-testid="loan-form-returns">
          {line.returns.map((item, index) => (
            <ReturnRow
              key={index}
              line={line}
              item={item}
              onChange={(next) => onChange({ ...line, returns: line.returns.map((other, at) => (at === index ? next : other)) })}
              onRemove={() => onChange({ ...line, returns: line.returns.filter((_, at) => at !== index) })}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Le choix du deck d'une ligne d'emprunt (D19) : ce que l'écran en sait, passé par la feuille. */
export interface DeckChoice {
  /** Les decks proposés pour cette ligne, avec ce qu'il faudra écrire d'abord. */
  offersFor: (line: DraftLine) => DeckOffer[];
  /** Le deck choisi n'est plus proposé (quantité montée, deck archivé) : son nom, pour qu'il reste lisible. */
  deckName: (key: DeckKey) => string;
  setLabel: (cardSetId: number) => string;
  onDeck: (uid: string, deck: DeckKey | null) => void;
}

/** « Pour un deck » : la carte empruntée prend la place de proxies de ce deck (D19, C19). */
function DeckSelect({ line, choice }: { line: DraftLine; choice: DeckChoice }) {
  const offers = choice.offersFor(line);
  const chosen = line.source?.kind === "deck" ? line.source.key : "";
  const orphan = chosen !== "" && !offers.some((offer) => offer.deck.key === chosen);
  const id = `loan-deck-${line.uid}`;
  return (
    <div className="field loan-line-edit__deck">
      <label htmlFor={id}>{t("loans.forDeck")}</label>
      <select
        id={id}
        className="underline-field"
        value={chosen}
        data-testid="loan-form-line-deck"
        onChange={(event) => choice.onDeck(line.uid, event.target.value === "" ? null : (event.target.value as DeckKey))}
      >
        <option value="">{t("loans.noDeck")}</option>
        {orphan && <option value={chosen}>{t("loans.notEnoughProxies", { name: choice.deckName(chosen as DeckKey) })}</option>}
        {offers.map((offer) => (
          <option key={offer.deck.key} value={offer.deck.key} data-plan={offer.plan.kind}>
            {t("loans.offerOption", { deck: offer.deck.name, plan: planLabel(offer.plan, line.quantity, choice.setLabel) })}
          </option>
        ))}
      </select>
      {chosen !== "" && (
        <p className="hint" data-testid="loan-form-line-deck-hint">
          {t("loans.deckHint")}
        </p>
      )}
    </div>
  );
}

export function LoanLinesField({
  lines,
  inventories,
  deckNames,
  deckChoice,
  onChange,
}: {
  lines: readonly DraftLine[];
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<DeckKey, string>;
  /** Un emprunt : le choix du deck de chaque ligne. */
  deckChoice?: DeckChoice;
  onChange: (lines: DraftLine[]) => void;
}) {
  const cardSets = useCardSetOptions();
  if (lines.length === 0) {
    return (
      <p className="hint" data-testid="loan-form-lines-empty">
        {t("loans.linesEmpty")}
      </p>
    );
  }
  return (
    <ul className="loan-lines-edit" data-testid="loan-form-lines">
      {lines.map((line) => (
        <LineRow
          key={line.uid}
          line={line}
          inventories={inventories}
          deckNames={deckNames}
          setLabel={cardSets.byId.get(line.cardSetId)?.abbrev ?? t("loans.setShort", { id: line.cardSetId })}
          deckChoice={deckChoice}
          onChange={(next) => onChange(lines.map((other) => (other.uid === line.uid ? next : other)))}
          onRemove={() => onChange(lines.filter((other) => other.uid !== line.uid))}
        />
      ))}
    </ul>
  );
}
