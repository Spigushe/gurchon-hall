import { Fragment, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { InventorySymbol, LoansSymbol, ScansSymbol } from "../../components/InventorySymbol";
import { INVENTORY_COLOR_LABELS, INVENTORY_ICON_LABELS } from "../../components/inventoryLabels";
import { LoadingState } from "../../components/Loading";
import { BackRow, Sheet } from "../../components/Sheet";
import { useGuardedAction } from "../../components/useGuardedAction";
import {
  INVENTORY_COLORS,
  INVENTORY_ICONS,
  PROVISIONAL_UNSORTED_KEY,
  UNSORTED_INVENTORY_LABEL,
  todayLocal,
  useLocalInventories,
  useLocalLoans,
  useVtesOffline,
  type InventoryColor,
  type InventoryIcon,
  type InventoryKey,
  type LocalInventory,
} from "../../offline/vtes";
import {
  COLOR_COLUMNS,
  ICON_COLUMNS,
  KIND_LABELS,
  NAME_MAX_LENGTH,
  countsLabel,
  deleteConfirmLabel,
  deleteWarning,
  draftOf,
  nameProblem,
  newDraft,
  patchOf,
  withKind,
  type ChoosableKind,
  type InventoryDraft,
} from "./inventoriesModel";
import { loanTotals, totalsLabel } from "../loans/loansModel";
import { useScans } from "../scan/useScans";
import { t } from "../../i18n";

/** Ce que la feuille montre : la liste, l'éditeur (nouveau rangement ou rangement existant), puis les deux temps d'une suppression. */
type View =
  | { name: "list" }
  | { name: "edit"; key: InventoryKey | null }
  | { name: "delete-warning"; key: InventoryKey }
  | { name: "delete-confirm"; key: InventoryKey };

const KINDS = Object.keys(KIND_LABELS) as ChoosableKind[];

/** Symbole d'un rangement, ou un blanc de même largeur pour « Non rangé » (pas de symbole, P3). */
function SymbolOrSpacer({ inventory }: { inventory: LocalInventory }) {
  if (inventory.icon && inventory.color) {
    return <InventorySymbol icon={inventory.icon} color={inventory.color} size={22} />;
  }
  return <span className="inventory-symbol inventory-symbol--none" aria-hidden="true" />;
}

/** Une ligne de la liste : symbole, nom, compteurs, et les actions (sans suppression pour « Non rangé »). */
function InventoryRow({
  inventory,
  onEdit,
  onDelete,
  onShow,
}: {
  inventory: LocalInventory;
  onEdit: () => void;
  onDelete: () => void;
  onShow: () => void;
}) {
  const reserved = inventory.kind === "unsorted";
  return (
    <li className="inventory-row" data-testid="inventory-row" data-kind={inventory.kind} data-inventory={inventory.key}>
      <SymbolOrSpacer inventory={inventory} />
      <div className="inventory-row__main">
        <button type="button" className="inventory-row__name" onClick={onShow} data-testid="inventory-row-name">
          {inventory.name}
        </button>
        <span className="inventory-row__sub" data-testid="inventory-row-counts">
          {`${reserved ? t("stock.reservedStorage") : KIND_LABELS[inventory.kind as ChoosableKind]} · `}
          {countsLabel(inventory)}
        </span>
        {inventory.notes && <span className="inventory-row__sub">{inventory.notes}</span>}
        {inventory.pending && (
          <span className="row__pending" data-testid="inventory-row-pending">
            {t("stock.pendingSync")}
          </span>
        )}
      </div>
      <div className="notebook-row__actions">
        <button
          type="button"
          className="btn-text notebook-row__action"
          aria-label={reserved ? t("stock.editNotesOf", { name: inventory.name }) : t("stock.editName", { name: inventory.name })}
          onClick={onEdit}
          data-testid="inventory-edit"
        >
          <PencilSimpleIcon size={18} className="notebook-row__icon" />
          <span className="notebook-row__action-label">{reserved ? t("stock.notes") : t("stock.edit")}</span>
        </button>
        {!reserved && (
          <button
            type="button"
            className="btn-text notebook-row__action"
            aria-label={t("stock.deleteName", { name: inventory.name })}
            onClick={onDelete}
            data-testid="inventory-delete"
          >
            <TrashIcon size={18} className="notebook-row__icon" />
            <span className="notebook-row__action-label">{t("stock.delete")}</span>
          </button>
        )}
      </div>
    </li>
  );
}

/** Grille des pictogrammes, en quatre groupes, dessinés dans la couleur choisie. */
function IconGrid({
  value,
  color,
  onChange,
}: {
  value: InventoryIcon;
  color: InventoryColor;
  onChange: (icon: InventoryIcon) => void;
}) {
  const name = useId();
  return (
    <fieldset className="symbol-grid" data-testid="inventory-icon-grid">
      <legend>{t("stock.pictogram")}</legend>
      {/* Une seule grille continue, dans l'ordre d'A1 (contenants, lieux, échanges, marques). */}
      <div
        className="symbol-grid__cells symbol-grid__cells--bleed"
        style={{ "--symbol-columns": ICON_COLUMNS } as CSSProperties}
      >
        {INVENTORY_ICONS.map((icon) => (
          <label key={icon} className="symbol-choice" title={INVENTORY_ICON_LABELS[icon]}>
            <input
              type="radio"
              name={name}
              value={icon}
              checked={value === icon}
              aria-label={INVENTORY_ICON_LABELS[icon]}
              onChange={() => onChange(icon)}
              data-testid={`inventory-icon-${icon}`}
            />
            <InventorySymbol icon={icon} color={color} size={24} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Les dix teintes, chacune montrée sur le pictogramme choisi (trait, jamais un aplat). */
function ColorGrid({
  value,
  icon,
  onChange,
}: {
  value: InventoryColor;
  icon: InventoryIcon;
  onChange: (color: InventoryColor) => void;
}) {
  const name = useId();
  return (
    <fieldset className="symbol-grid" data-testid="inventory-color-grid">
      <legend>{t("stock.color")}</legend>
      <div className="symbol-grid__cells" style={{ "--symbol-columns": COLOR_COLUMNS } as CSSProperties}>
        {INVENTORY_COLORS.map((color) => (
          <label key={color} className="symbol-choice" title={INVENTORY_COLOR_LABELS[color]}>
            <input
              type="radio"
              name={name}
              value={color}
              checked={value === color}
              aria-label={INVENTORY_COLOR_LABELS[color]}
              onChange={() => onChange(color)}
              data-testid={`inventory-color-${color}`}
            />
            <InventorySymbol icon={icon} color={color} size={24} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Champs d'un rangement qui se choisit (nom, genre, symbole) ; « Non rangé » n'a que ses notes. */
function ChoiceFields({
  draft,
  onChange,
  nameId,
  error,
}: {
  draft: InventoryDraft;
  onChange: (draft: InventoryDraft) => void;
  nameId: string;
  error: string | null;
}) {
  const kindName = useId();
  return (
    <>
      <div className="field">
        <label htmlFor={nameId}>{t("stock.name")}</label>
        <input
          id={nameId}
          className="underline-field"
          value={draft.name}
          maxLength={NAME_MAX_LENGTH + 20}
          autoComplete="off"
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${nameId}-error` : undefined}
          data-testid="inventory-name-input"
        />
        {/* Refus en alerte (recette T3) : filet d'accent, pas de rouge (Nocturne, « Pas d'état danger rouge »). */}
        {error && (
          <p id={`${nameId}-error`} className="error-text error-text--alert" role="alert" data-testid="inventory-name-error">
            {error}
          </p>
        )}
      </div>
      <fieldset className="tabs tabs--fieldset" aria-label={t("stock.kind")} data-testid="inventory-kind">
        {KINDS.map((kind) => (
          <label key={kind} className="tab-option">
            <input
              type="radio"
              name={kindName}
              value={kind}
              checked={draft.kind === kind}
              onChange={() => onChange(withKind(draft, kind))}
              data-testid={`inventory-kind-${kind}`}
            />
            <span className="tab-option__label">{KIND_LABELS[kind]}</span>
          </label>
        ))}
      </fieldset>
      <IconGrid
        value={draft.icon}
        color={draft.color}
        onChange={(icon) => onChange({ ...draft, icon, iconTouched: true })}
      />
      <ColorGrid value={draft.color} icon={draft.icon} onChange={(color) => onChange({ ...draft, color })} />
    </>
  );
}

/** Éditeur d'un rangement : création (`inventory` absent) ou modification. Écrit par la file, sans attendre le réseau. */
function InventoryEditor({
  inventory,
  inventories,
  onDone,
}: {
  inventory: LocalInventory | null;
  inventories: readonly LocalInventory[];
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const notesId = useId();
  const nameId = useId();
  const [draft, setDraft] = useState<InventoryDraft>(() => (inventory ? draftOf(inventory) : newDraft()));
  const [nameError, setNameError] = useState<string | null>(null);
  const reserved = inventory?.kind === "unsorted";
  const provisional = inventory?.key === PROVISIONAL_UNSORTED_KEY;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!reserved) {
      const problem = nameProblem(draft.name, inventories, inventory?.key ?? null);
      setNameError(problem);
      // Au téléphone, le champ peut être hors de vue quand on enregistre : on y revient.
      if (problem) {
        document.getElementById(nameId)?.focus();
        return;
      }
    }
    const notes = draft.notes.trim() === "" ? null : draft.notes.trim();
    const done = await action.run(async () => {
      if (!inventory) {
        await actions.createInventory({
          name: draft.name.trim(),
          kind: draft.kind,
          icon: draft.icon,
          color: draft.color,
          notes,
        });
        return;
      }
      const patch = patchOf(draft, inventory);
      if (Object.keys(patch).length > 0) await actions.updateInventory(inventory.key, patch);
    });
    if (done) onDone();
  };

  return (
    <form className="sheet-form" onSubmit={(event) => void submit(event)} noValidate data-testid="inventory-form">
      {reserved ? (
        <p className="hint" data-testid="inventory-reserved-hint">
          {t("stock.reservedHint", { name: UNSORTED_INVENTORY_LABEL })}
        </p>
      ) : (
        <ChoiceFields draft={draft} onChange={setDraft} nameId={nameId} error={nameError} />
      )}
      <div className="field">
        <label htmlFor={notesId}>{t("stock.notes")}</label>
        <textarea
          id={notesId}
          className="underline-field"
          value={draft.notes}
          autoComplete="off"
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          data-testid="inventory-notes-input"
        />
      </div>
      {action.error && (
        <p className="error-text" role="alert" data-testid="inventory-form-error">
          {action.error}
        </p>
      )}
      <div className="sheet-form__footer inventory-form__footer">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={action.pending || provisional}
          title={provisional ? t("stock.storagesLoading") : undefined}
          data-testid="inventory-save"
        >
          {inventory ? t("stock.save") : t("stock.createStorage")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onDone} data-testid="inventory-cancel">
          {t("stock.cancel")}
        </button>
      </div>
    </form>
  );
}

/**
 * Suppression en deux temps (P6). Première étape : ce qui part dans « Non rangé » ;
 * seconde : le bouton nomme ce qu'on supprime. La suppression écrit une seule
 * opération `inventory.delete`, qui verse le contenu dans « Non rangé » comme le serveur.
 */
function DeleteSteps({
  inventory,
  step,
  onNext,
  onCancel,
  onDone,
}: {
  inventory: LocalInventory;
  step: "warning" | "confirm";
  onNext: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  if (step === "warning") {
    return (
      <div data-testid="inventory-delete-warning">
        <p className="inventory-delete__text">{deleteWarning(inventory)}</p>
        <div className="confirm-row" role="group" aria-label={t("stock.firstConfirmation")}>
          <button type="button" className="chip-action chip-action--accent" onClick={onNext} data-testid="inventory-delete-continue">
            {t("stock.continue")}
          </button>
          <button type="button" className="chip-action chip-action--neutral" onClick={onCancel} data-testid="inventory-delete-keep">
            {t("stock.keep")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div data-testid="inventory-delete-confirmation">
      <p className="error-text" role="alert">
        {t("stock.deleteFinal", { name: UNSORTED_INVENTORY_LABEL })}
      </p>
      <div className="confirm-row" role="group" aria-label={t("stock.secondConfirmation")}>
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="inventory-delete-confirm"
          onClick={() =>
            void action.run(() => actions.deleteInventory(inventory.key)).then((done) => {
              if (done) onDone();
            })
          }
        >
          {deleteConfirmLabel(inventory)}
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          disabled={action.pending}
          onClick={onCancel}
          data-testid="inventory-delete-cancel"
        >
          {t("stock.cancel")}
        </button>
      </div>
      {action.error && (
        <p className="error-text" role="alert" data-testid="inventory-delete-error">
          {action.error}
        </p>
      )}
    </div>
  );
}

function viewTitle(view: View, current: LocalInventory | undefined): string {
  switch (view.name) {
    case "list":
      return t("stock.storages");
    case "edit":
      if (!current) return t("stock.newStorage");
      return current.kind === "unsorted" ? t("stock.unsortedNotesTitle", { name: UNSORTED_INVENTORY_LABEL }) : t("stock.editStorage");
    default:
      return current ? t("stock.deleteQuoted", { name: current.name }) : t("stock.deleteStorage");
  }
}

/**
 * Feuille « Rangements » (Lot 14, D1, P7) : « Non rangé » en tête (sans action,
 * notes seulement), puis les rangements avec leurs symboles et compteurs ;
 * création, renommage, genre, pictogramme, couleur, notes, suppression en deux
 * confirmations. Feuille au téléphone, panneau au bureau (`Sheet`), sur le patron
 * du Carnet du Lot 7. Tout passe par la file, sans appel réseau.
 */
export function InventoriesSheet({
  onClose,
  onShow,
  onShowLoans,
  onShowScans,
}: {
  onClose: () => void;
  /** Filtre la Collection sur ce rangement (et referme la feuille). */
  onShow: (key: InventoryKey) => void;
  /** Ouvre « Mes prêts », le rangement fictif des prêts (Lot 14b, D8). */
  onShowLoans?: () => void;
  /** Opens “Scans to review”, the scanned cards waiting for an answer (Lot 22). */
  onShowScans?: () => void;
}) {
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inventories = useLocalInventories();
  const [view, setView] = useState<View>({ name: "list" });
  const toList = () => setView({ name: "list" });
  const current =
    view.name === "list" ? undefined : inventories?.find((inventory) => inventory.key === view.key);
  // Un rangement supprimé ailleurs pendant qu'on le modifie : retour à la liste.
  const gone = view.name !== "list" && view.key !== null && inventories !== undefined && current === undefined;
  const effective: View = gone ? { name: "list" } : view;

  return (
    <Sheet titleId={`${id}-title`} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="inventories-sheet">
      {effective.name === "list" ? (
        <BackRow label={t("stock.collection")} onClick={onClose} />
      ) : (
        <BackRow label={t("stock.storages")} onClick={toList} data-testid="inventories-back" />
      )}
      <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1} className="sheet__title">
        {viewTitle(effective, current)}
      </h2>
      {inventories === undefined ? (
        <LoadingState caption={t("stock.storagesReading")} />
      ) : (
        <InventoriesBody
          view={effective}
          inventories={inventories}
          current={current}
          onView={setView}
          onShow={onShow}
          onShowLoans={onShowLoans}
          onShowScans={onShowScans}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

/**
 * « Mes prêts » (Lot 14b, D8) en fin de liste : un rangement fictif, sans `inventory_id`,
 * ni notes ni suppression. Il ouvre la vue des prêts de la Collection.
 */
function LoansRow({ onShow }: { onShow: () => void }) {
  const loans = useLocalLoans();
  const totals = loans ? loanTotals(loans, todayLocal()) : null;
  return (
    <li className="inventory-row" data-testid="inventory-loans-row" data-kind="loans">
      <LoansSymbol size={22} />
      <div className="inventory-row__main">
        <button type="button" className="inventory-row__name" onClick={onShow} data-testid="inventory-loans-name">
          {t("stock.myLoans")}
        </button>
        <span className="inventory-row__sub" data-testid="inventory-loans-counts">
          {t("stock.virtualStorage")}{totals !== null && ` · ${totalsLabel(totals)}`}
        </span>
      </div>
    </li>
  );
}

/** “Scans to review” (Lot 22): the other virtual storage, that of the scanned cards. */
function ScansRow({ onShow }: { onShow: () => void }) {
  const scans = useScans();
  return (
    <li className="inventory-row" data-testid="inventory-scans-row" data-kind="scans">
      <ScansSymbol size={22} />
      <div className="inventory-row__main">
        <button type="button" className="inventory-row__name" onClick={onShow} data-testid="inventory-scans-name">
          {t("scan.title")}
        </button>
        <span className="inventory-row__sub">
          {t("stock.virtualStorage")}
          {scans !== undefined && ` · ${t("scan.scannedCards", { count: scans.length })}`}
        </span>
      </div>
    </li>
  );
}

function InventoriesBody({
  view,
  inventories,
  current,
  onView,
  onShow,
  onShowLoans,
  onShowScans,
  onClose,
}: {
  view: View;
  inventories: LocalInventory[];
  current: LocalInventory | undefined;
  onView: (view: View) => void;
  onShow: (key: InventoryKey) => void;
  onShowLoans?: () => void;
  onShowScans?: () => void;
  onClose: () => void;
}) {
  const toList = () => onView({ name: "list" });
  if (view.name === "edit") {
    return <InventoryEditor key={view.key ?? "new"} inventory={current ?? null} inventories={inventories} onDone={toList} />;
  }
  if ((view.name === "delete-warning" || view.name === "delete-confirm") && current) {
    return (
      <DeleteSteps
        inventory={current}
        step={view.name === "delete-warning" ? "warning" : "confirm"}
        onNext={() => onView({ name: "delete-confirm", key: view.key })}
        onCancel={toList}
        onDone={toList}
      />
    );
  }
  const virtualRows = (
    <>
      {onShowLoans && (
        <LoansRow
          onShow={() => {
            onShowLoans();
            onClose();
          }}
        />
      )}
      {onShowScans && (
        <ScansRow
          onShow={() => {
            onShowScans();
            onClose();
          }}
        />
      )}
    </>
  );
  return (
    <>
      <ul className="inventory-list" data-testid="inventory-list">
        {inventories.map((inventory) => (
          <Fragment key={inventory.key}>
            <InventoryRow
              inventory={inventory}
              onEdit={() => onView({ name: "edit", key: inventory.key })}
              onDelete={() => onView({ name: "delete-warning", key: inventory.key })}
              onShow={() => {
                onShow(inventory.key);
                onClose();
              }}
            />
            {/* “My loans” comes right under “Unsorted” (user's decision of 2026-12-23), then the scans. */}
            {inventory.kind === "unsorted" && virtualRows}
          </Fragment>
        ))}
        {!inventories.some((inventory) => inventory.kind === "unsorted") && virtualRows}
      </ul>
      <div className="sheet-form__footer">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onView({ name: "edit", key: null })}
          data-testid="inventory-new"
        >
          <PlusIcon size={18} />
          {t("stock.newStorage")}
        </button>
      </div>
    </>
  );
}
