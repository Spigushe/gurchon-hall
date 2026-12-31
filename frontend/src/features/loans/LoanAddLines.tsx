import { useId, useMemo, useState } from "react";
import { LanguageChips } from "../../components/LanguageChips";
import { Stepper } from "../../components/Stepper";
import { cardLabel, cardSetLabel } from "../../labels";
import {
  useLocalDecks,
  useLocalDeckCardsByDeck,
  useLocalInventories,
  useLocalStockLines,
  type CardRow,
} from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { useCardLanguageChoice } from "../stock/useCardLanguageChoice";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { addLine, newLineUid, type DraftLine, type LineSource } from "./loanFormModel";
import { lendableFromDeck, lendableFromInventory, matching, remaining, type Lendable } from "./lendableModel";
import { t } from "../../i18n";

/**
 * Ajouter des cartes à un prêt (Lot 14b, D4, D5). Un prêt **sortant** prend ses
 * cartes dans une source, rangement (« Non rangé » compris) ou deck, parmi ce
 * qu'elle peut encore prêter ; un **emprunt** les prend dans le catalogue : une
 * carte empruntée n'existe pas dans la collection avant son entrée en prêt.
 */

/** La source d'une option du sélecteur (`inventory:<clé>` ou `deck:<clé>`) ; `null` tant qu'aucune n'est choisie. */
function parseSource(value: string): LineSource | null {
  if (value === "") return null;
  const kind = value.startsWith("deck:") ? "deck" : "inventory";
  return { kind, key: value.slice(value.indexOf(":") + 1) } as LineSource;
}

