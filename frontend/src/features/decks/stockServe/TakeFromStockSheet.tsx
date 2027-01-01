import { useId, useMemo, useRef } from "react";
import { LoadingState } from "../../../components/Loading";
import { RefusalMessage } from "../../../components/RefusalMessage";
import { Sheet, SheetHeader } from "../../../components/Sheet";
import { useGuardedAction } from "../../../components/useGuardedAction";
import { cardLabel } from "../../../labels";
import {
  readDeckCards,
  useLocalDeckCards,
  useVtesOffline,
  type LocalDeck,
  type LocalDeckCard,
} from "../../../offline/vtes";
import { ImportFooter } from "../vdb/ImportFooter";
import { useDeckCardFacts } from "../useDeckCardFacts";
import { SERVE_NOTHING_FREE, servedCount } from "./stockServeLabels";
import { needsFromDeck, scopeToCard } from "./stockServeNeeds";
import { hasFreeCopies } from "./stockServeSources";
import { StockServeForm } from "./StockServeForm";
import { useStockServe } from "./useStockServe";
import { t } from "../../../i18n/translate";

function useTakeNeeds(lines: readonly LocalDeckCard[]) {
  const ids = useMemo(() => lines.map((line) => line.cardId), [lines]);
  const facts = useDeckCardFacts(ids);
  const labels = useMemo(
    () => new Map((facts ? [...facts] : []).map(([id, fact]) => [id, cardLabel(fact.card)])),
    [facts],
  );
  const needs = useMemo(() => needsFromDeck(lines, (id) => labels.get(id)), [lines, labels]);
  return { needs, labels, ready: facts !== undefined };
}

function TakeBody({
  deck,
  lines,
  cardId,
  onClose,
}: {
  deck: LocalDeck;
  lines: LocalDeckCard[];
  cardId?: number;
  onClose: () => void;
}) {
  const { db, actions } = useVtesOffline();
  const action = useGuardedAction();
  const scope = useMemo(() => scopeToCard(lines, cardId), [lines, cardId]);
  const { needs, labels, ready } = useTakeNeeds(scope.lines);
  const serve = useStockServe(needs, scope.otherProxies);

  const apply = async () => {
    const done = await action.run(async () => {
      const current = scopeToCard(await readDeckCards(db, deck.key), cardId);
      const fresh = needsFromDeck(current.lines, (id) => labels.get(id));
      const { saved, dropped, transfers, takes, borrows } = await serve.planNow({
        needs: fresh,
        otherProxies: current.otherProxies,
      });
      await actions.serveDeckFromStock(deck.key, { saved, dropped, transfers, takes, borrows });
    });
    if (done) onClose();
  };

  if (!ready || !serve.snapshot) return <LoadingState caption={t("decks.readingCollection")} />;
  const anyFree = hasFreeCopies(needs, serve.snapshot);
  return (
    <div className="sheet-form deck-import" data-testid="deck-take-stock-body">
      <StockServeForm needs={needs} state={serve} />
      {!anyFree && (
        <p className="quote-block" data-testid="deck-take-stock-nothing">
          {SERVE_NOTHING_FREE}
        </p>
      )}
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-take-stock-error">
          <RefusalMessage message={action.error} />
        </p>
      )}
      {anyFree ? (
        <ImportFooter
          label={t("decks.apply")}
          disabled={action.pending || !serve.plan || servedCount(serve.plan.summary) === 0}
          onClick={() => void apply()}
          onCancel={onClose}
          hint={t("decks.writtenLocally")}
          testId="deck-take-stock-apply"
        />
      ) : (
        <div className="sheet-form__footer">
          <button type="button" className="btn btn-secondary" data-testid="deck-take-stock-close" onClick={onClose}>
            {t("decks.close")}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Feuille « Prendre dans la collection » (lot Import VDB, P7) : remplace des proxies du
 * deck entier par des exemplaires libres de la collection, d'une autre
 * impression ou d'un autre rangement comprises (P1). Le plan se recalcule à
 * « Appliquer » sur la collection à cet instant. Sans rien de libre, la feuille
 * ne montre que l'explication, sans « Appliquer ». Avec `cardId` (P10, depuis
 * le détail d'une carte), la même feuille limitée à cette carte.
 */
export function TakeFromStockSheet({ deck, cardId, onClose }: { deck: LocalDeck; cardId?: number; onClose: () => void }) {
  const id = useId();
  const titleId = `${id}-title`;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const lines = useLocalDeckCards(deck.key);
  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} data-testid="deck-take-stock-sheet">
      <SheetHeader kicker={deck.name} title={t("decks.takeFromStock")} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      {lines === undefined ? (
        <LoadingState caption={t("decks.readingDeck")} />
      ) : (
        <TakeBody deck={deck} lines={lines} cardId={cardId} onClose={onClose} />
      )}
    </Sheet>
  );
}
