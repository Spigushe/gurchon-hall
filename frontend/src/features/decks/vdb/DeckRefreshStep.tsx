import { useEffect, useMemo, useRef, useState } from "react";
import { LoadingState } from "../../../components/Loading";
import { RefusalMessage } from "../../../components/RefusalMessage";
import { useGuardedAction } from "../../../components/useGuardedAction";
import { useConnectivity } from "../../../offline/react";
import {
  readDeck,
  readDeckCards,
  useLocalDeck,
  useLocalDeckCards,
  useVtesOffline,
  type DeckKey,
  type LocalDeck,
  type LocalDeckCard,
} from "../../../offline/vtes";
import {
  decklistFromVdbDeck,
  matchDecklist,
  planDeckRefresh,
  type CardIndex,
  type DeckRefreshChoices,
  type DecklistMatch,
} from "../import";
import { useDefaultCardLanguage } from "../../stock/useCardLanguageChoice";
import { vdbDeckUrl } from "../import/vdbLinks";
import { StockServeForm } from "../stockServe/StockServeForm";
import { withStockServe } from "../stockServe/stockServeNeeds";
import { borrowedCount } from "../stockServe/stockServeLabels";
import type { StockServePlan } from "../stockServe/stockServeTypes";
import { useStockServe } from "../stockServe/useStockServe";
import {
  CHANGE_KIND_LABELS,
  VDB_REFRESH_ARCHIVED_MESSAGE,
  VDB_REFRESH_OFFLINE_MESSAGE,
  changeDetail,
  refreshEffectText,
  refreshReport,
} from "./deckRefreshModel";
import { ImportFooter } from "./ImportFooter";
import { ImportReportDetails } from "./ImportReportDetails";
import { useReadVdbDeck, type VdbDeckRead } from "./useReadVdbDeck";
import { t } from "../../../i18n/translate";

/** Exemplaires pris à la collection, par carte, selon le plan du formulaire (vide tant que la collection n'est pas lue). */
const takenByCard = (serve: StockServePlan | null): Map<number, number> =>
  new Map((serve?.cards ?? []).map((card) => [card.cardId, card.taken.reduce((sum, item) => sum + item.count, 0)]));

/** Exemplaires empruntés qui entrent, par carte, selon le même plan. */
const borrowedByCard = (serve: StockServePlan | null): Map<number, number> =>
  new Map((serve?.cards ?? []).map((card) => [card.cardId, borrowedCount(card)]));

const choicesOf = (deck: LocalDeck, index: CardIndex, languageCode: string): DeckRefreshChoices => ({
  languageCode,
  proxyAllowed: deck.proxyAllowed,
  cardOf: (cardId) => index.byId.get(cardId),
});

/**
 * Les changements carte par carte, dans l'ordre du plan (ajoutées, augmentées,
 * diminuées, refaites, retirées). `taken` : exemplaires que le formulaire de
 * service prend à la collection, par carte, pour que le détail suive les compteurs.
 */
