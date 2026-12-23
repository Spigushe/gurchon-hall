import { useState, type ReactNode } from "react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useVtesOffline, type DeckKey, type LocalDeck, type LocalDeckCard } from "../../offline/vtes";
import {
  REPLACE_ACQUIRED_HEADING,
  REPLACE_CANCEL,
  REPLACE_STOCK_HEADING,
  confirmConvertLabel,
  convertGuard,
  convertHelp,
  replaceToggleLabel,
} from "./deckConvertLabels";
import { BorrowForDeck } from "../loans/BorrowForDeck";
import { takeCardHint } from "./stockServe/stockServeLabels";
import { TakeFromStockSheet } from "./stockServe/TakeFromStockSheet";
import { useFreeCopies } from "./stockServe/useStockServe";

/**
 * « Remplacer des proxies » d'une carte (D15 du Lot 18, 2026-12-13) : une pilule
 * repliée dans le détail, puis, dépliée, la prise au stock et la conversion des
 * proxies en cartes nouvellement acquises, toutes lignes d'un coup ; depuis le Lot 14b, la
 * carte empruntée qui prend la place d'un proxy (D19).
 */

const lineId = (line: Pick<LocalDeckCard, "languageCode" | "cardSetId">) => `${line.languageCode}|${line.cardSetId}`;

/** La pilule repliée, avec le nombre de proxies de la carte. */
export function ReplaceProxiesToggle({
  proxies,
  open,
  panelId,
  onToggle,
}: {
  proxies: number;
  open: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="chip-action"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      data-testid="deck-card-proxies-toggle"
      onClick={onToggle}
    >
      {replaceToggleLabel(proxies)}
    </button>
  );
}

/**
 * « Prendre au stock » pour cette carte seule (lot Import VDB, P10) : présent
 * quand un rangement a des exemplaires libres ; ouvre la feuille de « Prendre
 * au stock » limitée à la carte.
 */
function TakeCardControl({
  deck,
  cardId,
  free,
  busy,
  taking,
  setTaking,
}: {
  deck: LocalDeck;
  cardId: number;
  free: number;
  busy: boolean;
  taking: boolean;
  setTaking: (taking: boolean) => void;
}) {
  return (
    <div className="deck-card-detail__take" data-testid="deck-card-take">
      <button
        type="button"
        className="chip-action chip-action--accent"
        disabled={busy}
        data-testid="deck-card-take-stock"
        onClick={() => setTaking(true)}
      >
        Prendre au stock
      </button>
      <p className="hint" data-testid="deck-card-take-hint">
        {takeCardHint(free)}
      </p>
      {taking && <TakeFromStockSheet deck={deck} cardId={cardId} onClose={() => setTaking(false)} />}
    </div>
  );
}

/** Le bloc « Depuis votre collection » : seulement quand des exemplaires sont libres. */
function CollectionBlock({
  deck,
  cardId,
  busy,
  chips,
}: {
  deck: LocalDeck;
  cardId: number;
  busy: boolean;
  /** Les boutons d'impressions du stock qui remplacent un proxy (`undefined` s'il n'y en a pas). */
  chips: ReactNode;
}) {
  const free = useFreeCopies(cardId) ?? 0;
  // La feuille reste ouverte jusqu'à sa fermeture, même si la prise vide le stock libre.
  const [taking, setTaking] = useState(false);
  if (free === 0 && !chips && !taking) return null;
  return (
    <div className="deck-card-detail__way" data-testid="deck-card-proxies-stock">
      <p className="deck-card-detail__heading">{REPLACE_STOCK_HEADING}</p>
      {(free > 0 || taking) && (
        <TakeCardControl deck={deck} cardId={cardId} free={free} busy={busy} taking={taking} setTaking={setTaking} />
      )}
      {chips}
    </div>
  );
}

