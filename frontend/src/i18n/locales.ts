/** Interface languages. English is the default and the reference catalogue. */
export const LOCALES = ["en", "fr", "es", "de", "pt-BR"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Each language named in itself: never translated. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
  "pt-BR": "Português (Brasil)",
};

/** BCP 47 tag given to `Intl` (dates, numbers, sorting). English uses day-month-year. */
export const INTL_TAGS: Readonly<Record<Locale, string>> = {
  en: "en-GB",
  fr: "fr-FR",
  es: "es-ES",
  de: "de-DE",
  "pt-BR": "pt-BR",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
