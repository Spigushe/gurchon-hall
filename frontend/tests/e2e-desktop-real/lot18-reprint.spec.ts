import { test } from "../e2e-real/support/backend";
import { DESKTOP_LOT14 } from "../e2e-real/support/lot14";
import {
  lockedDeckHasNoButton,
  ownedToUnsortedWhole,
  ownedWithTransfer,
  proxyMergedIntoOwnedLine,
  proxyToOtherPrinting,
  refusedReplayKeepsLine,
  reprintOffline,
} from "../e2e-real/support/lot18Reprint";

/** Lot 18 (E1) à 1440 px contre un vrai back : les scénarios sont dans `support/lot18Reprint.ts`. */

test("des proxies changent d'extension et de langue en partie : la ligne d'origine garde le reste, le rechargement relit le serveur, le panneau ne déborde pas", async ({ page, context, api }) => {
  await proxyToOtherPrinting({ page, context, api }, DESKTOP_LOT14);
});

test("des proxies fusionnent dans une ligne qui a des possédés : la séparation possédés / proxies est gardée", async ({ page, context, api }) => {
  await proxyMergedIntoOwnedLine({ page, context, api }, DESKTOP_LOT14);
});

test("tous les possédés passent à une impression de « Non rangé » : la ligne d'origine disparaît et ses exemplaires redeviennent libres", async ({ page, context, api }) => {
  await ownedToUnsortedWhole({ page, context, api }, DESKTOP_LOT14);
});

test("des possédés avec transfert depuis un classeur choisi : bouton inactif tant que le compte n'y est pas, puis rejeu cohérent", async ({ page, context, api }) => {
  await ownedWithTransfer({ page, context, api }, DESKTOP_LOT14);
});

test("un changement saisi hors ligne se voit dans la projection et dans Synchronisation, puis se rejoue au retour du réseau", async ({ page, context, api }) => {
  await reprintOffline({ page, context, api }, DESKTOP_LOT14);
});

test("un rejeu refusé (libres pris ailleurs) laisse la ligne d'origine intacte et se lit dans Synchronisation", async ({ page, context, api }) => {
  await refusedReplayKeepsLine({ page, context, api }, DESKTOP_LOT14);
});

test("un deck archivé n'a pas le bouton « Impression »", async ({ page, context, api }) => {
  await lockedDeckHasNoButton({ page, context, api }, DESKTOP_LOT14);
});
