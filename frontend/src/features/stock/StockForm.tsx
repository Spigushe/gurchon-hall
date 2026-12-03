import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { LanguageChips } from "../../components/LanguageChips";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet, SheetFooter, SheetHeader } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { CATEGORY_LABELS, cardLabel, cardSetLabel, plural } from "../../labels";
import { useConnectivity } from "../../offline/react";
import { useVtesOffline, type CardRow, type InventoryKey, type LocalStockEntry } from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { ChosenCardImage } from "../catalog/ChosenCardImage";
import { useCardSetOptions } from "./useCardSetOptions";
import { useCardsById } from "./useCardsById";
import { useLanguageOptions } from "./useLanguageOptions";

const MAX_INT = 2_147_483_647;

interface Chosen {
  cardId: number;
  label: string;
  /** Extensions où la carte a été imprimée (Lot 4), pour choisir l'exemplaire précis. */
  cardSetIds: number[];
  /** Extension de la dernière version de la carte (D2a), calculée par le serveur. */
  latestCardSetId: number;
  /** Image générique de la carte (miroir), repli de l'art de l'extension ; `null` quand le miroir ne la connaît pas. */
  imageUrl: string | null;
}

/**
 * Rangement que le formulaire écrit quand il modifie une entrée existante
 * (Lot 14, D1) : une ligne de la Collection réunit plusieurs rangements, et le
 * formulaire n'en change qu'un à la fois, jamais le total. Le choix du
 * rangement dans le formulaire est à D2.
 */
export interface StockFormScope {
  /** Rangement à désigner dans l'opération ; `undefined` pour « Non rangé » (forme d'avant le lot). */
  inventory: InventoryKey | undefined;
  /** Nom du rangement écrit. */
  name: string;
  /** Total possédé de la ligne, tous rangements confondus. */
  total: number;
  /** L'entrée existe dans ce rangement (sinon il n'y a rien à retirer). */
  exists: boolean;
}

/**
 * Saisie d'une entrée de collection (une ligne par carte, langue et extension).
 *
 * Présentée en écran poussé (`Sheet`, handoff Nocturne « Modifier une entrée »),
 * tab bar visible. La suppression d'une entrée vit ici et non plus dans la liste ;
 * le proxy n'apparaît pas : il est une propriété du deck depuis le Lot 4.
 *
 * L'écriture passe par `actions.saveStock` : elle est rangée dans IndexedDB et
 * la main est rendue tout de suite, sans attendre le réseau. La charge utile
 * d'un upsert porte l'**état complet** voulu : quantité et notes partent
 * ensemble, sans quoi un champ omis reprendrait sa valeur par défaut.
 *
 * L'extension identifie l'impression précise (Lot 4) : à 0 exemplaire (une
 * carte entrée uniquement pour être jouée en proxy, non possédée), elle est
 * fixée à la dernière version de la carte sans poser la question (D2a,
 * `docs/lots/04-inventaire/plan.md`) ; dès qu'on possède au moins un exemplaire,
 * l'utilisateur choisit l'impression parmi celles du catalogue.
 */
