import { useId, useMemo, useRef, useState } from "react";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { cardSetLabelById, plural, stockEntryLabel } from "../../labels";
import { useVtesOffline, type LocalInventory, type LocalStockLine } from "../../offline/vtes";
import {
  copiesToRemove,
  isRemovable,
  planBulkRemoval,
  removalWrites,
  removedCopies,
  selectionTotals,
  type BulkLine,
} from "./bulkRemoveModel";
import { findInventory } from "./stockLinesModel";
import { useCardSetOptions } from "./useCardSetOptions";

/** « 3 lignes (12 exemplaires) ». */
const totalsLabel = (lines: number, copies: number) =>
  `${plural(lines, "ligne")} (${plural(copies, "exemplaire")})`;

/** Pourquoi une entrée reste : un deck y puise. */
function keptHint(plan: BulkLine, inventories: readonly LocalInventory[]): string | null {
  if (plan.kept.length === 0) return null;
  if (plan.removed.length === 0) return "Gardée : un deck en joue des exemplaires.";
  const names = plan.kept.map((entry) => findInventory(inventories, entry.inventoryKey)?.name ?? "un rangement");
  return `Reste dans ${names.join(", ")} : un deck y puise.`;
}

function BulkRow({
  plan,
  checked,
  onToggle,
  count,
  onCount,
  inventories,
}: {
  plan: BulkLine;
  checked: boolean;
  onToggle: () => void;
  /** Exemplaires à retirer de la ligne. */
  count: number;
  onCount: (next: number) => void;
  inventories: readonly LocalInventory[];
}) {
  const cardSets = useCardSetOptions();
  const { line } = plan;
  const name = stockEntryLabel(line);
  const removable = isRemovable(plan);
  const hint = keptHint(plan, inventories);
  const max = removedCopies(plan);
  return (
    <li className="share-row" data-testid="stock-bulk-row" data-line-key={line.key}>
      <label className="share-row__pick">
        <input
          type="checkbox"
          className="share-row__check"
          checked={removable && checked}
          disabled={!removable}
          onChange={onToggle}
          aria-label={`Sélectionner ${name} (${line.languageCode})`}
          data-testid="stock-bulk-check"
        />
      </label>
      <span className="share-row__text">
        <span className="row__name">{name}</span>
        <span className="row__meta">
          {line.languageCode} · {cardSetLabelById(line.cardSetId, cardSets.byId)}
          {removable && ` · ${plural(max, "exemplaire")}`}
        </span>
        {hint && (
          <span className="row__meta" data-testid="stock-bulk-kept">
            {hint}
          </span>
        )}
        {removable && checked && max > 1 && (
          <span className="stock-bulk__count" data-testid="stock-bulk-count">
            <Stepper
              label="Exemplaires à retirer"
              decrementLabel={`Retirer un exemplaire de moins de ${name} (${line.languageCode})`}
              incrementLabel={`Retirer un exemplaire de plus de ${name} (${line.languageCode})`}
              value={count}
              onChange={onCount}
              min={1}
              max={max}
              variant="row"
            />
          </span>
        )}
      </span>
    </li>
  );
}

/**
 * Suppression groupée de la Collection : les lignes affichées (filtres et
 * recherche appliqués) ou celles sélectionnées dans la liste arrivent toutes
 * cochées ; on décoche ce qu'on garde, on choisit combien d'exemplaires retirer
 * d'une ligne qui en a plusieurs (tous par défaut), puis on confirme. Les
 * écritures partent en file en une seule transaction : la suppression marche
 * hors ligne, comme la corbeille d'une ligne. Sous un rangement filtré, seule
 * l'entrée de ce rangement est touchée.
 *
 * Les lignes sont figées à l'ouverture : la liste ne bouge pas sous le doigt
 * pendant qu'on coche, même si la collection change à côté.
 */
