import { foldText } from "../core/foldText";
import { t } from "../../i18n";
import type { InventoryColor, InventoryIcon, InventoryKind } from "./types";

/**
 * Rangements (Lot 14) : ce que le client sait des règles du serveur sans passer
 * par l'API. Données et fonctions pures, partagées par la surcouche et par les
 * écrans (grille de choix du pictogramme et de la couleur, rangement par défaut).
 */

/** Nom du rangement réservé, tel que le serveur le stocke (`UNSORTED_INVENTORY_NAME`). */
// i18n-ignore: stored by the server and compared, not a label
export const UNSORTED_INVENTORY_NAME = "Non rangé";

/** Its name on screen, in the language of the interface. */
export const UNSORTED_INVENTORY_LABEL = t("offline.unsortedStorage");

/** Genres qu'un utilisateur choisit, dans l'ordre d'affichage ; `unsorted` n'en fait pas partie. */
export const CHOOSABLE_INVENTORY_KINDS: readonly Exclude<InventoryKind, "unsorted">[] = [
  "binder",
  "box",
  "drawer",
  "other",
];

/** Ordre d'affichage des rangements : « Non rangé » en tête, puis les genres dans l'ordre du contrat. */
export const INVENTORY_KIND_ORDER: Readonly<Record<InventoryKind, number>> = {
  unsorted: 0,
  binder: 1,
  box: 2,
  drawer: 3,
  other: 4,
};

/**
 * Les trente-deux pictogrammes, dans l'ordre de la grille de choix (A1) : seize
 * contenants, trois lieux, trois échanges, dix marques. Le nom est celui du
 * composant Phosphor en `snake_case`.
 */
export const INVENTORY_ICONS: readonly InventoryIcon[] = [
  "notebook", "books", "book_open", "folder", "archive", "package", "cube", "tray",
  "dresser", "lockers", "toolbox", "treasure_chest", "vault", "briefcase", "suitcase", "backpack",
  "house", "desk", "storefront",
  "handshake", "tag", "gift",
  "star", "heart", "crown", "trophy", "sword", "shield", "skull", "drop", "moon", "flame",
];

/** Les dix teintes, dans l'ordre de la grille ; la valeur affichée vit côté client (tokens du design system). */
export const INVENTORY_COLORS: readonly InventoryColor[] = [
  "neutral", "violet", "blue", "cyan", "green", "yellow", "orange", "red", "pink", "brown",
];

/** Pictogramme que le serveur pose quand la création n'en choisit pas : celui du genre. */
export const DEFAULT_ICON_BY_KIND: Readonly<Record<Exclude<InventoryKind, "unsorted">, InventoryIcon>> = {
  binder: "notebook",
  box: "package",
  drawer: "dresser",
  other: "cube",
};

/** Couleur que le serveur pose quand la création n'en choisit pas. */
export const DEFAULT_INVENTORY_COLOR: InventoryColor = "violet";

/** Deux noms de rangement identiques pour le serveur : rognés, casse et accents ignorés. */
export const sameInventoryName = (a: string, b: string): boolean =>
  foldText(a.trim()) === foldText(b.trim());

/**
 * Rapproche la note d'une entrée qui disparaît de celle qui la reçoit (P5), comme
 * `merge_notes` du serveur : sans note à la destination, elle reprend celle de la
 * source ; sinon la note de la source s'ajoute à la ligne, sauf si elle y est
 * déjà. Rien à rapprocher sans note source.
 */
export function mergeNotes(destination: string | null, source: string | null): string | null {
  if (!source || source.trim() === "") return destination;
  if (!destination || destination.trim() === "") return source;
  if (source.trim() === destination.trim()) return destination;
  return `${destination}\n${source}`;
}
