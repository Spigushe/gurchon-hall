import { useCallback, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CaretRightIcon, ClockCountdownIcon, PlusIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { navigate } from "../../app/routes";
import { LoadingState } from "../../components/Loading";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { Switch } from "../../components/Switch";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { LentDeckNote } from "../loans/LentMark";
import {
  DECK_ARCHETYPE_LABELS,
  useLocalDeck,
  useLocalDeckCards,
  useVtesOffline,
  type DeckArchetype,
  type DeckKey,
  type LocalDeck,
} from "../../offline/vtes";
import { AddDeckCardForm } from "./AddDeckCardForm";
import { ArchetypeChips } from "./ArchetypeChips";
import { DeckComposition } from "./DeckComposition";
import { SearchForDeckLink } from "./SearchForDeckLink";
import { DeckResults } from "./DeckResults";
import { DeckLegalityBadge } from "./DeckLegalityBadge";
import { DeckMenus, type DeckSheet } from "./DeckMenus";
import { showsProxyAllowed } from "./showsProxyAllowed";
import { LiveDeckExport } from "./export/DeckExport";
import { vdbDeckUrl } from "./import/vdbLinks";
import { hasProxies } from "./stockServe/stockServeNeeds";
import { TakeFromStockSheet } from "./stockServe/TakeFromStockSheet";
import { DeckRefreshSheet } from "./vdb/DeckRefreshSheet";
import { ShareSheet } from "../share/ShareSheet";
import { rich } from "../../i18n/rich";
import { t } from "../../i18n/translate";

/** Feuille « Modifier le deck » (handoff Nocturne) : nom, archétype, notes, autorisation de proxy. */
function DeckEditForm({ deck, onClose }: { deck: LocalDeck; onClose: () => void }) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const formId = useId();
  const titleId = `${formId}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState(deck.name);
  const [archetype, setArchetype] = useState<DeckArchetype | null>(deck.archetype);
  const [notes, setNotes] = useState(deck.notes ?? "");
  const [proxyAllowed, setProxyAllowed] = useState(deck.proxyAllowed);
  const [invalid, setInvalid] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setInvalid(t("decks.deckNameRequired"));
    setInvalid(null);
    // Seuls les champs modifiés partent : `null` explicite efface, absent ne touche pas.
    const patch: Parameters<typeof actions.updateDeck>[1] = {};
    if (trimmed !== deck.name) patch.name = trimmed;
    if (archetype !== deck.archetype) patch.archetype = archetype;
    if (notes.trim() !== (deck.notes ?? "")) patch.notes = notes.trim() || null;
    if (proxyAllowed !== deck.proxyAllowed) patch.proxyAllowed = proxyAllowed;
    if (Object.keys(patch).length === 0) return onClose();
    const done = await action.run(() => actions.updateDeck(deck.key, patch));
    if (done) onClose();
  };

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="deck-edit-sheet">
      <SheetHeader title={t("decks.editDeck")} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      <form
        onSubmit={submit}
        noValidate
        className="sheet-form"
        data-testid="deck-edit-form"
        aria-label={t("decks.editDeck")}
      >
        <div className="field">
          <label htmlFor={`${formId}-name`}>{t("decks.deckName")}</label>
          <input
            id={`${formId}-name`}
            className="underline-field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </div>
        <ArchetypeChips legend={t("decks.archetype")} value={archetype} onChange={setArchetype} testIdPrefix="deck-edit-archetype" />
        <div className="field">
          <label htmlFor={`${formId}-notes`}>{t("decks.notes")}</label>
          {/* Zone de texte : les notes d'un deck importé de VDB courent sur plusieurs lignes (Lot 9). */}
          <textarea
            id={`${formId}-notes`}
            className="underline-field"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            autoComplete="off"
          />
        </div>
        <Switch
          id={`${formId}-proxy-allowed`}
          checked={proxyAllowed}
          onChange={setProxyAllowed}
          label={t("decks.proxiesAllowed")}
          hint={t("decks.proxiesAllowedHint")}
          data-testid="deck-edit-proxy-allowed"
        />
        {/* D21 : un deck qui tient une carte empruntée se décoche quand même ; le retour rend l'autorisation. */}
        {!proxyAllowed && deck.borrowedCount > 0 && (
          <p className="hint" data-testid="deck-edit-borrowed-hint">
            {t("decks.editBorrowedHint", { count: deck.borrowedCount })}
          </p>
        )}
        {invalid && (
          <p className="error-text" role="alert">
            {invalid}
          </p>
        )}
        {action.error && (
          <p className="error-text" role="alert">
            {action.error}
          </p>
        )}
        <div className="sheet-form__footer">
          <Pill type="submit" disabled={action.pending} data-testid="deck-edit-submit">
            {t("decks.save")}
          </Pill>
        </div>
      </form>
    </Sheet>
  );
}

/**
 * Détail d'un deck (handoff Nocturne §4) : kicker + nom, verdict de légalité en
 * règle verticale accent, composition, actions.
 *
 * Les actions sont regroupées en trois menus, « Éditer », « Collection » et
 * « Partager » (`DeckMenus`, 2026-12-30) : dans l'en-tête au bureau, sous le titre
 * et la légalité au téléphone, où chacun ouvre une feuille. Le menu overflow
 * unique du handoff n'est pas repris. Seule l'action principale (« Ajouter des
 * cartes ») est une pilule flottante.
 *
 * Bureau (≥ 1024px, Lot 5bis étape 11, `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`
 * « d01 ») : même page, même logique, deux différences de présentation
 * seulement — l'en-tête devient un fil (« ← Decks · Deck complet · #0001 »), et
 * la composition rejoint le picker d'`AddDeckCardForm` (repliable depuis le
 * lot Affichage des decks) au lieu de la pilule flottante + feuille pleine du
 * mobile. La légalité est la même pastille aux deux largeurs
 * (`DeckLegalityBadge`, `DECKS.md` d23, v1.2.2) : à côté de la méta au bureau,
 * sous la méta au téléphone, son détail (motifs, cartes bannies, alertes)
 * s'ouvrant au survol ou au toucher ; aucun recalcul manuel.
 */
function DeckView({ deck }: { deck: LocalDeck }) {
  const lines = useLocalDeckCards(deck.key);
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const [adding, setAdding] = useState(false);
  // Une seule feuille d'action à la fois ; le menu qui l'ouvre s'est refermé.
  const [sheet, setSheet] = useState<DeckSheet | null>(null);
  const closeSheet = () => setSheet(null);
  const [pickerOpen, setPickerOpen] = usePickerOpen();
  const archived = deck.archivedAt !== null;

  const menus = <DeckMenus deck={deck} lines={lines} action={action} open={setSheet} proxies={hasProxies(lines)} />;

  return (
    <div
      className={archived ? "page" : "page page--with-floating"}
      data-testid="deck-page"
      data-deck-key={deck.key}
    >
      {isDesktop ? (
        <div className="deck-builder-header">
          <div>
            <p className="kicker">
              <button type="button" className="btn-text" onClick={() => navigate({ name: "decks" })}>
                {t("decks.backArrowDecks")}
              </button>
              {" · "}
              <span data-testid="deck-status" data-status={deck.status}>
                {kickerStatus(deck)}
              </span>
              <LentDeckNote deck={deck} />
              {" · "}
              <span data-testid="deck-discriminator">
                {deck.discriminator ? `#${deck.discriminator}` : t("decks.numberPending")}
              </span>
            </p>
            <h2 className="page-title" data-testid="deck-title">
              {deck.name}
            </h2>
            <div className="deck-builder-meta">
              <p className="page-meta">{deckMeta(deck, archived, false)}</p>
              <DeckLegalityBadge deck={deck} lines={lines} />
            </div>
          </div>
          {menus}
        </div>
      ) : (
        <>
          <BackRow label={t("decks.decksTitle")} onClick={() => navigate({ name: "decks" })} />

          <div>
            <p className="kicker">
              <span data-testid="deck-status" data-status={deck.status}>
                {kickerStatus(deck)}
              </span>
              <LentDeckNote deck={deck} />
            </p>
            <h2 className="page-title" data-testid="deck-title">
              {deck.name}
            </h2>
            <p className="page-meta">{deckMeta(deck, archived, true)}</p>
            <DeckLegalityBadge deck={deck} lines={lines} />
          </div>

          {menus}
        </>
      )}

      {deck.pending && (
        <p className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          {t("decks.pendingSync")}
        </p>
      )}
      {deck.notes && <p className="hint deck-notes">{deck.notes}</p>}
      {deck.vdbDeckId && (
        <p className="hint" data-testid="deck-vdb-link">
          {rich("decks.importedFromVdb", {
            a: (url) => (
              <a href={vdbDeckUrl(deck.vdbDeckId!)} target="_blank" rel="noopener noreferrer">
                {url}
              </a>
            ),
            url: vdbDeckUrl(deck.vdbDeckId).replace(/^https:\/\//, ""),
          })}
        </p>
      )}

      {archived && (
        <p className="hint" data-testid="deck-archived-note">
          {t("decks.archivedNote")}
        </p>
      )}

      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}

      {isDesktop ? (
        <div className="deck-builder-columns" data-testid="deck-builder-columns">
          <div className="deck-builder-main">
            <p className="kicker">{t("decks.composition")}</p>
            <DeckComposition deck={deck} lines={lines} locked={archived} />
          </div>
          {!archived &&
            (pickerOpen ? (
              <aside className="deck-builder-aside" aria-label={t("decks.addCards")}>
                <div className="deck-builder-aside__head">
                  <p className="kicker">{t("decks.addCards")}</p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={t("decks.collapsePicker")}
                    aria-expanded="true"
                    data-testid="deck-picker-collapse"
                    onClick={() => setPickerOpen(false)}
                  >
                    <CaretRightIcon size={16} />
                  </button>
                </div>
                <AddDeckCardForm deck={deck} />
              </aside>
            ) : (
              <button
                type="button"
                className="btn btn-secondary deck-builder-aside__open"
                aria-expanded="false"
                data-testid="deck-picker-expand"
                onClick={() => setPickerOpen(true)}
              >
                <PlusIcon size={16} />
                {t("decks.addCards")}
              </button>
            ))}
        </div>
      ) : (
        <>
          <DeckResults deckKey={deck.key} dense={false} />

          <div>
            <p className="kicker">{t("decks.composition")}</p>
            <DeckComposition deck={deck} lines={lines} locked={archived} />
          </div>
          <SearchForDeckLink deck={deck} />
        </>
      )}

      {!archived && !isDesktop && (
        <div className="floating-actions">
          <Pill onClick={() => setAdding(true)} data-testid="deck-card-add">
            <PlusIcon size={20} />
            {t("decks.addCards")}
          </Pill>
        </div>
      )}

      <DeckActionSheet deck={deck} lines={lines} sheet={sheet} onClose={closeSheet} />
      {!isDesktop && adding && <AddDeckCardForm deck={deck} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** La feuille de l'action choisie dans un menu. */
function DeckActionSheet({
  deck,
  lines,
  sheet,
  onClose,
}: {
  deck: LocalDeck;
  lines: ReturnType<typeof useLocalDeckCards>;
  sheet: DeckSheet | null;
  onClose: () => void;
}) {
  switch (sheet) {
    case "edit":
      return <DeckEditForm deck={deck} onClose={onClose} />;
    case "export":
      return <LiveDeckExport deck={deck} lines={lines} onClose={onClose} />;
    case "share":
      return <ShareSheet deck={deck} onClose={onClose} />;
    case "refresh":
      return <DeckRefreshSheet deck={deck} onClose={onClose} />;
    case "take":
      return <TakeFromStockSheet deck={deck} onClose={onClose} />;
    default:
      return null;
  }
}

const PICKER_OPEN_KEY = "gurchon-hall:deck-picker-open";

/**
 * Picker du deckbuilder bureau ouvert ou replié (P9 du lot Affichage des
 * decks), mémorisé sur l'appareil. `localStorage` peut manquer ou lever
 * (navigation privée, stockage bloqué) : le picker reste alors ouvert par
 * défaut, et le choix ne vaut que pour la page.
 */
function usePickerOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => {
    try {
      return window.localStorage.getItem(PICKER_OPEN_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    try {
      window.localStorage.setItem(PICKER_OPEN_KEY, String(next));
    } catch {
      // Préférence de confort : sans stockage, elle ne survit pas au rechargement.
    }
  }, []);
  return [open, setOpen];
}

/** Status heading of the deck page. */
function kickerStatus(deck: LocalDeck): string {
  return deck.status === "active" ? t("decks.kickerActive") : t("decks.kickerDraft");
}

/** « archivé · toolbox · proxies autorisés » : les morceaux présents, sans séparateur orphelin. */
function deckMeta(deck: LocalDeck, archived: boolean, withDiscriminator: boolean): ReactNode {
  const parts: ReactNode[] = [];
  if (withDiscriminator) {
    parts.push(
      <span key="discriminator" data-testid="deck-discriminator">
        {deck.discriminator ? `#${deck.discriminator}` : t("decks.numberPending")}
      </span>,
    );
  }
  if (archived) parts.push(t("decks.archived"));
  if (deck.archetype) parts.push(DECK_ARCHETYPE_LABELS[deck.archetype]);
  if (showsProxyAllowed(deck)) {
    parts.push(
      <span key="proxy" data-testid="deck-proxy-allowed">
        {t("decks.proxiesAllowedInline")}
      </span>,
    );
  }
  return parts.flatMap((part, index) => (index === 0 ? [part] : [" · ", part]));
}

/** Détail d'un deck, adressé par sa clé stable (`ref:<uuid>` ou `id:<n>`). */
export function DeckDetailPage({ deckKey }: { deckKey: DeckKey }) {
  // `undefined` : pas encore lu ; `null` : introuvable.
  const deck = useLocalDeck(deckKey);
  if (deck === undefined) {
    return (
      <div className="page">
        <LoadingState caption={t("decks.readingDeck")} />
      </div>
    );
  }
  if (deck === null) {
    return (
      <div className="page" data-testid="deck-not-found">
        <h2 className="not-found__title">{t("decks.deckNotFound")}</h2>
        <p className="not-found__body">
          {t("decks.deckNotFoundBody")}
        </p>
        <p>
          <Link to={{ name: "decks" }} className="btn-ghost">
            {t("decks.backToDecks")}
          </Link>
        </p>
      </div>
    );
  }
  return <DeckView deck={deck} />;
}
