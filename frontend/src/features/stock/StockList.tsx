import { useEffect, useMemo, useRef, useState } from "react";
import { CaretDownIcon, CaretUpIcon, ClockCountdownIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { LoadingState } from "../../components/Loading";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { CATEGORY_LABELS, cardSetLabelById, stockEntryLabel } from "../../labels";
import {
  useDeckCountByCardId,
  useVtesOffline,
  type CardRow,
  type InventoryKey,
  type LocalInventory,
  type LocalStockLine,
} from "../../offline/vtes";
import {
  STOCK_SORT_COLUMNS,
  sortStockEntries,
  type StockSortColumn,
  type StockSortDir,
} from "./stockSort";
import { PrintingImage } from "../catalog/PrintingImage";
import {
  describeZones,
  inventoryArg,
  focusFreeLabel,
  focusLabel,
  isLineRemovable,
  targetFor,
  type LineTarget,
  type StockLineRow,
  type WriteScope,
  type ZoneContext,
} from "./stockLinesModel";
import { isProvisionalUnsorted } from "./stockLineSheetModel";
import { planLine, removedCopies } from "./bulkRemoveModel";
import { useCardSetOptions } from "./useCardSetOptions";
import { useCardsById } from "./useCardsById";
import { ZoneSymbols } from "./ZoneSymbols";
import { t } from "../../i18n";

/** Sélection de lignes pour une suppression groupée ; absente hors du mode « Sélectionner ». */
export interface StockSelection {
  has: (key: string) => boolean;
  toggle: (line: LocalStockLine) => void;
  /** Exemplaires à retirer d'une ligne choisie ; `undefined` : tous. */
  count: (key: string) => number | undefined;
  setCount: (line: LocalStockLine, count: number) => void;
}

/** Exemplaires qu'une suppression peut retirer de la ligne (le rangement filtré seul, sous un filtre). */
const removableMax = (line: LocalStockLine, scope: WriteScope): number =>
  removedCopies(planLine(line, scope.focused ? scope.inventory?.key : undefined));

/**
 * Pas « à retirer » d'une ligne cochée qui a au moins un exemplaire : de 1 à
 * tout ce que la suppression peut retirer, tous au départ : « − 1/3 + à supprimer ».
 * Au bureau, il tient dans la colonne « Ex. » (`compact`) ; au mobile, il prend
 * la place du pas des exemplaires.
 */
function RemoveStepper({
  line,
  who,
  scope,
  selection,
  compact = false,
}: {
  line: LocalStockLine;
  who: string;
  scope: WriteScope;
  selection: StockSelection;
  compact?: boolean;
}) {
  const max = removableMax(line, scope);
  if (!selection.has(line.key) || max < 1) return null;
  const value = Math.min(max, Math.max(1, selection.count(line.key) ?? max));
  return (
    <div
      className={`stepper stepper--row stock-remove-count${compact ? " stock-remove-count--compact" : ""}`}
      role="group"
      title={t("stock.removeCountOf", { max })}
      aria-label={t("stock.removeCountFrom", { who })}
      data-testid="stock-entry-remove-count"
    >
      <button
        type="button"
        className="stepper__btn"
        aria-label={t("stock.removeOneLess", { who })}
        disabled={value <= 1}
        onClick={() => selection.setCount(line, value - 1)}
      >
        −
      </button>
      <span className="stock-remove-count__fraction">
        <span className="stepper__value" data-testid="stock-entry-remove-value">
          {value}
        </span>
        <span className="stock-remove-count__max">/{max}</span>
      </span>
      <button
        type="button"
        className="stepper__btn stepper__btn--accent"
        aria-label={t("stock.removeOneMore", { who })}
        disabled={value >= max}
        onClick={() => selection.setCount(line, value + 1)}
      >
        +
      </button>
      <span className="hint stock-remove-count__label">{t("stock.toDelete")}</span>
    </div>
  );
}

/** Case d'une ligne en mode « Sélectionner ». */
function SelectBox({ line, who, selection }: { line: LocalStockLine; who: string; selection: StockSelection }) {
  return (
    <label className="share-row__pick stock-select">
      <input
        type="checkbox"
        className="share-row__check"
        checked={selection.has(line.key)}
        onChange={() => selection.toggle(line)}
        aria-label={t("stock.selectNamed", { name: who })}
        data-testid="stock-entry-select"
      />
    </label>
  );
}

/** Corbeille d'une ligne vide (`isLineRemovable`) : écrit `stock.delete` dans la file. */
function QuickRemoveButton({
  line,
  scope,
  who,
  className,
}: {
  line: LocalStockLine;
  scope: WriteScope;
  who: string;
  className: string;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={t("stock.deleteFromCollection", { who })}
        title={t("stock.quickDeleteTitle")}
        data-testid="stock-entry-quick-delete"
        disabled={action.pending}
        onClick={() =>
          void action.run(() =>
            actions.removeStock(line.cardId, line.languageCode, line.cardSetId, inventoryArg(scope.inventory)),
          )
        }
      >
        <TrashIcon size={16} aria-hidden="true" />
      </button>
      {action.error && (
        <span className="error-text" role="alert">
          {action.error}
        </span>
      )}
    </>
  );
}

/** Écrit l'état complet de l'entrée visée par une ligne (quantité et notes partent ensemble). */
function useSaveQuantity(line: LocalStockLine, scope: WriteScope, target: LineTarget | undefined) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const save = (quantityOwned: number) =>
    action.run(() =>
      actions.saveStock({
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantityOwned,
        notes: target?.notes ?? null,
        inventory: inventoryArg(scope.inventory),
      }),
    );
  return { action, save };
}

