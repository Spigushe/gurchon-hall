import { useId, useRef, useState } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { LanguageChips } from "../../components/LanguageChips";
import { RefusalMessage } from "../../components/RefusalMessage";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { cardLabel, cardSetLabel } from "../../labels";
import {
  useCardUsage,
  useLocalDeckCards,
  useLocalDecks,
  useLocalStock,
  useVtesOffline,
  type DeckKey,
  type LocalDeck,
  type SearchableCard,
} from "../../offline/vtes";
import { useAvailableStock } from "../decks/useAvailableStock";
import { InventoryField } from "../stock/InventoryField";
import { useDefaultCardLanguage } from "../stock/useCardLanguageChoice";
import { useInventoryChoice, type InventoryChoice } from "../stock/useInventoryChoice";
import { useLanguageOptions } from "../stock/useLanguageOptions";
import { splitCopies } from "../decks/useAddDeckCard";
import { BorrowedField } from "../loans/BorrowedField";
import { availableBorrowed, printingOptions, useBorrowedChoice } from "../loans/borrowedPick";
import { buildAddOperation, stockFreeFor, type AddChoice, type AddPlan } from "./addOperation";
import type { SearchPageModel } from "./useSearchPage";
import { hasMessage, t } from "../../i18n/translate";

/**
 * Feuille d'ajout de Chercher (D2, P10 ; handoff 36 à 38, d19) : vers un deck,
 * vers la collection, ou les deux. L'effet est dit avant l'envoi, un refus
 * local s'affiche au même endroit, et rien n'attend le réseau : l'écriture
 * part dans la file. Au bureau, la même feuille devient le panneau latéral
 * (`Sheet`), validé par `⌘↵`.
 */

export interface AddedNotice {
  cardId: number;
  added: number;
  message: string;
}

const CHOICES: Array<{ id: AddChoice; label: string; submit: string }> = [
  { id: "deck", label: t("search.choiceDeck"), submit: t("search.submitDeck") },
  { id: "collection", label: t("search.choiceCollection"), submit: t("search.submitCollection") },
  { id: "both", label: t("search.choiceBoth"), submit: t("search.submitBoth") },
];

const NO_DECK = "id:0" as DeckKey;

/** « Vous en aurez 6 en anglais (KoT) » : la langue en toutes lettres, le code sinon. */
function inLanguage(code: string): string {
  const key = `search.language${code}`;
  return hasMessage(key) ? t(key) : t("search.languageCode", { code });
}

/** Langue et extension de départ : l'entrée de collection la mieux fournie, sinon la dernière version dans la langue par défaut du compte. */
function initialPrinting(item: SearchableCard, copies: ReadonlyArray<{ languageCode: string; cardSetId: number; quantityOwned: number }>, defaultLanguage: string) {
  const best = [...copies].sort((a, b) => b.quantityOwned - a.quantityOwned)[0];
  return best ? { languageCode: best.languageCode, cardSetId: best.cardSetId } : { languageCode: defaultLanguage, cardSetId: item.card.latestCardSetId };
}

const deckOptionLabel = (deck: LocalDeck) => `${deck.name}${deck.discriminator ? `#${deck.discriminator}` : ""}`;

