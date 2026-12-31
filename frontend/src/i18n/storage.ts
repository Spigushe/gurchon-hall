import { DEFAULT_LOCALE, isLocale, type Locale } from "./locales";

/**
 * This device's copy of the language, read before the first render, signed in or
 * not, online or not. The account holds the lasting choice; not tied to one
 * account, so it survives signing out.
 */
export const LOCALE_KEY = "gurchon:locale";

/** The language kept on this device, `null` if none was ever stored (or storage is refused). */
export function readChosenLocale(): Locale | null {
  try {
    const value = window.localStorage.getItem(LOCALE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

export const readStoredLocale = (): Locale => readChosenLocale() ?? DEFAULT_LOCALE;

/** Whether this device accepts a write, without changing the stored language. */
export function canStoreLocale(): boolean {
  try {
    window.localStorage.setItem(`${LOCALE_KEY}:probe`, "1");
    window.localStorage.removeItem(`${LOCALE_KEY}:probe`);
    return true;
  } catch {
    return false;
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
