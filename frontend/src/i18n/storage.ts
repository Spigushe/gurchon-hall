import { DEFAULT_LOCALE, isLocale, type Locale } from "./locales";

/**
 * This device's copy of the language, read before the first render, signed in or
 * not, online or not. The account holds the lasting choice; not tied to one
 * account, so it survives signing out.
 */
export const LOCALE_KEY = "gurchon:locale";

export function readStoredLocale(): Locale {
  try {
    const value = window.localStorage.getItem(LOCALE_KEY);
    return isLocale(value) ? value : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/** `false` when the device refuses storage: reloading would then change nothing. */
export function storeLocale(locale: Locale): boolean {
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}
