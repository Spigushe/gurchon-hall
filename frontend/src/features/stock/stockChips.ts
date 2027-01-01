import type { LocalInventory } from "../../offline/vtes";
import { OWNED_FILTERS, type OwnedFilter, type WhereFilter } from "./stockLinesModel";
import { t } from "../../i18n";

/** Une puce de filtre actif : son libellé et ce qui la retire. */
export interface FilterChip {
  key: string;
  label: string;
  onClear: () => void;
  /** Rangement filtré, dont la puce porte le symbole. */
  inventory?: LocalInventory;
}

export interface ChipInput {
  focus: LocalInventory | undefined;
  where: WhereFilter;
  type: string;
  languageCode: string;
  languageLabel: string | undefined;
  cardSetId: number | null;
  cardSetAbbrev: string | undefined;
  ownedFilter: OwnedFilter;
  clear: Record<"where" | "type" | "language" | "cardSet" | "owned", () => void>;
}

function whereChip(input: ChipInput): FilterChip[] {
  if (input.focus) {
    return [{ key: "where", label: t("stock.chipStorage", { name: input.focus.name }), onClear: input.clear.where, inventory: input.focus }];
  }
  if (input.where === "loans") return [{ key: "where", label: t("stock.myLoans"), onClear: input.clear.where }];
  if (input.where === "scans") return [{ key: "where", label: t("scan.title"), onClear: input.clear.where }];
  return input.where === "decks" ? [{ key: "where", label: t("stock.inDeck"), onClear: input.clear.where }] : [];
}

function languageChips(input: ChipInput): FilterChip[] {
  const chips: FilterChip[] = [];
  if (input.languageCode !== "") {
    chips.push({
      key: "language",
      label: t("stock.chipLanguage", { label: input.languageLabel ?? input.languageCode, code: input.languageCode }),
      onClear: input.clear.language,
    });
  }
  if (input.cardSetId !== null) {
    chips.push({ key: "cardset", label: t("stock.chipSet", { set: input.cardSetAbbrev ?? input.cardSetId }), onClear: input.clear.cardSet });
  }
  return chips;
}

/** Les puces des filtres posés, dans l'ordre : rangement, type, langue, extension, possession. */
export function activeChips(input: ChipInput): FilterChip[] {
  const ownedLabel = OWNED_FILTERS.find((option) => option.value === input.ownedFilter)?.label ?? "";
  return [
    ...whereChip(input),
    ...(input.type !== "" ? [{ key: "type", label: t("stock.chipType", { type: input.type }), onClear: input.clear.type }] : []),
    ...languageChips(input),
    ...(input.ownedFilter !== "all" ? [{ key: "owned", label: ownedLabel, onClear: input.clear.owned }] : []),
  ];
}
