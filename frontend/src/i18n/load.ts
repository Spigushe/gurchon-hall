import type { Locale } from "./locales";
import { readStoredLocale, storeLocale } from "./storage";
import { currentLocale, installMessages, t } from "./translate";
import type { MessageSet } from "./types";

/** One chunk per language, all precached by the service worker: switching works offline. */
const LOADERS: Readonly<Record<Locale, () => Promise<{ default: MessageSet }>>> = {
  en: () => import("./messages/en"),
  fr: () => import("./messages/fr"),
  es: () => import("./messages/es"),
  de: () => import("./messages/de"),
  "pt-BR": () => import("./messages/pt-BR"),
};

export async function loadLocale(locale: Locale): Promise<void> {
  installMessages(locale, (await LOADERS[locale]()).default);
  document.documentElement.lang = locale;
  // The staging build has its own title (`stagingBuild.ts`), the same in every language.
  if (import.meta.env.VITE_APP_ENV !== "staging") document.title = t("common.appTitle");
}

export const loadStoredLocale = (): Promise<void> => loadLocale(readStoredLocale());

/**
 * Keeps the language on this device and reloads if it is not the one displayed.
 * `false` when the device refuses storage: nothing was changed.
 */
export function switchLocale(locale: Locale, reload: () => void = () => window.location.reload()): boolean {
  if (!storeLocale(locale)) return false;
  if (locale !== currentLocale()) reload();
  return true;
}
