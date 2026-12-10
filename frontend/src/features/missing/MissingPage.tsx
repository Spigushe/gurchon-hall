import { useMemo, useState } from "react";
import { Link } from "../../app/Link";
import { navigate } from "../../app/routes";
import { LoadingState } from "../../components/Loading";
import { BackRow } from "../../components/Sheet";
import { useIsDesktop } from "../../components/useIsDesktop";
import { DECK_STATUS_LABELS, plural } from "../../labels";
import type { DeckKey, InventoryKey } from "../../offline/vtes";
import {
  computeMissing,
  hasMissing,
  retainedDecks,
  type DeckMissing,
  type MissingDeck,
  type MissingInput,
  type MissingResult,
  type NotPodLine,
  type OrderLine,
  type TakeLine,
} from "./missingCards";
import { MissingExport } from "./MissingExport";
import {
  ALL_DECKS_EMPTY,
  DRIVE_THRU_REMINDER,
  SINGLE_DECK_EMPTY,
  deckTotals,
  summaryText,
  takeDetail,
} from "./missingModel";
import { useMissingInput } from "./readMissing";

/**
 * Page des manques (Lot 17, P2 à P5), `#/manques` pour tous les decks non
 * archivés qui jouent un proxy, `#/manques?deck=<clé>` limitée à un deck
 * (« Ce qui manque » de sa page). Lecture locale seule : elle s'ouvre hors
 * ligne et tient compte d'une saisie encore en file.
 *
 * Deux parties : « À prendre dans la collection » (des libres couvrent déjà ces
 * proxies, lien vers « Prendre au stock » du deck) et « À commander » (le reste,
 * découpé POD, pas en POD, inconnu), puis deux exports pour la commande.
 */

function OrderRows({ lines, testId, extra }: { lines: readonly OrderLine[]; testId: string; extra?: (line: OrderLine) => string | null }) {
  return (
    <ul className="list missing-list" data-testid={testId}>
      {lines.map((line) => (
        <li key={line.cardId} className="missing-row" data-testid="missing-order-row" data-card-id={line.cardId}>
          <span className="missing-row__qty">{line.quantity}×</span>
          <span className="missing-row__name">{line.label}</span>
          {extra?.(line) && <span className="missing-row__meta">{extra(line)}</span>}
        </li>
      ))}
    </ul>
  );
}

const setsText = (line: OrderLine) => {
  const sets = (line as NotPodLine).sets;
  return sets.length > 0 ? `Existe en ${sets.join(", ")}` : "Aucune autre extension connue";
};

