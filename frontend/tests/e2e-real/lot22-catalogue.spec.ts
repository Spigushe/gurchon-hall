import { expectCatalogDownloaded, openApp } from "./support/app";
import { expect, test } from "./support/backend";

/** Lot 22: an import on the server reaches a device by itself, without “Update”. */
test("after an import, the new cards arrive at the next opening", async ({ page, api }) => {
  await openApp(page);
  await expectCatalogDownloaded(page);

  await api.importVdbCatalog();
  await page.reload();
  await expectCatalogDownloaded(page, 75);

  // The same catalogue again: nothing more is downloaded.
  const pages: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/cartes") pages.push(request.url());
  });
  const compared = page.waitForResponse((response) => response.url().endsWith("/cartes/version"));
  await page.reload();
  await compared;
  await expectCatalogDownloaded(page, 75);
  expect(pages).toEqual([]);
});
