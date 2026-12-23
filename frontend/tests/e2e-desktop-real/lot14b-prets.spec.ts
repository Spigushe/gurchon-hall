import { test } from "../e2e-real/support/backend";
import { DESKTOP_LOT14 } from "../e2e-real/support/lot14";
import {
  borrowedCompletesDeck,
  borrowedLeavesDeck,
  borrowedServesDeck,
  cardSheetAndHome,
  grandPrixLentDeck,
  grandPrixProxyDeck,
  lendFromDeck,
  lendFromInventory,
  offlineLoans,
  reprintForBorrow,
  sortAndJournal,
} from "../e2e-real/support/lot14bPrets";

/** Lot 14b (E1) à 1440 px contre un vrai back : les scénarios sont dans `support/lot14bPrets.ts`. */

test("prêt depuis un rangement, retour partiel puis complet : le prêt clos quitte « Mes prêts » et entre au journal", async ({ page, context, api }) => {
  await lendFromInventory({ page, context, api }, DESKTOP_LOT14);
});

test("prêt depuis un deck : icône et mention sur le deck, ligne baissée sous ses prêtés (D14)", async ({ page, context, api }) => {
  await lendFromDeck({ page, context, api }, DESKTOP_LOT14);
});

test("partie de Grand Prix refusée tant qu'une carte du deck est prêtée (D12), acceptée après le retour", async ({ page, context, api }) => {
  await grandPrixLentDeck({ page, context, api }, DESKTOP_LOT14);
});

test("partie de Grand Prix refusée pour un deck à proxies (D20), acceptée avec des cartes empruntées, tournoi terminé non contrôlé (D22)", async ({ page, context, api }) => {
  await grandPrixProxyDeck({ page, context, api }, DESKTOP_LOT14);
});

test("un emprunt rend le deck « Complet » et lui retire l'autorisation de proxy (D21), « Rendre » depuis la ligne la rend", async ({ page, context, api }) => {
  await borrowedCompletesDeck({ page, context, api }, DESKTOP_LOT14);
});

test("un emprunt sans deck n'est pas prêtable ni pris au stock (D7, D13), puis sert un deck : « le deck retrouve N proxies »", async ({ page, context, api }) => {
  await borrowedServesDeck({ page, context, api }, DESKTOP_LOT14);
});

test("une ligne de deck baissée puis retirée sous ses empruntés : avertissement sur la ligne, avis en tête de composition (C23)", async ({ page, context, api }) => {
  await borrowedLeavesDeck({ page, context, api }, DESKTOP_LOT14);
});

test("un emprunt pour un deck dont les proxies sont d'une autre impression change leur impression d'abord (C19)", async ({ page, context, api }) => {
  await reprintForBorrow({ page, context, api }, DESKTOP_LOT14);
});

test("fiche d'une carte : « Emprunter » et « Prêter » préremplis (D17), bouton de l'accueil dans ses deux états (D18)", async ({ page, context, api }) => {
  await cardSheetAndHome({ page, context, api }, DESKTOP_LOT14);
});

test("menu « Trier par » de « Mes prêts » et du journal, gardé dans l'adresse ; suppression d'un prêt du journal", async ({ page, context, api }) => {
  await sortAndJournal({ page, context, api }, DESKTOP_LOT14);
});

test("hors ligne : prêt et emprunt pour un deck, rechargement, rejeu sans refus ; un refus hors ligne ne met rien en file", async ({ page, context, api }) => {
  await offlineLoans({ page, context, api }, DESKTOP_LOT14);
});
