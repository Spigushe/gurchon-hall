import { useId, useRef, useState, type FormEvent } from "react";
import { LanguageChips } from "../../components/LanguageChips";
import { Sheet } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { cardLabel, cardSetLabel } from "../../labels";
import { useConnectivity } from "../../offline/react";
import { useVtesOffline, type CardRow, type InventoryKey } from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { ChosenCardImage } from "../catalog/ChosenCardImage";
import { InventoryField } from "./InventoryField";
import { NotesField } from "./NotesField";
import { MobileTitle, SheetActions, SheetHeading } from "./StockFormParts";
import { useCardLanguageChoice } from "./useCardLanguageChoice";
import { useCardSetOptions } from "./useCardSetOptions";
import { useInventoryChoice } from "./useInventoryChoice";
import { useLanguageOptions } from "./useLanguageOptions";
import { t } from "../../i18n";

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

/** The confirmation sentence: in a chosen storage or not, synced or kept on the device. */
function savedMessage(
  params: { card: string; language: string; count: number },
  storage: string | undefined,
  online: boolean,
): string {
  if (storage === undefined) return t(online ? "stock.savedOnline" : "stock.savedOffline", params);
  return t(online ? "stock.savedOnlineIn" : "stock.savedOfflineIn", { ...params, storage });
}

/**
 * Création d'une entrée de collection (une ligne par carte, langue et extension).
 *
 * Présentée en écran poussé (`Sheet`, handoff Nocturne « Ajouter à la
 * collection »), tab bar visible. Depuis le Lot 14 (D2), la modification d'une
 * ligne existante est la feuille d'une ligne (`StockLineSheet`) : ce formulaire ne
 * fait que créer. Le champ « Rangement » est « Non rangé » par défaut, ou le
 * rangement que la Collection filtre (`inventory`) ; « Non rangé » s'omet de
 * l'opération, qui garde alors la forme d'avant le lot.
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
export function StockForm({ inventory, onDone }: { inventory?: InventoryKey; onDone: () => void }) {
  const { actions } = useVtesOffline();
  const online = useConnectivity();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const choice = useInventoryChoice(inventory);
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const isDesktop = useIsDesktop();

  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [languageCode, setLanguageCode] = useCardLanguageChoice();
  const [cardSetId, setCardSetId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [invalid, setInvalid] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const owned = Number.isInteger(quantity) && quantity >= 0 ? quantity : null;
  // D2a : une entrée à 0 exemplaire (proxy pur, carte non possédée) prend la
  // dernière version de la carte sans qu'on le demande. Le choix de
  // l'extension ne s'affiche donc que dès qu'on possède au moins un exemplaire.
  const askExtension = chosen !== null && owned !== 0;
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
    if (!chosen) return setInvalid(t("stock.chooseCardError"));
    if (owned === null || owned > MAX_INT) {
      return setInvalid(t("stock.copiesError"));
    }
    if (effectiveCardSetId === null) return setInvalid(t("stock.chooseSetError"));
    setInvalid(null);
    const done = await action.run(() =>
      actions.saveStock({
        cardId: chosen.cardId,
        languageCode,
        cardSetId: effectiveCardSetId,
        quantityOwned: owned,
        notes: notes.trim() === "" ? null : notes.trim(),
        inventory: choice.arg,
      }),
    );
    if (!done) return;
    const storage = choice.arg !== undefined ? choice.chosen?.name : undefined;
    setSaved(savedMessage({ card: chosen.label, language: languageCode, count: owned }, storage, online));
    setChosen(null);
    setCardSetId(null);
    setQuantity(1);
    setNotes("");
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSubmit();
  };

  const title = t("stock.addToCollection");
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
        title={title}
        backLabel={t("stock.collection")}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onDone}
      />
      <form
        onSubmit={onFormSubmit}
        noValidate
        className="sheet-form"
        data-testid="stock-form"
        aria-label={title}
      >
        {!isDesktop && <MobileTitle title={title} titleId={titleId} titleRef={titleRef} />}

        <div data-tour="stock-form-card">
        {chosen ? (
          <div className="chosen-row" data-testid="stock-form-card">
            <span>
              {t("stock.cardLabel")} <strong>{chosen.label}</strong>
            </span>
            <button
              type="button"
              className="btn-text"
              onClick={() => {
                setChosen(null);
                setCardSetId(null);
              }}
            >
              {t("stock.change")}
            </button>
          </div>
        ) : (
          <CardPicker onSelect={pick} />
        )}
        </div>

        <InventoryField choice={choice} testId="stock-form-inventory" />

        {chosen && (
          <div className="stock-form-image" data-testid="stock-form-image">
            <ChosenCardImage
              card={{ cardId: chosen.cardId, label: chosen.label, imageUrl: chosen.imageUrl }}
              cardSetId={effectiveCardSetId}
              enlargeable={!isDesktop}
            />
          </div>
        )}

        <div className="field" data-tour="stock-form-language">
          <LanguageChips legend={t("stock.language")} value={languageCode} onChange={setLanguageCode} options={languages} />
        </div>

        {askExtension && (
          <div className="field">
            <label htmlFor={`${formId}-set`}>{t("stock.set")}</label>
            <select
              id={`${formId}-set`}
              className="underline-field"
              value={cardSetId ?? chosen.latestCardSetId}
              onChange={(event) => setCardSetId(Number(event.target.value))}
              data-testid="stock-form-card-set"
            >
              {chosen.cardSetIds.map((id) => (
                <option key={id} value={id}>
                  {cardSets.byId.has(id) ? cardSetLabel(cardSets.byId.get(id)!) : t("stock.setNumber", { id })}
                </option>
              ))}
            </select>
          </div>
        )}

        <div data-tour="stock-form-quantity">
          <Stepper label={t("stock.ownedCopies")} value={quantity} onChange={setQuantity} min={0} />
        </div>

        {chosen && owned === 0 && (
          <p className="hint" data-testid="stock-form-proxy-hint">
            {t("stock.proxyHint")}
          </p>
        )}

        <NotesField value={notes} onChange={setNotes} />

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

        <SheetActions
          isDesktop={isDesktop}
          label={t("stock.addToCollection")}
          pending={action.pending}
          kind="form"
          onCancel={onDone}
        />
      </form>
    </Sheet>
  );
}
