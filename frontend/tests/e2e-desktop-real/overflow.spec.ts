import type { Page } from "@playwright/test";
import { expect, test } from "../e2e-real/support/backend";
import { expectCatalogDownloaded, expectSynced } from "../e2e-real/support/app";
import { deckAction } from "../e2e-real/support/deckMenu";
import { expectNoHorizontalOverflow } from "../e2e-real/support/overflow";
import { checkScreensForOverflow } from "../e2e-real/support/overflowScreens";
import { openAppAt } from "../e2e-real/support/play";

/** Recette v2.5.1 (T21) : aucun écran ne déborde de côté, à 1440 px, avec des noms longs. */

test("au bureau, aucun écran ne déborde de côté avec des noms longs", async ({ page, context, api }) => {
  await checkScreensForOverflow({ page, context, api }, [1440]);
});

test("au bureau, aucun écran ne déborde de côté avec des textes sans espace", async ({ page, context, api }) => {
  await checkScreensForOverflow({ page, context, api }, [1440], { wordless: true });
});

/** La barre haute tient sur une ligne : rien ne dépasse, ni de côté, ni du champ de recherche en hauteur. */
async function expectTopbarFits(page: Page, state: string): Promise<void> {
  const { width, height } = page.viewportSize()!;
  for (const target of [1440, 1280, 1024]) {
    await page.setViewportSize({ width: target, height });
    await expectNoHorizontalOverflow(page, `barre haute, ${state}`, ".topbar");
    const spill = await page.getByTestId("topbar-search").evaluate((field) => field.scrollHeight - field.clientHeight);
    expect.soft(spill, `champ de recherche sur une ligne : ${state}, ${target} px`).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width, height });
}

test("au bureau, la barre haute tient sur une ligne quand la synchronisation échoue (v2.7.1)", async ({ page, context, api }) => {
  const deck = await api.post<{ id: number }>("/decks", { name: "Deck en attente" }, 201);
  const visit = async (hash: string, ready: string) => {
    await page.evaluate((target) => {
      window.location.hash = target;
    }, hash);
    await expect(page.getByTestId(ready)).toBeVisible();
  };
  await openAppAt(page, true);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await visit("#/chercher", "search-page");
  await expectTopbarFits(page, "Chercher, à jour");

  // Une écriture qui reste en file, pour que la barre affiche son alerte.
  await page.route("**/sync", (route) => route.abort());
  await visit(`#/decks/id:${deck.id}`, "deck-page");
  await (await deckAction(page, "deck-edit")).click();
  await page.getByLabel("Nom du deck").fill("Deck renommé");
  await page.getByTestId("deck-edit-submit").click();
  const alert = page.getByTestId("topbar-sync-alert");
  await expect(alert).toHaveText("serveur injoignable");
  await expectTopbarFits(page, "un deck, serveur injoignable");
  await visit("#/chercher", "search-page");
  await expectTopbarFits(page, "Chercher, serveur injoignable");

  await context.setOffline(true);
  await expect(alert).toHaveText("hors ligne");
  await expectTopbarFits(page, "Chercher, hors ligne");
});
