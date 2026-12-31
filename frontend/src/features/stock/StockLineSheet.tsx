import { useId, useRef, useState, type FormEvent } from "react";
import { HandArrowDownIcon, HandArrowUpIcon, TrashIcon } from "@phosphor-icons/react";
import { DeckSymbol, InventorySymbol } from "../../components/InventorySymbol";
import { LanguageChips } from "../../components/LanguageChips";
import { Sheet } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { hrefFor } from "../../app/routes";
import { cardSetLabel, stockEntryLabel } from "../../labels";
import {
  useLocalStockLines,
  useVtesOffline,
  type InventoryKey,
  type LoanDirection,
  type LocalInventory,
  type LocalStockLine,
  type StockInput,
} from "../../offline/vtes";
import { ChosenCardImage } from "../catalog/ChosenCardImage";
import { LoanForm } from "../loans/LoanForm";
import { NotesField } from "./NotesField";
import { MobileTitle, SheetActions, SheetHeading } from "./StockFormParts";
import { StockTransferForm } from "./StockTransferForm";
import {
  isProvisionalUnsorted,
  lineBlocks,
  lineDecks,
  pooledBlocks,
  pooledPlan,
  pooledTotal,
  pooledTotalFloor,
  poolQuantity,
  poolRoom,
  quantityProblem,
  unplacedInventories,
  unsortedAfter,
  type LineBlock,
  type LineDeck,
  type PoolDraft,
  type PooledStep,
} from "./stockLineSheetModel";
import { findInventory, inventoryArg, type ZoneContext } from "./stockLinesModel";
import { useCardSetOptions } from "./useCardSetOptions";
import { useCardsById } from "./useCardsById";
import { useLanguageOptions } from "./useLanguageOptions";
import { t } from "../../i18n";

/** Ce que l'utilisateur a changé dans un bloc : seuls les champs touchés sont gardés. */
interface Draft {
  quantity?: number;
  notes?: string;
}

/** Le rangement à ajouter à la ligne (« Ajouter dans un autre rangement »). */
interface ExtraDraft {
  /** Clé de rendu : plusieurs ajouts peuvent être ouverts ensemble (recette du 2026-12-08). */
  id: number;
  key: InventoryKey | "";
  quantity: number;
  notes: string;
}

const noteOf = (text: string): string | null => (text.trim() === "" ? null : text.trim());

/** Rangement à passer à une écriture : « Non rangé » s'omet, tout autre se désigne par sa clé. */
const blockArg = (block: LineBlock): InventoryKey | undefined =>
  block.inventory ? inventoryArg(block.inventory) : block.key;

/** Un bloc a changé quand sa quantité ou ses notes diffèrent de ce que la projection donne. */
function isChanged(block: LineBlock, draft: Draft | undefined): boolean {
  if (!draft) return false;
  const quantityChanged = draft.quantity !== undefined && draft.quantity !== block.owned;
  const notesChanged = draft.notes !== undefined && noteOf(draft.notes) !== block.notes;
  return quantityChanged || notesChanged;
}

/** Ce que la vue « Tout » impose à la quantité d'un bloc : sa valeur affichée, son plafond, sa phrase d'aide. */
interface BlockBounds {
  quantity: number;
  min?: number;
  max?: number;
  onQuantity: (next: number) => void;
  hint?: string;
  /**
   * Bloc du total de la ligne (« Non rangé » en vue « Tout ») : son titre, son état, l'étiquette du pas.
   * Sa note est celle de « Non rangé », proposée seulement quand il y reste des exemplaires (recette T1, 2026-12-08).
   */
  total?: { heading: string; status: string; label: string; notesShown: boolean };
}

