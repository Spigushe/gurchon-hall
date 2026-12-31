import { useId } from "react";
import type { LoanSortKey } from "./loansModel";
import { t } from "../../i18n";

/** Le menu « Trier par » commun à « Mes prêts » et au journal (une option par colonne). */
export function LoansSortSelect({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ key: LoanSortKey; label: string }>;
  value: LoanSortKey;
  onChange: (key: LoanSortKey) => void;
}) {
  const id = useId();
  return (
    <div className="loans-sort">
      <label htmlFor={id} className="loans-sort__label">
        {t("loans.sortBy")}
      </label>
      <select id={id} className="underline-field loans-sort__select" data-testid="loans-sort" value={value} onChange={(event) => onChange(event.target.value as LoanSortKey)}>
        {options.map((option) => (
          <option key={option.key} value={option.key} data-testid={`loans-sort-${option.key}`}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