const LOADING_TARGET_HINT = t("stock.storagesLoading");
const NO_COPY_HINT = t("stock.noCopyHere");

/** Sous le nombre d'un rangement filtré : ce qui reste libre quand des decks en jouent. */
function FocusFree({ line, inventory }: { line: LocalStockLine; inventory: LocalInventory }) {
  const free = focusFreeLabel(line, inventory);
  if (free === null) return null;
  return (
    <span className="hint stock-table__ext" title={focusLabel(line, inventory)} data-testid="stock-entry-focus">
      {free}
    </span>
  );
}

/** Corbeille d'une ligne vide, une fois les comptes de decks lus (jamais avant : on ne propose rien). */
const removableLine = (
  line: LocalStockLine,
  target: LineTarget | undefined,
  deckCount: number | undefined,
): boolean => target !== undefined && deckCount !== undefined && isLineRemovable(line, target, deckCount);

/**
 * Une ligne de la collection : toucher le titre ouvre la feuille de modification
 * (où vivent aussi la suppression et les notes), le pas − / + écrit tout de suite
 * dans la file, sans attendre le réseau.
 *
 * Depuis le Lot 14 (D1), la ligne réunit tous les rangements de la carte : le
 * nombre est son total possédé (ou celui du rangement filtré), suivi des symboles
 * de ses rangements et de ses decks (`ZoneSymbols`). Le pas écrit dans le
 * rangement visé (`WriteScope`).
 *
 * Rendu mobile (< 1024px) : la méta reprend, depuis le Lot 5c (étape 3), le
 * clan, la capacité et le nombre de decks que le tableau bureau montrait déjà
 * (mêmes lectures locales, `useCardsById` et `useDeckCountByCardId`, faites une
 * fois par `StockList`). La vue tableau bureau
 * (`StockTable`, ci-dessous) est un composant distinct plutôt qu'une simple
 * variante CSS, parce que l'interaction y change réellement (tri, édition en
 * place, aperçu au survol, sélection clavier) — même principe que le
 * Deckbuilder/panier du plan du Lot 5bis (`docs/lots/05bis-design-bureau/plan.md`,
 * § Risques : « seulement là où l'interaction change réellement »).
 */
