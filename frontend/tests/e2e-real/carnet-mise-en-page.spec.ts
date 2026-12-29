import { expect, test } from "./support/backend";
import { expectCatalogDownloaded, expectSynced, openApp } from "./support/app";

/**
 * Issue #103 (v2.5.1, D27), à 390 px puis 320 px : les actions du Carnet restent sur la ligne du
 * nom, à droite, la mention d'usage sous le nom, avec des cibles de 44 px et sans débordement.
 * Le bureau est couvert par `tests/e2e-desktop-real/carnet.spec.ts`.
 */
test("Carnet au téléphone : « Renommer » et « Supprimer » restent sur la ligne du nom", async ({ page, api }) => {
  await api.post("/joueurs", { name: "Jean-Baptiste de la Rochefoucauld" }, 201);
  await openApp(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  await page.evaluate(() => (window.location.hash = "#/parties"));
  await page.getByTestId("notebook-open").click();

  const row = page.getByTestId("notebook-player").filter({ hasText: "Rochefoucauld" });
  const box = async (testId: string) => (await row.getByTestId(testId).boundingBox())!;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const name = await box("notebook-player-name");
    const usage = await box("notebook-player-usage");
    const rename = await box("notebook-player-rename-button");
    const remove = await box("notebook-player-delete");
    expect(rename.x).toBeGreaterThanOrEqual(name.x + name.width);
    expect(remove.y).toBe(rename.y);
    expect(rename.y).toBeLessThan(name.y + name.height);
    expect(usage.x).toBe(name.x);
    expect(usage.y).toBeGreaterThanOrEqual(name.y + name.height);
    for (const target of [rename, remove]) {
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
});
