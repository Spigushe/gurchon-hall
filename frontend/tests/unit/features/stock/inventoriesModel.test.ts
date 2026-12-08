import { describe, expect, it } from "vitest";
import {
  COLOR_COLUMNS,
  ICON_COLUMNS,
  ICON_GROUPS,
  countsLabel,
  deleteConfirmLabel,
  deleteWarning,
  draftOf,
  kindNoun,
  nameProblem,
  newDraft,
  patchOf,
  withKind,
} from "../../../../src/features/stock/inventoriesModel";
import { INVENTORY_COLORS, INVENTORY_ICONS, type InventoryKey, type LocalInventory } from "../../../../src/offline/vtes";

const inventory = (over: Partial<LocalInventory>): LocalInventory => ({
  key: "id:2" as InventoryKey,
  id: 2,
  clientRef: null,
  aliases: [],
  pending: false,
  name: "Échanges",
  kind: "binder",
  icon: "notebook",
  color: "violet",
  notes: null,
  entryCount: 58,
  copyCount: 143,
  deckCount: 0,
  ...over,
});
const UNSORTED = inventory({ key: "id:1" as InventoryKey, name: "Non rangé", kind: "unsorted", icon: null, color: null });
const ALL = [UNSORTED, inventory({})];

describe("grille des pictogrammes", () => {
  it("quatre groupes dans l'ordre d'A1 qui couvrent les trente-deux pictogrammes, une fois chacun", () => {
    expect(ICON_GROUPS.map((group) => group.icons.length)).toEqual([16, 3, 3, 10]);
    expect(ICON_GROUPS.flatMap((group) => group.icons)).toEqual([...INVENTORY_ICONS]);
  });

  it("les grilles ont des rangées pleines : le nombre de cases est un multiple des colonnes déclarées", () => {
    expect(INVENTORY_ICONS.length % ICON_COLUMNS).toBe(0);
    expect(INVENTORY_COLORS.length % COLOR_COLUMNS).toBe(0);
  });
});

describe("brouillon et patch", () => {
  it("un nouveau rangement est un classeur violet à son pictogramme par défaut", () => {
    expect(newDraft()).toMatchObject({ kind: "binder", icon: "notebook", color: "violet", name: "" });
  });

  it("changer de genre propose le pictogramme du genre tant qu'on n'a pas choisi le sien", () => {
    expect(withKind(newDraft(), "box").icon).toBe("package");
    const chosen = { ...newDraft(), icon: "star" as const, iconTouched: true };
    expect(withKind(chosen, "drawer").icon).toBe("star");
    expect(withKind(draftOf(inventory({})), "box").icon).toBe("notebook"); // un rangement existant garde le sien
  });

  it("le patch ne porte que les champs modifiés, les notes seules sur « Non rangé »", () => {
    const original = inventory({ notes: "vieux" });
    expect(patchOf(draftOf(original), original)).toEqual({});
    const edited = { ...draftOf(original), name: "  Troc ", color: "blue" as const, notes: "" };
    expect(patchOf(edited, original)).toEqual({ name: "Troc", color: "blue", notes: null });
    const reserved = { ...draftOf(UNSORTED), name: "Autre", notes: "ma note" };
    expect(patchOf(reserved, UNSORTED)).toEqual({ notes: "ma note" });
  });
});

describe("nom d'un rangement", () => {
  it("refuse vide, trop long, « Non rangé » (accents et casse ignorés) et un doublon", () => {
    expect(nameProblem("  ", ALL, null)).toBe("Le nom ne peut pas être vide.");
    expect(nameProblem("x".repeat(81), ALL, null)).toMatch(/80 caractères/);
    expect(nameProblem("non range", ALL, null)).toMatch(/réservé/);
    expect(nameProblem(" échanges ", ALL, null)).toBe("Un rangement porte déjà ce nom.");
  });

  it("accepte le nom d'un autre rangement, et son propre nom quand on le modifie", () => {
    expect(nameProblem("Troc", ALL, null)).toBeNull();
    expect(nameProblem("Échanges", ALL, "id:2" as InventoryKey)).toBeNull();
  });
});

describe("double confirmation de la suppression (P6)", () => {
  it("la première annonce ce qui part dans « Non rangé »", () => {
    expect(deleteWarning(inventory({}))).toBe(
      "143 exemplaires sur 58 lignes iront dans Non rangé. Aucune carte n'est supprimée.",
    );
    expect(deleteWarning(inventory({ entryCount: 1, copyCount: 1 }))).toMatch(/^1 exemplaire sur 1 ligne ira dans/);
    expect(deleteWarning(inventory({ entryCount: 0, copyCount: 0 }))).toBe("« Échanges » est vide : aucune carte à déplacer.");
  });

  it("la seconde nomme le genre : « Supprimer le classeur Échanges »", () => {
    expect(deleteConfirmLabel(inventory({}))).toBe("Supprimer le classeur Échanges");
    expect(deleteConfirmLabel(inventory({ kind: "box", name: "Rouge" }))).toBe("Supprimer la boîte Rouge");
    expect(deleteConfirmLabel(inventory({ kind: "drawer", name: "T" }))).toBe("Supprimer le tiroir T");
    expect(kindNoun(inventory({ kind: "other" }))).toBe("le rangement");
  });

  it("compteurs : lignes, exemplaires, decks qui y puisent", () => {
    expect(countsLabel(inventory({}))).toBe("58 lignes · 143 exemplaires");
    expect(countsLabel(inventory({ entryCount: 1, copyCount: 1, deckCount: 1 }))).toBe("1 ligne · 1 exemplaire · 1 deck y puise");
    expect(countsLabel(inventory({ deckCount: 3 }))).toMatch(/3 decks y puisent$/);
  });
});