function ChangeList({
  plan,
  taken,
  borrowed,
}: {
  plan: ReturnType<typeof planDeckRefresh>;
  taken: ReadonlyMap<number, number>;
  borrowed: ReadonlyMap<number, number>;
}) {
  if (plan.empty) return null;
  return (
    <ul className="deck-refresh__changes" data-testid="deck-refresh-changes">
      {plan.changes.map((change) => (
        <li
          key={change.cardId}
          className={`deck-refresh__change deck-refresh__change--${change.kind}`}
          data-testid="deck-refresh-change"
          data-kind={change.kind}
          data-card-id={change.cardId}
        >
          <span className="deck-refresh__kind">{CHANGE_KIND_LABELS[change.kind]}</span>{" "}
          <span className="deck-refresh__what">
            <span className="deck-refresh__card">{change.label}</span>
            <span className="deck-refresh__detail"> — {changeDetail(change, taken.get(change.cardId) ?? 0, borrowed.get(change.cardId) ?? 0)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Le plan lu sur la liste vivante du deck, puis « Appliquer ». Le plan affiché
 * suit le miroir ; à « Appliquer », il est recalculé sur le deck relu dans la
 * base (A3), si bien qu'une ligne changée entre-temps ne part pas périmée.
 */
function RefreshPlanView({
  deck,
  lines,
  vdbDeck,
  index,
  onDone,
  onCancel,
}: {
  deck: LocalDeck;
  lines: LocalDeckCard[];
  vdbDeck: VdbDeckRead;
  index: CardIndex;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { db, actions } = useVtesOffline();
  const action = useGuardedAction();
  const match: DecklistMatch = useMemo(() => matchDecklist(decklistFromVdbDeck(vdbDeck).lines, index), [vdbDeck, index]);
  const languageCode = useDefaultCardLanguage();
  const plan = useMemo(() => planDeckRefresh(lines, match.cards, choicesOf(deck, index, languageCode)), [lines, match, deck, index, languageCode]);
  const serve = useStockServe(plan.needs, plan.otherProxies);

  const apply = async () => {
    const done = await action.run(async () => {
      const current = await readDeck(db, deck.key);
      if (!current) throw new Error(t("decks.deckGone"));
      const currentLines = await readDeckCards(db, deck.key);
      const fresh = planDeckRefresh(currentLines, match.cards, choicesOf(current, index, languageCode));
      // La collection est relue ici : le service se recalcule sur le stock de cet instant (P5).
      const servePlan = await serve.planNow({ needs: fresh.needs, otherProxies: fresh.otherProxies });
      await actions.refreshDeck(deck.key, withStockServe(fresh, servePlan));
    });
    if (done) onDone();
  };

  return (
    <>
      <p className="quote-block" data-testid="deck-refresh-effect">
        {refreshEffectText(plan)}
      </p>
      <ChangeList plan={plan} taken={takenByCard(serve.plan)} borrowed={borrowedByCard(serve.plan)} />
      <StockServeForm needs={plan.needs} state={serve} />
      {match.unmatched.length > 0 && <ImportReportDetails report={refreshReport(match)} format="vdb-api" />}
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-refresh-apply-error">
          <RefusalMessage message={action.error} />
        </p>
      )}
      <ImportFooter
        label={plan.empty ? t("decks.nothingToUpdate") : t("decks.apply")}
        disabled={plan.empty || action.pending}
        onClick={() => void apply()}
        onCancel={onCancel}
        hint={plan.empty ? undefined : t("decks.writtenLocally")}
        testId="deck-refresh-apply"
      />
    </>
  );
}

/** Lit le deck chez VDB une fois à l'ouverture, en ligne seulement ; « Réessayer » relance après un refus. */
function useVdbDeckOnce(vdbDeckId: string | null, enabled: boolean, preloaded: VdbDeckRead | null) {
  const reader = useReadVdbDeck();
  const [vdbDeck, setVdbDeck] = useState<VdbDeckRead | null>(preloaded);
  const requested = useRef<string | null>(null);

  const read = async (id: string) => {
    requested.current = id;
    const result = await reader.read(id);
    if (result) setVdbDeck(result);
  };

  useEffect(() => {
    // Un deck déjà lu par l'écran d'import (P8) n'est pas relu.
    if (preloaded !== null || !enabled || vdbDeckId === null || requested.current === vdbDeckId) return;
    void read(vdbDeckId);
    // `read` change à chaque rendu ; la garde `requested` suffit à ne lire qu'une fois.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, vdbDeckId, preloaded]);

  return { vdbDeck, state: reader.state, retry: () => vdbDeckId !== null && void read(vdbDeckId) };
}

/** Ce que l'étape montre avant le plan : deck absent, archivé, hors ligne, lecture, refus. */
function RefreshBlocked({ message, testId }: { message: string; testId: string }) {
  return (
    <p className="quote-block" data-testid={testId}>
      {message}
    </p>
  );
}

/**
 * Mise à jour d'un deck lié depuis VDB (Lot 9, D3, écran 4) : lit le deck chez
 * VDB par le serveur (en ligne seulement), montre les changements par carte et
 * le passage en préparation selon les règles de P7, puis « Appliquer » range
 * toutes les écritures en une transaction de la file (A4).
 *
 * `preloaded` évite une seconde lecture quand l'écran d'import vient de lire
 * ce deck VDB et l'a trouvé déjà lié (P8).
 */
export function DeckRefreshStep({
  deckKey,
  index,
  preloaded = null,
  onDone,
  onCancel,
}: {
  deckKey: DeckKey;
  index: CardIndex;
  preloaded?: VdbDeckRead | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const deck = useLocalDeck(deckKey);
  const lines = useLocalDeckCards(deckKey);
  const online = useConnectivity();
  const archived = deck?.archivedAt != null;
  const vdbDeckId = deck?.vdbDeckId ?? null;
  const vdb = useVdbDeckOnce(vdbDeckId, online && !archived, preloaded);

  if (deck === undefined || lines === undefined) return <LoadingState caption={t("decks.readingDeck")} />;

  return (
    <div className="sheet-form deck-import" data-testid="deck-refresh">
      {deck && vdbDeckId && (
        <p className="hint" data-testid="deck-refresh-source">
          {t("decks.vdbDeck")}{" "}
          <a href={vdbDeckUrl(vdbDeckId)} target="_blank" rel="noopener noreferrer">
            {vdbDeckId}
          </a>
          {vdb.vdbDeck?.name ? ` · ${t("decks.quotedName", { name: vdb.vdbDeck.name })}` : ""}
        </p>
      )}
      <RefreshContent
        deck={deck}
        lines={lines}
        archived={archived}
        online={online}
        vdb={vdb}
        index={index}
        onDone={onDone}
        onCancel={onCancel}
      />
    </div>
  );
}

function RefreshContent({
  deck,
  lines,
  archived,
  online,
  vdb,
  index,
  onDone,
  onCancel,
}: {
  deck: LocalDeck | null;
  lines: LocalDeckCard[];
  archived: boolean;
  online: boolean;
  vdb: ReturnType<typeof useVdbDeckOnce>;
  index: CardIndex;
  onDone: () => void;
  onCancel: () => void;
}) {
  const blocked = (message: string, testId: string) => (
    <>
      <RefreshBlocked message={message} testId={testId} />
      <ImportFooter label={t("decks.apply")} disabled onClick={() => undefined} onCancel={onCancel} testId="deck-refresh-apply" />
    </>
  );
  if (deck === null || deck.vdbDeckId === null) return blocked(t("decks.notLinked"), "deck-refresh-unlinked");
  if (archived) return blocked(VDB_REFRESH_ARCHIVED_MESSAGE, "deck-refresh-archived");
  if (vdb.vdbDeck) {
    return <RefreshPlanView deck={deck} lines={lines} vdbDeck={vdb.vdbDeck} index={index} onDone={onDone} onCancel={onCancel} />;
  }
  if (!online) return blocked(VDB_REFRESH_OFFLINE_MESSAGE, "deck-refresh-offline");
  if (vdb.state.kind === "error") {
    return (
      <>
        <p className="error-text" role="alert" data-testid="deck-refresh-error">
          {vdb.state.message}
        </p>
        <ImportFooter label={t("decks.retry")} disabled={false} onClick={vdb.retry} onCancel={onCancel} testId="deck-refresh-retry" />
      </>
    );
  }
  return <LoadingState caption={t("decks.readingFromVdb")} />;
}