function ChoiceSwitch({ choice, onChange, decksAvailable }: { choice: AddChoice; onChange: (choice: AddChoice) => void; decksAvailable: boolean }) {
  return (
    <div className="segmented segmented--wide" role="radiogroup" aria-label={t("search.addTo")}>
      {CHOICES.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={choice === option.id}
          disabled={option.id !== "collection" && !decksAvailable}
          className={choice === option.id ? "segmented__item segmented__item--on" : "segmented__item"}
          onClick={() => onChange(option.id)}
          data-testid={`search-add-target-${option.id}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EffectBlock({ plan, error }: { plan: AddPlan; error: string | null }) {
  if (error || !plan.ok) {
    return (
      <p className="add-error" role="alert" data-testid="search-add-error">
        <WarningCircleIcon size={16} aria-hidden="true" />
        <RefusalMessage message={error ?? (plan.ok ? "" : plan.error)} />
      </p>
    );
  }
  return (
    <div className="notice-block" data-testid="search-add-effect">
      <p className="notice-block__title">{plan.effect}</p>
      <p>{plan.detail}</p>
    </div>
  );
}

type AddModel = ReturnType<typeof useAddSheet>;

/** Langue et extension de l'impression visée, deck choisi, quantités, et le plan qui en découle. */
function useAddSheet(page: SearchPageModel, item: SearchableCard) {
  const decks = useLocalDecks({ state: "active" });
  const usage = useCardUsage(item.card.id);
  const inventory = useInventoryChoice();
  const target = page.deck && page.deck.archivedAt === null ? page.deck.key : null;
  const [choice, setChoice] = useState<AddChoice>(target ? "deck" : "collection");
  // Seul « Collection » choisit son rangement : « Les deux » acquiert dans celui du deck (« Non rangé »).
  const inventoryKey = choice === "collection" ? inventory.chosen?.key : undefined;
  const inventoryArg = choice === "collection" ? inventory.arg : undefined;
  // L'état complet qu'écrit « Ajouter à la collection » est celui du rangement choisi (« Non rangé » par défaut) : c'est de lui qu'on part.
  const entries = useLocalStock({ inventory: inventoryKey });
  const [deckKey, setDeckKey] = useState<DeckKey | null>(target);
  const [printing, setPrinting] = useState<{ languageCode: string; cardSetId: number } | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [possessed, setPossessed] = useState(0);
  const borrowed = useBorrowedChoice(item.card.id);

  const copies = usage?.copies ?? [];
  const defaultLanguage = useDefaultCardLanguage();
  const { languageCode, cardSetId } = printing ?? initialPrinting(item, copies, defaultLanguage);
  const effectiveDeckKey = deckKey ?? decks?.[0]?.key ?? null;
  const deck = decks?.find((candidate) => candidate.key === effectiveDeckKey) ?? null;
  const lines = useLocalDeckCards(effectiveDeckKey ?? NO_DECK);
  const available = useAvailableStock(item.card.id, languageCode, cardSetId, effectiveDeckKey ?? undefined);
  const existing = lines?.find((line) => line.cardId === item.card.id && line.languageCode === languageCode && line.cardSetId === cardSetId);
  const owned =
    (entries ?? []).find(
      (entry) => entry.cardId === item.card.id && entry.languageCode === languageCode && entry.cardSetId === cardSetId,
    )?.quantityOwned ?? 0;
  const named = inventoryArg !== undefined && inventory.chosen ? inventory.chosen.name : null;
  const printed = { language: inLanguage(languageCode), set: page.setsById.get(cardSetId)?.abbrev ?? cardSetId };
  const where = named === null ? t("search.where", printed) : t("search.whereNamed", { ...printed, inventory: named });
  // Rien n'est jugé avant d'avoir lu les decks, la collection et le stock disponible :
  // sinon « Choisissez un deck » s'afficherait le temps d'une lecture.
  const ready =
    decks !== undefined && usage !== undefined && entries !== undefined && (choice === "collection" || available !== undefined);
  const deckContext = deck ? { key: deck.key, proxyAllowed: deck.proxyAllowed } : null;
  const lendable = printingOptions(borrowed.options, { languageCode, cardSetId });
  const plan = buildAddOperation(
    choice,
    { cardId: item.card.id, languageCode, cardSetId, quantity, possessed, lent: borrowed.lent, lendable, available, owned, inventory: inventoryArg, existing, deck: deckContext },
    where,
  );

  return {
    decks,
    inventory,
    choice,
    setChoice,
    effectiveDeckKey,
    setDeckKey,
    deck,
    languageCode,
    cardSetId,
    choosePrinting: (next: Partial<{ languageCode: string; cardSetId: number }>) => setPrinting({ languageCode, cardSetId, ...next }),
    quantity,
    changeQuantity: (next: number) => {
      setQuantity(Math.max(1, next));
      setPossessed((current) => Math.min(current, Math.max(1, next)));
    },
    possessed,
    setPossessed,
    borrowed,
    lendable: availableBorrowed(lendable),
    available,
    stockFree: stockFreeFor({ available, existing }),
    existing,
    owned,
    ready,
    plan,
  };
}

/** « Rangement » : seulement pour « Collection », et tant que le compte n'a que « Non rangé », rien à choisir. */
function InventorySection({ choice, show }: { choice: InventoryChoice; show: boolean }) {
  if (!show || !choice.hasChoice) return null;
  return <InventoryField choice={choice} testId="search-add-inventory" />;
}

function DeckField({ model }: { model: AddModel }) {
  if (model.choice === "collection") return null;
  return (
    <label className="field">
      <span className="field__label">{t("search.deckField")}</span>
      <select className="underline-field" value={model.effectiveDeckKey ?? ""} onChange={(event) => model.setDeckKey(event.target.value as DeckKey)} data-testid="search-add-deck">
        {(model.decks ?? []).map((candidate) => (
          <option key={candidate.key} value={candidate.key}>
            {deckOptionLabel(candidate)}
          </option>
        ))}
      </select>
      <span className="filter-help">{t("search.archivedNotOffered")}</span>
    </label>
  );
}

function PrintingFields({ model, page, item }: { model: AddModel; page: SearchPageModel; item: SearchableCard }) {
  const languages = useLanguageOptions();
  return (
    <>
      <LanguageChips legend={t("search.languageLegend")} value={model.languageCode} onChange={(code) => model.choosePrinting({ languageCode: code })} options={languages} />
      <label className="field">
        <span className="field__label">{t("search.setField")}</span>
        <select className="underline-field" value={model.cardSetId} onChange={(event) => model.choosePrinting({ cardSetId: Number(event.target.value) })} data-testid="search-add-card-set">
          {item.card.cardSetIds.map((id) => {
            const option = page.setsById.get(id);
            return (
              <option key={id} value={id}>
                {option ? cardSetLabel(option) : t("search.setNumber", { id })}
              </option>
            );
          })}
        </select>
      </label>
    </>
  );
}

const QUANTITY_LABELS: Record<AddChoice, string> = {
  deck: t("search.quantityDeck"),
  collection: t("search.quantityCollection"),
  both: t("search.quantityBought"),
};

function quantityHelp(model: AddModel): string {
  const helps: Record<AddChoice, () => string> = {
    collection: () => t("search.helpAddsToOwned", { count: model.owned }),
    both: () =>
      model.existing?.proxyQuantity ? t("search.helpDeckProxies", { total: model.existing.proxyQuantity }) : t("search.helpNoProxy"),
    deck: () => (model.existing ? t("search.helpAlreadyInDeck", { total: model.existing.quantity }) : ""),
  };
  return helps[model.choice]();
}

/** « Dont empruntées » (D34), pour « Deck » seulement : une acquisition ou la collection n'empruntent rien. */
function BorrowedSection({ model, page }: { model: AddModel; page: SearchPageModel }) {
  if (model.choice !== "deck" || !model.deck) return null;
  const { borrowed, lendable, quantity, stockFree, deck } = model;
  const split = splitCopies({
    copies: quantity,
    owned: Math.min(model.possessed, stockFree),
    lent: borrowed.lent,
    lendable,
    proxyAllowed: deck.proxyAllowed,
  });
  return (
    <BorrowedField
      testId="search-add-borrowed"
      options={borrowed.options}
      value={split.borrowed}
      max={Math.min(lendable, quantity)}
      onChange={borrowed.setLent}
      languageCode={model.languageCode}
      cardSetId={model.cardSetId}
      setName={(id) => page.setsById.get(id)?.fullName || page.setsById.get(id)?.abbrev || t("search.setNumber", { id })}
      onPick={(option) => model.choosePrinting({ languageCode: option.languageCode, cardSetId: option.cardSetId })}
    />
  );
}

function QuantityFields({ model }: { model: AddModel }) {
  const { quantity, possessed, stockFree } = model;
  const askPossessed = model.choice === "deck" && model.deck?.proxyAllowed === true;
  return (
    <>
      <div data-testid="search-add-copies">
        <Stepper label={QUANTITY_LABELS[model.choice]} value={quantity} min={1} onChange={model.changeQuantity} />
        <p className="filter-help">{quantityHelp(model)}</p>
      </div>
      {askPossessed && (
        <div data-testid="search-add-possessed">
          <Stepper label={t("search.possessed")} value={Math.min(possessed, quantity, stockFree)} min={0} max={Math.min(quantity, stockFree)} onChange={model.setPossessed} />
          <p className="filter-help">{model.available === undefined ? t("search.readingStock") : t("search.availableInStock", { count: stockFree })}</p>
        </div>
      )}
    </>
  );
}

export function AddSheet({
  page,
  item,
  onClose,
  onAdded,
}: {
  page: SearchPageModel;
  item: SearchableCard;
  onClose: () => void;
  onAdded: (notice: AddedNotice) => void;
}) {
  const { actions } = useVtesOffline();
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const action = useGuardedAction();
  const model = useAddSheet(page, item);
  const { plan, choice, ready } = model;

  const submit = async () => {
    if (!ready || !plan.ok) return;
    const { operation } = plan;
    const done = await action.run(() =>
      operation.kind === "stock" ? actions.saveStock(operation.input) : actions.saveDeckCard(operation.deckKey, operation.input),
    );
    if (!done) return;
    const addedKeys = { deck: "search.addedDeck", collection: "search.addedCollection", both: "search.addedBoth" } as const;
    const added = t(addedKeys[choice], { card: cardLabel(item.card), added: plan.added, deck: model.deck?.name ?? "" });
    onAdded({ cardId: item.card.id, added: plan.added, message: [added, plan.notice].filter(Boolean).join(" ") });
    onClose();
  };

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} onPrimaryAction={() => void submit()} className="add-sheet" data-testid="search-add-sheet">
      <SheetHeader kicker={t("search.addKicker")} title={cardLabel(item.card)} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      <ChoiceSwitch choice={choice} onChange={model.setChoice} decksAvailable={model.decks === undefined || model.decks.length > 0} />
      <DeckField model={model} />
      <InventorySection choice={model.inventory} show={choice === "collection"} />
      <PrintingFields model={model} page={page} item={item} />
      <QuantityFields model={model} />
      <BorrowedSection model={model} page={page} />
      {ready ? (
        <EffectBlock plan={plan} error={action.error} />
      ) : (
        <p className="hint" aria-busy="true">
          {t("search.readingCollection")}
        </p>
      )}
      <div className="sheet-form__footer add-sheet__footer">
        <button type="button" className="pill pill--compact" onClick={() => void submit()} disabled={!ready || !plan.ok || action.pending} data-testid="search-add-submit" aria-keyshortcuts="Meta+Enter Control+Enter">
          {CHOICES.find((option) => option.id === choice)!.submit}
        </button>
        <p className="filter-help">{t("search.savedLocally")}</p>
      </div>
    </Sheet>
  );
}
