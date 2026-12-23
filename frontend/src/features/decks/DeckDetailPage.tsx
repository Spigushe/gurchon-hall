import { useCallback, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CaretRightIcon, ClockCountdownIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { navigate } from "../../app/routes";
import { LoadingState } from "../../components/Loading";
import { Pill } from "../../components/Pill";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { Switch } from "../../components/Switch";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useConnectivity } from "../../offline/react";
import { DECK_STATUS_LABELS, plural } from "../../labels";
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
import { showsProxyAllowed } from "./showsProxyAllowed";
import { LiveDeckExport } from "./export/DeckExport";
import { vdbDeckUrl } from "./import/vdbLinks";
import { hasProxies } from "./stockServe/stockServeNeeds";
import { TakeFromStockSheet } from "./stockServe/TakeFromStockSheet";
import { DeckRefreshSheet } from "./vdb/DeckRefreshSheet";
import { refreshBlockedReason } from "./vdb/deckRefreshModel";
import { DeleteSharesNote } from "../share/DeleteSharesNote";
import { ShareButton, ShareOfflineHint } from "../share/ShareButton";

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
    if (!trimmed) return setInvalid("Le nom du deck est obligatoire.");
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
      <SheetHeader title="Modifier le deck" titleId={titleId} titleRef={titleRef} onClose={onClose} />
      <form
        onSubmit={submit}
        noValidate
        className="sheet-form"
        data-testid="deck-edit-form"
        aria-label="Modifier le deck"
      >
        <div className="field">
          <label htmlFor={`${formId}-name`}>Nom du deck</label>
          <input
            id={`${formId}-name`}
            className="underline-field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </div>
        <ArchetypeChips legend="Archétype" value={archetype} onChange={setArchetype} testIdPrefix="deck-edit-archetype" />
        <div className="field">
          <label htmlFor={`${formId}-notes`}>Notes</label>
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
          label="Proxies autorisés"
          hint="Deck compatible avec un tournoi qui les accepte"
          data-testid="deck-edit-proxy-allowed"
        />
        {/* D21 : un deck qui tient une carte empruntée se décoche quand même ; le retour rend l'autorisation. */}
        {!proxyAllowed && deck.borrowedCount > 0 && (
          <p className="hint" data-testid="deck-edit-borrowed-hint">
            {`Ce deck tient ${plural(deck.borrowedCount, "carte empruntée", "cartes empruntées")}. Au retour, un proxy reviendra dans le deck et l'autorisation de proxy lui sera rendue d'office.`}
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
            Enregistrer
          </Pill>
        </div>
      </form>
    </Sheet>
  );
}

/** « Mettre à jour depuis VDB » d'un deck lié (Lot 9, D3) : grisée hors connexion ou archivé, la raison dite dessous. */
function VdbRefreshButton({ deck, pending, onRefresh }: { deck: LocalDeck; pending: boolean; onRefresh: () => void }) {
  const online = useConnectivity();
  const blocked = refreshBlockedReason(deck, online);
  return (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={blocked !== null || pending}
      title={blocked ?? undefined}
      data-testid="deck-vdb-refresh"
      onClick={onRefresh}
    >
      Mettre à jour depuis VDB
    </button>
  );
}

/** Raison affichée sous les actions quand la mise à jour depuis VDB est grisée hors connexion. */
function VdbRefreshHint({ deck }: { deck: LocalDeck }) {
  const online = useConnectivity();
  if (deck.archivedAt !== null || online) return null;
  return (
    <p className="hint" data-testid="deck-vdb-refresh-offline">
      {refreshBlockedReason(deck, online)}
    </p>
  );
}

/**
 * Statut, archivage, modification, export et mise à jour depuis VDB : dans
 * l'en-tête au bureau (handoff `DECKS.md` d23), sous la composition au mobile.
 */
