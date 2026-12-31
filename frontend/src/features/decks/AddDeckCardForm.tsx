import { useId, useRef, useState, type FormEvent } from "react";
import { Kbd } from "../../components/Kbd";
import { LanguageChips } from "../../components/LanguageChips";
import { Pill } from "../../components/Pill";
import { RefusalMessage } from "../../components/RefusalMessage";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useKeyboardShortcuts } from "../../components/useKeyboardShortcuts";
import { CATEGORY_LABELS, cardLabel, cardSetLabel } from "../../labels";
import { useVtesOffline, type CardRow, type LocalDeck } from "../../offline/vtes";
import { CardPicker } from "../catalog/CardPicker";
import { InlineEditorHold } from "../games/InlineEditorHold";
import { BorrowedField } from "../loans/BorrowedField";
import { ChosenCardImage } from "../catalog/ChosenCardImage";
import { SearchForDeckLink } from "./SearchForDeckLink";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { useAddDeckCard } from "./useAddDeckCard";
import { rich } from "../../i18n/rich";
import { t } from "../../i18n/translate";

type CardCategory = CardRow["category"];

interface Chosen {
  cardId: number;
  label: string;
  category: CardCategory;
  imageUrl: string | null;
  /** Extensions où la carte a été imprimée (Lot 4), pour choisir l'exemplaire précis. */
  cardSetIds: number[];
  /** Extension de la dernière version de la carte (D2a), calculée par le serveur. */
  latestCardSetId: number;
}

