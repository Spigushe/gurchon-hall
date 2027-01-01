import type { Page } from "@playwright/test";
import {
  CARDS,
  cardId,
  expectCatalogDownloaded,
  expectSynced,
  goToStock,
  openApp,
  waitForServiceWorkerControl,
  type StockLine,
} from "./support/app";
import { expect, test } from "./support/backend";
import { DRAWN, drawnPhoto, fakeCamera, showCard } from "./support/scan";

/**
 * Lot 22 (beta): the scan end to end, with the real reading engine in its worker and the real
 * files served by the application. The cards are drawn: these tests say that the chain works, not
 * how many real photos it reads right (the bench of `card-scan/` measures that).
 */

/** The first loading compiles the engine: longer than an ordinary wait. */
const READING = { timeout: 60_000 };

async function openScans(page: Page): Promise<void> {
  await openApp(page);
  await expectCatalogDownloaded(page);
  await goToStock(page);
  await page.getByTestId("scans-link").click();
  await expect(page.getByTestId("scans-view")).toBeVisible();
}

test("one photo confirmed, another corrected offline: the collection receives both, the server keeps no scan", async ({
  page,
  context,
  api,
}) => {
  await openScans(page);
  await waitForServiceWorkerControl(page);
  await expect(page.getByTestId("scans-empty")).toBeVisible();

  const items = page.getByTestId("scan-item");
  await page.getByTestId("scan-import").setInputFiles(await drawnPhoto(page, DRAWN.operation));
  await expect(items).toHaveAttribute("data-status", "read", READING);
  await expect(items.getByTestId("scan-name")).toHaveText(CARDS.operation419);
  // Sent: another device of the account would see it, photo included.
  await expect(items.getByTestId("scan-local")).toHaveCount(0);
  const [waiting] = await api.get<Array<{ id: string }>>("/scans");
  expect((await page.request.get(`${api.url}/scans/${waiting.id}/image`)).headers()["content-type"]).toBe("image/jpeg");
  await items.getByTestId("scan-confirm").click();
  await expect(page.getByTestId("scans-empty")).toBeVisible();
  await expectSynced(page);

  // Reloaded without network: the engine comes from the service worker's cache.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("scans-view")).toBeVisible();
  await page.getByTestId("scan-import").setInputFiles(await drawnPhoto(page, DRAWN.aura));
  await expect(items).toHaveAttribute("data-status", "read", READING);
  await expect(items.getByTestId("scan-name")).toHaveText(CARDS.aura);
  await items.getByTestId("scan-correct").click();
  const sheet = page.getByTestId("scan-correction");
  await sheet.locator("label.chip").filter({ hasText: /^\s*ES\s*$/ }).click();
  await sheet.getByTestId("scan-correction-save").click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("scans-empty")).toBeVisible();

  await context.setOffline(false);
  await expectSynced(page);
  const stock = await api.get<StockLine[]>("/stock");
  const operation = await cardId(api, CARDS.operation419);
  const aura = await cardId(api, CARDS.aura);
  expect(stock.map((line) => [line.card_id, line.language_code, line.quantity_owned]).sort()).toEqual(
    [
      [operation, "EN", 1],
      [aura, "ES", 1],
    ].sort(),
  );
  expect(await api.get("/scans")).toEqual([]);
});

test("in a burst: each card laid down is photographed by itself, once, and waits for review", async ({ page, api }) => {
  void api; // starts the back end of the test
  await fakeCamera(page);
  await openScans(page);
  await page.getByTestId("scan-start").click();
  const done = page.getByTestId("scan-camera-done");
  await showCard(page, DRAWN.operation);
  await expect(done).toHaveText("Terminer (1 carte)");
  await expect(page.getByTestId("scan-camera-hint")).toHaveText(/^Prise/);
  await showCard(page, null);
  await expect(page.getByTestId("scan-camera-hint")).toHaveText("Placez la carte dans le cadre.");
  await showCard(page, DRAWN.aura);
  await expect(done).toHaveText("Terminer (2 cartes)");
  await done.click();
  await expect(page.getByTestId("scan-camera")).toHaveCount(0);
  await expect(page.getByTestId("scan-name")).toHaveText([CARDS.operation419, CARDS.aura], READING);
});