function DeckActions({
  deck,
  action,
  onEdit,
  onExport,
  onRefresh,
  onTakeFromStock,
  proxies,
}: {
  deck: LocalDeck;
  action: ReturnType<typeof useGuardedAction>;
  onEdit: () => void;
  onExport: () => void;
  onRefresh: () => void;
  onTakeFromStock: () => void;
  /** Le deck joue au moins un proxy. */
  proxies: boolean;
}) {
  const { actions } = useVtesOffline();
  const archived = deck.archivedAt !== null;
  return (
    <div className="deck-actions">
      <div className="confirm-row" role="group" aria-label="Actions sur le deck">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={archived || action.pending}
          data-testid="deck-edit"
          onClick={onEdit}
        >
          Modifier
        </button>
        {archived ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={action.pending}
            data-testid="deck-unarchive"
            onClick={() => void action.run(() => actions.archiveDeck(deck.key, false))}
          >
            Désarchiver
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={action.pending}
            data-testid="deck-archive"
            onClick={() => void action.run(() => actions.archiveDeck(deck.key, true))}
          >
            Archiver
          </button>
        )}
        {/* L'export ne modifie rien : il reste possible pour un deck archivé (Lot 9, P9). */}
        <button type="button" className="btn btn-secondary" data-testid="deck-export" onClick={onExport}>
          Exporter
        </button>
        {/* Un lien se crée en ligne, y compris pour un deck archivé (Lot 13, D2). */}
        <ShareButton deck={deck} />
        {deck.vdbDeckId && <VdbRefreshButton deck={deck} pending={action.pending} onRefresh={onRefresh} />}
        {/* Lot Import VDB (P7) : le deck entier, absent sans proxy ou archivé. */}
        {proxies && !archived && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={action.pending}
            data-testid="deck-take-stock"
            onClick={onTakeFromStock}
          >
            Prendre au stock
          </button>
        )}
        {/* P12 (étendu) : masqué sans proxy, il n'y a rien à assembler ; Lot 18, D17 : masqué
            aussi sur un deck archivé, qui ne s'assemble plus. La route reste ouverte. */}
        {proxies && !archived && (
          <Link to={{ name: "deckChecklist", key: deck.key }} className="btn btn-secondary" data-testid="deck-checklist-link">
            Checklist d'assemblage
          </Link>
        )}
      </div>
      {deck.vdbDeckId && <VdbRefreshHint deck={deck} />}
      <ShareOfflineHint deck={deck} testId="deck-share-offline" />
    </div>
  );
}

