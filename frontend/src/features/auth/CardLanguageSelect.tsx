import { useId, useState } from "react";
import { t } from "../../i18n";
import { useVtesOffline } from "../../offline/vtes";
import { useDefaultCardLanguage } from "../stock/useCardLanguageChoice";
import { useLanguageOptions } from "../stock/useLanguageOptions";

/** Default card language of the account: queued like any write, so it works offline. */
export function CardLanguageSelect() {
  const { actions } = useVtesOffline();
  const id = useId();
  const value = useDefaultCardLanguage();
  const options = useLanguageOptions();
  const [failed, setFailed] = useState(false);

  const choose = (code: string) => {
    setFailed(false);
    actions.setAccountCardLanguage(code).catch(() => setFailed(true));
  };

  return (
    <div className="field locale-field">
      <label htmlFor={id}>{t("auth.cardLanguage")}</label>
      <select
        id={id}
        className="underline-field"
        data-testid="card-language-select"
        aria-describedby={`${id}-hint`}
        value={value}
        onChange={(event) => choose(event.target.value)}
      >
        {!options.some((option) => option.code === value) && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option.code} value={option.code}>
            {option.label} ({option.code})
          </option>
        ))}
      </select>
      <p id={`${id}-hint`} className="hint">
        {t("auth.cardLanguageHint")}
      </p>
      {failed && (
        <p className="error-text" role="alert" data-testid="card-language-error">
          {t("common.localeNotSaved")}
        </p>
      )}
    </div>
  );
}
