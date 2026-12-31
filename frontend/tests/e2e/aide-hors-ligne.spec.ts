import { expect, test } from "@playwright/test";
import { openAppMocked } from "./support/mockAuth";

/**
 * Lot 19 (D1, D2), à 390 px : le centre d'aide est embarqué dans l'application. Réseau coupé et
 * page rechargée par le service worker, `#/aide` liste les articles, la recherche répond, un
 * article s'ouvre et un tour guidé se lance puis se quitte, sans la moindre requête. Pendant
 * bureau : `tests/e2e-desktop/aide-hors-ligne.spec.ts`. Écrit pour le projet `chromium`, sans vrai back.
 */
test("hors ligne, l'aide se lit, se cherche et lance un tour guidé (mobile)", async ({ page, context }) => {
  await openAppMocked(page);
  await expect(page.getByTestId("home-page")).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.goto("about:blank");
  const shell = await page.goto("/#/aide");
  expect(shell?.fromServiceWorker()).toBe(true);

  await expect(page.getByTestId("help-page")).toBeVisible();
  await expect(page.getByTestId("help-category")).toHaveCount(5);
  await expect(page.getByTestId("help-article-link")).toHaveCount(11);

  await page.getByTestId("help-search").fill("boite");
  await expect(page.getByTestId("help-results")).toContainText("Mes rangements");

  await page.getByTestId("help-search").fill("");
  await page.getByRole("link", { name: /Ma collection/ }).first().click();
  await expect(page.getByTestId("help-article-title")).toHaveText("Ma collection");
  // Pas de sommaire au téléphone : l'accueil de l'aide en tient lieu.
  await expect(page.getByTestId("help-toc")).toHaveCount(0);

  await page.getByTestId("help-article-tour").click();
  await expect(page.getByTestId("tour-card")).toBeVisible();
  await expect(page.getByTestId("tour-progress")).toContainText("1 sur 6");
  await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour-progress")).toContainText("2 sur 6");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour-card")).toHaveCount(0);

  await page.goto("about:blank");
  await page.goto("/#/aide/n-existe-pas");
  await expect(page.getByTestId("help-not-found")).toContainText("Article introuvable");
  await context.setOffline(false);
});
