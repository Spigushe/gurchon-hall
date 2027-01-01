import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readLocalAccount, saveLocalAccount } from "../../../src/offline/vtes";
import { renderApp, type AppOptions } from "./harness";

/** Lot 22: sharing the scans with the study, from the message at the first opening of the scan to the setting. */

const account = (scan_sharing?: boolean | null) =>
  ({ id: 1, email: "lea@example.org", username: "lea-v", role: "user", scan_sharing }) as const;

async function open(sharing: boolean | null | undefined, options: AppOptions = {}) {
  const app = await renderApp({ online: false, account: account(sharing), ...options });
  const saved = async () => (await readLocalAccount(app.runtime.db))?.scan_sharing;
  const sent = async () => (await app.runtime.outbox.list()).map(({ operation }) => (operation as { data: unknown }).data);
  return { ...app, saved, sent };
}

const SCANS = { hash: "#/collection?rangement=a-valider" };

describe("the message", () => {
  it("waits for the scan to be opened", async () => {
    await open(null);
    await screen.findByTestId("home-page");
    expect(screen.queryByTestId("scan-sharing-notice")).toBeNull();
    act(() => void (window.location.hash = SCANS.hash));
    expect(await screen.findByTestId("scan-sharing-notice")).toBeInTheDocument();
  });

  it.each([
    ["scan-sharing-accept", true],
    ["scan-sharing-refuse", false],
  ])("asked once; %s stores %s, offline too", async (button, enabled) => {
    const { saved, sent } = await open(null, SCANS);
    fireEvent.click(await screen.findByTestId(button));
    await waitFor(() => expect(screen.queryByTestId("scan-sharing-notice")).toBeNull());
    expect(await saved()).toBe(enabled);
    expect(await sent()).toEqual([{ enabled }]);
  });

  it("closed without an answer, it shares nothing and comes back at the next opening", async () => {
    const { saved, sent } = await open(null, SCANS);
    await screen.findByTestId("scan-sharing-notice");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("scan-sharing-notice")).toBeNull());
    expect(await saved()).toBeNull();
    expect(await sent()).toEqual([]);
    act(() => void (window.location.hash = "#/"));
    await screen.findByTestId("home-page");
    act(() => void (window.location.hash = SCANS.hash));
    expect(await screen.findByTestId("scan-sharing-notice")).toBeInTheDocument();
  });

  it("waits for the server to say that nobody answered", async () => {
    const { runtime } = await open(undefined, SCANS);
    await screen.findByTestId("scans-view");
    expect(screen.queryByTestId("scan-sharing-notice")).toBeNull();
    await act(() => saveLocalAccount(runtime.db, account(null)));
    expect(await screen.findByTestId("scan-sharing-notice")).toBeInTheDocument();
  });

  it("a choice that cannot be stored says so", async () => {
    const { runtime } = await open(null, SCANS);
    vi.spyOn(runtime.actions, "setScanSharing").mockRejectedValueOnce(new Error("quota"));
    fireEvent.click(await screen.findByTestId("scan-sharing-accept"));
    expect(await screen.findByRole("alert")).toHaveTextContent("n'a pas pu être enregistré");
  });
});

describe("the setting of the Account screen", () => {
  it("follows the choice and changes it", async () => {
    const { runtime, sent } = await open(true, { hash: "#/compte" });
    const toggle = await screen.findByTestId("account-scan-sharing");
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(await sent()).toEqual([{ enabled: false }]);
    vi.spyOn(runtime.actions, "setScanSharing").mockRejectedValueOnce(new Error("quota"));
    fireEvent.click(toggle);
    expect(await screen.findByTestId("account-scan-sharing-error")).toBeInTheDocument();
  });
});