test("camera refused: the message waits for the person, then the burst gives way to an explanation", async ({ page, api }) => {
  await cardId(api, CARDS.aura);
  await page.addInitScript(() => {
    const status = Object.assign(new EventTarget(), { state: "prompt" });
    navigator.permissions.query = async () => status as unknown as PermissionStatus;
    navigator.mediaDevices.getUserMedia = async () => {
      status.state = "denied";
      status.dispatchEvent(new Event("change"));
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await openScans(page);
  await page.getByTestId("scan-start").click();
  await expect(page.getByTestId("scan-camera-error")).toContainText("La caméra ne s'ouvre pas");
  await page.getByTestId("scan-camera-close").click();
  await expect(page.getByTestId("scan-camera")).toHaveCount(0);
  await expect(page.getByTestId("scan-start")).toHaveCount(0);
  await expect(page.getByTestId("scan-camera-refused")).toBeVisible();
  await expect(page.getByTestId("scan-import")).toBeAttached();
});

test("a new account is told about the study before anything is shared, and its choice reaches the server", async ({ page, api }) => {
  await page.goto("/");
  await page.locator("label.tab-option").filter({ hasText: "Inscription" }).click();
  const form = page.getByTestId("signup-form");
  await form.getByTestId("signup-email").fill("scan@example.com");
  await form.getByTestId("signup-username").fill("scan-test");
  await form.getByTestId("signup-password").fill("Sup3r-Secret-2!");
  await form.getByTestId("signup-submit").click();
  // Only when the scan is opened: signing up asks nothing.
  await expect(page.getByTestId("home-page")).toBeVisible();
  const notice = page.getByTestId("scan-sharing-notice");
  await expect(notice).toHaveCount(0);
  await page.goto("/#/collection?rangement=a-valider");
  await expect(notice).toBeVisible();
  const sharing = async () => (await (await page.request.get(`${api.url}/moi`)).json()).scan_sharing as boolean | null;
  expect(await sharing()).toBeNull();

  // Closed without an answer: asked again at the next opening.
  await page.keyboard.press("Escape");
  await expect(notice).toHaveCount(0);
  await page.reload();
  await notice.getByTestId("scan-sharing-accept").click();
  await expect(notice).toHaveCount(0);
  await expect.poll(sharing).toBe(true);

  await page.goto("/#/compte");
  await expect(page.getByTestId("account-scan-sharing")).toBeChecked();
  await page.reload();
  await expect(page.getByTestId("account-scan-sharing")).toBeChecked();
  await expect(notice).toHaveCount(0);
});

test("a tester adds a tilted photo to the study: it leaves straightened, and the collection does not change", async ({ page, api }) => {
  await api.setRole("tester");
  await openApp(page);
  await expectCatalogDownloaded(page);
  await page.goto("/#/compte");
  await page.getByTestId("account-study-row").click();
  await page.getByTestId("study-import").setInputFiles(await drawnPhoto(page, DRAWN.aura, 9));
  await page.getByTestId("study-draft").click();
  const sheet = page.getByTestId("study-label");
  await expect(sheet.getByTestId("study-straighten")).toBeChecked(READING);
  await sheet.getByRole("searchbox").fill("aura");
  await sheet.getByTestId("card-picker-option").filter({ hasText: CARDS.aura }).first().click();
  await sheet.getByTestId("study-language").selectOption("EN");
  await sheet.getByTestId("study-label-save").click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("study-draft")).toHaveCount(0);

  const photo = page.getByTestId("study-photo");
  await expect(photo).toContainText(CARDS.aura);
  await expect(photo.getByRole("img")).toHaveJSProperty("complete", true);
  const { items } = await api.get<{ items: Array<{ straightened: number; capture: string }> }>("/etude/photos");
  expect(items).toEqual([expect.objectContaining({ capture: "gallery", card_name: CARDS.aura })]);
  expect(Math.abs(items[0].straightened + 9)).toBeLessThan(1.5);
  expect(await api.get("/stock")).toEqual([]);

  await photo.getByTestId("study-delete").click();
  await photo.getByTestId("study-delete").click();
  await expect(photo).toHaveCount(0);
});