function StockRow({
  row,
  card,
  deckCount,
  scope,
  zoneContext,
  onEdit,
  selection,
}: {
  row: StockLineRow;
  card: CardRow | undefined;
  /** Decks qui jouent la carte ; `undefined` tant que les comptes ne sont pas lus. */
  deckCount: number | undefined;
  scope: WriteScope;
  zoneContext: ZoneContext;
  onEdit: (line: LocalStockLine) => void;
  selection?: StockSelection;
}) {
  const cardSets = useCardSetOptions();
  const { line } = row;
  const target = targetFor(line, scope);
  const { action, save } = useSaveQuantity(line, scope, target);
  const name = stockEntryLabel(line);
  const who = `${name} (${line.languageCode})`;
  // Comme avant le lot, le « − » ne descend pas sous 0 ; sous ce que les decks retiennent, le serveur refuse.
  const noCopy = target !== undefined && target.owned <= 0;

  return (
    <li
      className="row row--interactive"
      data-testid="stock-entry"
      data-card-id={line.cardId}
      data-language={line.languageCode}
      data-quantity={row.quantityOwned}
      data-pending={line.pending}
      data-selected={selection?.has(line.key) ? "true" : undefined}
    >
      {selection && <SelectBox line={line} who={who} selection={selection} />}
      <button
        type="button"
        className="row__title-button"
        aria-label={selection ? t("stock.selectNamed", { name: who }) : t("stock.editEntry", { who })}
        aria-pressed={selection ? selection.has(line.key) : undefined}
        onClick={() => (selection ? selection.toggle(line) : onEdit(line))}
      >
        <span className="row__name" data-testid="stock-entry-name">
          {name}
        </span>
        <span className="row__meta">
          {line.category && `${CATEGORY_LABELS[line.category]} · `}
          {card?.clanName && (
            <>
              <span data-testid="stock-entry-clan">{card.clanName}</span>
              {" · "}
            </>
          )}
          {line.category === "crypt" && card?.capacity != null && (
            <>
              <span data-testid="stock-entry-capacity">{t("stock.capacityShort", { capacity: card.capacity })}</span>
              {" · "}
            </>
          )}
          {line.languageCode}
          {" · "}
          <span data-testid="stock-entry-card-set">
            {cardSetLabelById(line.cardSetId, cardSets.byId)}
          </span>
          {deckCount !== undefined && deckCount > 0 && (
            <>
              {" · "}
              <span data-testid="stock-entry-decks">{t("stock.inDecks", { count: deckCount })}</span>
            </>
          )}
        </span>
        {scope.focused && scope.inventory && (
          <span className="row__meta" data-testid="stock-entry-focus">
            {focusLabel(line, scope.inventory)}
          </span>
        )}
        {row.notes && <span className="row__meta">{row.notes}</span>}
        {line.pending && (
          <span className="row__pending" data-testid="pending-badge">
            <ClockCountdownIcon size={14} />
            {t("stock.pendingSync")}
          </span>
        )}
      </button>

      <ZoneSymbols details={describeZones(line, zoneContext)} who={who} onShowInventory={zoneContext.onShowInventory} onShowLoans={zoneContext.onShowLoans} />

      {selection ? (
        <RemoveStepper line={line} who={who} scope={scope} selection={selection} />
      ) : (
        <div className="stepper stepper--row" role="group" aria-label={t("stock.copiesOf", { who })}>
          {/* À 0 exemplaire et hors de tout deck, le « − » (inutile à 0) cède la place à la corbeille. */}
          {removableLine(line, target, deckCount) ? (
            <QuickRemoveButton line={line} scope={scope} who={who} className="stepper__btn stepper__btn--danger" />
          ) : (
            <button
              type="button"
              className="stepper__btn"
              aria-label={t("stock.removeCopyOf", { who })}
              title={target === undefined ? LOADING_TARGET_HINT : noCopy ? NO_COPY_HINT : undefined}
              disabled={action.pending || target === undefined || noCopy}
              onClick={() => target && void save(target.owned - 1)}
            >
              −
            </button>
          )}
          <span className="stepper__value" data-testid="stock-entry-quantity">
            {row.quantityOwned}
          </span>
          <button
            type="button"
            className="stepper__btn stepper__btn--accent"
            aria-label={t("stock.addCopyOf", { who })}
            title={target === undefined ? LOADING_TARGET_HINT : undefined}
            disabled={action.pending || target === undefined}
            onClick={() => target && void save(target.owned + 1)}
          >
            +
          </button>
        </div>
      )}
      {action.error && (
        <p className="error-text row__error" role="alert">
          {action.error}
        </p>
      )}
    </li>
  );
}

