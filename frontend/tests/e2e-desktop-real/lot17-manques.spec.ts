import { test } from "../e2e-real/support/backend";
import { DESKTOP_LOT14 } from "../e2e-real/support/lot14";
import {
  advancedIconInDeck,
  checklistPdf,
  checklistScreen,
  completeWhenLegalWithoutProxy,
  illegalDeckKeepsProxyPermission,
  refreshAddingProxyMakesPreparation,
  renamedStatuses,
  takeStockMakesComplete,
} from "../e2e-real/support/lot17";

/** Lot 17 (A4) à 1440 px contre un vrai back : les scénarios sont dans `support/lot17.ts`. */

test("la checklist d'un deck : une case par exemplaire (grisée, colorée ou vide), la légende, « POD »", async ({ page, context, api }) => {
  await checklistScreen({ page, context, api }, DESKTOP_LOT14);
});

test("la checklist rendue en PDF (média print) tient sur une page A4, notes longues comprises", async ({ page, context, api }) => {
  await checklistPdf({ page, context, api }, DESKTOP_LOT14);
});

test("les statuts s'appellent « Complet » et « En préparation » : onglets, accueil, page du deck", async ({ page, context, api }) => {
  await renamedStatuses({ page, context, api }, DESKTOP_LOT14);
});

test("un deck légal sans proxy est Complet ; un proxy le laisse En préparation ; le statut demandé à l'API est sans effet", async ({ page, context, api }) => {
  await completeWhenLegalWithoutProxy({ page, context, api }, DESKTOP_LOT14);
});

test("« Prendre dans la collection » qui retire le dernier proxy fait passer le deck Complet après synchronisation", async ({ page, context, api }) => {
  await takeStockMakesComplete({ page, context, api }, DESKTOP_LOT14);
});

test("une mise à jour VDB qui ajoute des proxies repasse le deck En préparation", async ({ page, context, api }) => {
  await refreshAddingProxyMakesPreparation({ page, context, api }, DESKTOP_LOT14);
});

test("une ligne de crypte advanced porte l'icône ADV dans un deck", async ({ page, context, api }) => {
  await advancedIconInDeck({ page, context, api }, DESKTOP_LOT14);
});

test("un deck illégal qui retire son seul proxy garde l'autorisation de proxy, le serveur ne la retire qu'au passage Complet", async ({ page, context, api }) => {
  await illegalDeckKeepsProxyPermission({ page, context, api }, DESKTOP_LOT14);
});
