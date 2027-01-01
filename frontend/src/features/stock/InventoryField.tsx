import { useId } from "react";
import { InventorySymbol } from "../../components/InventorySymbol";
import type { InventoryKey } from "../../offline/vtes";
import type { InventoryChoice } from "./useInventoryChoice";
import { t } from "../../i18n";

/**
 * Champ « Rangement » : une liste des rangements, « Non rangé » en tête. Le
 * symbole du rangement choisi l'accompagne. Les opérations de la file ne portent
 * que la clé du rangement.
 */
export function InventoryField({
  choice,
  testId,
  help,
  label = t("stock.storage"),
}: {
  choice: InventoryChoice;
  testId: string;
  help?: string;
  label?: string;
}) {
  const id = useId();
  const { chosen } = choice;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="inventory-field">
        {chosen?.icon && chosen.color && <InventorySymbol icon={chosen.icon} color={chosen.color} size={20} />}
        <select
          id={id}
          className="underline-field"
          value={chosen?.key ?? ""}
          disabled={choice.inventories.length === 0}
          onChange={(event) => choice.choose(event.target.value as InventoryKey)}
          data-testid={testId}
        >
          {choice.inventories.map((inventory) => (
            <option key={inventory.key} value={inventory.key}>
              {inventory.name}
            </option>
          ))}
        </select>
      </div>
      {help && <p className="hint">{help}</p>}
    </div>
  );
}
