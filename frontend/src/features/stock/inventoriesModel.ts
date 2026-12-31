import {
  DEFAULT_ICON_BY_KIND,
  DEFAULT_INVENTORY_COLOR,
  INVENTORY_ICONS,
  sameInventoryName,
  UNSORTED_INVENTORY_LABEL,
  UNSORTED_INVENTORY_NAME,
  type InventoryColor,
  type InventoryIcon,
  type InventoryKey,
  type InventoryPatch,
  type LocalInventory,
} from "../../offline/vtes";
import { t } from "../../i18n";

/**
 * Feuille « Rangements » (Lot 14, D1, P6 et P7) : libellés, validation du nom,
 * brouillon d'un rangement et phrases de la double confirmation. Fonctions pures,
 * testées sans rendu.
 */

/** Genre qu'on choisit (« Non rangé » n'en est pas un). */
export type ChoosableKind = "binder" | "box" | "drawer" | "other";

export const KIND_LABELS: Record<ChoosableKind, string> = {
  binder: t("stock.kindBinder"),
  box: t("stock.kindBox"),
  drawer: t("stock.kindDrawer"),
  other: t("stock.kindOther"),
};

/** « le classeur », « la boîte »… : the article follows each language's grammatical gender. */
const KIND_NOUNS: Record<ChoosableKind, string> = {
  binder: t("stock.kindNounBinder"),
  box: t("stock.kindNounBox"),
  drawer: t("stock.kindNounDrawer"),
  other: t("stock.kindNounOther"),
};

/** The whole « Supprimer le classeur Échanges » sentence, one per kind. */
const DELETE_KEYS = {
  binder: "stock.deleteBinder",
  box: "stock.deleteBox",
  drawer: "stock.deleteDrawer",
  other: "stock.deleteOtherKind",
} as const;

/** Groupes de la grille des pictogrammes, dans l'ordre d'A1 : seize contenants, trois lieux, trois échanges, dix marques. */
export const ICON_GROUPS: ReadonlyArray<{ label: string; icons: readonly InventoryIcon[] }> = [
  { label: t("stock.iconGroupContainers"), icons: INVENTORY_ICONS.slice(0, 16) },
  { label: t("stock.iconGroupPlaces"), icons: INVENTORY_ICONS.slice(16, 19) },
  { label: t("stock.iconGroupTrades"), icons: INVENTORY_ICONS.slice(19, 22) },
  { label: t("stock.iconGroupMarks"), icons: INVENTORY_ICONS.slice(22) },
];

/**
 * Colonnes des grilles de choix, aux deux largeurs : chaque rangée est pleine, sans
 * case orpheline. Une liste fermée qui change (révision du CHECK de `inventory`)
 * doit garder son nombre multiple de ces colonnes, sinon la grille est à revoir
 * (test `inventoriesModel.test.ts`). 8 colonnes × 4 rangées pour les 32
 * pictogrammes, 5 × 2 pour les 10 couleurs.
 */
export const ICON_COLUMNS = 8;
export const COLOR_COLUMNS = 5;

export const NAME_MAX_LENGTH = 80;

/** Ce que l'éditeur tient avant l'enregistrement. */
export interface InventoryDraft {
  name: string;
  kind: ChoosableKind;
  icon: InventoryIcon;
  color: InventoryColor;
  notes: string;
  /** L'utilisateur a choisi le pictogramme lui-même : changer de genre ne le remplace plus. */
  iconTouched: boolean;
}

const isChoosable = (kind: LocalInventory["kind"]): kind is ChoosableKind => kind !== "unsorted";

/** Brouillon d'un nouveau rangement : classeur, son pictogramme par défaut, violet. */
export function newDraft(): InventoryDraft {
  return {
    name: "",
    kind: "binder",
    icon: DEFAULT_ICON_BY_KIND.binder,
    color: DEFAULT_INVENTORY_COLOR,
    notes: "",
    iconTouched: false,
  };
}

