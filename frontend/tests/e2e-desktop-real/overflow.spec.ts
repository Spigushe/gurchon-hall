import { test } from "../e2e-real/support/backend";
import { checkScreensForOverflow } from "../e2e-real/support/overflowScreens";

/** Recette v2.5.1 (T21) : aucun écran ne déborde de côté, à 1440 px, avec des noms longs. */

test("au bureau, aucun écran ne déborde de côté avec des noms longs", async ({ page, context, api }) => {
  await checkScreensForOverflow({ page, context, api }, [1440]);
});

test("au bureau, aucun écran ne déborde de côté avec des textes sans espace", async ({ page, context, api }) => {
  await checkScreensForOverflow({ page, context, api }, [1440], { wordless: true });
});
