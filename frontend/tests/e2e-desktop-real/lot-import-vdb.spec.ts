import { test } from "../e2e-real/support/backend";
import { DESKTOP_LOT14 } from "../e2e-real/support/lot14";
import {
  convertWording,
  importServedByCollection,
  refreshServedByCollection,
  refusedTakeKeepsTheProxyLine,
  takeFromStockDropsProxyPermission,
} from "../e2e-real/support/lotImportVdb";

/** Lot Import VDB (A4) à 1440 px contre un vrai back : les scénarios sont dans `support/lotImportVdb.ts`. */

test("import hors ligne d'une liste collée : rien n'est pris par défaut, puis des cartes de « Non rangé », d'une autre impression et d'un classeur, rejouées sans refus", async ({ page, context, api }) => {
  await importServedByCollection({ page, context, api }, DESKTOP_LOT14);
});

test("« Prendre dans la collection » sur un deck tout en proxy convertit tout et retire l'autorisation de proxy", async ({ page, context, api }) => {
  await takeFromStockDropsProxyPermission({ page, context, api }, DESKTOP_LOT14);
});

test("une prise refusée au rejeu laisse la ligne en proxy et le deck à son effectif", async ({ page, context, api }) => {
  await refusedTakeKeepsTheProxyLine({ page, context, api }, DESKTOP_LOT14);
});

test("la mise à jour depuis VDB sert une carte ajoutée par la collection, dont une venue d'un classeur", async ({ page, context, api }) => {
  await refreshServedByCollection({ page, context, api }, DESKTOP_LOT14);
});

test("le détail d'une carte replie « Remplacer des proxies », puis propose la conversion et la phrase de garde quand la carte a des exemplaires libres", async ({ page, context, api }) => {
  await convertWording({ page, context, api }, DESKTOP_LOT14);
});
