import type { Route } from "../../app/routes";
import { t } from "../../i18n";
import { ADD_CARD_TUTORIAL_KEY, DISCOVER_TUTORIAL_KEY, TUTORIAL_TITLES } from "../../offline/vtes";

/**
 * Les deux tutoriels de la première livraison (Lot 19, D3, I5) : des données, pas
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
    },
    {
      id: "stock",
      title: t("tour.stockTitle"),
      text: t("tour.stockText"),
      target: "nav-stock",
      targetLabel: t("tour.stockTarget"),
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
    },
    {
      id: "games",
      title: t("tour.gamesTitle"),
      text: t("tour.gamesText"),
      target: "nav-games",
      targetLabel: t("tour.gamesTarget"),
    },
    {
      id: "search",
      title: t("tour.searchTitle"),
      text: t("tour.searchText"),
      target: "nav-search",
      targetLabel: t("tour.searchTarget"),
    },
    {
      id: "account",
      title: t("tour.accountTitle"),
      text: t("tour.accountText"),
      target: "account-menu",
      targetLabel: t("tour.accountTarget"),
    },
    {
      id: "help",
      title: t("tour.helpTitle"),
      text: t("tour.helpText"),
      target: "help-link",
      targetLabel: t("tour.helpTarget"),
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

export const TOURS: Readonly<Record<string, TourDefinition>> = {
  [DISCOVER_TOUR.key]: DISCOVER_TOUR,
  [ADD_CARD_TOUR.key]: ADD_CARD_TOUR,
};

/** Les tutoriels dans l'ordre de la page d'aide. */
export const TOUR_LIST: readonly TourDefinition[] = [DISCOVER_TOUR, ADD_CARD_TOUR];

/** Texte de l'étape dont la cible est absente ou masquée, quand elle n'a pas le sien. */
export const DEFAULT_MISSING_TEXT = t("tour.targetMissing");
