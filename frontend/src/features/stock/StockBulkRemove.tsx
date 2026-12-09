import { TrashIcon } from "@phosphor-icons/react";
import { useId, useMemo, useRef, useState } from "react";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { cardSetLabelById, plural, stockEntryLabel } from "../../labels";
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

const NO_COUNTS: ReadonlyMap<string, number> = new Map();
const NO_DECK_NAMES: ReadonlyMap<string, string> = new Map();

const STEPS = ["Choisir", "Vérifier", "Confirmer"] as const;

/**
 * Les trois temps de la suppression groupée : choisir les lignes (la liste, ou les
 * filtres), vérifier ce qui part (cette feuille), confirmer. Repère seul : aucun
 * clic, l'étape courante porte `aria-current="step"`.
 */
function BulkSteps({ current }: { current: 1 | 2 }) {
  return (
    <ol className="bulk-steps" aria-label="Étapes de la suppression" data-testid="stock-bulk-steps">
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
  `${plural(lines, "ligne")} (${plural(copies, "exemplaire")})`;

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
          aria-label={`Sélectionner ${name} (${line.languageCode})`}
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
      <BulkSteps current={confirming ? 2 : 1} />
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
              ? "1 ligne ne peut pas partir : tous ses exemplaires sont joués dans un deck. Retirez-les du deck d'abord."
              : `${keptCount} lignes ne peuvent pas partir : tous leurs exemplaires sont joués dans des decks. Retirez-les des decks d'abord.`}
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
          <div className="stock-bulk__confirm" role="group" aria-label="Confirmer la suppression">
            <p className="stock-bulk__warning" data-testid="stock-bulk-warning">
              Retirer {totalsLabel(totals.lines, totals.copies)} de la collection ? Ce ne sera pas rétabli.
            </p>
            <div className="stock-bulk__buttons">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={action.pending}
                data-testid="stock-bulk-cancel"
                onClick={() => setConfirming(false)}
              >
                Garder
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.pending}
                data-testid="stock-bulk-confirm"
                onClick={() => void remove()}
              >
                <TrashIcon size={16} aria-hidden="true" />
                Retirer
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
            {totals.lines === 0 ? "Retirer la sélection" : `Retirer ${totalsLabel(totals.lines, totals.copies)}…`}
          </button>
        )}
      </div>
    </Sheet>
  );
}
