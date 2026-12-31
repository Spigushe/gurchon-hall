import { useMemo } from "react";
import { HandArrowDownIcon } from "@phosphor-icons/react";
import { cardSetLabelById } from "../../../labels";
import { useCardSetOptions } from "../../stock/useCardSetOptions";
import { idleCardsLabel, STOCK_SERVE_HINT, STOCK_SERVE_TITLE, summaryLines } from "./stockServeLabels";
import {
  borrowedChoiceKey,
  borrowedSourcesOf,
  choiceKey,
  impressionKey,
  indexSources,
  needCount,
  sourcesOf,
  takeAllUnsorted,
} from "./stockServeSources";
import type { BorrowedStockSource, StockChoices, StockNeed, StockSnapshot, StockSource } from "./stockServeTypes";
import type { StockServeState } from "./useStockServe";
import { t } from "../../../i18n/translate";

/** Le compteur d'une source : de 0 au libre, sans dépasser ce que la carte peut encore recevoir. */
function Counter({
  who,
  value,
  available,
  room,
  onChange,
}: {
  who: string;
  value: number;
  available: number;
  /** Exemplaires que la carte peut encore recevoir, tous compteurs confondus. */
  room: number;
  onChange: (count: number) => void;
}) {
  return (
    <span className="stepper stock-serve__stepper" role="group" aria-label={t("decks.copiesToTake", { card: who })}>
      <button
        type="button"
        className="stepper__btn"
        aria-label={t("decks.takeOneLess", { card: who })}
        disabled={value <= 0}
        data-testid="stock-serve-minus"
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <span className="stepper__value" data-testid="stock-serve-count">
        {value}
      </span>
      <button
        type="button"
        className="stepper__btn stepper__btn--accent"
        aria-label={t("decks.takeOneMore", { card: who })}
        disabled={value >= available || room <= 0}
        data-testid="stock-serve-plus"
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </span>
  );
}

/** Un compteur d'impression dans un rangement. */
function SourceCounter({
  need,
  source,
  value,
  room,
  label,
  onChange,
}: {
  need: StockNeed;
  source: StockSource;
  value: number;
  room: number;
  label: string;
  onChange: (count: number) => void;
}) {
  const who = t("decks.sourceFrom", {
    card: need.label,
    printing: `${source.languageCode} · ${label}`,
    name: source.inventoryName,
  });
  return (
    <li
      className="stock-serve__source"
      data-testid="stock-serve-source"
      data-card-id={source.cardId}
      data-language={source.languageCode}
      data-card-set-id={source.cardSetId}
      data-inventory-key={source.inventoryKey}
    >
      <span className="stock-serve__where">
        {source.inventoryName} · {t("decks.freeCount", { count: source.available })}
      </span>
      <Counter who={who} value={value} available={source.available} room={room} onChange={onChange} />
    </li>
  );
}

interface CardRow {
  need: StockNeed;
  sources: StockSource[];
  borrowed: BorrowedStockSource[];
}

const clampCount = (choices: StockChoices, key: string, available: number) =>
  Math.min(Math.max(choices[key] ?? 0, 0), available);

const countOf = (choices: StockChoices, source: StockSource) => clampCount(choices, choiceKey(source), source.available);

const lentCountOf = (choices: StockChoices, source: BorrowedStockSource) =>
  clampCount(choices, borrowedChoiceKey(source), source.available);

const offers = (row: CardRow) => row.sources.length + row.borrowed.length > 0;