/** « Disponible en collection : 2 exemplaires · 1 empruntée · 1 proxy » (C45). */
const availabilityText = (available: number, borrowed: number, proxies: number) =>
  [
    t("decks.availableInCollection", { count: available }),
    borrowed > 0 ? t("decks.borrowedAdjective", { count: borrowed }) : null,
    proxies > 0 ? t("decks.proxyCount", { count: proxies }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** Sans autorisation de proxy, les copies se partagent entre possédées et empruntées (C42). */
function noProxyText(copies: number, borrowed: number): string {
  if (borrowed === 0) {
    return t("decks.noProxyAllOwned", { count: copies });
  }
  const owned = copies - borrowed;
  if (owned === 0) return t("decks.noProxyOnlyBorrowed", { count: borrowed });
  return t("decks.noProxyMixed", {
    owned: t("decks.ownedCopyCount", { count: owned }),
    lent: t("decks.borrowedCardCount", { count: borrowed }),
  });
}

/**
 * Ajoute une carte au deck depuis le **catalogue entier**, pas seulement la
 * collection (Lot 5, picker fusionné de `CardPicker` et de l'ancien
 * formulaire limité au stock) : une carte non possédée peut entrer dans le
 * deck, en proxy pur ou par acquisition d'une partie des exemplaires (Lot 4b).
 *
 * `copies` distingue combien d'exemplaires entrent dans la ligne du deck ;
 * quand le deck autorise les proxies, un second compteur (« déjà possédées »)
 * dit combien sont de vrais exemplaires — le reste (`copies − possédées`) est
 * proxy. Sans autorisation de proxy, tout est possédé : le compteur est
 * verrouillé à `copies`. Les exemplaires manquants pour atteindre le nombre
 * possédé sont acquis (`acquiredQuantity`), au-delà de ce qui est déjà
 * disponible en collection pour cette carte, cette langue et cette extension,
 * une fois déduites les allocations des autres decks vivants
 * (`useAvailableStock`, même comptabilité que le serveur, §6 de CLAUDE.md).
 *
 * Deux présentations d'une **même** logique de champ (état, validation,
 * soumission), choisies par `useIsDesktop()` (Lot 5bis, étape 11,
 * `docs/lots/05bis-design-bureau/handoff/DESKTOP.md` « d01 ») :
 * - mobile (< 1024px, inchangé depuis le Lot 5) : écran plein (`Sheet`), une
 *   carte à la fois — le picker se referme dès qu'une carte est choisie
 *   (`CardPicker` démonté, remplacé par la ligne « Carte : … · Changer ») ;
 * - bureau (≥ 1024px) : rendu nu dans la colonne de droite du Deckbuilder
 *   (`deck-builder-picker`), sans panier — chaque ajout part immédiatement en
 *   file (`actions.saveDeckCard`), exactement comme sur mobile. Le picker
 *   reste **affiché en permanence** (`CardPicker` ne se démonte jamais,
 *   `clearOnSelect={false}`) et la carte choisie est mise en avant dans un
 *   bloc dédié (image, décompte, steppers) au-dessus des résultats, avec une
 *   légende de raccourcis en pied.
 *
 * `onClose` n'a de sens qu'en mobile (fermeture de la feuille) : en bureau, le
 * formulaire est toujours monté par `DeckDetailPage`, sans jamais se fermer.
 */
export function AddDeckCardForm({ deck, onClose }: { deck: LocalDeck; onClose?: () => void }) {
  const { actions } = useVtesOffline();
  const languages = useLanguageOptions();
  const cardSets = useCardSetOptions();
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pickerColumnRef = useRef<HTMLDivElement>(null);

  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [category, setCategory] = useState<CardCategory>("library");
  const categoryName = `${formId}-category`;
  const [invalid, setInvalid] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  // Toute la logique de la ligne (copies, possédées, proxies, acquisition,
  // stock disponible) vit dans `useAddDeckCard`, qui ne connaît pas ce picker.
  const line = useAddDeckCard(deck, chosen);
  const {
    languageCode,
    setLanguageCode,
    setCardSetId,
    effectiveCardSetId,
    askExtension,
    copies,
    changeCopies,
    possessed,
    setOwned,
    borrowed,
    proxyQuantity,
    acquired,
    available,
    inDeck,
  } = line;

  const pick = (card: CardRow) => {
    setChosen({
      cardId: card.id,
      label: cardLabel(card),
      category: card.category,
      imageUrl: card.imageUrl,
      cardSetIds: card.cardSetIds,
      latestCardSetId: card.latestCardSetId,
    });
    line.reset();
    setInvalid(null);
    setSaved(null);
  };

  const clearChosen = () => {
    setChosen(null);
    setCardSetId(null);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setSaved(null);
    if (!chosen) return setInvalid(t("decks.pickCardFirst"));
    const refusal = line.validationError();
    if (refusal) return setInvalid(refusal);
    const input = line.input();
    if (!input) return;
    setInvalid(null);
    const who = `${chosen.label} (${languageCode})`;
    const lentNotice = line.borrowedNotice();
    const done = await action.run(() => actions.saveDeckCard(deck.key, input));
    if (!done) return;
    const added = t("decks.addedToDeck", { card: who, count: copies });
    setSaved([added, lentNotice].filter(Boolean).join(" "));
    setChosen(null);
    line.reset();
  };

  const setName = (id: number) => cardSets.byId.get(id)?.fullName || cardSets.byId.get(id)?.abbrev || t("decks.setNumber", { id });

  const cardSetOptionLabel = (id: number) =>
    cardSets.byId.has(id) ? cardSetLabel(cardSets.byId.get(id)!) : t("decks.setNumber", { id });

  /**
   * Navigation `↑↓` (bureau seulement) : déplace le focus réel parmi les
   * éléments marqués `data-nav-item` (le bouton « Ajouter » de la carte
   * choisie, puis chaque option du picker) — pas d'état de surbrillance
   * séparé à resynchroniser, le focus DOM porte déjà l'information utile aux
   * lecteurs d'écran comme au clavier.
   */
  const moveNav = (direction: 1 | -1) => {
    const root = pickerColumnRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-nav-item]"));
    if (items.length === 0) return;
    const activeIndex = items.indexOf(document.activeElement as HTMLElement);
    const nextIndex =
      activeIndex === -1
        ? direction === 1
          ? 0
          : items.length - 1
        : Math.min(Math.max(activeIndex + direction, 0), items.length - 1);
    items[nextIndex]?.focus();
  };

  // Raccourcis du picker bureau (DESKTOP.md « d01 ») : `/` focalise la
  // recherche, `↑↓` parcourent (recherche comprise : la navigation reste
  // active pendant la frappe, seul moyen d'atteindre les résultats au clavier
  // sans souris), `+ −` ajustent la quantité de la carte choisie, `Échap` vide
  // la sélection courante. `↵` n'a pas de binding dédié : sur le bouton
  // « Ajouter » (focusable, `type="submit"`) comme sur une option du picker
  // (un `<button>`), Entrée déclenche déjà le comportement natif (clic, donc
  // soumission ou sélection) — dupliquer ce chemin ouvrirait deux façons de
  // déclencher la même action.
  useKeyboardShortcuts(
    [
      {
        keys: ["/"],
        onTrigger: (event) => {
          event.preventDefault();
          searchInputRef.current?.focus();
        },
        allowInEditableTarget: true,
        legend: t("decks.shortcutSearchCard"),
      },
      { keys: ["arrowup"], onTrigger: () => moveNav(-1), allowInEditableTarget: true, legend: t("decks.shortcutBrowseCards") },
      { keys: ["arrowdown"], onTrigger: () => moveNav(1), allowInEditableTarget: true, legend: t("decks.shortcutBrowseCards") },
      { keys: ["+"], onTrigger: () => chosen && changeCopies(copies + 1), legend: t("decks.shortcutCopies") },
      { keys: ["-"], onTrigger: () => chosen && changeCopies(copies - 1), legend: t("decks.shortcutCopies") },
      {
        keys: ["escape"],
        onTrigger: () => chosen && clearChosen(),
        allowInEditableTarget: true,
        legend: t("decks.shortcutChangeCard"),
      },
    ],
    { enabled: isDesktop },
  );

  // Onglets Crypte / Bibliothèque (P9 du lot Affichage des decks), Bibliothèque
  // par défaut, sans « Toutes » ; mêmes onglets au bureau et dans la feuille.
  const categoryTabs = (
    <fieldset className="seg" aria-label={t("decks.cardCategory")} data-testid="deck-card-form-category">
      {(["crypt", "library"] as const).map((value) => (
        <label key={value} className="seg__option">
          <input
            type="radio"
            name={categoryName}
            checked={category === value}
            onChange={() => setCategory(value)}
            data-testid={`deck-card-form-category-${value}`}
          />
          {CATEGORY_LABELS[value]}
        </label>
      ))}
    </fieldset>
  );

  const languageAndExtensionFields = chosen && (
    <>
      <LanguageChips legend={t("decks.language")} value={languageCode} onChange={setLanguageCode} options={languages} />

      {askExtension && (
        <div className="field">
          <label htmlFor={`${formId}-set`}>{t("decks.set")}</label>
          <select
            id={`${formId}-set`}
            className="underline-field"
            value={effectiveCardSetId ?? chosen.latestCardSetId}
            onChange={(event) => setCardSetId(Number(event.target.value))}
            data-testid="deck-card-form-card-set"
          >
            {chosen.cardSetIds.map((id) => (
              <option key={id} value={id}>
                {cardSetOptionLabel(id)}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );

  const copiesFields = chosen && (
    <>
      <Stepper label={t("decks.copiesInDeck")} value={copies} onChange={changeCopies} min={1} />

      {deck.proxyAllowed && <Stepper label={t("decks.alreadyOwned")} value={possessed} onChange={setOwned} min={0} max={copies} />}
      <BorrowedField
        testId="deck-card-form-borrowed"
        options={line.borrowedOptions}
        value={borrowed}
        max={Math.min(line.lendable, copies)}
        onChange={line.setBorrowed}
        languageCode={languageCode}
        cardSetId={effectiveCardSetId}
        setName={setName}
        onPick={(option) => {
          line.setLanguageCode(option.languageCode);
          line.setCardSetId(option.cardSetId);
        }}
      />
      {deck.proxyAllowed ? (
        <p className="hint" data-testid="deck-card-form-availability">
          {available === undefined
            ? t("decks.readingAvailability")
            : availabilityText(available, borrowed, proxyQuantity)}
        </p>
      ) : (
        <p className="hint" data-testid="deck-card-form-no-proxy">
          {noProxyText(copies, borrowed)}
        </p>
      )}

      {acquired > 0 && (
        <p className="hint" data-testid="deck-card-form-acquire">
          {t("decks.notYetInCollection", { count: acquired })}
        </p>
      )}
    </>
  );

  const feedback = (
    <>
      {invalid && (
        <p className="error-text" role="alert" data-testid="deck-card-form-error">
          {invalid}
        </p>
      )}
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-card-form-error">
          <RefusalMessage message={action.error} />
        </p>
      )}
      <p className="feedback-text" aria-live="polite" data-testid="deck-card-form-feedback">
        {saved}
      </p>
    </>
  );

  if (isDesktop) {
    return (
      <div className="deck-builder-picker" data-testid="deck-builder-picker" ref={pickerColumnRef}>
        <form
          onSubmit={submit}
          noValidate
          className="deck-builder-form"
          data-testid="deck-card-form"
          aria-label={t("decks.addCardToDeck")}
        >
          {categoryTabs}
          <CardPicker
            onSelect={pick}
            selectedCardId={chosen?.cardId ?? null}
            clearOnSelect={false}
            searchInputRef={searchInputRef}
            category={category}
          />
          <SearchForDeckLink deck={deck} desktop />

          {chosen && <InlineEditorHold />}
          {chosen && (
            <div className="deck-card-form-selected" data-testid="deck-card-form-selected">
              <ChosenCardImage card={chosen} cardSetId={effectiveCardSetId} />
              <div className="deck-card-form-selected__body">
                <div className="deck-card-form-selected__title">
                  <p className="row__name">{chosen.label}</p>
                  {/* Même geste que « Changer » du mobile ; `Échap` fait la même chose. */}
                  <button
                    type="button"
                    className="btn-text"
                    aria-keyshortcuts="Escape"
                    data-testid="deck-card-form-clear"
                    onClick={clearChosen}
                  >
                    {t("decks.change")}
                    <Kbd>{t("decks.escapeKey")}</Kbd>
                  </button>
                </div>
                <p className="hint">
                  {t("decks.chosenMeta", {
                    category: CATEGORY_LABELS[chosen.category],
                    available: available === undefined ? "…" : available,
                    inDeck,
                  })}
                </p>

                {languageAndExtensionFields}
                {copiesFields}

                <button
                  type="submit"
                  className="btn btn-primary"
                  data-nav-item
                  data-testid="deck-card-form-submit"
                  disabled={action.pending}
                  aria-keyshortcuts="Enter"
                >
                  {t("decks.add")}
                  <Kbd>↵</Kbd>
                </button>
              </div>
            </div>
          )}

          {feedback}
        </form>

        <p className="deck-builder-shortcuts" data-testid="deck-builder-shortcuts">
          <span>
            <Kbd hidden={false}>↑↓</Kbd> {t("decks.keyBrowse")}
          </span>
          <span>
            <Kbd hidden={false}>+ −</Kbd> {t("decks.keyQuantity")}
          </span>
          <span>
            <Kbd hidden={false}>↵</Kbd> {t("decks.keyAdd")}
          </span>
          <span>
            <Kbd hidden={false}>{t("decks.escapeKey")}</Kbd> {t("decks.keyClear")}
          </span>
        </p>
      </div>
    );
  }

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={() => onClose?.()} data-testid="deck-card-form-sheet">
      <SheetHeader
        kicker={deck.name}
        title={t("decks.add")}
        titleId={titleId}
        titleRef={titleRef}
        onClose={() => onClose?.()}
      />
      <form
        onSubmit={submit}
        noValidate
        className="sheet-form"
        data-testid="deck-card-form"
        aria-label={t("decks.addCardToDeck")}
      >
        {chosen ? (
          <div className="chosen-row" data-testid="deck-card-form-chosen">
            <ChosenCardImage card={chosen} cardSetId={effectiveCardSetId} enlargeable />
            <span>
              {rich("decks.chosenCard", { b: (text) => <strong>{text}</strong>, card: chosen.label })}
            </span>
            <button type="button" className="btn-text" onClick={clearChosen}>
              {t("decks.change")}
            </button>
          </div>
        ) : (
          <>
            {categoryTabs}
            <CardPicker onSelect={pick} category={category} />
          </>
        )}
        {chosen && (
          <p className="hint" data-testid="deck-card-form-in-deck">
            {t("decks.inDeck", { total: inDeck })}
          </p>
        )}

        {chosen && (
          <>
            {languageAndExtensionFields}
            {copiesFields}
          </>
        )}

        {feedback}

        <div className="sheet-form__footer">
          <Pill type="submit" disabled={action.pending || !chosen} data-testid="deck-card-form-submit">
            {t("decks.addToDeck")}
          </Pill>
          <p className="floating-hint">{t("decks.savedLocally")}</p>
        </div>
      </form>
    </Sheet>
  );
}
