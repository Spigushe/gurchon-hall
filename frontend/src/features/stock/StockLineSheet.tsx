import { useId, useRef, useState, type FormEvent } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { DeckSymbol, InventorySymbol } from "../../components/InventorySymbol";
import { LanguageChips } from "../../components/LanguageChips";
import { Sheet } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { hrefFor } from "../../app/routes";
import { cardSetLabel, plural, stockEntryLabel } from "../../labels";
import { useLocalStockLines, useVtesOffline, type InventoryKey, type LocalStockLine, type StockInput } from "../../offline/vtes";
import { ChosenCardImage } from "../catalog/ChosenCardImage";
import { MobileTitle, SheetActions, SheetHeading } from "./StockFormParts";
import { StockTransferForm } from "./StockTransferForm";
import {
  isProvisionalUnsorted,
  lineBlocks,
  lineDecks,
  quantityProblem,
  unplacedInventories,
  unsortedAfter,
  type LineBlock,
  type LineDeck,
} from "./stockLineSheetModel";
import { inventoryArg, type ZoneContext } from "./stockLinesModel";
import { useCardSetOptions } from "./useCardSetOptions";
import { useCardsById } from "./useCardsById";
import { useLanguageOptions } from "./useLanguageOptions";

/** Ce que l'utilisateur a changé dans un bloc : seuls les champs touchés sont gardés. */
interface Draft {
  quantity?: number;
  notes?: string;
}

