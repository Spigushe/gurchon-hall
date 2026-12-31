import { useState } from "react";
import { HandArrowDownIcon, PlusIcon } from "@phosphor-icons/react";
import type { BorrowedOption } from "../loans/borrowedPick";
import { t } from "../../i18n/translate";

/**
 * « Cartes empruntées » du détail d'une carte (v2.5.1, D24, C45) : une puce par emprunt
 * et impression, après les exemplaires du stock. Une puce met un exemplaire dans le deck ;
 * quand la carte joue des proxies, le remplacement passe par « Remplacer des proxies ».
 */
export function BorrowedChips({
  options,
  busy,
  setAbbrev,
  onAdd,
}: {
  options: readonly BorrowedOption[];
  busy: boolean;
  setAbbrev: (cardSetId: number) => string;
  onAdd: (option: BorrowedOption) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="deck-card-detail__add" data-testid="deck-card-borrowed-options">
      <p className="deck-card-detail__kicker">{t("decks.borrowedCards")}</p>
      {options.map((option) => (
        <button
          key={`${option.loan}|${option.languageCode}|${option.cardSetId}`}
          type="button"
          className="chip-action"
          disabled={busy}
          data-testid="deck-card-borrowed-option"
          data-loan-key={option.loan}
          data-language={option.languageCode}
          data-card-set-id={option.cardSetId}
          onClick={() => onAdd(option)}
        >
          <HandArrowDownIcon size={14} aria-hidden="true" />
          {t("decks.borrowedFrom", {
            lender: option.lender,
            language: option.languageCode,
            set: setAbbrev(option.cardSetId),
            quantity: option.quantity,
          })}
        </button>
      ))}
    </div>
  );
}

/**
 * « + Une carte empruntée », à côté de « + Un proxy » (D33). Un seul emprunt et une seule
 * impression : la carte entre aussitôt. Plusieurs : le bouton déplie le choix.
 */
export function AddBorrowedControl({
  options,
  busy,
  setAbbrev,
  onAdd,
}: {
  options: readonly BorrowedOption[];
  busy: boolean;
  setAbbrev: (cardSetId: number) => string;
  onAdd: (option: BorrowedOption) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  if (options.length === 0) return null;
  const single = options.length === 1;
  const add = (option: BorrowedOption) => {
    setChoosing(false);
    onAdd(option);
  };
  return (
    <>
      <button
        type="button"
        className="chip-action"
        disabled={busy}
        aria-expanded={single ? undefined : choosing}
        data-testid="deck-card-add-borrowed"
        onClick={() => (single ? add(options[0]) : setChoosing((open) => !open))}
      >
        <PlusIcon size={14} />
        <HandArrowDownIcon size={14} aria-hidden="true" />
        {t("decks.oneBorrowedCard")}
      </button>
      {!single && choosing && <BorrowedChips options={options} busy={busy} setAbbrev={setAbbrev} onAdd={add} />}
    </>
  );
}
