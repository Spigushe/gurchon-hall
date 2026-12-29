import { HandArrowDownIcon } from "@phosphor-icons/react";
import { Stepper } from "../../components/Stepper";
import type { BorrowedOption } from "./borrowedPick";

/**
 * « Dont empruntées » (D24, C45), pour le picker du deck et la feuille d'ajout de Chercher
 * (D34) : affiché quand la carte a des exemplaires empruntés sans deck. Une autre impression
 * que celle choisie garde son indication, avec « Prendre cette impression ».
 */
export function BorrowedField({
  options,
  value,
  max,
  onChange,
  languageCode,
  cardSetId,
  setName,
  onPick,
  testId,
}: {
  options: readonly BorrowedOption[];
  value: number;
  max: number;
  onChange: (next: number) => void;
  /** L'impression choisie dans le formulaire. */
  languageCode: string;
  cardSetId: number | null;
  setName: (cardSetId: number) => string;
  onPick: (option: BorrowedOption) => void;
  testId: string;
}) {
  if (options.length === 0) return null;
  return (
    <div data-testid={testId}>
      <Stepper label="Dont empruntées" value={value} onChange={onChange} min={0} max={max} />
      {options.map((option) => (
        <p key={`${option.loan}|${option.languageCode}|${option.cardSetId}`} className="hint" data-testid={`${testId}-source`}>
          <HandArrowDownIcon size={14} aria-hidden="true" /> Empruntée à {option.lender} : {option.quantity} en{" "}
          {option.languageCode} · {setName(option.cardSetId)}, sans deck.{" "}
          {(option.languageCode !== languageCode || option.cardSetId !== cardSetId) && (
            <button type="button" className="btn-text" data-testid={`${testId}-take`} onClick={() => onPick(option)}>
              Prendre cette impression
            </button>
          )}
        </p>
      ))}
    </div>
  );
}
