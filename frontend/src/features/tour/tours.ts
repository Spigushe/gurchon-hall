import type { Route } from "../../app/routes";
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
  summary: "Repérer les rubriques de l'application et savoir où retrouver l'aide.",
  article: "premiers-pas",
  steps: [
    {
      id: "welcome",
      title: "Bienvenue dans Gurchon Hall",
      text: "Ce tour montre où se trouvent les rubriques, en huit étapes. Il n'enregistre rien et se quitte à tout moment.",
    },
    {
      id: "stock",
      title: "Collection",
      text: "Vos cartes, comptées par langue et par extension. C'est ici que vous les ajoutez et que vous les rangez.",
      target: "nav-stock",
      targetLabel: "l'onglet « Collection »",
    },
    {
      id: "loans",
      title: "Prêts et emprunts",
      text: "« Mes prêts » suit les cartes que vous prêtez et celles qu'on vous prête. Il s'ouvre depuis les rangements de la Collection.",
      target: "stock-inventories",
      targetLabel: "le bouton « Rangements »",
      route: { name: "stock" },
    },
    {
      id: "decks",
      title: "Decks",
      text: "Vos decks et leur composition : légalité, proxies, import depuis VDB.",
      target: "nav-decks",
      targetLabel: "l'onglet « Decks »",
    },
    {
      id: "games",
      title: "Parties",
      text: "Vos parties, vos tournois, le carnet d'adversaires et de lieux, et le bilan.",
      target: "nav-games",
      targetLabel: "l'onglet « Parties »",
    },
    {
      id: "search",
      title: "Chercher",
      text: "Une recherche dans le catalogue des cartes : texte, disciplines, clans, types. Au bureau, le champ de la barre du haut ouvre la même recherche.",
      target: "nav-search",
      targetLabel: "l'onglet « Chercher », ou le champ de recherche de la barre du haut",
    },
    {
      id: "account",
      title: "Compte et synchronisation",
      text: "Votre nom ouvre le compte : mot de passe, sessions, export de vos données, et l'écran Synchronisation, où l'on voit ce qui attend d'être envoyé.",
      target: "account-menu",
      targetLabel: "votre nom, en haut de l'écran",
    },
    {
      id: "help",
      title: "L'aide est ici",
      text: "Cette icône ouvre le centre d'aide : des articles courts, lisibles hors ligne, et les tours guidés, que l'on peut relancer quand on veut.",
      target: "help-link",
      targetLabel: "l'icône « Aide », en haut de l'écran",
    },
  ],
};

export const ADD_CARD_TOUR: TourDefinition = {
  key: ADD_CARD_TUTORIAL_KEY,
  title: TUTORIAL_TITLES[ADD_CARD_TUTORIAL_KEY],
  summary: "Retrouver une carte, choisir sa langue et son extension, puis enregistrer un exemplaire.",
  article: "ma-collection",
  steps: [
    {
      id: "stock",
      title: "Votre collection",
      text: "Chaque ligne est une carte dans une langue et une extension. Ce tour ouvre la feuille d'ajout, mais n'enregistre rien : c'est vous qui le ferez, à la fin.",
      target: "stock-header",
      targetLabel: "le titre « Collection »",
      route: { name: "stock" },
    },
    {
      id: "add",
      title: "Ajouter une carte",
      text: "Ce bouton ouvre la feuille de saisie. À l'étape suivante, le tour l'ouvre pour vous.",
      target: "stock-add",
      targetLabel: "le bouton « Ajouter une carte »",
    },
    {
      id: "card",
      title: "Retrouver la carte",
      text: "Tapez une partie du nom, puis choisissez la carte dans la liste. « Changer » permet de recommencer.",
      target: "stock-form-card",
      targetLabel: "le champ de recherche de la carte",
      route: { name: "stock", intent: "add" },
      missing: "La feuille « Ajouter à la collection » n'est pas ouverte. Ouvrez-la avec le bouton « Ajouter une carte », ou passez cette étape.",
    },
    {
      id: "language",
      title: "Choisir la langue",
      text: "Le stock est compté séparément par langue : la même carte en français et en anglais fait deux lignes.",
      target: "stock-form-language",
      targetLabel: "les pastilles de langue",
      missing: "La feuille « Ajouter à la collection » n'est pas ouverte. Ouvrez-la avec le bouton « Ajouter une carte », ou passez cette étape.",
    },
    {
      id: "quantity",
      title: "Exemplaires et extension",
      text: "Réglez le nombre d'exemplaires possédés. Dès qu'il est d'au moins un, une liste « Extension » apparaît une fois la carte choisie, pour désigner l'impression que vous avez.",
      target: "stock-form-quantity",
      targetLabel: "le compteur « Exemplaires possédés »",
      missing: "La feuille « Ajouter à la collection » n'est pas ouverte. Ouvrez-la avec le bouton « Ajouter une carte », ou passez cette étape.",
    },
    {
      id: "save",
      title: "Enregistrer",
      text: "Rien n'est enregistré tant que vous n'appuyez pas ici, et le tour ne le fera pas à votre place. L'enregistrement se fait sur l'appareil, même sans réseau.",
      target: "stock-form-submit",
      targetLabel: "le bouton « Ajouter à la collection »",
      missing: "La feuille « Ajouter à la collection » n'est pas ouverte. Ouvrez-la avec le bouton « Ajouter une carte », ou terminez le tour.",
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
export const DEFAULT_MISSING_TEXT =
  "Cet élément n'est pas affiché pour le moment : l'écran est peut-être trop étroit, ou la page a changé. Ce qui précède reste valable, vous pouvez passer à la suite.";