/**
 * Vue tableau bureau de la Collection (Lot 5bis, étape 8 ;
 * `docs/lots/05bis-design-bureau/handoff/DESKTOP.md` « d02 »).
 *
 * - **Tri** : colonne + direction tenues par `StockPage` (partagées avec la
 *   feuille de filtres mobile, Lot 5c étape 3), appliquées par `StockList` avec
 *   la fonction pure de `stockSort.ts` — ce composant reçoit les lignes déjà
 *   triées et ne fait que porter les en-têtes cliquables.
 * - **Rangements** (Lot 14, D1) : une colonne de symboles réunit les rangements
 *   et les decks de la ligne, détail au survol.
 * - **« Decks »** : nombre de decks utilisant la carte, lu sur la même
 *   projection locale que le reste de l'UI (`useDeckCountByCardId`, qui
 *   réutilise `readProjection`/`project` — pas une deuxième façon de lire
 *   `deck_card`).
 * - **Survol** : aperçu flottant (`CardImage`, variante `lg`) après 300ms de
 *   survol continu du nom, minuté par ligne (`hoverTimer`), annulé si la
 *   souris quitte la ligne avant l'échéance.
 * - **Édition en place** : double-clic sur « Ex. » ouvre un input contrôlé ;
 *   `↵` appelle `actions.saveStock` (même fonction que le stepper mobile et
 *   la feuille « Modifier une entrée », `docs/lots/05bis-design-bureau/plan.md` §8
 *   revue pwa-offline : aucun second chemin d'écriture) avec l'état complet
 *   de l'entrée visée (quantité modifiée, notes inchangées) ; `Échap` referme
 *   sans écrire. Une ligne qui a des exemplaires hors du rangement visé ne
 *   s'édite pas sur place (le nombre affiché est son total) : le double-clic
 *   ouvre la feuille. Géré par un `onKeyDown` local sur l'input plutôt que
 *   `useKeyboardShortcuts` : l'action a besoin de la ligne exacte en cours
 *   d'édition (fermeture sur `line`), ce qui serait plus lourd à faire
 *   transiter par un registre global de raccourcis pour un geste strictement
 *   scopé à une cellule.
 * - **Sélection clavier** : le nom de chaque ligne est un bouton focalisable
 *   (`Tab` classique) ; `↵` sur ce bouton ouvre directement la feuille
 *   « Modifier une entrée » (d03), via un `onKeyDown` local plutôt qu'un
 *   raccourci global — la « ligne sélectionnée » est donc le focus lui-même,
 *   sans état de sélection dupliqué (choix délibérément simple,
 *   `docs/lots/05bis-design-bureau/plan.md` § répartition, note pwa-offline de l'étape :
 *   « sinon reste simple »).
 */
