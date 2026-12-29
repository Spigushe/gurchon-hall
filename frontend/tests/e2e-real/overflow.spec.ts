import { test } from "./support/backend";
import { checkScreensForOverflow } from "./support/overflowScreens";

/**
 * Recette v2.5.1 (T21) : aucun écran ne déborde de côté, à 390 px puis 320 px, avec des noms longs.
 * Les noms de personnes font 60 caractères (sans espace pour l'une) ; les autres textes ont des
 * espaces dans le premier essai, sans dans le second.
 */

test("au téléphone, aucun écran ne déborde de côté avec des noms longs (390 et 320 px)", async ({ page, context, api }) => {
  test.slow();
  await checkScreensForOverflow({ page, context, api }, [390, 320]);
});

test("au téléphone, aucun écran ne déborde de côté avec des textes sans espace", async ({ page, context, api }) => {
  test.slow();
  await checkScreensForOverflow({ page, context, api }, [390, 320], { wordless: true });
});