/** Le groupe « Cartes empruntées » d'une carte, après les rangements (C45). */
function BorrowedGroup({
  row,
  choices,
  room,
  setLabel,
  onChange,
}: {
  row: CardRow;
  choices: StockChoices;
  room: number;
  setLabel: (cardSetId: number) => string;
  onChange: (key: string, count: number) => void;
}) {
  if (row.borrowed.length === 0) return null;
  return (
    <div className="stock-serve__impression" data-testid="stock-serve-borrowed">
      <p className="stock-serve__print">{t("decks.borrowedCards")}</p>
      <ul className="stock-serve__sources">
        {row.borrowed.map((source) => {
          const print = `${source.languageCode} · ${setLabel(source.cardSetId)}`;
          const key = borrowedChoiceKey(source);
          return (
            <li
              key={key}
              className="stock-serve__source"
              data-testid="stock-serve-borrowed-source"
              data-card-id={source.cardId}
              data-language={source.languageCode}
              data-card-set-id={source.cardSetId}
              data-loan-key={source.loan}
            >
              <span className="stock-serve__where">
                <HandArrowDownIcon size={14} aria-hidden="true" />{" "}
                {t("decks.borrowedFromPrint", { lender: source.lender, printing: print })}
              </span>
              <Counter
                who={t("decks.sourceBorrowed", { card: row.need.label, printing: print, lender: source.lender })}
                value={lentCountOf(choices, source)}
                available={source.available}
                room={room}
                onChange={(count) => onChange(key, count)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Une carte à servir : ce qu'il faut, puis les impressions libres, rangement par rangement. */
function CardServe({
  row,
  choices,
  setLabel,
  onChange,
}: {
  row: CardRow;
  choices: StockChoices;
  setLabel: (cardSetId: number) => string;
  onChange: (key: string, count: number) => void;
}) {
  const { need, sources } = row;
  const chosen =
    sources.reduce((sum, source) => sum + countOf(choices, source), 0) +
    row.borrowed.reduce((sum, source) => sum + lentCountOf(choices, source), 0);
  const room = needCount(need) - chosen;
  const impressions = [...new Set(sources.map(impressionKey))];
  return (
    <li className="stock-serve__card" data-testid="stock-serve-card" data-card-id={need.cardId}>
      <p className="stock-serve__name">
        <span className="stock-serve__label">{need.label}</span>
        <span className="stock-serve__need" data-testid="stock-serve-need">
          {t("decks.copiesToServe", { count: needCount(need) })}
        </span>
      </p>
      <ul className="stock-serve__impressions">
        {impressions.map((key) => {
          const own = sources.filter((source) => impressionKey(source) === key);
          const label = setLabel(own[0].cardSetId);
          return (
            <li key={key} className="stock-serve__impression" data-testid="stock-serve-impression">
              <p className="stock-serve__print">
                {own[0].languageCode} · {label}
              </p>
              <ul className="stock-serve__sources">
                {own.map((source) => (
                  <SourceCounter
                    key={source.inventoryKey}
                    need={need}
                    source={source}
                    value={countOf(choices, source)}
                    room={room}
                    label={label}
                    onChange={(count) => onChange(choiceKey(source), count)}
                  />
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <BorrowedGroup row={row} choices={choices} room={room} setLabel={setLabel} onChange={onChange} />
    </li>
  );
}

/** La ligne repliée des cartes sans rien de libre, qui garde la liste à portée d'un clic. */
function IdleCards({ rows }: { rows: readonly CardRow[] }) {
  return (
    <details className="stock-serve__idle" data-testid="stock-serve-idle">
      <summary data-testid="stock-serve-idle-summary">{idleCardsLabel(rows.length)}</summary>
      <ul className="stock-serve__idle-list">
        {rows.map(({ need }) => (
          <li key={need.cardId} data-testid="stock-serve-idle-card">
            {need.label}
          </li>
        ))}
      </ul>
    </details>
  );
}

function rowsOf(needs: readonly StockNeed[], snapshot: StockSnapshot): CardRow[] {
  const index = indexSources(snapshot);
  return needs.map((need) => ({
    need,
    sources: sourcesOf(need, index, snapshot),
    borrowed: borrowedSourcesOf(need, snapshot),
  }));
}

function Summary({ state, snapshot }: { state: StockServeState; snapshot: StockSnapshot }) {
  if (!state.plan) return null;
  return (
    <div className="stock-serve__summary quote-block" data-testid="stock-serve-summary">
      {summaryLines(state.plan.summary, snapshot.unsorted.name).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

function Shortcuts({ state, needs, snapshot }: { state: StockServeState; needs: readonly StockNeed[]; snapshot: StockSnapshot }) {
  const anyChoice = Object.values(state.choices).some((count) => count > 0);
  const canTakeAll = Object.keys(takeAllUnsorted(needs, snapshot)).length > 0;
  return (
    <div className="confirm-row">
      <button
        type="button"
        className="chip-action chip-action--accent"
        disabled={!canTakeAll}
        data-testid="stock-serve-take-all"
        onClick={state.takeAll}
      >
        {t("decks.takeAllFrom", { name: snapshot.unsorted.name })}
      </button>
      <button
        type="button"
        className="chip-action chip-action--neutral"
        disabled={!anyChoice}
        data-testid="stock-serve-clear"
        onClick={state.clear}
      >
        {t("decks.resetAll")}
      </button>
    </div>
  );
}

/**
 * Formulaire commun de service des cartes (lot Import VDB, A3) : une ligne par
 * carte qui a quelque chose de libre, des compteurs par impression et par
 * rangement, une ligne repliée pour celles qui n'ont rien de libre, et le
 * résumé avant « Appliquer ». Rien n'est choisi d'avance (P2). La collection se
 * lit sur le miroir local : tout marche hors ligne.
 */
export function StockServeForm({ needs, state }: { needs: readonly StockNeed[]; state: StockServeState }) {
  const cardSets = useCardSetOptions();
  const { snapshot } = state;
  const rows = useMemo(() => (snapshot ? rowsOf(needs, snapshot) : []), [needs, snapshot]);
  if (needs.length === 0) return null;
  if (!snapshot) {
    return (
      <p className="hint" data-testid="stock-serve-loading">
        {t("decks.readingCollection")}
      </p>
    );
  }
  const served = rows.filter(offers);
  const idle = rows.filter((row) => !offers(row));
  const setLabel = (cardSetId: number) => cardSetLabelById(cardSetId, cardSets.byId);
  return (
    <section className="stock-serve" data-testid="stock-serve" aria-label={STOCK_SERVE_TITLE}>
      {served.length > 0 && (
        <>
          <p className="kicker">{STOCK_SERVE_TITLE}</p>
          <p className="hint">{STOCK_SERVE_HINT}</p>
          <Shortcuts state={state} needs={needs} snapshot={snapshot} />
          <ul className="stock-serve__cards" data-testid="stock-serve-cards">
            {served.map((row) => (
              <CardServe key={row.need.cardId} row={row} choices={state.choices} setLabel={setLabel} onChange={state.setChoice} />
            ))}
          </ul>
        </>
      )}
      {idle.length > 0 && <IdleCards rows={idle} />}
      {served.length > 0 && <Summary state={state} snapshot={snapshot} />}
    </section>
  );
}
