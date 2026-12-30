import { DEFAULT_LOCALE, INTL_TAGS, type Locale } from "./locales";
import type { Message, MessageKey, MessageSet } from "./types";

/**
 * Active language and message lookup.
 *
 * The messages are installed before any application module is evaluated
 * (`src/main.tsx`, `tests/setup.ts`), and changing language reloads the page
 * (`switchLocale`). A label computed once at module level is therefore safe.
 */

export type MessageParams = Readonly<Record<string, string | number>>;

let locale: Locale = DEFAULT_LOCALE;
let messages: MessageSet = {};
let plurals = new Intl.PluralRules(INTL_TAGS[DEFAULT_LOCALE]);

export function installMessages(next: Locale, set: MessageSet): void {
  locale = next;
  messages = set;
  plurals = new Intl.PluralRules(INTL_TAGS[next]);
}

export const currentLocale = (): Locale => locale;
export const intlTag = (): string => INTL_TAGS[locale];

function lookup(key: string): Message | undefined {
  const dot = key.indexOf(".");
  const catalog = messages[key.slice(0, dot)];
  const name = key.slice(dot + 1);
  return catalog && Object.hasOwn(catalog, name) ? catalog[name] : undefined;
}

/** Whether a key built at run time (API error code) exists. */
export const hasMessage = (key: string): key is MessageKey => lookup(key) !== undefined;

/** The text of a key, plural form chosen, placeholders still in place. */
export function rawMessage(key: MessageKey, count?: unknown): string {
  const message = lookup(key);
  if (message === undefined) {
    console.warn(`[i18n] missing message: ${key} (${locale})`);
    return key;
  }
  if (typeof message === "string") return message;
  const form = typeof count === "number" ? plurals.select(count) : "other";
  return message[form as keyof typeof message] ?? message.other;
}

const PLACEHOLDER = /\{(\w+)\}/g;

/** `t("decks.cardCount", { count: 3 })` */
export function t(key: MessageKey, params: MessageParams = {}): string {
  return rawMessage(key, params.count).replace(PLACEHOLDER, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}
