import { useId } from "react";
import type { LocalInventory, VtesOperation } from "../../offline/vtes";
import { inventoryOptions, type InventoryPick } from "./inventoryCorrection";

function PickField({
  label,
  help,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  help?: string;
  value: InventoryPick;
  options: ReturnType<typeof inventoryOptions>;
  onChange: (pick: InventoryPick) => void;
  testId: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="underline-field"
        value={value}
        onChange={(event) => onChange(event.target.value as InventoryPick)}
        data-testid={testId}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {help && <p className="hint">{help}</p>}
    </div>
  );
}

/**
 * Sélecteur de rangement de la correction (Lot 14, D2) : un champ pour une
 * opération de collection, deux (origine et destination) pour un transfert.
 */
export function InventoryCorrectionFields({
  operation,
  inventories,
  origin,
  destination,
  onOrigin,
  onDestination,
}: {
  operation: VtesOperation;
  inventories: readonly LocalInventory[];
  origin: InventoryPick;
  destination: InventoryPick;
  onOrigin: (pick: InventoryPick) => void;
  onDestination: (pick: InventoryPick) => void;
}) {
  const options = inventoryOptions(operation, inventories);
  if (operation.type === "stock.transfer") {
    return (
      <>
        <PickField label="Rangement d'origine" value={origin} options={options} onChange={onOrigin} testId="correction-inventory" />
        <PickField
          label="Rangement de destination"
          value={destination}
          options={options}
          onChange={onDestination}
          testId="correction-destination"
        />
      </>
    );
  }
  return (
    <PickField
      label="Rangement"
      help="Un rangement supprimé depuis, ou dont la création a été refusée, se remplace ici par un rangement qui existe."
      value={origin}
      options={options}
      onChange={onOrigin}
      testId="correction-inventory"
    />
  );
}
