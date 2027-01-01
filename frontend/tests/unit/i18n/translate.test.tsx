import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareText, formatDate, formatList, formatNumber, rich } from "../../../src/i18n";
import { loadLocale, loadStoredLocale, switchLocale } from "../../../src/i18n/load";
import fr from "../../../src/i18n/messages/fr";
import { LOCALE_KEY, readStoredLocale, storeLocale } from "../../../src/i18n/storage";
import { currentLocale, hasMessage, installMessages, t } from "../../../src/i18n/translate";
import type { MessageKey } from "../../../src/i18n/types";

const key = (value: string) => value as MessageKey;
const SAMPLE = {
  test: {
    hello: "Hello {name}",
    cards: { one: "{count} card", other: "{count} cards" },
    lent: "Lent to {who}. <link>See {count} loans</link>",
  },
};

beforeEach(() => {
  window.localStorage.clear();
  installMessages("en", SAMPLE);
});
afterEach(() => {
  installMessages("fr", fr);
  document.documentElement.lang = "fr";
});

describe("t", () => {
  it("fills placeholders and leaves an unknown one visible", () => {
    expect(t(key("test.hello"), { name: "Ana" })).toBe("Hello Ana");
    expect(t(key("test.hello"))).toBe("Hello {name}");
  });

  it("follows the plural rules of the language", () => {
    expect(t(key("test.cards"), { count: 0 })).toBe("0 cards");
    expect(t(key("test.cards"), { count: 1 })).toBe("1 card");
    installMessages("fr", SAMPLE);
    expect(t(key("test.cards"), { count: 0 })).toBe("0 card");
  });

  it("returns the key and warns when a message is missing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t(key("test.nope"))).toBe("test.nope");
    expect(t(key("nope.toString"))).toBe("nope.toString");
    expect(warn).toHaveBeenCalledTimes(2);
    expect(hasMessage("test.hello")).toBe(true);
    expect(hasMessage("test.toString")).toBe(false);
  });
});

describe("rich", () => {
  it("places elements inside the sentence", () => {
    const { container } = render(
      <p>{rich(key("test.lent"), { who: <b>Ana</b>, count: 2, link: (text) => <a href="#/x">{text}</a> })}</p>,
    );
    expect(container.innerHTML).toBe('<p>Lent to <b>Ana</b>. <a href="#/x">See 2 loans</a></p>');
  });

  it("leaves a tag or placeholder without a value as is", () => {
    const { container } = render(<p>{rich(key("test.lent"), {})}</p>);
    expect(container.textContent).toBe("Lent to {who}. <link>See {count} loans</link>");
  });
});

describe("formats", () => {
  it("uses the active language", () => {
    const date = new Date(2026, 11, 31);
    expect(formatDate(date, { day: "numeric", month: "long" })).toBe("31 December");
    expect(formatNumber(1.5)).toBe("1.5");
    expect(formatList(["a", "b"])).toBe("a and b");
    expect(compareText("é", "f")).toBeLessThan(0);
    installMessages("fr", SAMPLE);
    expect(formatDate(date, { day: "numeric", month: "long" })).toBe("31 décembre");
    expect(formatNumber(1.5)).toBe("1,5");
    expect(formatList(["a", "b"], "disjunction")).toBe("a ou b");
  });
});

describe("device language", () => {
  it("is English until one is chosen, whatever is stored by mistake", () => {
    expect(readStoredLocale()).toBe("en");
    window.localStorage.setItem(LOCALE_KEY, "xx");
    expect(readStoredLocale()).toBe("en");
  });

  it("loads the stored language and declares it on the document", async () => {
    storeLocale("de");
    await loadStoredLocale();
    expect(currentLocale()).toBe("de");
    expect(document.documentElement.lang).toBe("de");
  });

  it("translates the page title, except on staging, which keeps its own", async () => {
    await loadLocale("de");
    expect(document.title).toBe("Gurchon Hall: VTES-Sammlung, Decks und Ergebnisse");
    document.title = "STAGING Gurchon Hall";
    vi.stubEnv("VITE_APP_ENV", "staging");
    try {
      await loadLocale("es");
    } finally {
      vi.unstubAllEnvs();
    }
    expect(document.title).toBe("STAGING Gurchon Hall");
  });

  it("reloads only when the displayed language changes", async () => {
    await loadLocale("en");
    const reload = vi.fn();
    switchLocale("en", reload);
    expect(reload).not.toHaveBeenCalled();
    switchLocale("pt-BR", reload);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(readStoredLocale()).toBe("pt-BR");
  });

  it("does not reload in a loop when the device refuses storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("refused");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refused");
    });
    const reload = vi.fn();
    switchLocale("es", reload);
    expect(reload).not.toHaveBeenCalled();
    expect(readStoredLocale()).toBe("en");
  });
});