/** Un rangement de la ligne : sa quantité et sa note modifiables, ce que les decks y jouent, ranger, retirer. */
function BlockEditor({
  block,
  draft,
  bounds,
  onChange,
  onMove,
  onRemove,
  moveDisabled,
  pending,
}: {
  block: LineBlock;
  draft: Draft | undefined;
  bounds?: BlockBounds;
  onChange: (patch: Draft) => void;
  onMove: () => void;
  onRemove: () => void;
  moveDisabled: string | null;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const quantity = bounds?.quantity ?? draft?.quantity ?? block.owned;
  const notes = draft?.notes ?? block.notes ?? "";
  const icon = block.inventory?.icon;
  const color = block.inventory?.color;
  const total = bounds?.total;
  const freeStatus =
    block.free === 0
      ? t("stock.noneFreeOf", { owned: block.owned })
      : t("stock.freeOf", { count: block.free, owned: block.owned });
  return (
    <section
      className="stock-line-block"
      role="group"
      aria-label={total ? total.heading : t("stock.blockLabel", { name: block.name })}
      data-testid="stock-line-inventory"
      data-inventory={block.key}
      data-unsorted={block.inventory?.kind === "unsorted" ? "true" : undefined}
      data-total={total ? "true" : undefined}
    >
      <div className="stock-line-block__head">
        {icon && color && <InventorySymbol icon={icon} color={color} size={20} />}
        <h3 className="stock-line-block__name" data-testid="stock-line-inventory-name">
          {total ? total.heading : block.name}
        </h3>
        <span className="hint" data-testid="stock-line-inventory-free">
          {total
            ? total.status
            : block.allocated > 0
              ? freeStatus
              : t("stock.owned", { count: block.owned })}
        </span>
      </div>

      <Stepper
        label={total ? total.label : t("stock.ownedCopies")}
        value={quantity}
        onChange={bounds?.onQuantity ?? ((next) => onChange({ quantity: next }))}
        min={bounds?.min ?? Math.max(0, block.allocated)}
        max={bounds?.max}
      />
      {bounds?.hint && (
        <p className="hint" data-testid="stock-line-inventory-hint">
          {bounds.hint}
        </p>
      )}

      {(!total || total.notesShown) && (
        <NotesField value={notes} owner={total ? block.name : undefined} onChange={(next) => onChange({ notes: next })} />
      )}

      {!block.placeholder && <div className="stock-line-block__actions">
        <button
          type="button"
          className="btn-text"
          disabled={pending || moveDisabled !== null}
          title={moveDisabled ?? undefined}
          aria-label={t("stock.moveFrom", { name: block.name })}
          data-testid="stock-line-move"
          onClick={onMove}
        >
          {t("stock.moveAction")}
        </button>
        {/* Le total se baisse par son pas : retirer l'entrée de « Non rangé » sous son titre serait trompeur. */}
        {!confirming && !total && (
          <button
            type="button"
            className="btn-danger-text"
            disabled={pending || block.allocated > 0}
            title={block.allocated > 0 ? t("stock.decksUseStorage") : undefined}
            aria-label={t("stock.deleteEntryOf", { name: block.name })}
            data-testid="stock-entry-delete"
            onClick={() => setConfirming(true)}
          >
            <TrashIcon size={16} />
            {t("stock.remove")}
          </button>
        )}
      </div>}
      {confirming && (
        <div className="confirm-row">
          <button
            type="button"
            className="chip-action chip-action--accent"
            disabled={pending}
            data-testid="stock-entry-delete-confirm"
            onClick={onRemove}
          >
            {t("stock.confirmRemoval")}
          </button>
          <button
            type="button"
            className="chip-action chip-action--neutral"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            {t("stock.keep")}
          </button>
        </div>
      )}
    </section>
  );
}

/** Les decks qui jouent la ligne : lecture seule, un lien vers chacun. */
function DecksSection({ decks }: { decks: readonly LineDeck[] }) {
  if (decks.length === 0) return null;
  return (
    <section className="stock-line-decks" aria-label={t("stock.decksUsingCard")} data-testid="stock-line-decks">
      <h3 className="stock-line-block__name">{t("stock.playedIn")}</h3>
      <ul className="stock-line-decks__list">
        {decks.map((deck) => (
          <li key={deck.deckKey} className="stock-line-decks__item" data-testid="stock-line-deck">
            <DeckSymbol size={16} />
            <a href={hrefFor({ name: "deck", key: deck.deckKey })} data-testid="stock-line-deck-link">
              {deck.name}
            </a>
            <span className="hint">
              {t("stock.deckPlayed", { count: deck.count, from: deck.from })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** « Ajouter dans un autre rangement » : un rangement où la carte n'est pas encore, sa quantité et sa note. */
function ExtraBlock({
  extra,
  options,
  max,
  hint,
  onChange,
  onCancel,
}: {
  extra: ExtraDraft;
  options: ReadonlyArray<{ key: InventoryKey; name: string }>;
  /** Vue « Tout » : ce que « Non rangé » peut encore donner. */
  max?: number;
  hint?: string;
  onChange: (patch: Partial<ExtraDraft>) => void;
  onCancel: () => void;
}) {
  const id = useId();
  return (
    <section className="stock-line-block" role="group" aria-label={t("stock.otherStorage")} data-testid="stock-line-extra">
      <div className="field">
        <label htmlFor={`${id}-inventory`}>{t("stock.storage")}</label>
        <select
          id={`${id}-inventory`}
          className="underline-field"
          value={extra.key}
          onChange={(event) => onChange({ key: event.target.value as InventoryKey })}
          data-testid="stock-line-extra-inventory"
        >
          <option value="">{t("stock.chooseStorage")}</option>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.name}
            </option>
          ))}
        </select>
      </div>
      <Stepper
        label={t("stock.copiesToStore")}
        value={extra.quantity}
        onChange={(next) => onChange({ quantity: next })}
        min={1}
        max={max}
      />
      {hint && (
        <p className="hint" data-testid="stock-line-extra-hint">
          {hint}
        </p>
      )}
      <NotesField value={extra.notes} onChange={(next) => onChange({ notes: next })} />
      <div className="stock-line-block__actions">
        <button type="button" className="btn-text" data-testid="stock-line-extra-cancel" onClick={onCancel}>
          {t("stock.cancelAddition")}
        </button>
      </div>
    </section>
  );
}

/** La feuille en vue « Tout » : « Non rangé » en tête, les autres rangements, ce que la feuille demande. */
interface PoolView {
  blocks: LineBlock[];
  pool: LineBlock;
  others: LineBlock[];
  draft: PoolDraft;
}

function poolView(
  blocks: readonly LineBlock[],
  inventories: readonly LocalInventory[],
  drafts: Record<string, Draft>,
  extras: readonly ExtraDraft[],
  added: number,
): PoolView | null {
  const shown = pooledBlocks(blocks, inventories);
  const pool = shown.find((block) => block.inventory?.kind === "unsorted");
  if (!pool) return null;
  const quantities = new Map<InventoryKey, number>();
  const notes = new Map<InventoryKey, string | null>();
  for (const block of shown) {
    const draft = drafts[block.key];
    if (block !== pool && draft?.quantity !== undefined) quantities.set(block.key, draft.quantity);
    if (draft?.notes !== undefined && noteOf(draft.notes) !== block.notes) notes.set(block.key, noteOf(draft.notes));
  }
  const pooledExtras = extras.map((extra) => ({ key: extra.key, quantity: extra.quantity, notes: noteOf(extra.notes) }));
  return { blocks: shown, pool, others: shown.filter((block) => block !== pool), draft: { added, quantities, notes, extras: pooledExtras } };
}

const TOTAL_HEADING = t("stock.ownedCopies");

/** État du bloc du total : ce qui reste dans « Non rangé », et ce que les decks y jouent. */
function totalStatus(view: PoolView): string {
  const left = poolQuantity(view.pool, view.others, view.draft);
  const { name, allocated } = view.pool;
  if (allocated > 0) return t(left <= 0 ? "stock.totalNonePlayed" : "stock.totalSomePlayed", { name, left, count: allocated });
  return t(left <= 0 ? "stock.totalNone" : "stock.totalSome", { name, left });
}

/** Quantité affichée, plancher, plafond et aide d'un bloc en vue « Tout » ; le bloc de « Non rangé » porte le total. */
function boundsFor(
  view: PoolView,
  block: LineBlock,
  setAdded: (added: number) => void,
  patch: (key: InventoryKey, draft: Draft) => void,
): BlockBounds {
  const room = poolRoom(view.pool, view.others, view.draft);
  if (block === view.pool) {
    const shown = pooledTotal(view.pool, view.others, view.draft);
    const quantity = {
      quantity: shown,
      min: Math.max(0, pooledTotalFloor(view.pool, view.others, view.draft)),
      onQuantity: (next: number) => setAdded(view.draft.added + next - shown),
    };
    // Ligne rangée nulle part ailleurs : le total est « Non rangé », le bloc garde son nom et son retrait.
    if (view.others.length === 0 && view.draft.extras.length === 0) return quantity;
    return {
      ...quantity,
      hint: t("stock.totalHint", { name: view.pool.name }),
      total: {
        heading: TOTAL_HEADING,
        status: totalStatus(view),
        label: t("stock.totalLabel"),
        // Une note déjà saisie reste visible même si « Non rangé » se vide : le refus dit pourquoi.
        notesShown: poolQuantity(view.pool, view.others, view.draft) > 0 || view.draft.notes.has(view.pool.key),
      },
    };
  }
  const quantity = view.draft.quantities.get(block.key) ?? block.owned;
  return { quantity, max: Math.max(block.allocated, quantity + room), onQuantity: (next) => patch(block.key, { quantity: next }) };
}

/** « Ajouter dans un autre rangement » en vue « Tout » : borné par ce que « Non rangé » peut donner. */
function extraBounds(view: PoolView, extra: ExtraDraft): { max: number; hint: string } {
  const max = Math.max(0, extra.quantity + poolRoom(view.pool, view.others, view.draft));
  return { max, hint: t("stock.extraHint", { name: view.pool.name, max }) };
}

/**
 * Feuille d'une ligne de la Collection (Lot 14, D2, P3, P4 et A10) : une carte ×
 * langue × extension réunit les entrées de plusieurs rangements. La feuille
 * détaille **chaque rangement** qui la contient (quantité et notes modifiables,
 * ce qui est libre, retrait), **chaque deck** qui la joue (lecture seule, lien
 * vers le deck), et propose « Ranger… » (transfert, une seule opération
 * `stock.transfer`) et « Ajouter dans un autre rangement ».
 *
 * L'écriture passe par `actions.saveStock`, une opération par rangement modifié,
 * avec l'**état complet** de son entrée (quantité et notes ensemble) : jamais le
 * total de la ligne, jamais une quantité qu'on n'a pas lue dans la projection.
 * « Non rangé » s'omet de l'opération (la forme d'avant le lot). Une baisse sous ce
 * que les decks y jouent est refusée avant la file, le serveur la refuserait.
 * Rien n'attend le réseau.
 *
 * En vue « Tout » (`pooled`, recette R5 des 2026-12-07 et 2026-12-08), la
 * feuille ne fait pas monter le total en douce : le bloc du haut, « Exemplaires
 * possédés », est le total de la ligne et le seul endroit où l'on ajoute ou
 * retire des exemplaires ; ce qu'aucun rangement ne prend reste dans « Non
 * rangé », où les autres rangements prennent ou rendent les leurs par
 * `stock.transfer` (`pooledPlan`).
 */
export function StockLineSheet({
  line: initialLine,
  context,
  pooled = false,
  moveTarget,
  onTransferred,
  onDone,
}: {
  line: LocalStockLine;
  context: ZoneContext;
  /** Vue « Tout » : la Collection n'est pas filtrée sur un rangement. */
  pooled?: boolean;
  /** Destination proposée au transfert (« Ranger des cartes ici »). */
  moveTarget?: InventoryKey;
  /** Un transfert est parti : la destination proposée n'a plus lieu d'être. */
  onTransferred?: () => void;
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  // La ligne se relit en direct : après un rangement, la feuille reste ouverte sur la ligne à jour.
  const lives = useLocalStockLines({ languageCode: initialLine.languageCode, cardSetId: initialLine.cardSetId });
  const line = lives?.find((candidate) => candidate.key === initialLine.key) ?? initialLine;
  const cards = useCardsById([line.cardId]);
  const isDesktop = useIsDesktop();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [extras, setExtras] = useState<ExtraDraft[]>([]);
  const nextExtraId = useRef(0);
  const [moving, setMoving] = useState<InventoryKey | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [poolAdded, setPoolAdded] = useState(0);
  const [loaning, setLoaning] = useState<LoanDirection | null>(null);

  const blocks = lineBlocks(line, context.inventories);
  const view = pooled ? poolView(blocks, context.inventories, drafts, extras, poolAdded) : null;
  const decks = lineDecks(line, context);
  // En vue « Tout », « Non rangé » est toujours un bloc : l'ajout ne le propose pas.
  const unplaced = unplacedInventories(line, context.inventories).filter((inventory) => !view || inventory.key !== view.pool.key);
  const name = stockEntryLabel(line);
  const languageOptions = languages.some((language) => language.code === line.languageCode)
    ? languages
    : [...languages, { code: line.languageCode, label: line.languageCode }];
  const hasDestination = context.inventories.length > 1;

  if (moving !== null) {
    return (
      <StockTransferForm
        line={line}
        context={context}
        source={moving}
        preferredDestination={moveTarget}
        onBack={() => setMoving(null)}
        onDone={(moved) => {
          onTransferred?.();
          setMoving(null);
          // Des exemplaires restent à ranger dans « Non rangé » : la feuille reste ouverte sur la ligne à jour.
          const left = unsortedAfter(blocks, context.inventories, { source: moving, ...moved });
          if (left <= 0) onDone();
        }}
      />
    );
  }

  // D17 : la saisie d'un prêt s'ouvre sur la carte de cette fiche, et ramène à la fiche.
  if (loaning !== null) {
    const lendable = blocks.find((block) => block.free > 0);
    return (
      <LoanForm
        direction={loaning}
        backLabel={name}
        prefill={{
          cardId: line.cardId,
          cardName: line.cardName ?? name,
          languageCode: line.languageCode,
          cardSetId: line.cardSetId,
          source: loaning === "out" && lendable ? { kind: "inventory", key: lendable.key } : null,
        }}
        onClose={() => setLoaning(null)}
      />
    );
  }

  const patchDraft = (key: InventoryKey, patch: Draft) => {
    setInvalid(null);
    setDrafts((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const moveDisabledFor = (block: LineBlock): string | null => {
    if (isProvisionalUnsorted(block.inventory)) return t("stock.storagesBeingRead");
    if (!hasDestination) return t("stock.noOtherStorage");
    if (block.free <= 0) return t("stock.noFreeCopyStorage");
    return null;
  };

  /** Les écritures à faire, ou le motif qui les empêche. */
  const planWrites = (): { problem: string } | { writes: StockInput[] } => {
    const writes: StockInput[] = [];
    for (const block of blocks) {
      const draft = drafts[block.key];
      if (!isChanged(block, draft)) continue;
      const quantity = draft?.quantity ?? block.owned;
      const problem = quantityProblem(quantity, block);
      if (problem) return { problem };
      writes.push({
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantityOwned: quantity,
        notes: draft?.notes !== undefined ? noteOf(draft.notes) : block.notes,
        inventory: blockArg(block),
      });
    }
    for (const extra of extras) {
      const target = unplaced.find((inventory) => inventory.key === extra.key);
      if (!target) return { problem: t("stock.chooseTargetStorage") };
      const problem = quantityProblem(extra.quantity, undefined);
      if (problem || extra.quantity < 1) return { problem: problem ?? t("stock.storeAtLeastOne") };
      writes.push({
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantityOwned: extra.quantity,
        notes: noteOf(extra.notes),
        inventory: inventoryArg(target),
      });
    }
    return { writes };
  };

  /** Une écriture de la vue « Tout » : l'état d'une entrée, ou un transfert. */
  const runStep = (step: PooledStep) => {
    const card = { cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId };
    if (step.kind === "transfer") {
      return actions.transferStock({ ...card, source: step.source, destination: step.destination, quantity: step.quantity });
    }
    const inventory = findInventory(context.inventories, step.key);
    return actions.saveStock({
      ...card,
      quantityOwned: step.quantity,
      notes: step.notes,
      inventory: inventory ? inventoryArg(inventory) : step.key,
    });
  };

  const runPooled = async (pool: PoolView) => {
    const plan = pooledPlan(pool.pool, pool.others, pool.draft);
    if ("problem" in plan) return setInvalid(plan.problem);
    setInvalid(null);
    const done = await action.run(async () => {
      for (const step of plan.steps) await runStep(step);
    });
    if (!done) return;
    if (extras.length > 0 && poolQuantity(pool.pool, pool.others, pool.draft) > 0) {
      // « Ajouter dans un autre rangement » : il reste des exemplaires non rangés, la feuille reste ouverte.
      setDrafts({});
      setExtras([]);
      setPoolAdded(0);
    } else onDone();
  };

  const runSubmit = async () => {
    if (view) return runPooled(view);
    const plan = planWrites();
    if ("problem" in plan) return setInvalid(plan.problem);
    setInvalid(null);
    const done = await action.run(async () => {
      for (const write of plan.writes) await actions.saveStock(write);
    });
    if (!done) return;
    const unsortedKey = context.inventories.find((inventory) => inventory.kind === "unsorted")?.key;
    const unsortedBlock = blocks.find((block) => block.key === unsortedKey);
    const kept = unsortedKey ? (drafts[unsortedKey]?.quantity ?? unsortedBlock?.owned ?? 0) : 0;
    const left = kept + extras.reduce((sum, extra) => sum + (extra.key === unsortedKey ? extra.quantity : 0), 0);
    if (extras.length > 0 && left > 0) {
      // « Ajouter dans un autre rangement » : il reste des exemplaires non rangés, la feuille reste ouverte.
      setDrafts({});
      setExtras([]);
    } else onDone();
  };

  const remove = async (block: LineBlock) => {
    const done = await action.run(() =>
      actions.removeStock(line.cardId, line.languageCode, line.cardSetId, blockArg(block)),
    );
    if (done) onDone();
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSubmit();
  };

  const cardSetOptionLabel = (id: number) =>
    cardSets.byId.has(id) ? cardSetLabel(cardSets.byId.get(id)!) : t("stock.setNumber", { id });
  const kicker = t("stock.inMyCollection");
  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={onDone}
      variant="pushed"
      onPrimaryAction={() => void runSubmit()}
      data-testid="stock-form-sheet"
    >
      <SheetHeading
        isDesktop={isDesktop}
        kicker={kicker}
        title={name}
        titleTestId="stock-form-card"
        backLabel={t("stock.collection")}
        category={line.category}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onDone}
      />
      <form
        onSubmit={onFormSubmit}
        noValidate
        className="sheet-form"
        data-testid="stock-form"
        aria-label={t("stock.editLineLabel")}
      >
        {!isDesktop && (
          <MobileTitle
            kicker={kicker}
            title={name}
            category={line.category}
            titleTestId="stock-form-card"
            titleId={titleId}
            titleRef={titleRef}
          />
        )}

        <div className="stock-form-image" data-testid="stock-form-image">
          <ChosenCardImage
            card={{ cardId: line.cardId, label: name, imageUrl: cards?.get(line.cardId)?.imageUrl ?? null }}
            cardSetId={line.cardSetId}
            enlargeable={!isDesktop}
          />
        </div>

        <div className="field">
          <LanguageChips
            legend={t("stock.language")}
            value={line.languageCode}
            onChange={() => undefined}
            options={languageOptions}
            disabled
          />
          <p className="hint">{t("stock.otherLineHint")}</p>
        </div>

        <div className="field">
          <label htmlFor={`${formId}-set`}>{t("stock.set")}</label>
          <select
            id={`${formId}-set`}
            className="underline-field"
            value={line.cardSetId}
            disabled
            data-testid="stock-form-card-set"
          >
            <option value={line.cardSetId}>{cardSetOptionLabel(line.cardSetId)}</option>
          </select>
        </div>

        {(view?.blocks ?? blocks).map((block) => (
          <BlockEditor
            key={block.key}
            block={block}
            draft={drafts[block.key]}
            bounds={view ? boundsFor(view, block, (added) => { setInvalid(null); setPoolAdded(added); }, patchDraft) : undefined}
            onChange={(patch) => patchDraft(block.key, patch)}
            onMove={() => setMoving(block.key)}
            onRemove={() => void remove(block)}
            moveDisabled={moveDisabledFor(block)}
            pending={action.pending}
          />
        ))}

        {/* Plusieurs ajouts à la fois ; chacun ne propose que les rangements que les autres n'ont pas pris. */}
        {extras.map((extra) => (
          <ExtraBlock
            key={extra.id}
            extra={extra}
            options={unplaced.filter(
              (inventory) => inventory.key === extra.key || !extras.some((other) => other.key === inventory.key),
            )}
            {...(view ? extraBounds(view, extra) : {})}
            onChange={(patch) => {
              setInvalid(null);
              setExtras((current) => current.map((candidate) => (candidate.id === extra.id ? { ...candidate, ...patch } : candidate)));
            }}
            onCancel={() => setExtras((current) => current.filter((candidate) => candidate.id !== extra.id))}
          />
        ))}
        {extras.length < unplaced.length && (
          <button
            type="button"
            className="btn-text stock-line-add"
            data-testid="stock-line-add-inventory"
            onClick={() => {
              setInvalid(null);
              const id = nextExtraId.current++;
              setExtras((current) => [...current, { id, key: "", quantity: 1, notes: "" }]);
            }}
          >
            {t("stock.addOtherStorage")}
          </button>
        )}

        <DecksSection decks={decks} />

        <section className="stock-line-loans" aria-label={t("stock.loansAndBorrowings")} data-testid="stock-line-loans">
          <h3 className="stock-line-block__name">{t("stock.loans")}</h3>
          <div className="stock-line-loans__actions">
            {blocks.some((block) => block.free > 0) && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.pending}
                data-testid="stock-line-lend"
                onClick={() => setLoaning("out")}
              >
                <HandArrowUpIcon size={18} aria-hidden="true" />
                {t("stock.lend")}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={action.pending}
              data-testid="stock-line-borrow"
              onClick={() => setLoaning("in")}
            >
              <HandArrowDownIcon size={18} aria-hidden="true" />
              {t("stock.borrow")}
            </button>
          </div>
          <p className="hint">{t("stock.loanHint")}</p>
        </section>

        {invalid && (
          <p className="error-text" role="alert" data-testid="stock-form-error">
            {invalid}
          </p>
        )}
        {action.error && (
          <p className="error-text" role="alert" data-testid="stock-form-error">
            {action.error}
          </p>
        )}

        <SheetActions
          isDesktop={isDesktop}
          label={t("stock.save")}
          pending={action.pending}
          kind="form"
          onCancel={onDone}
        />
      </form>
    </Sheet>
  );
}
