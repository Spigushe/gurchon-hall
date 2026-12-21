import { TrashIcon } from "@phosphor-icons/react";
import { Stepper } from "../../components/Stepper";
import type { DeckKey, LocalInventory } from "../../offline/vtes";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import type { DraftLine, DraftReturn } from "./loanFormModel";
import { sourceLabel } from "./loansModel";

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
        aria-label={`Jour du retour de ${line.cardName}`}
        data-testid="loan-form-return-day"
        onChange={(event) => onChange({ ...item, returnedOn: event.target.value })}
      />
      <Stepper
        label="Exemplaires rendus"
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
        aria-label={`Retirer ce retour de ${line.cardName}`}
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
  onChange,
  onRemove,
}: {
  line: DraftLine;
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<DeckKey, string>;
  setLabel: string;
  onChange: (next: DraftLine) => void;
  onRemove: () => void;
}) {
  const from =
    line.source === null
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
            {from !== null && ` · depuis ${from}`}
          </small>
        </span>
        <button
          type="button"
          className="btn-text"
          aria-label={`Retirer ${line.cardName} du prêt`}
          data-testid="loan-form-line-remove"
          onClick={onRemove}
        >
          <TrashIcon size={18} aria-hidden="true" />
        </button>
      </div>
      <Stepper
        label="Exemplaires"
        labelDetail={`${line.cardName} (${line.languageCode})`}
        value={line.quantity}
        min={1}
        variant="row"
        onChange={(quantity) => onChange({ ...line, quantity })}
      />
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

export function LoanLinesField({
  lines,
  inventories,
  deckNames,
  onChange,
}: {
  lines: readonly DraftLine[];
  inventories: readonly LocalInventory[];
  deckNames: ReadonlyMap<DeckKey, string>;
  onChange: (lines: DraftLine[]) => void;
}) {
  const cardSets = useCardSetOptions();
  if (lines.length === 0) {
    return (
      <p className="hint" data-testid="loan-form-lines-empty">
        Aucune carte pour l'instant.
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
          setLabel={cardSets.byId.get(line.cardSetId)?.abbrev ?? `ext. ${line.cardSetId}`}
          onChange={(next) => onChange(lines.map((other) => (other.uid === line.uid ? next : other)))}
          onRemove={() => onChange(lines.filter((other) => other.uid !== line.uid))}
        />
      ))}
    </ul>
  );
}
