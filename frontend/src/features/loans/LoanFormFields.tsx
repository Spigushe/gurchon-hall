import { useId } from "react";
import { foldText } from "../../offline/core";
import type { LocalPlayer } from "../../offline/vtes";
import { knownPlayer, type LoanDraft } from "./loanFormModel";
import { isMyName } from "./loansModel";
import { t } from "../../i18n";

/** Les champs de tête d'un prêt : la personne du carnet (création à la volée, D3), les dates, les notes. */

/**
 * La personne : on tape un nom, les personnes du carnet qui lui ressemblent se
 * proposent ; un nom inconnu crée la personne à l'enregistrement, comme à la
 * saisie d'une partie. « Moi » ne se propose pas (un prêt n'est pas à soi-même).
 */
export function PersonField({
  draft,
  players,
  onChange,
}: {
  draft: LoanDraft;
  players: readonly LocalPlayer[];
  onChange: (changes: Partial<LoanDraft>) => void;
}) {
  const id = useId();
  const typed = draft.personName.trim();
  const exact = knownPlayer(players, typed);
  const folded = foldText(typed);
  const suggestions =
    draft.personKey === null && folded !== ""
      ? players.filter((player) => !player.isMe && foldText(player.name).includes(folded) && player !== exact)
      : [];
  const isNew = draft.personKey === null && typed !== "" && exact === undefined && !isMyName(players, typed);
  return (
    <div className="field" data-testid="loan-form-person">
      <label htmlFor={id}>{draft.direction === "out" ? t("loans.personOut") : t("loans.personIn")}</label>
      <input
        id={id}
        type="text"
        className="underline-field"
        value={draft.personName}
        autoComplete="off"
        placeholder={t("loans.personPlaceholder")}
        data-testid="loan-form-person-input"
        onChange={(event) => onChange({ personName: event.target.value, personKey: null })}
      />
      {suggestions.length > 0 && (
        <ul className="loan-suggestions" data-testid="loan-form-person-suggestions">
          {suggestions.slice(0, 5).map((player) => (
            <li key={player.key}>
              <button
                type="button"
                className="loan-suggestions__option"
                data-testid="loan-form-person-option"
                onClick={() => onChange({ personKey: player.key, personName: player.name })}
              >
                {player.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {isNew && (
        <p className="hint" data-testid="loan-form-person-new">
          {t("loans.personNew", { name: typed })}
        </p>
      )}
    </div>
  );
}

/** Jour du prêt (le jour même par défaut) et jour de retour prévu, facultatif. */
export function DatesFields({
  lentOn,
  dueOn,
  onChange,
}: {
  lentOn: string;
  dueOn: string;
  onChange: (changes: Partial<LoanDraft>) => void;
}) {
  const id = useId();
  return (
    <div className="field-row">
      <div className="field">
        <label htmlFor={`${id}-lent`}>{t("loans.lentOn")}</label>
        <input
          id={`${id}-lent`}
          type="date"
          className="underline-field"
          value={lentOn}
          data-testid="loan-form-lent-on"
          onChange={(event) => onChange({ lentOn: event.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-due`}>{t("loans.dueOn")}</label>
        <input
          id={`${id}-due`}
          type="date"
          className="underline-field"
          value={dueOn}
          data-testid="loan-form-due-on"
          onChange={(event) => onChange({ dueOn: event.target.value })}
        />
      </div>
    </div>
  );
}

export function LoanNotesField({ value, onChange }: { value: string; onChange: (notes: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{t("loans.notesOptional")}</label>
      <textarea
        id={id}
        className="underline-field"
        value={value}
        autoComplete="off"
        data-testid="loan-form-notes"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