function TakeSection({ lines, nameOf }: { lines: readonly TakeLine[]; nameOf: (key: InventoryKey) => string }) {
  if (lines.length === 0) return null;
  return (
    <section className="missing-section" data-testid="missing-take">
      <h3 className="missing-section__title">À prendre dans la collection</h3>
      <p className="hint">Ces proxies sont couverts par des exemplaires libres, rangés dans la collection.</p>
      <ul className="list missing-list">
        {lines.map((line) => (
          <li key={line.cardId} className="missing-row" data-testid="missing-take-row" data-card-id={line.cardId}>
            <span className="missing-row__qty">{line.quantity}×</span>
            <span className="missing-row__name">{line.label}</span>
            <span className="missing-row__meta">{takeDetail(line, nameOf)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OrderSection({ order }: { order: MissingResult["toOrder"] }) {
  if (order.pod.length + order.notPod.length + order.unknown.length === 0) return null;
  return (
    <section className="missing-section" data-testid="missing-order">
      <h3 className="missing-section__title">À commander</h3>
      {order.pod.length > 0 && (
        <div data-testid="missing-order-pod">
          <h4 className="missing-group__title">Disponible en POD</h4>
          <OrderRows lines={order.pod} testId="missing-order-pod-list" />
        </div>
      )}
      {order.notPod.length > 0 && (
        <div data-testid="missing-order-notpod">
          <h4 className="missing-group__title">Pas en POD</h4>
          <OrderRows lines={order.notPod} testId="missing-order-notpod-list" extra={setsText} />
        </div>
      )}
      {order.unknown.length > 0 && (
        <div data-testid="missing-order-unknown">
          <h4 className="missing-group__title">Statut POD inconnu</h4>
          <p className="hint">Carte absente du catalogue de cet appareil, ou catalogue sans l'extension POD.</p>
          <OrderRows lines={order.unknown} testId="missing-order-unknown-list" />
        </div>
      )}
    </section>
  );
}

function DeckChoices({
  candidates,
  excluded,
  onToggle,
}: {
  candidates: readonly MissingDeck[];
  excluded: ReadonlySet<DeckKey>;
  onToggle: (key: DeckKey) => void;
}) {
  return (
    <section className="missing-decks" data-testid="missing-decks">
      <p className="kicker">Decks pris en compte</p>
      <div className="language-chips__row" role="group" aria-label="Decks pris en compte">
        {candidates.map((deck) => (
          <label key={deck.key} className="chip">
            <input
              type="checkbox"
              checked={!excluded.has(deck.key)}
              onChange={() => onToggle(deck.key)}
              data-testid="missing-deck-toggle"
              data-deck-key={deck.key}
            />
            {deck.name}
            <span className="missing-deck__status"> · {DECK_STATUS_LABELS[deck.status].toLowerCase()}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

/** Par deck : les libres vont d'abord aux decks montés, puis à ceux en préparation. */
function PerDeck({
  entries,
  decks,
  labels,
  single,
}: {
  entries: readonly DeckMissing[];
  decks: readonly MissingDeck[];
  labels: ReadonlyMap<number, string>;
  single: boolean;
}) {
  if (entries.length === 0) return null;
  const byKey = new Map(decks.map((deck) => [deck.key, deck]));
  return (
    <section className="missing-section" data-testid="missing-per-deck">
      {!single && <h3 className="missing-section__title">Par deck</h3>}
      {!single && <p className="hint">Les exemplaires libres vont d'abord aux decks montés, puis à ceux en préparation.</p>}
      {entries.map((entry) => {
        const deck = byKey.get(entry.deck);
        const totals = deckTotals(entry);
        return (
          <div key={entry.deck} className="missing-deck" data-testid="missing-deck" data-deck-key={entry.deck}>
            <div className="missing-deck__head">
              {!single && (
                <h4 className="missing-group__title">
                  <Link to={{ name: "deck", key: entry.deck }}>{deck?.name ?? entry.deck}</Link>
                  <span className="missing-deck__status"> · {deck ? DECK_STATUS_LABELS[deck.status].toLowerCase() : ""}</span>
                </h4>
              )}
              {totals.take > 0 && (
                <Link
                  to={{ name: "deck", key: entry.deck, intent: "take" }}
                  className="btn btn-secondary"
                  data-testid="missing-take-stock"
                  data-deck-key={entry.deck}
                >
                  Prendre au stock
                </Link>
              )}
            </div>
            <ul className="list missing-list">
              {entry.cards.map((card) => (
                <li key={card.cardId} className="missing-row" data-testid="missing-deck-row" data-card-id={card.cardId}>
                  <span className="missing-row__name">{labels.get(card.cardId) ?? `Carte n° ${card.cardId}`}</span>
                  <span className="missing-row__meta">
                    {[card.take > 0 ? `${card.take} à prendre` : null, card.order > 0 ? `${card.order} à commander` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function Exports({ result, scope }: { result: MissingResult; scope: string | null }) {
  return (
    <section className="missing-section" data-testid="missing-exports">
      <h3 className="missing-section__title">Pour commander</h3>
      <p className="hint" data-testid="missing-reminder">
        {DRIVE_THRU_REMINDER}
      </p>
      <MissingExport
        title="Liste de recherche"
        hint="Toutes les cartes à commander, en POD ou non, d'abord celles en POD."
        text={result.exports.search}
        baseName="Liste de recherche"
        scope={scope}
        testId="missing-export-search"
      />
      <MissingExport
        title="Cartes disponibles en POD"
        hint="Les seules cartes à commander qui existent en impression à la demande."
        text={result.exports.pod}
        baseName="Cartes disponibles en POD"
        scope={scope}
        testId="missing-export-pod"
      />
    </section>
  );
}

function labelsOf(result: MissingResult): Map<number, string> {
  const lines: Array<{ cardId: number; label: string }> = [
    ...result.toTake,
    ...result.toOrder.pod,
    ...result.toOrder.notPod,
    ...result.toOrder.unknown,
  ];
  return new Map(lines.map((line) => [line.cardId, line.label]));
}

function MissingBody({ input, deck }: { input: MissingInput; deck: DeckKey | null }) {
  const isDesktop = useIsDesktop();
  const [excluded, setExcluded] = useState<ReadonlySet<DeckKey>>(() => new Set());
  const only = deck ?? undefined;
  const candidates = useMemo(() => retainedDecks(input, { only }), [input, only]);
  const result = useMemo(() => computeMissing(input, { excluded, only }), [input, excluded, only]);
  const labels = useMemo(() => labelsOf(result), [result]);
  const nameOf = useMemo(() => {
    const names = new Map(input.inventories.map((inventory) => [inventory.key, inventory.name]));
    return (key: InventoryKey) => names.get(key) ?? "Rangement";
  }, [input.inventories]);
  const deckName = deck ? (input.decks.find((candidate) => candidate.key === deck)?.name ?? null) : null;
  const toggle = (key: DeckKey) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const nothing = candidates.length === 0;

  return (
    <div className="page missing-page" data-testid="missing-page" data-scope={deck ? "deck" : "all"}>
      <BackRow
        label={deck ? "Deck" : "Decks"}
        onClick={() => navigate(deck ? { name: "deck", key: deck } : { name: "decks" })}
        data-testid="missing-back"
      />
      <div>
        <p className="kicker">{deckName ? deckName : "Collection et decks"}</p>
        <h2 className="page-title" data-testid="missing-title">
          Ce qui manque
        </h2>
        <p className="page-meta" data-testid="missing-summary">
          {nothing ? "Aucun proxy à servir" : `${plural(result.decks.length, "deck")} · ${summaryText(result)}`}
        </p>
      </div>

      {nothing ? (
        <p className="empty-state__body" data-testid="missing-empty">
          {deck ? SINGLE_DECK_EMPTY : ALL_DECKS_EMPTY}
        </p>
      ) : (
        <div className={isDesktop ? "missing-columns" : undefined} data-testid="missing-columns">
          <div className="missing-main">
            {!deck && <DeckChoices candidates={candidates} excluded={excluded} onToggle={toggle} />}
            {!hasMissing(result) && (
              <p className="empty-state__body" data-testid="missing-none">
                Rien ne manque pour les decks cochés.
              </p>
            )}
            <TakeSection lines={result.toTake} nameOf={nameOf} />
            <OrderSection order={result.toOrder} />
            <PerDeck entries={result.perDeck} decks={result.decks} labels={labels} single={deck !== null} />
          </div>
          <aside className="missing-aside">
            <Exports result={result} scope={deckName} />
          </aside>
        </div>
      )}
    </div>
  );
}

export function MissingPage({ deck }: { deck: DeckKey | null }) {
  const input = useMissingInput();
  if (input === undefined) {
    return (
      <div className="page" data-testid="missing-loading">
        <LoadingState caption="Lecture de la collection et des decks…" />
      </div>
    );
  }
  return <MissingBody input={input} deck={deck} />;
}