/**
 * Détail d'un deck (handoff Nocturne §4) : kicker + nom, verdict de légalité en
 * règle verticale accent, composition, actions.
 *
 * Écart au handoff : le menu overflow (48px, `ph-dots-three`) qui devait porter
 * statut / archivage / renommage est disproportionné pour la portée de ce lot
 * (un seul niveau d'actions, pas de sous-menu) ; ces actions restent des
 * boutons explicites sous la composition, comme au Lot 3 (`docs/lots/05-design-mobile/decisions.md`).
 * Seule l'action principale (« Ajouter des cartes ») est une pilule flottante.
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
  const { actions } = useVtesOffline();
  const lines = useLocalDeckCards(deck.key);
  const action = useGuardedAction();
  const isDesktop = useIsDesktop();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [taking, setTaking] = useState(false);
  const [pickerOpen, setPickerOpen] = usePickerOpen();
  const archived = deck.archivedAt !== null;

  const actionsBlock = (
    <DeckActions
      deck={deck}
      action={action}
      onEdit={() => setEditing(true)}
      onExport={() => setExporting(true)}
      onRefresh={() => setRefreshing(true)}
      onTakeFromStock={() => setTaking(true)}
      proxies={hasProxies(lines)}
    />
  );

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
                ← Decks
              </button>
              {" · "}
              <span data-testid="deck-status" data-status={deck.status}>
                Deck {DECK_STATUS_LABELS[deck.status].toLowerCase()}
              </span>
              <LentDeckNote deck={deck} />
              {" · "}
              <span data-testid="deck-discriminator">
                {deck.discriminator ? `#${deck.discriminator}` : "numéro à l'attribution"}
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
          {actionsBlock}
        </div>
      ) : (
        <>
          <BackRow label="Decks" onClick={() => navigate({ name: "decks" })} />

          <div>
            <p className="kicker">
              <span data-testid="deck-status" data-status={deck.status}>
                Deck {DECK_STATUS_LABELS[deck.status].toLowerCase()}
              </span>
              <LentDeckNote deck={deck} />
            </p>
            <h2 className="page-title" data-testid="deck-title">
              {deck.name}
            </h2>
            <p className="page-meta">{deckMeta(deck, archived, true)}</p>
            <DeckLegalityBadge deck={deck} lines={lines} />
          </div>
        </>
      )}

      {deck.pending && (
        <p className="row__pending" data-testid="pending-badge">
          <ClockCountdownIcon size={14} />
          En attente de synchronisation
        </p>
      )}
      {deck.notes && <p className="hint deck-notes">{deck.notes}</p>}
      {deck.vdbDeckId && (
        <p className="hint" data-testid="deck-vdb-link">
          Importé de VDB :{" "}
          <a href={vdbDeckUrl(deck.vdbDeckId)} target="_blank" rel="noopener noreferrer">
            {vdbDeckUrl(deck.vdbDeckId).replace(/^https:\/\//, "")}
          </a>
        </p>
      )}

      {archived && (
        <p className="hint" data-testid="deck-archived-note">
          Ce deck est archivé : il n'est plus modifiable. Désarchivez-le pour le changer. Un deck
          archivé garde ses exemplaires réservés dans la collection.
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
            <p className="kicker">Composition</p>
            <DeckComposition deck={deck} lines={lines} locked={archived} />
          </div>
          {!archived &&
            (pickerOpen ? (
              <aside className="deck-builder-aside" aria-label="Ajouter des cartes">
                <div className="deck-builder-aside__head">
                  <p className="kicker">Ajouter des cartes</p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label="Replier le picker"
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
                Ajouter des cartes
              </button>
            ))}
        </div>
      ) : (
        <>
          <DeckResults deckKey={deck.key} dense={false} />

          <div>
            <p className="kicker">Composition</p>
            <DeckComposition deck={deck} lines={lines} locked={archived} />
          </div>
          <SearchForDeckLink deck={deck} />
        </>
      )}

      {!isDesktop && actionsBlock}

      {archived && (
        <div>
          <p className="kicker">Supprimer le deck</p>
          <p className="hint">
            La suppression est définitive côté decks : la composition est figée et les exemplaires
            réservés sont rendus à la collection. L'historique des parties reste.
          </p>
          {confirmingDelete && deck.borrowedCount > 0 && (
            <p className="hint" role="alert" data-testid="deck-delete-borrowed">
              {`${plural(deck.borrowedCount, "carte empruntée", "cartes empruntées")} ${deck.borrowedCount > 1 ? "servent" : "sert"} ce deck : ${deck.borrowedCount > 1 ? "elles quittent" : "elle quitte"} le deck mais ${deck.borrowedCount > 1 ? "restent" : "reste"} dans « Mes prêts », jusqu'à leur retour.`}
            </p>
          )}
          {confirmingDelete && <DeleteSharesNote deck={deck} />}
          {confirmingDelete ? (
            <div className="confirm-row" role="group" aria-label="Confirmer la suppression">
              <button
                type="button"
                className="chip-action chip-action--accent"
                disabled={action.pending}
                data-testid="deck-delete-confirm"
                onClick={() =>
                  void action
                    .run(() => actions.deleteDeck(deck.key))
                    .then((done) => done && navigate({ name: "decks" }))
                }
              >
                Oui, supprimer ce deck
              </button>
              <button
                type="button"
                className="chip-action chip-action--neutral"
                disabled={action.pending}
                onClick={() => setConfirmingDelete(false)}
              >
                Garder
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-danger-text"
              disabled={action.pending}
              data-testid="deck-delete"
              onClick={() => setConfirmingDelete(true)}
            >
              <TrashIcon size={16} />
              Supprimer
            </button>
          )}
        </div>
      )}

      {!archived && !isDesktop && (
        <div className="floating-actions">
          <Pill onClick={() => setAdding(true)} data-testid="deck-card-add">
            <PlusIcon size={20} />
            Ajouter des cartes
          </Pill>
        </div>
      )}

      {editing && <DeckEditForm deck={deck} onClose={() => setEditing(false)} />}
      {exporting && <LiveDeckExport deck={deck} lines={lines} onClose={() => setExporting(false)} />}
      {refreshing && <DeckRefreshSheet deck={deck} onClose={() => setRefreshing(false)} />}
      {taking && <TakeFromStockSheet deck={deck} onClose={() => setTaking(false)} />}
      {!isDesktop && adding && <AddDeckCardForm deck={deck} onClose={() => setAdding(false)} />}
    </div>
  );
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

/** « archivé · toolbox · proxies autorisés » : les morceaux présents, sans séparateur orphelin. */
function deckMeta(deck: LocalDeck, archived: boolean, withDiscriminator: boolean): ReactNode {
  const parts: ReactNode[] = [];
  if (withDiscriminator) {
    parts.push(
      <span key="discriminator" data-testid="deck-discriminator">
        {deck.discriminator ? `#${deck.discriminator}` : "numéro à l'attribution"}
      </span>,
    );
  }
  if (archived) parts.push("archivé");
  if (deck.archetype) parts.push(DECK_ARCHETYPE_LABELS[deck.archetype]);
  if (showsProxyAllowed(deck)) {
    parts.push(
      <span key="proxy" data-testid="deck-proxy-allowed">
        proxies autorisés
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
        <LoadingState caption="Lecture du deck…" />
      </div>
    );
  }
  if (deck === null) {
    return (
      <div className="page" data-testid="deck-not-found">
        <h2 className="not-found__title">Deck introuvable</h2>
        <p className="not-found__body">
          Ce deck n'existe pas (ou plus) sur cet appareil. Si sa création vient d'être refusée,
          elle figure dans les opérations refusées.
        </p>
        <p>
          <Link to={{ name: "decks" }} className="btn-ghost">
            Retour aux decks →
          </Link>
        </p>
      </div>
    );
  }
  return <DeckView deck={deck} />;
}