/** Le rangement à ajouter à la ligne (« Ajouter dans un autre rangement »). */
interface ExtraDraft {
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

/** Un rangement de la ligne : sa quantité et sa note modifiables, ce que les decks y jouent, déplacer, retirer. */
function BlockEditor({
  block,
  draft,
  onChange,
  onMove,
  onRemove,
  moveDisabled,
  pending,
}: {
  block: LineBlock;
  draft: Draft | undefined;
  onChange: (patch: Draft) => void;
  onMove: () => void;
  onRemove: () => void;
  moveDisabled: string | null;
  pending: boolean;
}) {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const quantity = draft?.quantity ?? block.owned;
  const notes = draft?.notes ?? block.notes ?? "";
  const icon = block.inventory?.icon;
  const color = block.inventory?.color;
  return (
    <section
      className="stock-line-block"
      role="group"
      aria-label={`Rangement ${block.name}`}
      data-testid="stock-line-inventory"
      data-inventory={block.key}
    >
      <div className="stock-line-block__head">
        {icon && color && <InventorySymbol icon={icon} color={color} size={20} />}
        <h3 className="stock-line-block__name" data-testid="stock-line-inventory-name">
          {block.name}
        </h3>
        <span className="hint" data-testid="stock-line-inventory-free">
          {block.allocated > 0
            ? `${block.free === 0 ? "aucun libre" : plural(block.free, "libre")} sur ${block.owned}`
            : plural(block.owned, "possédé")}
        </span>
      </div>

      <Stepper
        label="Exemplaires possédés"
        value={quantity}
        onChange={(next) => onChange({ quantity: next })}
        min={Math.max(0, block.allocated)}
      />

      <div className="field">
        <label htmlFor={`${id}-notes`}>Notes</label>
        <textarea
          id={`${id}-notes`}
          className="underline-field"
          value={notes}
          onChange={(event) => onChange({ notes: event.target.value })}
          autoComplete="off"
        />
      </div>

      <div className="stock-line-block__actions">
        <button
          type="button"
          className="btn-text"
          disabled={pending || moveDisabled !== null}
          title={moveDisabled ?? undefined}
          aria-label={`Déplacer depuis ${block.name}`}
          data-testid="stock-line-move"
          onClick={onMove}
        >
          Déplacer…
        </button>
        {!confirming && (
          <button
            type="button"
            className="btn-danger-text"
            disabled={pending || block.allocated > 0}
            title={block.allocated > 0 ? "Des decks jouent des exemplaires de ce rangement" : undefined}
            aria-label={`Supprimer l'entrée de ${block.name}`}
            data-testid="stock-entry-delete"
            onClick={() => setConfirming(true)}
          >
            <TrashIcon size={16} />
            Retirer
          </button>
        )}
      </div>
      {confirming && (
        <div className="confirm-row">
          <button
            type="button"
            className="chip-action chip-action--accent"
            disabled={pending}
            data-testid="stock-entry-delete-confirm"
            onClick={onRemove}
          >
            Confirmer la suppression
          </button>
          <button
            type="button"
            className="chip-action chip-action--neutral"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Garder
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
    <section className="stock-line-decks" aria-label="Decks qui jouent cette carte" data-testid="stock-line-decks">
      <h3 className="stock-line-block__name">Jouée dans</h3>
      <ul className="stock-line-decks__list">
        {decks.map((deck) => (
          <li key={deck.deckKey} className="stock-line-decks__item" data-testid="stock-line-deck">
            <DeckSymbol size={16} />
            <a href={hrefFor({ name: "deck", key: deck.deckKey })} data-testid="stock-line-deck-link">
              {deck.name}
            </a>
            <span className="hint">
              {plural(deck.count, "joué")} (pris dans {deck.from})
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
  onChange,
  onCancel,
}: {
  extra: ExtraDraft;
  options: ReadonlyArray<{ key: InventoryKey; name: string }>;
  onChange: (patch: Partial<ExtraDraft>) => void;
  onCancel: () => void;
}) {
  const id = useId();
  return (
    <section className="stock-line-block" role="group" aria-label="Autre rangement" data-testid="stock-line-extra">
      <div className="field">
        <label htmlFor={`${id}-inventory`}>Rangement</label>
        <select
          id={`${id}-inventory`}
          className="underline-field"
          value={extra.key}
          onChange={(event) => onChange({ key: event.target.value as InventoryKey })}
          data-testid="stock-line-extra-inventory"
        >
          <option value="">Choisir un rangement…</option>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.name}
            </option>
          ))}
        </select>
      </div>
      <Stepper
        label="Exemplaires à ranger"
        value={extra.quantity}
        onChange={(next) => onChange({ quantity: next })}
        min={1}
      />
      <div className="field">
        <label htmlFor={`${id}-notes`}>Notes</label>
        <textarea
          id={`${id}-notes`}
          className="underline-field"
          value={extra.notes}
          onChange={(event) => onChange({ notes: event.target.value })}
          autoComplete="off"
        />
      </div>
      <div className="stock-line-block__actions">
        <button type="button" className="btn-text" data-testid="stock-line-extra-cancel" onClick={onCancel}>
          Annuler cet ajout
        </button>
      </div>
    </section>
  );
}

/**
 * Feuille d'une ligne de la Collection (Lot 14, D2, P3, P4 et A10) : une carte ×
 * langue × extension réunit les entrées de plusieurs rangements. La feuille
 * détaille **chaque rangement** qui la contient (quantité et notes modifiables,
 * ce qui est libre, retrait), **chaque deck** qui la joue (lecture seule, lien
 * vers le deck), et propose « Déplacer… » (transfert, une seule opération
 * `stock.transfer`) et « Ajouter dans un autre rangement ».
 *
 * L'écriture passe par `actions.saveStock`, une opération par rangement modifié,
 * avec l'**état complet** de son entrée (quantité et notes ensemble) : jamais le
 * total de la ligne, jamais une quantité qu'on n'a pas lue dans la projection.
 * « Non rangé » s'omet de l'opération (la forme d'avant le lot). Une baisse sous ce
 * que les decks y jouent est refusée avant la file, le serveur la refuserait.
 * Rien n'attend le réseau.
 */
export function StockLineSheet({
  line: initialLine,
  context,
  moveTarget,
  onTransferred,
  onDone,
}: {
  line: LocalStockLine;
  context: ZoneContext;
  /** Destination proposée au transfert (« Déplacer des cartes ici »). */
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
  const [extra, setExtra] = useState<ExtraDraft | null>(null);
  const [moving, setMoving] = useState<InventoryKey | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);

  const blocks = lineBlocks(line, context.inventories);
  const decks = lineDecks(line, context);
  const unplaced = unplacedInventories(line, context.inventories);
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

  const patchDraft = (key: InventoryKey, patch: Draft) => {
    setInvalid(null);
    setDrafts((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const moveDisabledFor = (block: LineBlock): string | null => {
    if (isProvisionalUnsorted(block.inventory)) return "Les rangements sont en cours de lecture";
    if (!hasDestination) return "Aucun autre rangement : créez-en un depuis « Rangements »";
    if (block.free <= 0) return "Aucun exemplaire libre : les decks jouent tout ce rangement";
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
    if (extra) {
      const target = unplaced.find((inventory) => inventory.key === extra.key);
      if (!target) return { problem: "Choisissez le rangement où ajouter la carte." };
      const problem = quantityProblem(extra.quantity, undefined);
      if (problem || extra.quantity < 1) return { problem: problem ?? "Rangez au moins un exemplaire." };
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

  const runSubmit = async () => {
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
    const left = kept + (extra && extra.key === unsortedKey ? extra.quantity : 0);
    if (extra && left > 0) {
      // « Ajouter dans un autre rangement » : il reste des exemplaires non rangés, la feuille reste ouverte.
      setDrafts({});
      setExtra(null);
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
    cardSets.byId.has(id) ? cardSetLabel(cardSets.byId.get(id)!) : `Extension n° ${id}`;
  const kicker = "Dans ma collection";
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
        backLabel="Collection"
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
        aria-label="Modifier une ligne de la collection"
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
            legend="Langue"
            value={line.languageCode}
            onChange={() => undefined}
            options={languageOptions}
            disabled
          />
          <p className="hint">Pour une autre langue ou une autre extension, ajoutez une nouvelle ligne.</p>
        </div>

        <div className="field">
          <label htmlFor={`${formId}-set`}>Extension</label>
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

        {blocks.map((block) => (
          <BlockEditor
            key={block.key}
            block={block}
            draft={drafts[block.key]}
            onChange={(patch) => patchDraft(block.key, patch)}
            onMove={() => setMoving(block.key)}
            onRemove={() => void remove(block)}
            moveDisabled={moveDisabledFor(block)}
            pending={action.pending}
          />
        ))}

        {extra ? (
          <ExtraBlock
            extra={extra}
            options={unplaced}
            onChange={(patch) => {
              setInvalid(null);
              setExtra({ ...extra, ...patch });
            }}
            onCancel={() => setExtra(null)}
          />
        ) : (
          unplaced.length > 0 && (
            <button
              type="button"
              className="btn-text stock-line-add"
              data-testid="stock-line-add-inventory"
              onClick={() => setExtra({ key: "", quantity: 1, notes: "" })}
            >
              Ajouter dans un autre rangement
            </button>
          )
        )}

        <DecksSection decks={decks} />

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
          label="Enregistrer"
          pending={action.pending}
          kind="form"
          onCancel={onDone}
        />
      </form>
    </Sheet>
  );
}
