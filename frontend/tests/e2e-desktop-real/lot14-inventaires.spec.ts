import { test } from "../e2e-real/support/backend";
import {
  DESKTOP_LOT14,
  correctionVersUnAutreRangement,
  fileCompleteRejouee,
  operationAvantLeLot,
  parcoursHorsLigne,
  suppressionDuClasseurPlein,
} from "../e2e-real/support/lot14";

/** Rangements (Lot 14, étape E) à 1440 px, contre un vrai back : les scénarios sont dans `support/lot14.ts`. */

test("un classeur créé hors ligne, ses symboles sur la ligne, le filtre, les transferts, le deck, puis le rejeu complet contre le vrai back", async ({ page, context, api }) => {
  await parcoursHorsLigne({ page, context, api }, DESKTOP_LOT14);
});

test("création, écriture par ref, transfert et suppression d'un rangement dans la même file : rejouée sans perte", async ({ page, context, api }) => {
  await fileCompleteRejouee({ page, context, api }, DESKTOP_LOT14);
});

test("supprimer un classeur plein en deux confirmations : ses cartes retombent dans « Non rangé »", async ({ page, api }) => {
  await suppressionDuClasseurPlein({ page, api }, DESKTOP_LOT14);
});

test("une opération d'avant le lot, sans rangement, se rejoue sur « Non rangé »", async ({ page, context, api }) => {
  await operationAvantLeLot({ page, context, api }, DESKTOP_LOT14);
});

test("un rangement supprimé entre-temps : la correction de l'écran Synchronisation vise « Non rangé »", async ({ page, context, api }) => {
  await correctionVersUnAutreRangement({ page, context, api }, DESKTOP_LOT14);
});
