import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleSelect } from "../../../../src/components/LocaleSelect";
import { LOCALE_KEY } from "../../../../src/i18n/storage";

const select = () => screen.getByTestId("locale-select") as HTMLSelectElement;
const choose = (value: string) => fireEvent.change(select(), { target: { value } });

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("<LocaleSelect />", () => {
  it("names each language in itself, with its `lang`", () => {
    render(<LocaleSelect />);
    expect(screen.getByLabelText("Langue")).toBe(select());
    expect([...select().options].map((option) => [option.lang, option.text])).toEqual([
      ["en", "English"],
      ["fr", "Français"],
      ["es", "Español"],
      ["de", "Deutsch"],
      ["pt-BR", "Português (Brasil)"],
    ]);
  });

  it("signed out: stores on the device and reloads", async () => {
    const reload = vi.fn();
    render(<LocaleSelect reload={reload} />);
    choose("de");
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(window.localStorage.getItem(LOCALE_KEY)).toBe("de");
  });

  it("waits until the choice is stored before switching", async () => {
    const reload = vi.fn();
    let stored!: () => void;
    const persist = vi.fn(() => new Promise<void>((resolve) => (stored = resolve)));
    render(<LocaleSelect persist={persist} reload={reload} />);
    choose("es");
    expect(persist).toHaveBeenCalledWith("es");
    expect(reload).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
    stored();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("says so when the queue write fails, and changes nothing", async () => {
    const reload = vi.fn();
    render(<LocaleSelect persist={() => Promise.reject(new Error("quota"))} reload={reload} />);
    choose("es");
    expect(await screen.findByTestId("locale-error")).toBeInTheDocument();
    expect(select().value).toBe("fr");
    expect(reload).not.toHaveBeenCalled();
  });

  it("says so when the device refuses storage, without touching the account", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const persist = vi.fn();
    const reload = vi.fn();
    render(<LocaleSelect persist={persist} reload={reload} />);
    choose("es");
    expect(await screen.findByTestId("locale-error")).toBeInTheDocument();
    expect(persist).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
