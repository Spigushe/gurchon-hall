import Dexie from "dexie";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardLanguageSelect } from "../../../../src/features/auth/CardLanguageSelect";
import { applyAccountLocaleAtStartup } from "../../../../src/features/language/accountLocale";
import { useCardLanguageChoice } from "../../../../src/features/stock/useCardLanguageChoice";
import { describeOperation, type DescribeContext } from "../../../../src/features/sync/describeOperation";
import {
  createVtesOffline,
  readCardLanguage,
  saveLocalAccount,
  VtesOfflineProvider,
  type ApiClient,
  type LocalAccount,
  type VtesOfflineRuntime,
} from "../../../../src/offline/vtes";

const DB = "card-language-test";
const ACCOUNT: LocalAccount = { id: 1, email: "a@example.com", username: "a", role: "user" };
let runtime: VtesOfflineRuntime | null = null;

const open = async (account: Partial<LocalAccount> = {}) => {
  runtime = createVtesOffline({ dbName: DB, autoRefresh: false });
  await saveLocalAccount(runtime.db, { ...ACCOUNT, ...account });
  return runtime;
};

afterEach(async () => {
  cleanup();
  runtime?.dispose();
  runtime = null;
  await Dexie.delete(DB);
});

describe("default card language", () => {
  it("is English until the account chooses", async () => {
    const { db } = await open();
    expect(await readCardLanguage(db)).toBe("EN");
    await saveLocalAccount(db, { ...ACCOUNT, card_language: null });
    expect(await readCardLanguage(db)).toBe("EN");
    await saveLocalAccount(db, { ...ACCOUNT, card_language: "ES" });
    expect(await readCardLanguage(db)).toBe("ES");
  });

  it("is queued and applied on the device at once", async () => {
    const { db, actions, outbox } = await open();
    await actions.setAccountCardLanguage("FR");
    expect(await readCardLanguage(db)).toBe("FR");
    const [entry] = await outbox.list();
    expect(entry.operation).toMatchObject({ type: "account.set_card_language", data: { language_code: "FR" } });
    expect(describeOperation(entry.operation, {} as DescribeContext)).toBe("Langue des cartes par défaut : Français");
  });

  it("names a language added later by its code", async () => {
    const { actions, outbox } = await open();
    await actions.setAccountCardLanguage("DE");
    const [entry] = await outbox.list();
    expect(describeOperation(entry.operation, {} as DescribeContext)).toBe("Langue des cartes par défaut : DE");
  });

  it("a queued choice wins over an older answer, a refused one does not", async () => {
    const { db, actions, outbox } = await open();
    await actions.setAccountCardLanguage("ES");
    const { operationId } = await actions.setAccountCardLanguage("FR");
    await saveLocalAccount(db, { ...ACCOUNT, card_language: "EN" });
    expect(await readCardLanguage(db)).toBe("FR");

    const error = { code: "not_found" as const, message: "Unknown language" };
    await outbox.settle([{ operationId, outcome: "rejected", error, refs: [] }]);
    await saveLocalAccount(db, { ...ACCOUNT, card_language: "EN" });
    expect(await readCardLanguage(db)).toBe("ES");
  });

  it("follows a choice made on another device at start-up", async () => {
    const { db, outbox } = await open();
    const answer = { ...ACCOUNT, locale: null, card_language: "ES" };
    const client = { GET: async () => ({ data: answer }) } as unknown as ApiClient;
    const stop = applyAccountLocaleAtStartup(client, outbox, vi.fn(), (account) => saveLocalAccount(db, account));
    await vi.waitFor(async () => expect(await readCardLanguage(db)).toBe("ES"));
    stop();
  });
});

function Form() {
  const [language, setLanguage] = useCardLanguageChoice();
  return (
    <button type="button" onClick={() => setLanguage("ES")}>
      {language}
    </button>
  );
}

describe("on screen", () => {
  const show = (ui: React.ReactNode) =>
    render(<VtesOfflineProvider runtime={runtime!}>{ui}</VtesOfflineProvider>);

  it("the Account choice changes what a form preselects, not what the user picked", async () => {
    await open();
    show(
      <>
        <CardLanguageSelect />
        <Form />
      </>,
    );
    const form = screen.getByRole("button");
    expect(form.textContent).toBe("EN");
    fireEvent.change(screen.getByLabelText("Langue des cartes par défaut"), { target: { value: "FR" } });
    await waitFor(() => expect(form.textContent).toBe("FR"));
    fireEvent.click(form);
    fireEvent.change(screen.getByTestId("card-language-select"), { target: { value: "EN" } });
    await waitFor(() => expect(screen.getByTestId<HTMLSelectElement>("card-language-select").value).toBe("EN"));
    expect(form.textContent).toBe("ES");
  });

  it("says so when the choice cannot be stored", async () => {
    const { actions } = await open();
    vi.spyOn(actions, "setAccountCardLanguage").mockRejectedValueOnce(new Error("quota"));
    show(<CardLanguageSelect />);
    fireEvent.change(screen.getByTestId("card-language-select"), { target: { value: "FR" } });
    expect((await screen.findByTestId("card-language-error")).textContent).toContain("Rien n'a changé");
  });
});
