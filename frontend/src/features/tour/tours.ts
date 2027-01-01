import type { Route } from "../../app/routes";
import { t } from "../../i18n";
import { ADD_CARD_TUTORIAL_KEY, DISCOVER_TUTORIAL_KEY, SCAN_TUTORIAL_KEY, TUTORIAL_TITLES } from "../../offline/vtes";

/**
 * Les tutoriels (Lot 19, D3, I5 ; celui du scan, Lot 22) : des données, pas
 * du code. Un tutoriel explique l'interface : il ne fait aucune opération et ne
 * modifie aucune donnée ; une étape peut seulement changer d'écran (`route`).
 *
 * Une étape porte un titre et une explication courts, et, si elle désigne un
 * élément, le nom de son ancrage `data-tour` (jamais une classe CSS) et un
 * `targetLabel` qui le nomme en toutes lettres : c'est l'alternative à la seule
 * mise en évidence visuelle. `target` est un nom, pas un élément unique : le même
 * nom peut être posé au téléphone et au bureau, l'étape prend celui qui est visible.
 */

export interface TourStep {
  id: string;
  title: string;
  text: string;
  /** Nom de l'ancrage `data-tour` de l'élément mis en évidence ; sans lui, l'étape n'en désigne aucun. */
  target?: string;
  /** L'élément nommé en toutes lettres, pour qui ne voit pas la mise en évidence. */
  targetLabel?: string;
  /** Écran de l'étape : le tutoriel y va si l'on n'y est pas (une `intent` s'applique toujours). */
  route?: Route;
  /** Ce qui s'affiche quand la cible est absente ou masquée ; un texte commun sinon. */
  missing?: string;
}

export interface TourDefinition {
  key: string;
  title: string;
  /** Une phrase, pour la proposition et la page d'aide. */
  summary: string;
  /** Article d'aide qui lance ce tutoriel. */
  article: string;
  steps: readonly TourStep[];
}

export const DISCOVER_TOUR: TourDefinition = {
  key: DISCOVER_TUTORIAL_KEY,
  title: TUTORIAL_TITLES[DISCOVER_TUTORIAL_KEY],
  summary: t("tour.discoverSummary"),
  article: "premiers-pas",
  steps: [
    {
      id: "welcome",
      title: t("tour.welcomeTitle"),
      text: t("tour.welcomeText"),
      route: { name: "home" },
    },
    {
      id: "stock",
      title: t("tour.stockTitle"),
      text: t("tour.stockText"),
      target: "nav-stock",
      targetLabel: t("tour.stockTarget"),
      route: { name: "stock" },
    },
    {
      id: "scan",
      title: t("tour.discoverScanTitle"),
      text: t("tour.discoverScanText"),
      target: "stock-scan",
      targetLabel: t("tour.scanOpenTarget"),
      route: { name: "stock", inventory: undefined },
    },
    {
      id: "loans",
      title: t("tour.loansTitle"),
      text: t("tour.loansText"),
      target: "stock-inventories",
      targetLabel: t("tour.loansTarget"),
      route: { name: "stock" },
    },
    {
      id: "decks",
      title: t("tour.decksTitle"),
      text: t("tour.decksText"),
      target: "nav-decks",
      targetLabel: t("tour.decksTarget"),
      route: { name: "decks" },
    },
    {
      id: "games",
      title: t("tour.gamesTitle"),
      text: t("tour.gamesText"),
      target: "nav-games",
      targetLabel: t("tour.gamesTarget"),
      route: { name: "games" },
    },
    {
      id: "search",
      title: t("tour.searchTitle"),
      text: t("tour.searchText"),
      target: "nav-search",
      targetLabel: t("tour.searchTarget"),
      route: { name: "search" },
    },
    {
      id: "account",
      title: t("tour.accountTitle"),
      text: t("tour.accountText"),
      target: "account-menu",
      targetLabel: t("tour.accountTarget"),
      route: { name: "account" },
    },
    {
      id: "help",
      title: t("tour.helpTitle"),
      text: t("tour.helpText"),
      target: "help-link",
      targetLabel: t("tour.helpTarget"),
      route: { name: "help" },
    },
  ],
};

