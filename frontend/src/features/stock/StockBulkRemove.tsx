import { TrashIcon } from "@phosphor-icons/react";
import { useId, useMemo, useRef, useState } from "react";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { cardSetLabelById, stockEntryLabel } from "../../labels";
import { useVtesOffline, type LocalInventory, type LocalStockLine } from "../../offline/vtes";
import {
  copiesToRemove,
  isRemovable,
  keptHint,
  removedLabel,
  planBulkRemoval,
  removalWrites,
  removedCopies,
  selectionTotals,
  type BulkLine,
  type DeckNames,
} from "./bulkRemoveModel";
import { useCardSetOptions } from "./useCardSetOptions";
import { t } from "../../i18n";

const NO_COUNTS: ReadonlyMap<string, number> = new Map();
const NO_DECK_NAMES: ReadonlyMap<string, string> = new Map();

const STEPS = [t("stock.stepChoose"), t("stock.stepCheck"), t("stock.stepConfirm")] as const;

/**
 * Les trois temps de la suppression groupée : choisir les lignes (la liste, ou les
 * filtres), vérifier ce qui part (cette feuille), confirmer. Repère seul : aucun
 * clic, l'étape courante porte `aria-current="step"`.
 */
function BulkSteps({ current }: { current: 1 | 2 }) {
  return (
    <ol className="bulk-steps" aria-label={t("stock.removalSteps")} data-testid="stock-bulk-steps">
      {STEPS.map((label, index) => {
        const state = index < current ? "done" : index === current ? "current" : "todo";
        return (
          <li key={label} className="bulk-steps__step" data-state={state} aria-current={state === "current" ? "step" : undefined}>
            <span className="bulk-steps__number" aria-hidden="true">
              {index + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** « 3 lignes (12 exemplaires) ». */
const totalsLabel = (lines: number, copies: number) =>
  t("stock.linesWithCopies", { lines: t("stock.lines", { count: lines }), copies: t("stock.copies", { count: copies }) });

function BulkRow({
  plan,
  checked,
  onToggle,
  count,
  deckNames,
}: {
  plan: BulkLine;
  checked: boolean;
  onToggle: () => void;
  /** Exemplaires à retirer de la ligne. */
  count: number;
  deckNames: DeckNames;
}) {
  const cardSets = useCardSetOptions();
  const { line } = plan;
  const name = stockEntryLabel(line);
  const removable = isRemovable(plan);
  const hint = keptHint(plan, deckNames);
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
          aria-label={t("stock.selectNamed", { name: `${name} (${line.languageCode})` })}
          data-testid="stock-bulk-check"
        />
      </label>
      <span className="share-row__text">
        <span className="row__name">{name}</span>
        <span className="row__meta">
          {line.languageCode} · {cardSetLabelById(line.cardSetId, cardSets.byId)}
          {removable && max > 0 && ` · ${removedLabel(count, max)}`}
        </span>
        {hint && (
          <span className="row__meta" data-testid="stock-bulk-kept">
            {hint}
          </span>
        )}
      </span>
    </li>
  );
}

/**
 * Suppression groupée de la Collection : les lignes affichées (filtres et
 * recherche appliqués) ou celles sélectionnées dans la liste arrivent toutes
 * cochées ; on décoche ce qu'on garde, puis on confirme. Combien d'exemplaires
 * retirer d'une ligne qui en a plusieurs se choisit dans la liste, au pas de la
 * ligne sélectionnée (tous par défaut, et toujours tous depuis les lignes
 * affichées). Les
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
  counts = NO_COUNTS,
  focus,
  inventories,
  deckNames = NO_DECK_NAMES,
  onClose,
  onRemoved,
}: {
  lines: readonly LocalStockLine[];
  /** D'où viennent les lignes : celles qu'affichent les filtres, ou la sélection de la liste. */
  origin: "displayed" | "selected";
  /** Exemplaires à retirer par ligne (clé de ligne) ; une ligne absente : tous. */
  counts?: ReadonlyMap<string, number>;
  /** Rangement filtré : seule son entrée est retirée de chaque ligne. */
  focus: LocalInventory | undefined;
  inventories: readonly LocalInventory[];
  /** Noms des decks, pour dire lesquels jouent les exemplaires qui restent. */
  deckNames?: DeckNames;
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

  const title = t("stock.removeTitle");
  const intro = focus
    ? t("stock.removeIntroStorage", { name: focus.name })
    : t("stock.removeIntroAll");

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="stock-bulk-remove">
      {isDesktop ? (
        <SheetHeader title={title} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      ) : (
        <>
          <BackRow label={t("stock.collection")} onClick={onClose} />
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sheet__title sheet__title--large">
            {title}
          </h2>
        </>
      )}
      <BulkSteps current={confirming ? 2 : 1} />
      <p className="page-meta">{intro}</p>

      <div className="share-section">
        <div className="stock-bulk__tools">
          <span className="hint" data-testid="stock-bulk-summary">
            {totals.lines === 0
              ? t("stock.noLineChecked")
              : t(origin === "displayed" ? "stock.ofDisplayed" : "stock.ofSelected", {
                  selection: totalsLabel(totals.lines, totals.copies),
                  count: plans.length,
                })}
          </span>
          <button
            type="button"
            className="btn-text"
            data-testid="stock-bulk-select-all"
            disabled={action.pending || totals.lines === removableKeys.length}
            onClick={() => selectAll(true)}
          >
            {t("stock.checkAll")}
          </button>
          <button
            type="button"
            className="btn-text"
            data-testid="stock-bulk-select-none"
            disabled={action.pending || totals.lines === 0}
            onClick={() => selectAll(false)}
          >
            {t("stock.uncheckAll")}
          </button>
        </div>
        {keptCount > 0 && (
          <p className="hint" data-testid="stock-bulk-kept-count">
            {t("stock.keptLines", { count: keptCount })}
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
              deckNames={deckNames}
            />
          ))}
        </ul>
      </div>

      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}

      <div className="stock-bulk__footer">
        {confirming ? (
          <div className="stock-bulk__confirm" role="group" aria-label={t("stock.confirmRemoval")}>
            <p className="stock-bulk__warning" data-testid="stock-bulk-warning">
              {t("stock.removeWarning", { selection: totalsLabel(totals.lines, totals.copies) })}
            </p>
            <div className="stock-bulk__buttons">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={action.pending}
                data-testid="stock-bulk-cancel"
                onClick={() => setConfirming(false)}
              >
                {t("stock.keep")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.pending}
                data-testid="stock-bulk-confirm"
                onClick={() => void remove()}
              >
                <TrashIcon size={16} aria-hidden="true" />
                {t("stock.remove")}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary stock-bulk__submit"
            disabled={totals.lines === 0 || action.pending}
            data-testid="stock-bulk-submit"
            onClick={() => setConfirming(true)}
          >
            <TrashIcon size={16} aria-hidden="true" />
            {totals.lines === 0
              ? t("stock.removeSelectionIdle")
              : t("stock.removeSelectionCount", { selection: totalsLabel(totals.lines, totals.copies) })}
          </button>
        )}
      </div>
    </Sheet>
  );
}