/** Un stepper par ligne en proxy, à 0 : convertir des proxies en cartes acquises, en une transaction. */
function AcquiredBlock({
  deckKey,
  name,
  lines,
  free,
  setLabel,
  onDone,
}: {
  deckKey: DeckKey;
  name: string;
  lines: LocalDeckCard[];
  /** Exemplaires libres de la carte en collection, toutes impressions confondues. */
  free: number;
  setLabel: (cardSetId: number) => string;
  /** La conversion est partie, ou l'utilisateur annule : la section se replie. */
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  const countOf = (line: LocalDeckCard) => Math.min(Math.max(counts[lineId(line)] ?? 0, 0), line.proxyQuantity);
  const total = lines.reduce((sum, line) => sum + countOf(line), 0);
  const step = (line: LocalDeckCard, delta: 1 | -1) =>
    setCounts((current) => ({ ...current, [lineId(line)]: Math.min(Math.max(countOf(line) + delta, 0), line.proxyQuantity) }));

  const confirm = async () => {
    const conversions = lines
      .filter((line) => countOf(line) > 0)
      .map((line) => ({
        line: { cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId },
        count: countOf(line),
      }));
    if (await action.run(() => actions.convertProxiesMany(deckKey, conversions))) {
      setCounts({});
      onDone();
    }
  };
  const cancel = () => {
    setCounts({});
    onDone();
  };

  return (
    <div className="deck-card-convert deck-card-detail__way" data-testid="deck-card-convert">
      <p className="deck-card-detail__heading">{REPLACE_ACQUIRED_HEADING}</p>
      {free > 0 && (
        <p className="hint" data-testid="deck-card-convert-guard">
          {convertGuard(free)}
        </p>
      )}
      {lines.map((line) => {
        const who = `${name} (${line.languageCode})`;
        const count = countOf(line);
        return (
          <div
            key={lineId(line)}
            className="deck-card-convert__row"
            data-testid="deck-card-proxies-line"
            data-language={line.languageCode}
            data-card-set-id={line.cardSetId}
          >
            <span className="deck-card-detail__label">
              {line.languageCode} · {setLabel(line.cardSetId)}
            </span>
            <div className="stepper stepper--row" role="group" aria-label={`Proxies à acquérir pour ${who}`}>
              <button
                type="button"
                className="stepper__btn"
                aria-label={`Retirer un proxy à acquérir pour ${who}`}
                data-testid="deck-card-proxies-minus"
                disabled={action.pending || count <= 0}
                onClick={() => step(line, -1)}
              >
                −
              </button>
              <span className="stepper__value" data-testid="deck-card-convert-count">
                {count}
              </span>
              <button
                type="button"
                className="stepper__btn stepper__btn--accent"
                aria-label={`Ajouter un proxy à acquérir pour ${who}`}
                data-testid="deck-card-proxies-plus"
                disabled={action.pending || count >= line.proxyQuantity}
                onClick={() => step(line, 1)}
              >
                +
              </button>
            </div>
          </div>
        );
      })}
      <p className="hint" data-testid="deck-card-convert-help">
        {convertHelp(total)}
      </p>
      <div className="confirm-row">
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending || total === 0}
          data-testid="deck-card-convert-submit"
          onClick={() => void confirm()}
        >
          {confirmConvertLabel(total)}
        </button>
        <button
          type="button"
          className="chip-action chip-action--neutral"
          disabled={action.pending}
          data-testid="deck-card-proxies-cancel"
          onClick={cancel}
        >
          {REPLACE_CANCEL}
        </button>
      </div>
      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}
    </div>
  );
}

/** La section dépliée : d'abord la collection, puis les cartes nouvellement acquises. */
export function ReplaceProxiesPanel({
  id,
  deck,
  cardId,
  name,
  proxyLines,
  free,
  busy,
  chips,
  setLabel,
  onBorrow,
  onClose,
}: {
  id: string;
  deck: LocalDeck;
  cardId: number;
  name: string;
  proxyLines: LocalDeckCard[];
  free: number;
  busy: boolean;
  chips: ReactNode;
  setLabel: (cardSetId: number) => string;
  /** La saisie d'un emprunt pour une ligne en proxy (D19) : ouverte par la composition. */
  onBorrow: (line: LocalDeckCard) => void;
  onClose: () => void;
}) {
  return (
    <section className="deck-card-detail__proxies" id={id} aria-label="Remplacer les proxies" data-testid="deck-card-proxies">
      <CollectionBlock deck={deck} cardId={cardId} busy={busy} chips={chips} />
      <BorrowForDeck deck={deck} cardId={cardId} name={name} proxyLines={proxyLines} setLabel={setLabel} onBorrow={onBorrow} />
      <AcquiredBlock deckKey={deck.key} name={name} lines={proxyLines} free={free} setLabel={setLabel} onDone={onClose} />
    </section>
  );
}
