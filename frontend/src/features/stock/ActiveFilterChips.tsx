import { XIcon } from "@phosphor-icons/react";
import { InventorySymbol } from "../../components/InventorySymbol";
import type { FilterChip } from "./stockChips";
import { t } from "../../i18n";

/** Puces des filtres actifs, en tête de page : chacune se retire d'un appui. */
export function ActiveFilterChips({ chips }: { chips: FilterChip[] }) {
  if (chips.length === 0) return null;
  return (
    <div className="filter-chips" role="group" aria-label={t("stock.activeFilters")} data-testid="stock-language-active">
      {chips.map((chip) => (
        <span key={chip.key} className="filter-chip" data-testid="stock-filter-chip" data-filter={chip.key}>
          {chip.inventory?.icon && chip.inventory.color && (
            <InventorySymbol icon={chip.inventory.icon} color={chip.inventory.color} size={16} />
          )}
          {chip.label}
          <button
            type="button"
            className="filter-chip__remove"
            aria-label={t("stock.removeFilter", { label: chip.label })}
            onClick={chip.onClear}
            data-testid="stock-filter-chip-remove"
          >
            <XIcon size={14} aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
}
