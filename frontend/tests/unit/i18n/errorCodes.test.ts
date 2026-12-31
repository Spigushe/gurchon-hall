import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../../../src/i18n/locales";
import { errorKey } from "../../../src/i18n/refusal";
import type { Message, MessageSet } from "../../../src/i18n/types";
import de from "../../../src/i18n/messages/de";
import en from "../../../src/i18n/messages/en";
import es from "../../../src/i18n/messages/es";
import fr from "../../../src/i18n/messages/fr";
import ptBR from "../../../src/i18n/messages/pt-BR";

const SETS: Record<string, MessageSet> = { en, fr, es, de, "pt-BR": ptBR };
const { codes } = JSON.parse(readFileSync(resolve(__dirname, "../../../../contracts/error-codes.json"), "utf8")) as {
  codes: Record<string, { params: string[] }>;
};

const messageOf = (locale: string, code: string): Message | undefined =>
  SETS[locale]!.errors![errorKey(code).slice("errors.".length)];

/** Placeholders a message uses that its code does not declare. */
function undeclared(message: Message, params: readonly string[]): string[] {
  const forms = typeof message === "string" ? [message] : Object.values(message);
  return forms
    .flatMap((form) => [...form.matchAll(/\{(\w+)\}/g)].map(([, name]) => name!))
    .filter((name) => !params.includes(name));
}

describe.each(LOCALES)("error codes in %s", (locale) => {
  it("uses only the declared params", () => {
    const problems = Object.entries(codes).flatMap(([code, { params }]) => {
      const message = messageOf(locale, code);
      const extra = message === undefined ? [] : undeclared(message, params);
      return extra.length ? [`${code}: ${extra.join()}`] : [];
    });
    expect(problems).toEqual([]);
  });

  it("has a message for every code of contracts/error-codes.json", () => {
    const missing = Object.keys(codes).filter((code) => messageOf(locale, code) === undefined);
    expect(missing, `${missing.length} missing: ${missing.join(" ")}`).toEqual([]);
  });
});
