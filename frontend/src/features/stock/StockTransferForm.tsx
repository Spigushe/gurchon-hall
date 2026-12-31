import { useId, useRef, useState, type FormEvent } from "react";
import { InventorySymbol } from "../../components/InventorySymbol";
import { Sheet } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { stockEntryLabel } from "../../labels";
import { UNSORTED_INVENTORY_LABEL, useVtesOffline, type InventoryKey, type LocalStockLine } from "../../offline/vtes";
import { MobileTitle, SheetActions, SheetHeading } from "./StockFormParts";
import {
  decksReminder,
  isProvisionalUnsorted,
  transferDestinations,
  transferProblem,
  transferSource,
} from "./stockLineSheetModel";
import type { ZoneContext } from "./stockLinesModel";
import { t } from "../../i18n";

const PROVISIONAL_HINT = t("stock.transferProvisional", { name: UNSORTED_INVENTORY_LABEL });

/**
 * Transfert d'exemplaires d'un rangement à un autre (Lot 14, D2, A5) : une seule
 * opération `stock.transfer`, par la file, jamais par l'API. La quantité est
 * bornée par le disponible à la source : on ne déplace pas une carte jouée par un
 * deck, dont on rappelle ce qu'il garde. Destination : tout autre rangement,
 * y compris un rangement créé hors ligne (clé `ref:`). Depuis ou vers « Non
 * rangé » tant que sa clé est provisoire (miroir pas encore lu), le transfert est
 * désactivé : il n'y a pas de désignation sûre à envoyer.
 */
export function StockTransferForm({
  line,
  context,
  source,
  preferredDestination,
  onBack,
  onDone,
}: {
  line: LocalStockLine;
  context: ZoneContext;
  source: InventoryKey;
  /** Destination proposée d'emblée (« Ranger des cartes ici » depuis un rangement vide). */
  preferredDestination?: InventoryKey;
  onBack: () => void;
  onDone: (moved: { destination: InventoryKey; quantity: number }) => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const read = transferSource(line, context, source);
  const destinations = transferDestinations(context.inventories, source);
  const [destinationKey, setDestinationKey] = useState<string>(
    destinations.some((inventory) => inventory.key === preferredDestination) ? (preferredDestination ?? "") : "",
  );
  const [quantity, setQuantity] = useState(1);
  const [invalid, setInvalid] = useState<string | null>(null);

  const destination = destinations.find((inventory) => inventory.key === destinationKey);
  const provisional = isProvisionalUnsorted(read?.block.inventory) || isProvisionalUnsorted(destination);
  const name = stockEntryLabel(line);
  const title = t("stock.moveName", { name });

  const runSubmit = async () => {
    if (!read) return;
    const problem = provisional ? PROVISIONAL_HINT : transferProblem(read, destination, quantity);
    setInvalid(problem);
    if (problem || !destination) return;
    const done = await action.run(() =>
      actions.transferStock({
        source,
        destination: destination.key,
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantity,
      }),
    );
    if (done) onDone({ destination: destination.key, quantity });
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSubmit();
  };

  const reminder = read ? decksReminder(read) : null;
  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={onBack}
      variant="pushed"
      onPrimaryAction={() => void runSubmit()}
      data-testid="stock-transfer-sheet"
    >
      <SheetHeading
        isDesktop={isDesktop}
        kicker={t("stock.moveCopies")}
        title={name}
        backLabel={name}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onBack}
      />
      <form
        onSubmit={onFormSubmit}
        noValidate
        className="sheet-form"
        data-testid="stock-transfer-form"
        aria-label={title}
      >
        {!isDesktop && <MobileTitle kicker={t("stock.moveCopies")} title={name} titleId={titleId} titleRef={titleRef} />}

        {read ? (
          <p className="hint" data-testid="stock-transfer-source">
            {t("stock.fromStorage", {
              name: read.block.name,
              copies: t("stock.copies", { count: read.block.owned }),
              free: t("stock.free", { count: read.block.free }),
            })}
          </p>
        ) : (
          <p className="error-text" role="alert">
            {t("stock.notInStorage")}
          </p>
        )}
        {reminder && (
          <p className="hint" data-testid="stock-transfer-decks">
            {reminder}
          </p>
        )}

        <div className="field">
          <label htmlFor={`${formId}-destination`}>{t("stock.toStorage")}</label>
          <div className="inventory-field">
            {destination?.icon && destination.color && (
              <InventorySymbol icon={destination.icon} color={destination.color} size={20} />
            )}
            <select
              id={`${formId}-destination`}
              className="underline-field"
              value={destinationKey}
              onChange={(event) => {
                setDestinationKey(event.target.value);
                setInvalid(null);
              }}
              data-testid="stock-transfer-destination"
            >
              <option value="">{t("stock.chooseStorage")}</option>
              {destinations.map((inventory) => (
                <option key={inventory.key} value={inventory.key} disabled={isProvisionalUnsorted(inventory)}>
                  {isProvisionalUnsorted(inventory) ? t("stock.optionLoading", { name: inventory.name }) : inventory.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Stepper
          label={t("stock.copiesToStore")}
          value={quantity}
          onChange={(next) => {
            setQuantity(next);
            setInvalid(null);
          }}
          min={1}
          max={Math.max(1, read?.block.free ?? 1)}
        />

        {provisional && (
          <p className="hint" data-testid="stock-transfer-provisional">
            {PROVISIONAL_HINT}
          </p>
        )}
        {invalid && !provisional && (
          <p className="error-text" role="alert" data-testid="stock-transfer-error">
            {invalid}
          </p>
        )}
        {action.error && (
          <p className="error-text" role="alert" data-testid="stock-transfer-error">
            {action.error}
          </p>
        )}

        <SheetActions
          isDesktop={isDesktop}
          label={t("stock.move")}
          pending={action.pending}
          disabled={read === undefined || provisional}
          kind="transfer"
          onCancel={onBack}
        />
      </form>
    </Sheet>
  );
}
