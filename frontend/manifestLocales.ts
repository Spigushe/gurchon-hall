import type { Locale } from "./src/i18n/locales.ts";
import type { Catalog } from "./src/i18n/types.ts";
import de from "./src/i18n/messages/de/common.ts";
import es from "./src/i18n/messages/es/common.ts";
import fr from "./src/i18n/messages/fr/common.ts";
import ptBR from "./src/i18n/messages/pt-BR/common.ts";

/** English is not here: it is the manifest's own `name` and `description`. */
const TRANSLATIONS: Readonly<Record<Exclude<Locale, "en">, Catalog>> = { fr, es, de, "pt-BR": ptBR };

const textsOf = (key: "appTitle" | "appDescription") =>
  Object.fromEntries(Object.entries(TRANSLATIONS).map(([locale, messages]) => [locale, messages[key] as string]));

/**
 * `*_localized` members of the manifest (W3C, Chrome and Edge 148): the browser picks the
 * text in its own language, which is not the one chosen in the application, since the
 * manifest is read outside of it. Other browsers ignore them and show the English text.
 * `short_name`, the label under the icon, is a proper noun and has no translation.
 */
export const localizedManifest = () => ({
  name_localized: textsOf("appTitle"),
  description_localized: textsOf("appDescription"),
});