/** Brouillon d'un rangement existant. */
export function draftOf(inventory: LocalInventory): InventoryDraft {
  const kind: ChoosableKind = isChoosable(inventory.kind) ? inventory.kind : "other";
  return {
    name: inventory.name,
    kind,
    icon: inventory.icon ?? DEFAULT_ICON_BY_KIND[kind],
    color: inventory.color ?? DEFAULT_INVENTORY_COLOR,
    notes: inventory.notes ?? "",
    iconTouched: true,
  };
}

/** Changer de genre propose le pictogramme du genre, tant que l'utilisateur n'a pas choisi le sien. */
export function withKind(draft: InventoryDraft, kind: ChoosableKind): InventoryDraft {
  return { ...draft, kind, icon: draft.iconTouched ? draft.icon : DEFAULT_ICON_BY_KIND[kind] };
}

/** Motif de refus d'un nom, avant toute écriture ; `null` s'il convient. `own` exclut le rangement qu'on renomme. */
export function nameProblem(
  name: string,
  inventories: readonly LocalInventory[],
  own: InventoryKey | null,
): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return t("stock.nameEmpty");
  if (trimmed.length > NAME_MAX_LENGTH) return t("stock.nameTooLong", { max: NAME_MAX_LENGTH });
  if (sameInventoryName(trimmed, UNSORTED_INVENTORY_NAME)) {
    return t("stock.nameReserved", { name: UNSORTED_INVENTORY_NAME });
  }
  const clash = inventories.some((inventory) => inventory.key !== own && sameInventoryName(inventory.name, trimmed));
  return clash ? t("stock.nameTaken") : null;
}

/**
 * Ce que `inventory.update` doit changer : les seuls champs modifiés. Sur « Non
 * rangé », seules les notes se modifient (le serveur refuse le reste).
 */
export function patchOf(draft: InventoryDraft, original: LocalInventory): InventoryPatch {
  const notes = draft.notes.trim() === "" ? null : draft.notes.trim();
  const patch: InventoryPatch = {};
  if (notes !== original.notes) patch.notes = notes;
  if (original.kind === "unsorted") return patch;
  if (draft.name.trim() !== original.name) patch.name = draft.name.trim();
  if (draft.kind !== original.kind) patch.kind = draft.kind;
  if (draft.icon !== original.icon) patch.icon = draft.icon;
  if (draft.color !== original.color) patch.color = draft.color;
  return patch;
}

/** « 58 lignes · 143 exemplaires », et les decks qui y puisent quand il y en a. */
export function countsLabel(inventory: LocalInventory): string {
  const parts = [t("stock.lines", { count: inventory.entryCount }), t("stock.copies", { count: inventory.copyCount })];
  if (inventory.deckCount > 0) parts.push(t("stock.countsDecks", { count: inventory.deckCount }));
  return parts.join(" · ");
}

const choosableKind = (inventory: LocalInventory): ChoosableKind =>
  isChoosable(inventory.kind) ? inventory.kind : "other";

/** Genre grammatical d'un rangement dans une phrase : « le classeur », « la boîte ». */
export function kindNoun(inventory: LocalInventory): string {
  return KIND_NOUNS[choosableKind(inventory)];
}

/** Première confirmation : ce qui part dans « Non rangé » (P6). */
export function deleteWarning(inventory: LocalInventory): string {
  if (inventory.entryCount === 0) {
    return t("stock.emptyStorageWarning", { name: inventory.name });
  }
  const many = inventory.copyCount > 1 || inventory.entryCount > 1;
  return t(many ? "stock.moveWarningMany" : "stock.moveWarningOne", {
    copies: t("stock.copies", { count: inventory.copyCount }),
    lines: t("stock.lines", { count: inventory.entryCount }),
    name: UNSORTED_INVENTORY_LABEL,
  });
}

/** Seconde confirmation : le bouton nomme ce qu'on supprime (« Supprimer le classeur Échanges »). */
export function deleteConfirmLabel(inventory: LocalInventory): string {
  return t(DELETE_KEYS[choosableKind(inventory)], { name: inventory.name });
}