export const ADD_CARD_TOUR: TourDefinition = {
  key: ADD_CARD_TUTORIAL_KEY,
  title: TUTORIAL_TITLES[ADD_CARD_TUTORIAL_KEY],
  summary: t("tour.addSummary"),
  article: "ma-collection",
  steps: [
    {
      id: "stock",
      title: t("tour.yourCollectionTitle"),
      text: t("tour.yourCollectionText"),
      target: "stock-header",
      targetLabel: t("tour.yourCollectionTarget"),
      route: { name: "stock" },
    },
    {
      id: "add",
      title: t("tour.addTitle"),
      text: t("tour.addText"),
      target: "stock-add",
      targetLabel: t("tour.addTarget"),
    },
    {
      id: "card",
      title: t("tour.cardTitle"),
      text: t("tour.cardText"),
      target: "stock-form-card",
      targetLabel: t("tour.cardTarget"),
      route: { name: "stock", intent: "add" },
      missing: t("tour.panelClosed"),
    },
    {
      id: "language",
      title: t("tour.languageTitle"),
      text: t("tour.languageText"),
      target: "stock-form-language",
      targetLabel: t("tour.languageTarget"),
      missing: t("tour.panelClosed"),
    },
    {
      id: "quantity",
      title: t("tour.quantityTitle"),
      text: t("tour.quantityText"),
      target: "stock-form-quantity",
      targetLabel: t("tour.quantityTarget"),
      missing: t("tour.panelClosed"),
    },
    {
      id: "save",
      title: t("tour.saveTitle"),
      text: t("tour.saveText"),
      target: "stock-form-submit",
      targetLabel: t("tour.saveTarget"),
      missing: t("tour.panelClosedLast"),
    },
  ],
};

/** Lot 22: the scan, without opening the camera nor touching a reading. */
export const SCAN_TOUR: TourDefinition = {
  key: SCAN_TUTORIAL_KEY,
  title: TUTORIAL_TITLES[SCAN_TUTORIAL_KEY],
  summary: t("tour.scanSummary"),
  article: "scanner-des-cartes",
  steps: [
    {
      id: "open",
      title: t("tour.scanOpenTitle"),
      text: t("tour.scanOpenText"),
      target: "stock-scan",
      targetLabel: t("tour.scanOpenTarget"),
      route: { name: "stock", inventory: undefined },
    },
    {
      id: "burst",
      title: t("tour.scanBurstTitle"),
      text: t("tour.scanBurstText"),
      target: "scan-burst",
      targetLabel: t("tour.scanBurstTarget"),
      route: { name: "stock", inventory: "scans" },
    },
    {
      id: "photos",
      title: t("tour.scanPhotosTitle"),
      text: t("tour.scanPhotosText"),
      target: "scan-photos",
      targetLabel: t("tour.scanPhotosTarget"),
      route: { name: "stock", inventory: "scans" },
    },
    {
      id: "review",
      title: t("tour.scanReviewTitle"),
      text: t("tour.scanReviewText"),
      target: "scan-list",
      targetLabel: t("tour.scanReviewTarget"),
      route: { name: "stock", inventory: "scans" },
      missing: t("tour.scanReviewMissing"),
    },
    {
      id: "kept",
      title: t("tour.scanKeptTitle"),
      text: t("tour.scanKeptText"),
    },
  ],
};

export const TOURS: Readonly<Record<string, TourDefinition>> = {
  [DISCOVER_TOUR.key]: DISCOVER_TOUR,
  [ADD_CARD_TOUR.key]: ADD_CARD_TOUR,
  [SCAN_TOUR.key]: SCAN_TOUR,
};

/** Les tutoriels dans l'ordre de la page d'aide. */
export const TOUR_LIST: readonly TourDefinition[] = [DISCOVER_TOUR, ADD_CARD_TOUR, SCAN_TOUR];

/** Texte de l'étape dont la cible est absente ou masquée, quand elle n'a pas le sien. */
export const DEFAULT_MISSING_TEXT = t("tour.targetMissing");
