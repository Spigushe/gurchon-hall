import type { Page } from "@playwright/test";
import { expect, test, TEST_ACCOUNT } from "./support/backend";
import { expectPending, expectSynced, goToAccount, waitForServiceWorkerControl } from "./support/app";

/**
 * Interface languages: English on a first visit, a choice made offline that
 * survives a reload, then carried by the account to another device.
 */

// The suite runs in French through its stored state: start from a blank device.
const BLANK = { cookies: [], origins: [] };
test.use({ storageState: BLANK });

async function signIn(page: Page): Promise<void> {
  const gate = page.getByTestId("auth-screen");
  await gate.getByTestId("login-email").fill(TEST_ACCOUNT.email);
  await gate.getByTestId("login-password").fill(TEST_ACCOUNT.password);
  await gate.getByTestId("login-submit").click();
  await expect(gate).toHaveCount(0);
}

const expectLanguage = (page: Page, locale: string) =>
  expect(page.locator("html")).toHaveAttribute("lang", locale);

test("language: English first, chosen offline, then shared by the account", async ({ page, context, browser, api }) => {
  void api; // starts the real back end
  await page.goto("/");
  await expectLanguage(page, "en");
  await signIn(page);
  await expectLanguage(page, "en");
  await waitForServiceWorkerControl(page);

  await context.setOffline(true);
  await goToAccount(page);
  await page.getByTestId("locale-select").selectOption("fr");
  await expectLanguage(page, "fr");
  await expectPending(page, 1);

  // The default card language: English until chosen, then followed by the forms.
  await goToAccount(page);
  const cardLanguage = page.getByTestId("card-language-select");
  await expect(cardLanguage).toHaveValue("EN");
  await cardLanguage.selectOption("FR");
  await expectPending(page, 2);

  await page.reload();
  await expectLanguage(page, "fr");
  await expectPending(page, 2);
  await expect(page.getByTestId("card-language-select")).toHaveValue("FR");

  await context.setOffline(false);
  await expectSynced(page);

  const other = await browser.newContext({ storageState: BLANK });
  const second = await other.newPage();
  await second.goto(page.url());
  await expectLanguage(second, "en");
  await signIn(second);
  await expectLanguage(second, "fr");
  await goToAccount(second);
  await expect(second.getByTestId("card-language-select")).toHaveValue("FR");
  await other.close();
});
