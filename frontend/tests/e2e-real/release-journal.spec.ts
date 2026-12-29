import { CARDS, cardInfo, goToAccount, openApp } from "./support/app";
import { expect, test } from "./support/backend";

/**
 * Journal des versions (D29), à 390 px : depuis le Compte, les releases de
 * `release-notes.json`, puis hors ligne la copie gardée sur l'appareil. Le
 * fichier est servi par le test : `dist-real` n'en porte pas.
 */

const release = (tag: string) => ({ tag, name: "", published_at: "2026-12-28T12:00:00Z", body: `- Notes ${tag}` });

test("journal des versions : lu depuis le compte, puis relu hors ligne", async ({ page, context, api }) => {
  await cardInfo(api, CARDS.awe); // démarre le vrai back et son catalogue
  await context.route("**/release-notes.json", (route) =>
    route.fulfill({ json: { ...release("v2.5.0"), releases: [release("v2.5.0"), release("v2.4.0")] } }),
  );
  await openApp(page);
  await goToAccount(page);
  await page.getByTestId("account-releases-link").click();
  const entries = page.getByTestId("release-journal-entry");
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText("v2.5.0 · 28 décembre 2026");

  await page.getByTestId("release-journal-back").click();
  await context.unroute("**/release-notes.json");
  await context.setOffline(true);
  await page.getByTestId("account-releases-link").click();
  await expect(entries).toHaveCount(2);
});
