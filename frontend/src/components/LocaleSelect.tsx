import { useId, useState } from "react";
import { t } from "../i18n";
import { switchLocale } from "../i18n/load";
import { isLocale, LOCALE_NAMES, LOCALES, type Locale } from "../i18n/locales";
import { canStoreLocale } from "../i18n/storage";
import { currentLocale } from "../i18n/translate";

/**
 * Language choice. `persist` (signed in) stores the choice for the account and
 * must resolve once it is durable: the page only reloads after it. Without it,
 * the choice stays on this device.
 */
export function LocaleSelect({
  persist,
  reload,
}: {
  persist?: (locale: Locale) => Promise<unknown>;
  reload?: () => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<Locale>(currentLocale);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (message: string) => {
    setChosen(currentLocale());
    setSaving(false);
    setError(message);
  };

  const choose = async (locale: Locale) => {
    setError(null);
    // Checked first: the account must not change if this device cannot follow.
    if (!canStoreLocale()) return fail(t("common.localeStorageRefused"));
    setChosen(locale);
    setSaving(true);
    try {
      await persist?.(locale);
    } catch {
      return fail(t("common.localeNotSaved"));
    }
    if (!switchLocale(locale, reload)) return fail(t("common.localeStorageRefused"));
    setSaving(false);
  };

  return (
    <div className="field locale-field">
      <label htmlFor={id}>{t("common.language")}</label>
      <select
        id={id}
        className="underline-field"
        data-testid="locale-select"
        value={chosen}
        disabled={saving}
        onChange={(event) => {
          if (isLocale(event.target.value)) void choose(event.target.value);
        }}
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale} lang={locale}>
            {LOCALE_NAMES[locale]}
          </option>
        ))}
      </select>
      {error && (
        <p className="error-text" role="alert" data-testid="locale-error">
          {error}
        </p>
      )}
    </div>
  );
}