function StockTable({
  rows,
  cardsById,
  deckCounts,
  scope,
  zoneContext,
  sortColumn,
  sortDir,
  onToggleSort,
  onEdit,
  selection,
}: {
  rows: StockLineRow[];
  cardsById: Map<number, CardRow> | undefined;
  deckCounts: Map<number, number> | undefined;
  scope: WriteScope;
  zoneContext: ZoneContext;
  sortColumn: StockSortColumn;
  sortDir: StockSortDir;
  onToggleSort: (column: StockSortColumn) => void;
  onEdit: (line: LocalStockLine) => void;
  selection?: StockSelection;
}) {
  const { actions } = useVtesOffline();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();

  const [editing, setEditing] = useState<{ key: string; value: string } | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  // Clé de la ligne dont la cellule « Ex. » doit reprendre le focus une fois l'édition
  // refermée : l'`<input>` disparaît au rendu, le focus retomberait sinon sur `<body>`.
  const refocusKey = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (editing !== null || refocusKey.current === null) return;
    const key = refocusKey.current;
    refocusKey.current = null;
    tableRef.current
      ?.querySelectorAll<HTMLElement>("[data-qty-cell]")
      .forEach((cell) => cell.dataset.qtyCell === key && cell.focus());
  }, [editing]);

  const scheduleHover = (key: string) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setPreviewKey(key), 300);
  };
  const cancelHover = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    setPreviewKey(null);
  };

  const editsInPlace = (row: StockLineRow) => {
    const target = targetFor(row.line, scope);
    return target !== undefined && (scope.focused || target.owned === row.line.owned);
  };

  const startEdit = (row: StockLineRow) => {
    // En mode « Sélectionner », la colonne « Ex. » porte le pas « à retirer » : pas d'édition en place.
    if (selection) return;
    if (!editsInPlace(row)) return onEdit(row.line);
    setEditing({ key: row.line.key, value: String(row.quantityOwned) });
  };

  const stopEdit = (key: string) => {
    refocusKey.current = key;
    setEditing(null);
  };

  const commitEdit = async (row: StockLineRow) => {
    if (!editing) return;
    const { line } = row;
    const parsed = Number(editing.value);
    const quantity = Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
    const done = await action.run(() =>
      actions.saveStock({
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantityOwned: quantity,
        notes: targetFor(line, scope)?.notes ?? null,
        inventory: inventoryArg(scope.inventory),
      }),
    );
    if (done) stopEdit(line.key);
  };

  return (
    <div
      className={selection ? "stock-table stock-table--selecting" : "stock-table"}
      role="table"
      aria-label={t("stock.collection")}
      data-testid="stock-table"
      ref={tableRef}
    >
      <div role="rowgroup">
        <div className="stock-table__row stock-table__row--head" role="row">
          {STOCK_SORT_COLUMNS.map((column) => {
            const active = sortColumn === column.key;
            return (
              <div key={column.key} className="stock-table__cell stock-table__cell--head" role="columnheader">
                <button
                  type="button"
                  className="stock-table__sort"
                  data-testid={`stock-table-sort-${column.key}`}
                  aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                  onClick={() => onToggleSort(column.key)}
                >
                  {column.label}
                  {active &&
                    (sortDir === "asc" ? (
                      <CaretUpIcon size={11} weight="bold" aria-hidden="true" />
                    ) : (
                      <CaretDownIcon size={11} weight="bold" aria-hidden="true" />
                    ))}
                </button>
              </div>
            );
          })}
          <div className="stock-table__cell stock-table__cell--head" role="columnheader">
            <span className="sr-only">{t("stock.actions")}</span>
          </div>
        </div>
      </div>
      <div role="rowgroup">
        {rows.map((row) => {
          const { line } = row;
          const rowKey = line.key;
          const card = cardsById?.get(line.cardId);
          const name = stockEntryLabel(line);
          const who = `${name} (${line.languageCode})`;
          const isEditing = editing?.key === rowKey;
          const target = targetFor(line, scope);

          return (
            <div
              key={rowKey}
              className="stock-table__row"
              role="row"
              data-testid="stock-entry"
              data-card-id={line.cardId}
              data-language={line.languageCode}
              data-quantity={row.quantityOwned}
              data-pending={line.pending}
              data-selected={selection?.has(rowKey) ? "true" : undefined}
            >
              <div
                className="stock-table__cell stock-table__cell--name"
                role="cell"
                onMouseEnter={() => scheduleHover(rowKey)}
                onMouseLeave={cancelHover}
                // Au clavier aussi (Lot 5c, étape 7) : l'aperçu apparaît dès que le nom
                // prend le focus, sans délai (il n'y a pas de survol à confirmer), et part
                // au blur. `onFocus`/`onBlur` de React remontent, comme `focusin`/`focusout`.
                onFocus={() => setPreviewKey(rowKey)}
                onBlur={cancelHover}
              >
                {selection && <SelectBox line={line} who={who} selection={selection} />}
                <button
                  type="button"
                  className="stock-table__name-btn"
                  aria-label={selection ? t("stock.selectNamed", { name: who }) : t("stock.editEntry", { who })}
                  aria-pressed={selection ? selection.has(rowKey) : undefined}
                  onClick={() => (selection ? selection.toggle(line) : onEdit(line))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (selection) selection.toggle(line);
                      else onEdit(line);
                    }
                  }}
                >
                  <span data-testid="stock-entry-name">{name}</span>
                </button>
                {line.pending && (
                  <span className="row__pending" data-testid="pending-badge">
                    <ClockCountdownIcon size={14} />
                    {t("stock.pendingSync")}
                  </span>
                )}
                {previewKey === rowKey && (
                  <div className="stock-table__preview" data-testid="stock-table-preview">
                    <PrintingImage cardId={line.cardId} cardSetId={line.cardSetId} fallbackSrc={card?.imageUrl} alt={name} size="lg" />
                  </div>
                )}
              </div>
              <div className="stock-table__cell" role="cell">
                {line.category ? CATEGORY_LABELS[line.category] : "—"}
              </div>
              <div className="stock-table__cell" role="cell">
                {card?.clanName ?? "—"}
              </div>
              <div className="stock-table__cell" role="cell">
                {line.category === "crypt" ? (card?.capacity ?? "—") : "—"}
              </div>
              <div className="stock-table__cell" role="cell">
                {line.languageCode}
                <span className="hint stock-table__ext" data-testid="stock-entry-card-set">
                  {cardSets.byId.get(line.cardSetId)?.abbrev ?? line.cardSetId}
                </span>
              </div>
              <div
                className="stock-table__cell stock-table__cell--qty"
                role="cell"
                data-testid="stock-entry-quantity-cell"
                data-qty-cell={rowKey}
                // Atteignable au clavier (Lot 5c, étape 7) : `Tab` focalise la cellule,
                // `↵` ouvre le même champ que le double-clic, `Échap` l'annule (géré par
                // l'`<input>` ci-dessous, qui rend ensuite le focus à la cellule). Seul
                // l'événement de la cellule elle-même compte : les frappes de l'`<input>`
                // remontent jusqu'ici et ne doivent pas rouvrir l'édition.
                tabIndex={0}
                aria-keyshortcuts="Enter"
                onDoubleClick={() => startEdit(row)}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && event.key === "Enter" && !isEditing) {
                    event.preventDefault();
                    startEdit(row);
                  }
                }}
              >
                {selection && selection.has(rowKey) && removableMax(line, scope) > 0 ? (
                  <RemoveStepper line={line} who={who} scope={scope} selection={selection} compact />
                ) : isEditing ? (
                  <input
                    type="number"
                    min={0}
                    step={1}
                    autoFocus
                    className="stock-table__qty-input"
                    aria-label={t("stock.copiesOf", { who })}
                    data-testid="stock-table-qty-input"
                    value={editing.value}
                    // `readOnly` et non `disabled` : un champ focalisé qui devient
                    // `disabled` perd le focus avec un `blur` (navigateurs récents,
                    // jsdom 31), qui fermerait l'édition avant que `stopEdit` ait noté
                    // où rendre le focus ; il retomberait alors sur `<body>`.
                    readOnly={action.pending}
                    onChange={(event) => setEditing({ key: rowKey, value: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void commitEdit(row);
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        stopEdit(rowKey);
                      }
                    }}
                    onBlur={() =>
                      setEditing((current) => (current?.key === rowKey ? null : current))
                    }
                  />
                ) : (
                  <span data-testid="stock-entry-quantity">{row.quantityOwned}</span>
                )}
                {scope.focused && scope.inventory && !isEditing && !selection && (
                  <FocusFree line={line} inventory={scope.inventory} />
                )}
              </div>
              <div className="stock-table__cell stock-table__cell--zones" role="cell">
                <ZoneSymbols details={describeZones(line, zoneContext)} who={who} onShowInventory={zoneContext.onShowInventory} onShowLoans={zoneContext.onShowLoans} />
              </div>
              <div className="stock-table__cell" role="cell" data-testid="stock-entry-decks">
                {deckCounts?.get(line.cardId) ?? 0}
              </div>
              <div className="stock-table__cell stock-table__cell--notes" role="cell">
                {isEditing ? (
                  <span className="hint">{t("stock.editKeys")}</span>
                ) : (
                  (row.notes ?? "—")
                )}
                {isEditing && action.error && (
                  <span className="error-text" role="alert" data-testid="stock-table-qty-error">
                    {action.error}
                  </span>
                )}
              </div>
              <div className="stock-table__cell stock-table__cell--actions" role="cell">
                {removableLine(line, target, deckCounts?.get(line.cardId) ?? (deckCounts ? 0 : undefined)) && (
                  <QuickRemoveButton line={line} scope={scope} who={who} className="stock-table__remove" />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Liste vide : une collection vide propose d'ajouter ou de verser, un filtre sans résultat le dit. */
function EmptyStock({
  filtered,
  contentFiltered,
  focus,
  canMove,
  onAdd,
  onDeposit,
  onClearInventory,
  onMoveHere,
}: {
  filtered: boolean;
  /** Recherche ou filtre de contenu actif (hors rangement) : change le message d'un rangement sans carte. */
  contentFiltered: boolean;
  focus: LocalInventory | undefined;
  /** Un autre rangement existe, d'où l'on peut ranger des cartes dans celui-ci. */
  canMove: boolean;
  onAdd: () => void;
  onDeposit: () => void;
  onClearInventory: () => void;
  onMoveHere: (key: InventoryKey) => void;
}) {
  if (focus) {
    return (
      <div className="empty-state" data-testid="stock-empty">
        <h3 className="empty-state__title">{t("stock.emptyStorageTitle", { name: focus.name })}</h3>
        <p className="empty-state__body" data-testid="stock-empty-inventory">
          {contentFiltered ? t("stock.emptyStorageFiltered") : t("stock.emptyStorage")}
        </p>
        <div className="empty-state__actions">
          <button
            type="button"
            className="btn btn-primary btn--pill"
            data-testid="stock-empty-add"
            onClick={onAdd}
          >
            <PlusIcon size={18} />
            {t("stock.addCard")}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn--pill"
            data-testid="stock-empty-deposit"
            onClick={onDeposit}
          >
            {t("stock.addProduct")}
          </button>
          {canMove && !isProvisionalUnsorted(focus) && (
            <button
              type="button"
              className="btn btn-secondary btn--pill"
              data-testid="stock-empty-move"
              onClick={() => onMoveHere(focus.key)}
            >
              {t("stock.moveHere")}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn--pill"
            data-testid="stock-empty-clear-inventory"
            onClick={onClearInventory}
          >
            {t("stock.seeAll")}
          </button>
        </div>
      </div>
    );
  }
  if (filtered) {
    return (
      <p className="empty-state__body" data-testid="stock-empty">
        {t("stock.noMatch")}
      </p>
    );
  }
  return (
    <div className="empty-state" data-testid="stock-empty">
      <h3 className="empty-state__title">{t("stock.emptyCollection")}</h3>
      <p className="empty-state__body">
        {t("stock.emptyCollectionBody")}
      </p>
      <div className="empty-state__actions">
        <button type="button" className="btn btn-primary btn--pill" data-testid="stock-add" onClick={onAdd}>
          <PlusIcon size={18} />
          {t("stock.addCard")}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn--pill"
          data-testid="bundle-open"
          onClick={onDeposit}
        >
          {t("stock.addProduct")}
        </button>
      </div>
    </div>
  );
}

export function StockList({
  rows,
  filtered,
  contentFiltered,
  scope,
  zoneContext,
  sortColumn,
  sortDir,
  onToggleSort,
  onEdit,
  onAdd,
  onDeposit,
  onClearInventory,
  onMoveHere,
  selection,
}: {
  /** Lignes déjà filtrées ; `undefined` tant que la lecture locale n'a pas abouti. */
  rows: StockLineRow[] | undefined;
  /** Vrai quand une recherche ou un filtre est actif (message de liste vide différent). */
  filtered: boolean;
  /** Vrai quand une recherche ou un filtre de contenu (hors rangement) est actif ; `filtered` à défaut. */
  contentFiltered?: boolean;
  scope: WriteScope;
  zoneContext: ZoneContext;
  /** Tri courant, tenu par la page : un seul état pour le tableau et la feuille de filtres. */
  sortColumn: StockSortColumn;
  sortDir: StockSortDir;
  /** Clic sur un en-tête du tableau : même colonne, inverse le sens ; autre colonne, croissant. */
  onToggleSort: (column: StockSortColumn) => void;
  onEdit: (line: LocalStockLine) => void;
  onAdd: () => void;
  onDeposit: () => void;
  /** Quitte le filtre par rangement (état vide d'un rangement filtré). */
  onClearInventory: () => void;
  /** « Ranger des cartes ici » : quitte le filtre et propose ce rangement comme destination. */
  onMoveHere: (key: InventoryKey) => void;
  /** Mode « Sélectionner » : une case par ligne, le nom coche au lieu d'ouvrir la feuille. */
  selection?: StockSelection;
}) {
  const isDesktop = useIsDesktop();
  // Lectures locales faites une fois pour les deux dispositions : le tri et la
  // méta des lignes (clan, capacité, nombre de decks) s'appuient dessus.
  const cardIds = useMemo(() => (rows ?? []).map((row) => row.cardId), [rows]);
  const cardsById = useCardsById(cardIds);
  const deckCounts = useDeckCountByCardId();
  const sorted = useMemo(
    () => (rows ? sortStockEntries(rows, sortColumn, sortDir, { cards: cardsById, deckCounts }) : undefined),
    [rows, sortColumn, sortDir, cardsById, deckCounts],
  );

  if (sorted === undefined) {
    return isDesktop ? <LoadingState variant="table" groups={6} /> : <LoadingState />;
  }
  if (sorted.length === 0) {
    return (
      <EmptyStock
        filtered={filtered}
        contentFiltered={contentFiltered ?? filtered}
        focus={scope.focused ? scope.inventory : undefined}
        canMove={zoneContext.inventories.length > 1}
        onAdd={onAdd}
        onDeposit={onDeposit}
        onClearInventory={onClearInventory}
        onMoveHere={onMoveHere}
      />
    );
  }

  if (isDesktop) {
    return (
      <StockTable
        rows={sorted}
        cardsById={cardsById}
        deckCounts={deckCounts}
        scope={scope}
        zoneContext={zoneContext}
        sortColumn={sortColumn}
        sortDir={sortDir}
        onToggleSort={onToggleSort}
        onEdit={onEdit}
        selection={selection}
      />
    );
  }

  return (
    <ul className="list" data-testid="stock-list">
      {sorted.map((row) => (
        <StockRow
          key={row.line.key}
          row={row}
          card={cardsById?.get(row.cardId)}
          deckCount={deckCounts ? (deckCounts.get(row.cardId) ?? 0) : undefined}
          scope={scope}
          zoneContext={zoneContext}
          onEdit={onEdit}
          selection={selection}
        />
      ))}
    </ul>
  );
}