export function StockForm({
  editing,
  scope,
  onDone,
}: {
  /** Entrée à modifier ; `null` pour une saisie neuve. */
  editing: LocalStockEntry | null;
  /** Rangement de l'entrée modifiée ; absent : « Non rangé ». */
  scope?: StockFormScope;
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  const online = useConnectivity();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isDesktop = useIsDesktop();
  const [confirming, setConfirming] = useState(false);

  // L'entrée modifiée n'a que son identifiant : l'image générique se lit dans le miroir (Lot 13, D4).
  const editedCards = useCardsById(editing ? [editing.cardId] : []);
  const [chosen, setChosen] = useState<Chosen | null>(() => chosenOf(editing));
  const [languageCode, setLanguageCode] = useState(editing?.languageCode ?? "FR");
  const [cardSetId, setCardSetId] = useState<number | null>(editing?.cardSetId ?? null);
  const [quantity, setQuantity] = useState(editing?.quantityOwned ?? 1);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [invalid, setInvalid] = useState<string | null>(null);
  const languageOptions = languages.some((language) => language.code === languageCode)
    ? languages
    : [...languages, { code: languageCode, label: languageCode }];
  const [saved, setSaved] = useState<string | null>(null);

  const owned = Number.isInteger(quantity) && quantity >= 0 ? quantity : null;
  // D2a : une entrée à 0 exemplaire (proxy pur, carte non possédée) prend la
  // dernière version de la carte sans qu'on le demande. Le choix de
  // l'extension ne s'affiche donc que dès qu'on possède au moins un exemplaire.
  const askExtension = !editing && chosen !== null && owned !== 0;
  const effectiveCardSetId = askExtension ? cardSetId : (chosen?.latestCardSetId ?? cardSetId);

  const pick = (card: CardRow) => {
    setChosen({
      cardId: card.id,
      label: cardLabel(card),
      cardSetIds: card.cardSetIds,
      latestCardSetId: card.latestCardSetId,
      imageUrl: card.imageUrl,
    });
    setCardSetId(card.latestCardSetId);
    setInvalid(null);
    setSaved(null);
  };

  const runSubmit = async () => {
    setSaved(null);
    if (!chosen) return setInvalid("Choisissez une carte dans la recherche.");
    if (owned === null || owned > MAX_INT) {
      return setInvalid("Le nombre d'exemplaires est un entier, 0 ou plus.");
    }
    if (effectiveCardSetId === null) return setInvalid("Choisissez une extension.");
    setInvalid(null);
    const done = await action.run(() =>
      actions.saveStock({
        cardId: chosen.cardId,
        languageCode,
        cardSetId: effectiveCardSetId,
        quantityOwned: owned,
        notes: notes.trim() === "" ? null : notes.trim(),
        inventory: writtenInventory(editing, scope),
      }),
    );
    if (!done) return;
    setSaved(
      `${chosen.label} (${languageCode}) : ${plural(owned, "exemplaire")} enregistré${owned > 1 ? "s" : ""}` +
        (online ? "." : " sur cet appareil, à synchroniser au retour du réseau."),
    );
    if (editing) {
      onDone();
    } else {
      setChosen(null);
      setCardSetId(null);
      setQuantity(1);
      setNotes("");
    }
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSubmit();
  };

  const remove = async () => {
    if (!editing) return;
    const done = await action.run(() =>
      actions.removeStock(editing.cardId, editing.languageCode, editing.cardSetId, scope?.inventory),
    );
    if (done) onDone();
  };

  const cardSetOptionLabel = (id: number) =>
    cardSets.byId.has(id) ? cardSetLabel(cardSets.byId.get(id)!) : `Extension n° ${id}`;
  const who = chosen ? `${chosen.label} (${languageCode})` : "";

  return (
    <Sheet
      titleId={titleId}
      titleRef={titleRef}
      onClose={onDone}
      variant="pushed"
      onPrimaryAction={() => void runSubmit()}
      data-testid="stock-form-sheet"
    >
      <StockFormHeading isDesktop={isDesktop} editing={editing} label={chosen?.label} titleId={titleId} titleRef={titleRef} onDone={onDone} />
      <form
        onSubmit={onFormSubmit}
        noValidate
        className="sheet-form"
        data-testid="stock-form"
        aria-label={editing ? "Modifier une entrée de collection" : "Ajouter à la collection"}
      >
        {!isDesktop && <MobileTitle editing={editing} label={chosen?.label} titleId={titleId} titleRef={titleRef} />}

        {!editing &&
          (chosen ? (
            <div className="chosen-row" data-testid="stock-form-card">
              <span>
                Carte : <strong>{chosen.label}</strong>
              </span>
              <button
                type="button"
                className="btn-text"
                onClick={() => {
                  setChosen(null);
                  setCardSetId(null);
                }}
              >
                Changer
              </button>
            </div>
          ) : (
            <CardPicker onSelect={pick} />
          ))}

        <ScopeHint editing={editing} scope={scope} />

        {chosen && (
          <div className="stock-form-image" data-testid="stock-form-image">
            <ChosenCardImage
              card={{
                cardId: chosen.cardId,
                label: chosen.label,
                imageUrl: chosen.imageUrl ?? editedCards?.get(chosen.cardId)?.imageUrl ?? null,
              }}
              cardSetId={effectiveCardSetId}
              enlargeable={!isDesktop}
            />
          </div>
        )}

        <div className="field">
          <LanguageChips
            legend="Langue"
            value={languageCode}
            onChange={setLanguageCode}
            options={languageOptions}
            disabled={editing !== null}
          />
          {editing && <p className="hint">Pour changer de langue ou d'extension, ajoutez une autre entrée.</p>}
        </div>

        <ExtensionField
          formId={formId}
          editing={editing}
          chosen={askExtension ? chosen : null}
          cardSetId={cardSetId}
          onChange={setCardSetId}
          optionLabel={cardSetOptionLabel}
        />

        <Stepper
          label="Exemplaires possédés"
          value={quantity}
          onChange={setQuantity}
          min={0}
        />

        {!editing && chosen && owned === 0 && (
          <p className="hint" data-testid="stock-form-proxy-hint">
            Non possédée : enregistrée sous sa dernière édition, pour être jouée en proxy si le deck
            l'autorise.
          </p>
        )}

        <NotesField
          formId={formId}
          notes={notes}
          setNotes={setNotes}
          editing={isRemovable(editing, scope)}
          confirming={confirming}
          setConfirming={setConfirming}
          pending={action.pending}
          who={who}
          onRemove={() => void remove()}
        />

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
        <p className="feedback-text" aria-live="polite" data-testid="stock-form-feedback">
          {saved}
        </p>

        <StockFormFooter isDesktop={isDesktop} editing={editing !== null} pending={action.pending} onCancel={onDone} />
      </form>
    </Sheet>
  );
}

/** Rangement que l'écriture désigne : celui de l'entrée modifiée ; une saisie neuve va dans « Non rangé ». */
function writtenInventory(editing: LocalStockEntry | null, scope: StockFormScope | undefined) {
  return editing ? scope?.inventory : undefined;
}

/** « Retirer » n'est proposé que pour une entrée qui existe dans le rangement écrit. */
function isRemovable(editing: LocalStockEntry | null, scope: StockFormScope | undefined): boolean {
  return editing !== null && (scope?.exists ?? true);
}

/** Dit quel rangement le formulaire modifie, quand la ligne a des exemplaires ailleurs ou rien ici (D1). */
function ScopeHint({ editing, scope }: { editing: LocalStockEntry | null; scope: StockFormScope | undefined }) {
  if (!editing || !scope || (scope.total === editing.quantityOwned && scope.exists)) return null;
  return (
    <p className="hint" data-testid="stock-form-scope">
      Ce formulaire modifie les exemplaires de « {scope.name} » : {plural(editing.quantityOwned, "exemplaire")} sur{" "}
      {scope.total} au total.
    </p>
  );
}

/** La carte d'une entrée existante, telle que le formulaire la montre. */
function chosenOf(editing: LocalStockEntry | null): Chosen | null {
  if (!editing) return null;
  return {
    cardId: editing.cardId,
    label: editing.cardName ?? `Carte n° ${editing.cardId}`,
    cardSetIds: [editing.cardSetId],
    latestCardSetId: editing.cardSetId,
    imageUrl: null,
  };
}

/** Bureau : en-tête de feuille ; mobile : ligne de retour (le titre est dans le formulaire). */
function StockFormHeading({
  isDesktop,
  editing,
  label,
  titleId,
  titleRef,
  onDone,
}: {
  isDesktop: boolean;
  editing: LocalStockEntry | null;
  label: string | undefined;
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onDone: () => void;
}) {
  return isDesktop ? (
    <>
      <SheetHeader
        kicker={editing ? "Modifier une entrée" : undefined}
        title={
          editing ? (
            <span data-testid="stock-form-card">{label}</span>
          ) : (
            "Ajouter à la collection"
          )
        }
        titleId={titleId}
        titleRef={titleRef}
        onClose={onDone}
      />
      {editing?.category && <p className="page-meta">{CATEGORY_LABELS[editing.category]}</p>}
    </>
  ) : (
    <BackRow label="Collection" onClick={onDone} />
  );
}

/** Titre mobile, dans le formulaire : la carte modifiée, ou « Ajouter à la collection ». */
function MobileTitle({
  editing,
  label,
  titleId,
  titleRef,
}: {
  editing: LocalStockEntry | null;
  label: string | undefined;
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  return editing ? (
    <div>
      <p className="kicker">Modifier une entrée</p>
      <h2
        id={titleId}
        ref={titleRef}
        tabIndex={-1}
        className="sheet__title sheet__title--large"
        data-testid="stock-form-card"
      >
        {label}
      </h2>
      {editing.category && <p className="page-meta">{CATEGORY_LABELS[editing.category]}</p>}
    </div>
  ) : (
    <h2 id={titleId} ref={titleRef} tabIndex={-1} className="sheet__title sheet__title--large">
      Ajouter à la collection
    </h2>
  );
}

/** Extension : figée pour une entrée existante, au choix pour une carte possédée (D2a). */
function ExtensionField({
  formId,
  editing,
  chosen,
  cardSetId,
  onChange,
  optionLabel,
}: {
  formId: string;
  editing: LocalStockEntry | null;
  /** La carte dont on choisit l'impression ; `null` quand la question ne se pose pas. */
  chosen: Chosen | null;
  cardSetId: number | null;
  onChange: (id: number) => void;
  optionLabel: (id: number) => string;
}) {
  return (
    <>
      {editing && (
        <div className="field">
          <label htmlFor={`${formId}-set`}>Extension</label>
          <select
            id={`${formId}-set`}
            className="underline-field"
            value={editing.cardSetId}
            disabled
            data-testid="stock-form-card-set"
          >
            <option value={editing.cardSetId}>{optionLabel(editing.cardSetId)}</option>
          </select>
        </div>
      )}

      {chosen && (
        <div className="field">
          <label htmlFor={`${formId}-set`}>Extension</label>
          <select
            id={`${formId}-set`}
            className="underline-field"
            value={cardSetId ?? chosen.latestCardSetId}
            onChange={(event) => onChange(Number(event.target.value))}
            data-testid="stock-form-card-set"
          >
            {chosen.cardSetIds.map((id) => (
              <option key={id} value={id}>
                {optionLabel(id)}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}

/** Notes de l'entrée, et pour une entrée existante, son retrait avec confirmation. */
function NotesField({
  formId,
  notes,
  setNotes,
  editing,
  confirming,
  setConfirming,
  pending,
  who,
  onRemove,
}: {
  formId: string;
  notes: string;
  setNotes: (notes: string) => void;
  editing: boolean;
  confirming: boolean;
  setConfirming: (confirming: boolean) => void;
  pending: boolean;
  who: string;
  onRemove: () => void;
}) {
  return (
    <div className="field">
      <div className="section-head">
        <label htmlFor={`${formId}-notes`}>Notes</label>
        {editing && !confirming && (
          <button
            type="button"
            className="btn-danger-text"
            disabled={pending}
            aria-label={`Supprimer ${who}`}
            data-testid="stock-entry-delete"
            onClick={() => setConfirming(true)}
          >
            <TrashIcon size={16} />
            Retirer
          </button>
        )}
      </div>
      <textarea
        id={`${formId}-notes`}
        className="underline-field"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        autoComplete="off"
      />
      {editing && confirming && (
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
    </div>
  );
}

function StockFormFooter({
  isDesktop,
  editing,
  pending,
  onCancel,
}: {
  isDesktop: boolean;
  editing: boolean;
  pending: boolean;
  onCancel: () => void;
}) {
  return isDesktop ? (
    <SheetFooter
      onCancel={onCancel}
      primaryLabel={editing ? "Enregistrer" : "Ajouter à la collection"}
      primaryDisabled={pending}
      primaryTestId="stock-form-submit"
    />
  ) : (
    <div className="sheet-form__footer">
      <Pill type="submit" disabled={pending} data-testid="stock-form-submit">
        {editing ? "Enregistrer" : "Ajouter à la collection"}
      </Pill>
      <p className="floating-hint">Enregistré sur cet appareil, envoyé au prochain réseau</p>
    </div>
  );
}
