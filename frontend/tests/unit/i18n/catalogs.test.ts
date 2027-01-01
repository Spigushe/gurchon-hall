import { describe, expect, it } from "vitest";
import { LOCALES } from "../../../src/i18n/locales";
import type { Message, MessageSet } from "../../../src/i18n/types";
import de from "../../../src/i18n/messages/de";
import en from "../../../src/i18n/messages/en";
import es from "../../../src/i18n/messages/es";
import fr from "../../../src/i18n/messages/fr";
import ptBR from "../../../src/i18n/messages/pt-BR";

const SETS: Record<string, MessageSet> = { en, fr, es, de, "pt-BR": ptBR };
const ARTICLES = import.meta.glob<string>("../../../src/features/help/articles/*/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
/** Gendered words for a person, which the interface words another way (`src/i18n/README.md`, Tone). */
const GENDERED: [string, RegExp][] = [
  ["fr", /joueu[rs]|organisateur|finaliste|utilisateur|administrateur|prêteur|emprunteur|propriétaire|\bauteur/i],
  ["es", /jugador|organizador|finalista|usuario|administrador|prestamista|prestatario|propietario|\bautor\b/i],
  ["de", /spieler|veranstalter|finalist|benutzer|administrator|verleiher|entleiher|besitzer|gegner(?!isch)|\bautor\b/i],
  ["pt-BR", /jogador|organizador|finalista|usuário|administrador|adversári|proprietário|\bautor\b/i],
];
const formsOf = (message: Message) => (typeof message === "string" ? [message] : Object.values(message));
const tokensOf = (text: string) => new Set([...text.matchAll(/\{\w+\}|<\w+>|<\/\w+>/g)].map(([token]) => token));
const allTokens = (message: Message) => [...new Set(formsOf(message).flatMap((form) => [...tokensOf(form)]))].sort();

/** Differences between a language and English: missing or extra keys, placeholders, empty texts. */
function problemsOf(set: MessageSet): string[] {
  const reference: MessageSet = en;
  return Object.keys(reference).flatMap((namespace) => {
    const expected = reference[namespace]!;
    const actual = set[namespace] ?? {};
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    return [...keys].flatMap((key) => {
      const [a, b] = [expected[key], actual[key]];
      if (a === undefined || b === undefined) return [`${namespace}.${key}: ${a === undefined ? "extra" : "missing"}`];
      if (formsOf(b).some((form) => form.trim() === "")) return [`${namespace}.${key}: empty`];
      const same = allTokens(a).join() === allTokens(b).join();
      return same ? [] : [`${namespace}.${key}: ${allTokens(a).join()} / ${allTokens(b).join()}`];
    });
  });
}

describe("message catalogues", () => {
  it("covers every declared language", () => expect(Object.keys(SETS).sort()).toEqual([...LOCALES].sort()));

  it.each(LOCALES)("%s has the keys and placeholders of English", (locale) => {
    expect(problemsOf(SETS[locale]!)).toEqual([]);
  });

  it.each(LOCALES)("%s has no “(s)” ending, plural forms are there for that", (locale) => {
    const texts = Object.values(SETS[locale]!).flatMap((catalog) => Object.values(catalog).flatMap(formsOf));
    expect(texts.filter((text) => /\p{L}\(\p{Ll}{1,3}\)/u.test(text))).toEqual([]);
  });

  it.each(GENDERED)("%s names nobody with a gendered word", (locale, gendered) => {
    const texts = Object.values(SETS[locale]!).flatMap((catalog) => Object.values(catalog).flatMap(formsOf));
    expect(texts.filter((text) => gendered.test(text))).toEqual([]);
  });

  it.each(GENDERED)("%s help articles do not either", (locale, gendered) => {
    const articles = Object.entries(ARTICLES).filter(([path]) => path.includes(`/${locale}/`));
    expect(articles).not.toHaveLength(0);
    expect(articles.filter(([, text]) => gendered.test(text)).map(([path]) => path)).toEqual([]);
  });
});