export function StockBulkRemove({
  lines,
  origin,
  focus,
  inventories,
  onClose,
  onRemoved,
}: {
  lines: readonly LocalStockLine[];
  /** D'où viennent les lignes : celles qu'affichent les filtres, ou la sélection de la liste. */
  origin: "displayed" | "selected";
  /** Rangement filtré : seule son entrée est retirée de chaque ligne. */
  focus: LocalInventory | undefined;
  inventories: readonly LocalInventory[];
  onClose: () => void;
  /** Après une suppression mise en file (la feuille se referme ensuite). */
  onRemoved?: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const titleId = `${useId()}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [plans] = useState(() => planBulkRemoval(lines, focus?.key));
  const removableKeys = useMemo(
    () => plans.filter(isRemovable).map((plan) => plan.line.key),
    [plans],
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(removableKeys));
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [confirming, setConfirming] = useState(false);
  const totals = selectionTotals(plans, selected, counts);
  const keptCount = plans.length - removableKeys.length;

  const toggle = (key: string) => {
    setConfirming(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const changeCount = (key: string, next: number) => {
    setConfirming(false);
    setCounts((current) => new Map(current).set(key, next));
  };
  const selectAll = (all: boolean) => {
    setConfirming(false);
    setSelected(new Set(all ? removableKeys : []));
  };

  const remove = async () => {
    const writes = removalWrites(plans, selected, inventories, counts);
    const done = await action.run(() => actions.writeStockEntries(writes));
    if (!done) return;
    onRemoved?.();
    onClose();
  };

  const title = "Supprimer de la collection";
  const intro = focus
    ? `Les lignes cochées sont retirées de « ${focus.name} ». Leurs exemplaires rangés ailleurs restent.`
    : "Les lignes cochées sont retirées de la collection, tous rangements confondus.";

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="stock-bulk-remove">
      {isDesktop ? (
        <SheetHeader title={title} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      ) : (
        <>
          <BackRow label="Collection" onClick={onClose} />
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sheet__title sheet__title--large">
            {title}
          </h2>
        </>
      )}
      <p className="page-meta">{intro}</p>

      <div className="share-section">
        <div className="stock-bulk__tools">
          <span className="hint" data-testid="stock-bulk-summary">
            {totals.lines === 0
              ? "Aucune ligne cochée"
              : `${totalsLabel(totals.lines, totals.copies)} sur ${plural(plans.length, "ligne")} ${
                  origin === "displayed" ? "affichée" : "sélectionnée"
                }${plans.length > 1 ? "s" : ""}`}
          </span>
          <button
            type="button"
            className="btn-text"
            data-testid="stock-bulk-select-all"
            disabled={action.pending || totals.lines === removableKeys.length}
            onClick={() => selectAll(true)}
          >
            Tout cocher
          </button>
          <button
            type="button"
            className="btn-text"
            data-testid="stock-bulk-select-none"
            disabled={action.pending || totals.lines === 0}
            onClick={() => selectAll(false)}
          >
            Tout décocher
          </button>
        </div>
        {keptCount > 0 && (
          <p className="hint" data-testid="stock-bulk-kept-count">
            {keptCount === 1
              ? "1 ligne ne peut pas partir : un deck en joue des exemplaires. Retirez-la du deck d'abord."
              : `${keptCount} lignes ne peuvent pas partir : un deck en joue des exemplaires. Retirez-les du deck d'abord.`}
          </p>
        )}
        <ul className="share-list" data-testid="stock-bulk-list">
          {plans.map((plan) => (
            <BulkRow
              key={plan.line.key}
              plan={plan}
              checked={selected.has(plan.line.key)}
              onToggle={() => toggle(plan.line.key)}
              count={copiesToRemove(plan, counts)}
              onCount={(next) => changeCount(plan.line.key, next)}
              inventories={inventories}
            />
          ))}
        </ul>
      </div>

      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}

      <div className="share-purge stock-bulk__footer">
        {confirming ? (
          <div className="confirm-row" role="group" aria-label="Confirmer la suppression">
            <span className="hint" data-testid="stock-bulk-warning">
              Retirer {totalsLabel(totals.lines, totals.copies)} de la collection ? Ce ne sera pas rétabli.
            </span>
            <button
              type="button"
              className="chip-action chip-action--accent"
              disabled={action.pending}
              data-testid="stock-bulk-confirm"
              onClick={() => void remove()}
            >
              Retirer
            </button>
            <button
              type="button"
              className="chip-action chip-action--neutral"
              disabled={action.pending}
              data-testid="stock-bulk-cancel"
              onClick={() => setConfirming(false)}
            >
              Garder
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn-danger-text"
            disabled={totals.lines === 0 || action.pending}
            data-testid="stock-bulk-submit"
            onClick={() => setConfirming(true)}
          >
            {totals.lines === 0 ? "Retirer la sélection" : `Retirer ${totalsLabel(totals.lines, totals.copies)}`}
          </button>
        )}
      </div>
    </Sheet>
  );
}