/** Prêt sortant : choisir la source puis ce qu'elle prête. */
export function LendablePicker({
  lines,
  own,
  onChange,
}: {
  lines: readonly DraftLine[];
  own: ReadonlyMap<string, number>;
  onChange: (lines: DraftLine[]) => void;
}) {
  const id = useId();
  const inventories = useLocalInventories();
  const decks = useLocalDecks({ state: "all" });
  const stock = useLocalStockLines();
  const deckCards = useLocalDeckCardsByDeck();
  const cardSets = useCardSetOptions();
  const [chosen, setChosen] = useState<string | null>(null);
  const [term, setTerm] = useState("");

  const unsorted = inventories?.find((inventory) => inventory.kind === "unsorted");
  const defaultValue = unsorted ? `inventory:${unsorted.key}` : "";
  const value = chosen ?? defaultValue;
  const source = useMemo(() => parseSource(value), [value]);

  const entries = useMemo<Lendable[] | undefined>(() => {
    if (source === null || stock === undefined || deckCards === undefined) return undefined;
    return source.kind === "inventory"
      ? lendableFromInventory(stock, source.key)
      : lendableFromDeck(deckCards.get(source.key) ?? []);
  }, [source, stock, deckCards]);

  const shown = entries ? matching(entries, term) : undefined;
  const add = (entry: Lendable) => {
    if (source === null) return;
    onChange(
      addLine(lines, {
        uid: newLineUid(),
        cardId: entry.cardId,
        cardName: entry.cardName,
        languageCode: entry.languageCode,
        cardSetId: entry.cardSetId,
        quantity: 1,
        source,
        returns: [],
      }),
    );
  };

  return (
    <div className="loan-add" data-testid="loan-form-lendable-picker">
      <div className="field">
        <label htmlFor={`${id}-source`}>{t("loans.takeFrom")}</label>
        <select
          id={`${id}-source`}
          className="underline-field"
          value={value}
          data-testid="loan-form-source"
          onChange={(event) => {
            setChosen(event.target.value);
            setTerm("");
          }}
        >
          {(inventories ?? []).map((inventory) => (
            <option key={inventory.key} value={`inventory:${inventory.key}`}>
              {inventory.name}
            </option>
          ))}
          {(decks ?? []).map((deck) => (
            <option key={deck.key} value={`deck:${deck.key}`}>
              {t("loans.deckOption", { name: deck.name })}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-search`}>{t("loans.searchSource")}</label>
        <input
          id={`${id}-search`}
          type="search"
          className="underline-field"
          value={term}
          autoComplete="off"
          data-testid="loan-form-lendable-search"
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            // Entrée ne valide pas le prêt : elle ne fait que figer la recherche.
            if (event.key === "Enter") event.preventDefault();
          }}
        />
      </div>
      {shown === undefined ? (
        <p className="hint">{t("loans.cardsReading")}</p>
      ) : shown.length === 0 ? (
        <p className="hint" data-testid="loan-form-lendable-empty">
          {entries?.length === 0 ? t("loans.nothingToLend") : t("loans.noCardMatch")}
        </p>
      ) : (
        <ul className="loan-lendable" data-testid="loan-form-lendable">
          {shown.map((entry) => {
            const left = source === null ? 0 : remaining(entry, source, lines, own);
            return (
              <li key={`${entry.cardId}|${entry.languageCode}|${entry.cardSetId}`}>
                <button
                  type="button"
                  className="picker__option"
                  data-testid="loan-form-lendable-option"
                  data-card-id={entry.cardId}
                  data-language={entry.languageCode}
                  disabled={left === 0}
                  onClick={() => add(entry)}
                >
                  <span>{entry.cardName}</span>
                  <small>
                    {entry.languageCode} · {cardSets.byId.has(entry.cardSetId) ? cardSets.byId.get(entry.cardSetId)!.abbrev : t("loans.setShort", { id: entry.cardSetId })}
                    {" · "}
                    {left === 0 ? t("loans.nothingLeft") : t("loans.free", { count: left })}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface Chosen {
  card: CardRow;
  label: string;
}

/** Emprunt : la carte vient du catalogue, avec sa langue, son extension et sa quantité (D5). */
export function BorrowPicker({
  lines,
  onChange,
}: {
  lines: readonly DraftLine[];
  onChange: (lines: DraftLine[]) => void;
}) {
  const id = useId();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [languageCode, setLanguageCode] = useCardLanguageChoice();
  const [cardSetId, setCardSetId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);

  if (!chosen) {
    return (
      <div className="loan-add" data-testid="loan-form-borrow-picker">
        <CardPicker
          onSelect={(card) => {
            setChosen({ card, label: cardLabel(card) });
            setCardSetId(card.latestCardSetId);
            setQuantity(1);
          }}
        />
      </div>
    );
  }
  const setId = cardSetId ?? chosen.card.latestCardSetId;
  const valid = Number.isInteger(quantity) && quantity >= 1;
  const add = () => {
    if (!valid) return;
    onChange(
      addLine(lines, {
        uid: newLineUid(),
        cardId: chosen.card.id,
        cardName: chosen.label,
        languageCode,
        cardSetId: setId,
        quantity,
        source: null,
        returns: [],
      }),
    );
    setChosen(null);
  };
  return (
    <div className="loan-add" data-testid="loan-form-borrow-picker">
      <div className="chosen-row" data-testid="loan-form-borrow-card">
        <span>
          {t("loans.cardLabel")} <strong>{chosen.label}</strong>
        </span>
        <button type="button" className="btn-text" onClick={() => setChosen(null)}>
          {t("loans.change")}
        </button>
      </div>
      <div className="field">
        <LanguageChips legend={t("loans.language")} value={languageCode} onChange={setLanguageCode} options={languages} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-set`}>{t("loans.set")}</label>
        <select
          id={`${id}-set`}
          className="underline-field"
          value={setId}
          data-testid="loan-form-borrow-set"
          onChange={(event) => setCardSetId(Number(event.target.value))}
        >
          {chosen.card.cardSetIds.map((setItem) => (
            <option key={setItem} value={setItem}>
              {cardSets.byId.has(setItem) ? cardSetLabel(cardSets.byId.get(setItem)!) : t("loans.setNumber", { id: setItem })}
            </option>
          ))}
        </select>
      </div>
      <Stepper label={t("loans.borrowedQuantity")} value={quantity} onChange={setQuantity} min={1} />
      <button type="button" className="btn btn-secondary" disabled={!valid} data-testid="loan-form-borrow-add" onClick={add}>
        {t("loans.addToLoan")}
      </button>
    </div>
  );
}
