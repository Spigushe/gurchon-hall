import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { LeavingText, RemovedBorrowedNotice, type RemovedBorrowed } from "./RemovedBorrowedNotice";
import { PlusIcon, StackIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { LoadingState } from "../../components/Loading";
import { RefusalMessage } from "../../components/RefusalMessage";
import { useIsDesktop } from "../../components/useIsDesktop";
import { cardSetLabelById } from "../../labels";
import {
  readDeckCards,
  useVtesOffline,
  type LocalDeck,
  type LocalDeckCard,
} from "../../offline/vtes";
import { CatalogLoadingComposition } from "../catalog/CatalogLoadingState";
import { useCatalogLoading } from "../catalog/catalogContext";
import { useCardSetOptions } from "../stock/useCardSetOptions";
import { STOCK_ADD_KICKER, STOCK_REPLACE_KICKER } from "./deckConvertLabels";
import { ReplaceProxiesPanel, ReplaceProxiesToggle } from "./ReplaceProxies";
import { planBorrowOne, planReplaceOne, replacesProxy } from "./stockServe/replaceOne";
import { readStockSnapshot } from "./stockServe/useStockServe";
import { ReprintPanel, ReprintToggle } from "./reprint/ReprintControl";
import { AddBorrowedControl, BorrowedChips } from "./BorrowedChips";
import {
  availableBorrowed,
  borrowedSentence,
  intentOf,
  useBorrowedOptions,
  type BorrowedOption,
} from "../loans/borrowedPick";
import { DeckTables } from "./DeckTables";
import {
  buildDeckTables,
  lineParts,
  keepBorrowedPlaces,
  lowerLine,
  partWrite,
  plusDecision,
  type DeckTableRow,
  type LinePart,
  type StockAvailability,
} from "./deckTablesModel";
import { LoanForm } from "../loans/LoanForm";
import { ReturnFromDeck } from "../loans/ReturnFromDeck";
import { BorrowedMark, LentMark } from "../loans/LentMark";
import { borrowedLeaving, borrowedLeavingNotice } from "../loans/loansModel";
import { useDeckCardFacts } from "./useDeckCardFacts";
import { useDeckStockAvailability } from "./useDeckStockAvailability";
import { useLastDefined } from "./useLastDefined";
import { t } from "../../i18n/translate";

const lineKey = (line: Pick<LocalDeckCard, "cardId" | "languageCode" | "cardSetId">) =>
  `${line.cardId}|${line.languageCode}|${line.cardSetId}`;

const RECENT_TIMEOUT_MS = 3000;

/**
 * Suit les lignes tout juste augmentées (quantité en hausse depuis le dernier
 * rendu, ou ligne apparue), pour la teinte « +2 à l'instant » du Deckbuilder
 * bureau (DESKTOP.md « d01 »). Diffing générique sur `lines`, plutôt qu'un
 * fil dédié entre `AddDeckCardForm` (picker, colonne de droite) et cette
 * composition (colonne de gauche) : une ligne qui change parce que le picker
 * vient d'y ajouter des exemplaires est détectée exactement comme un clic sur
 * le stepper de cette même liste, sans plomberie supplémentaire entre les deux
 * composants. Le tout premier rendu (lecture initiale, `lines` passant
 * d'`undefined` à un tableau) n'est jamais compté comme un changement.
 *
 * La détection compare `lines` à la valeur vue au rendu précédent **pendant
 * le rendu** (motif « ajuster un état dérivé d'une prop qui change »,
 * documenté par React avec un second `useState` pour la valeur précédente —
 * jamais un `ref` : le lire ou l'écrire pendant le rendu est interdit par les
 * règles de hooks de ce dépôt), plutôt que dans le corps d'un effet, qui
 * appellerait `setState` de façon synchrone dès sa première ligne et
 * déclencherait un rendu en cascade évitable. Le seul effet ci-dessous ne fait
 * qu'armer des minuteurs (un `ref` y est légitime : plus question de rendu à
 * ce stade), et n'appelle `setState` que depuis leur callback — jamais
 * synchrone dans son propre corps.
 */
function useRecentIncreases(lines: LocalDeckCard[] | undefined): Map<string, number> {
  const [previousLines, setPreviousLines] = useState(lines);
  const timeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [recent, setRecent] = useState<Map<string, number>>(new Map());

  if (lines !== previousLines) {
    const previous = previousLines;
    setPreviousLines(lines);
    if (lines !== undefined && previous !== undefined) {
      const baseline = new Map(previous.map((line) => [lineKey(line), line.quantity]));
      const increases = new Map<string, number>();
      for (const line of lines) {
        const key = lineKey(line);
        const before = baseline.get(key) ?? 0;
        if (line.quantity > before) increases.set(key, line.quantity - before);
      }
      if (increases.size > 0) {
        setRecent((existing) => new Map([...existing, ...increases]));
      }
    }
  }

  // Un minuteur par clé actuellement affichée, réarmé à chaque changement de
  // `recent` (nouvelle augmentation ou expiration d'une autre ligne) : une
  // ligne qui vient de se mettre à jour repart donc avec un plein délai de
  // `RECENT_TIMEOUT_MS`, plutôt que de garder le minuteur de son
  // apparition précédente.
  useEffect(() => {
    for (const key of recent.keys()) {
      const existingTimeout = timeoutsRef.current.get(key);
      if (existingTimeout !== undefined) clearTimeout(existingTimeout);
      const timeout = setTimeout(() => {
        timeoutsRef.current.delete(key);
        setRecent((existing) => {
          const next = new Map(existing);
          next.delete(key);
          return next;
        });
      }, RECENT_TIMEOUT_MS);
      timeoutsRef.current.set(key, timeout);
    }
    for (const [key, timeout] of timeoutsRef.current) {
      if (!recent.has(key)) {
        clearTimeout(timeout);
        timeoutsRef.current.delete(key);
      }
    }
  }, [recent]);

  useEffect(() => {
    const timeouts = timeoutsRef.current;
    return () => {
      for (const timeout of timeouts.values()) clearTimeout(timeout);
    };
  }, []);

  return recent;
}

/** Une action sur les lignes d'une carte : erreur gardée par carte, un envoi à la fois. */
function useRowActions() {
  const inFlight = useRef(new Set<number>());
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const [errors, setErrors] = useState<ReadonlyMap<number, string>>(new Map());
  const [notices, setNotices] = useState<ReadonlyMap<number, string>>(new Map());
  const [removed, setRemoved] = useState<RemovedBorrowed | null>(null);
  const [entered, setEntered] = useState<ReadonlyMap<number, string>>(new Map());

  /**
   * `notice` : ce que l'écriture réussie doit dire (des empruntés sortent du deck, C23). Une ligne
   * retirée n'a plus de place pour le dire : l'avis va en tête de la composition, jusqu'à la
   * prochaine écriture de ligne ou à sa fermeture.
   */
  const run = useCallback(async (cardId: number, task: () => Promise<unknown>, notice?: LeavingNotice | null) => {
    if (inFlight.current.has(cardId)) return;
    inFlight.current.add(cardId);
    setPending(new Set(inFlight.current));
    const forget = (current: ReadonlyMap<number, string>) => {
      if (!current.has(cardId)) return current;
      const next = new Map(current);
      next.delete(cardId);
      return next;
    };
    setErrors(forget);
    setNotices(forget);
    setEntered(forget);
    setRemoved(null);
    const publish = (said: LeavingNotice) => {
      if (typeof said === "string") setNotices((current) => new Map(current).set(cardId, said));
      else if ("removed" in said) setRemoved(said.removed);
      else setEntered((current) => new Map(current).set(cardId, said.entered));
    };
    try {
      await task();
      if (notice) publish(notice);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : String(failure);
      setErrors((current) => new Map(current).set(cardId, message));
    } finally {
      inFlight.current.delete(cardId);
      setPending(new Set(inFlight.current));
    }
  }, []);

  return { run, pending, errors, notices, entered, removed, dismissRemoved: () => setRemoved(null) };
}

type RowActions = ReturnType<typeof useRowActions>;

/** Ce qu'une écriture de ligne réussie a à dire : des empruntées sortent (C23), ou entrent (D24). */
type LeavingNotice = string | { removed: RemovedBorrowed } | { entered: string };

interface EditContext {
  deck: LocalDeck;
  locked: boolean;
  actions: RowActions;
  stock: ReadonlyMap<number, StockAvailability[]>;
  /** Les cartes empruntées sans deck, proposées à côté des libres (D24). */
  borrowed: readonly BorrowedOption[];
  setLabel: (cardSetId: number) => string;
  setAbbrev: (cardSetId: number) => string;
  /** « Remplacer des proxies » d'une carte est-il déplié ? L'état vit dans la composition. */
  replacingOpen: (cardId: number) => boolean;
  toggleReplacing: (cardId: number) => void;
  /** Ouvre le détail d'une carte (le `+` qui doit faire choisir, P3). */
  openDetail: (cardId: number) => void;
  /** Ouvre ou referme le détail : nom de la carte et icône des impressions. */
  toggleDetail: (cardId: number) => void;
  /** Identifiant du détail ouvert d'une carte, `undefined` s'il est fermé. */
  openDetailId: (cardId: number) => string | undefined;
  /** Ouvre la saisie d'un emprunt pour une ligne en proxy (D19) ; la feuille vit dans la composition. */
  borrowFor: (line: LocalDeckCard, name: string) => void;
  /**
   * Le panneau « Rendre » d'une ligne est-il ouvert ? L'état vit dans la composition, comme celui des
   * détails : une relecture qui remplace un instant les tableaux par le chargement démonte la ligne,
   * et un état porté par elle se perdrait avec elle (le panneau se refermerait tout seul).
   */
  returningOf: (line: LocalDeckCard) => boolean;
  toggleReturning: (line: LocalDeckCard, open?: boolean) => void;
}

const who = (row: DeckTableRow, line: LocalDeckCard) => `${row.name} (${line.languageCode})`;

type Write = { quantity: number; proxyQuantity: number } | null;

/** L'avis de tête de C23 : la ligne est retirée avec ses empruntés, sans proxy, `null` s'il n'y en a pas. */
function removalNotice(name: string, line: LocalDeckCard): LeavingNotice | null {
  const leaving = borrowedLeaving(line, null);
  return leaving === 0 ? null : { removed: { name, count: leaving } };
}

/**
 * Ce qu'un geste de baisse écrit (D23) : l'écriture où chaque carte empruntée qui sortirait est
 * remplacée par un proxy, et l'avis sous la ligne. `write` nul : la ligne se retire, sans avis.
 */
function lowering(line: LocalDeckCard, next: Write, proxyAllowed: boolean): { write: Write; notice: LeavingNotice | null } {
  const kept = keepBorrowedPlaces(line, next);
  if (kept === null) return { write: null, notice: null };
  const { leaving, ...write } = kept;
  return { write, notice: leaving > 0 ? borrowedLeavingNotice(leaving, !proxyAllowed) : null };
}

/** Le nom du « − » : il échange une carte empruntée contre un proxy, retire la ligne à 1 ou un exemplaire. */
function minusLabel(label: string, line: LocalDeckCard, next: Write, lastOne: boolean): string {
  if ((keepBorrowedPlaces(line, next)?.leaving ?? 0) > 0) return t("decks.swapBorrowedForProxy", { card: label });
  return lastOne ? t("decks.removeCardFromDeck", { card: label }) : t("decks.removeOneCopy", { card: label });
}

/**
 * Stepper d'une ligne (langue × extension). `−` à 1 retire la ligne (P4) ;
 * `+` suit `plusDecision` (P3) : stock identique, sinon choix dans le détail,
 * sinon proxy si le deck l'autorise, sinon désactivé.
 */
function LineStepper({ row, line, context }: { row: DeckTableRow; line: LocalDeckCard; context: EditContext }) {
  const { actions: offline } = useVtesOffline();
  const { deck, locked, actions, stock } = context;
  const busy = actions.pending.has(row.cardId);
  const label = who(row, line);
  const lent = context.borrowed.filter((option) => option.cardId === row.cardId);
  const decision = plusDecision(line, stock.get(row.cardId) ?? [], deck.proxyAllowed, availableBorrowed(lent));

  const save = (quantity: number, proxyQuantity: number, notice: LeavingNotice | null = null) =>
    actions.run(
      row.cardId,
      () =>
        offline.saveDeckCard(deck.key, {
          cardId: line.cardId,
          languageCode: line.languageCode,
          cardSetId: line.cardSetId,
          quantity,
          proxyQuantity: Math.min(proxyQuantity, quantity),
        }),
      notice,
    );

  const lowerNext = lowerLine(line, line.quantity - 1);
  const lowered = lowering(line, lowerNext, deck.proxyAllowed);
  const minus = () =>
    lowered.write
      ? save(lowered.write.quantity, lowered.write.proxyQuantity, lowered.notice)
      : actions.run(
          row.cardId,
          () => offline.removeDeckCard(deck.key, line.cardId, line.languageCode, line.cardSetId),
          null,
        );
  const minusName = minusLabel(label, line, lowerNext, line.quantity <= 1);
  const swaps = lowered.notice !== null;

  const plus = () => {
    if (decision.kind === "real") void save(line.quantity + 1, line.proxyQuantity);
    else if (decision.kind === "proxy") void save(line.quantity + 1, line.proxyQuantity + 1);
    else if (decision.kind === "choose") context.openDetail(row.cardId);
  };

  const plusTitle =
    decision.kind === "disabled"
      ? decision.reason
      : decision.kind === "choose"
        ? chooseTitle(decision.options)
        : decision.kind === "proxy"
          ? t("decks.plusAddsProxy")
          : undefined;

  return (
    <span className="qty-stepper" role="group" aria-label={t("decks.quantityOf", { card: label })}>
      <button
        type="button"
        className="qty-stepper__btn"
        aria-label={minusName}
        title={swaps ? minusName : undefined}
        disabled={locked || busy}
        onClick={() => void minus()}
      >
        −
      </button>
      <span className="qty-stepper__value" data-testid="deck-card-quantity">
        {line.quantity}
      </span>
      <button
        type="button"
        className="qty-stepper__btn"
        aria-label={t("decks.addOneCopy", { card: label })}
        title={plusTitle}
        disabled={locked || busy || decision.kind === "disabled"}
        data-plus={decision.kind}
        onClick={plus}
      >
        +
      </button>
    </span>
  );
}

/** Pourquoi le `+` fait choisir : d'autres impressions libres, ou seulement des cartes empruntées (D31). */
const chooseTitle = (options: readonly StockAvailability[]) =>
  options.length > 0 ? t("decks.chooseOtherPrinting") : t("decks.chooseBorrowed");

/** Cellule de quantité d'une carte : stepper si une seule ligne, sinon l'icône de P2. */
function RowQuantity({ row, context }: { row: DeckTableRow; context: EditContext }) {
  if (row.lines.length === 1) return <LineStepper row={row} line={row.lines[0]} context={context} />;
  const hint = t("decks.mergedHint", { total: row.lines.length });
  return (
    <span className="qty-stepper qty-stepper--merged">
      <button
        type="button"
        className="qty-stepper__btn qty-stepper__btn--icon"
        aria-label={t("decks.nameWithHint", { name: row.name, hint })}
        title={hint}
        aria-expanded={context.openDetailId(row.cardId) !== undefined}
        aria-controls={context.openDetailId(row.cardId)}
        data-testid="deck-card-merged"
        onClick={() => context.toggleDetail(row.cardId)}
      >
        <StackIcon size={14} />
      </button>
      <span className="qty-stepper__value" data-testid="deck-card-quantity">
        {row.quantity}
      </span>
    </span>
  );
}

/**
 * Écrit une ligne d'une carte, ou la retire quand il n'en reste rien (`null`). Avec `lowers`, le
 * geste est une baisse : une carte empruntée qui sortirait est remplacée par un proxy (D23). Sans,
 * `null` est le retrait explicite de la ligne, qui garde C23 et son avis de tête.
 */
function useLineWriter(row: DeckTableRow, line: LocalDeckCard, context: EditContext) {
  const { actions: offline } = useVtesOffline();
  const { deck, actions } = context;
  return (wanted: Write, lowers = false) => {
    const { write: next, notice } = lowers
      ? lowering(line, wanted, deck.proxyAllowed)
      : { write: wanted, notice: wanted === null ? removalNotice(row.name, line) : null };
    return actions.run(
      row.cardId,
      () =>
        next
          ? offline.saveDeckCard(deck.key, {
              cardId: line.cardId,
              languageCode: line.languageCode,
              cardSetId: line.cardSetId,
              ...next,
            })
          : offline.removeDeckCard(deck.key, line.cardId, line.languageCode, line.cardSetId),
      notice,
    );
  };
}

/** « Possédé » devient « réel » quand la part tient une carte empruntée : ce n'est plus tout à fait un exemplaire à soi. */
type PartKind = "owned" | "real" | "proxy";

const partKind = (part: LinePart, borrowed: number): PartKind => (part === "owned" && borrowed > 0 ? "real" : part);

const PART_KEYS = { owned: "decks.partOwned", real: "decks.partReal", proxy: "decks.partProxy" } as const;

const REMOVE_PART_KEYS = {
  owned: "decks.removeOwnedParts",
  real: "decks.removeRealParts",
  proxy: "decks.removeProxyParts",
} as const;

const partWord = (part: LinePart, count: number, borrowed = 0) => t(PART_KEYS[partKind(part, borrowed)], { count });

/**
 * Stepper d'une part de ligne, quand la carte a plusieurs lignes (là où la
 * ligne entière avait le sien) : `+` sur les possédés prend au stock de la même
 * impression, `+` sur les proxies en ajoute un si le deck les autorise.
 */
function PartStepper({ row, line, part, context }: { row: DeckTableRow; line: LocalDeckCard; part: LinePart; context: EditContext }) {
  const write = useLineWriter(row, line, context);
  const { deck, locked, actions, stock } = context;
  const busy = actions.pending.has(row.cardId);
  const label = `${who(row, line)}, ${partWord(part, 2, line.borrowedQuantity ?? 0)}`;
  const canAdd =
    part === "proxy" ? deck.proxyAllowed : plusDecision(line, stock.get(row.cardId) ?? [], false).kind === "real";
  const count = part === "proxy" ? line.proxyQuantity : line.quantity - line.proxyQuantity;
  const lowered = partWrite(line, part, -1);
  const minusName = minusLabel(label, line, lowered, false);
  return (
    <span className="qty-stepper" role="group" aria-label={t("decks.quantityOf", { card: label })} data-testid="deck-card-part-stepper">
      <button
        type="button"
        className="qty-stepper__btn"
        aria-label={minusName}
        title={(keepBorrowedPlaces(line, lowered)?.leaving ?? 0) > 0 ? minusName : undefined}
        disabled={locked || busy}
        onClick={() => void write(lowered, true)}
      >
        −
      </button>
      <span className="qty-stepper__value">{count}</span>
      <button
        type="button"
        className="qty-stepper__btn"
        aria-label={t("decks.addOneCopy", { card: label })}
        disabled={locked || busy || !canAdd}
        onClick={() => void write(partWrite(line, part, 1))}
      >
        +
      </button>
    </span>
  );
}

/**
 * La poubelle d'une ligne de deck : elle retire la ligne entière d'un coup, possédés, empruntés et proxies
 * (C23). Les empruntés sortent sans proxy, l'avis de tête le dit et l'autorisation de proxy n'est pas rendue
 * (Q7). Une seule fois par ligne : au bout de sa rangée du tableau quand la carte n'a qu'une ligne, à côté du
 * stepper de la ligne dans le détail sinon. Son nom ne double pas celui du « − » à 1.
 */
function LineTrash({ row, line, context }: { row: DeckTableRow; line: LocalDeckCard; context: EditContext }) {
  const write = useLineWriter(row, line, context);
  const label = t("decks.removeWholeLine", { card: who(row, line) });
  return (
    <button
      type="button"
      className="btn-danger-text deck-card-detail__trash"
      disabled={context.actions.pending.has(row.cardId)}
      aria-label={label}
      title={label}
      data-testid="deck-card-line-remove"
      onClick={() => void write(null)}
    >
      <TrashIcon size={18} aria-hidden="true" />
    </button>
  );
}

/**
 * Une ligne langue × extension du détail. Avec des exemplaires possédés et des
 * proxies, elle se lit en deux rangées (lot Import VDB, 2026-12-10), chacune
 * avec son nombre, son retrait et, pour les proxies, la conversion : « 2 × EN ·
 * KMW · 1 proxy » se lisait comme une ligne toute en proxy.
 */
function DetailLine({ row, line, context }: { row: DeckTableRow; line: LocalDeckCard; context: EditContext }) {
  const write = useLineWriter(row, line, context);
  const { locked, actions, setLabel } = context;
  const busy = actions.pending.has(row.cardId);
  const parts = lineParts(line);
  const many = row.lines.length > 1;
  const [reprinting, setReprinting] = useState(false);
  const returning = context.returningOf(line);
  const reprintId = useId();
  const borrowed = line.borrowedQuantity ?? 0;
  const returnButton = borrowed > 0 && (
    <button
      type="button"
      className="btn-text"
      aria-expanded={returning}
      aria-label={t("decks.returnBorrowed", { card: who(row, line) })}
      data-testid="deck-card-return-toggle"
      onClick={() => context.toggleReturning(line)}
    >
      {t("decks.returnShort")}
    </button>
  );
  const reprintButton = !locked && (
    <ReprintToggle who={who(row, line)} open={reprinting} panelId={reprintId} onToggle={() => setReprinting((open) => !open)} />
  );
  const where = (
    <>
      {line.languageCode} · <span data-testid="deck-card-set">{setLabel(line.cardSetId)}</span>
    </>
  );
  const pending = line.pending && ` · ${t("decks.pendingSyncInline")}`;
  // Le retrait d'une part laisse les proxies et fait sortir les empruntés par un proxy (D23).
  const removePart = (aria: string, next: ReturnType<typeof partWrite>, part: LinePart) =>
    !locked && (
      <button
        type="button"
        className="btn-danger-text"
        disabled={busy}
        aria-label={aria}
        data-testid="deck-card-detail-remove"
        data-part={part}
        onClick={() => void write(next, true)}
      >
        {t("decks.removeFromDeck")}
      </button>
    );
  // La poubelle d'une carte à plusieurs lignes est ici, à côté du stepper de sa ligne ; celle d'une carte à une
  // seule ligne est au bout de sa rangée du tableau.
  const removeLine = many && !locked && <LineTrash row={row} line={line} context={context} />;

  return (
    <li
      className={`deck-card-detail__line${parts.length > 0 ? " deck-card-detail__line--split" : ""}`}
      data-testid="deck-card-line"
      data-card-id={line.cardId}
      data-language={line.languageCode}
      data-card-set-id={line.cardSetId}
      data-quantity={line.quantity}
      data-proxy-quantity={line.proxyQuantity}
      data-pending={line.pending}
    >
      {parts.length === 0 ? (
        <>
          <span className="deck-card-detail__label">
            {!many && `${line.quantity} × `}
            {where}
            {line.proxyQuantity > 0 && ` · ${t("decks.proxyCount", { count: line.proxyQuantity })}`}
            <LentMark count={line.lentQuantity ?? 0} />
            <BorrowedMark count={borrowed} />
            {pending}
          </span>
          {many && <LineStepper row={row} line={line} context={context} />}
          {reprintButton}
          {returnButton}
          {removeLine}
        </>
      ) : (
        parts.map(({ part, count }, index) => (
          <div key={part} className="deck-card-detail__part" data-testid="deck-card-line-part" data-part={part} data-count={count}>
            <span className="deck-card-detail__label">
              {!many && `${count} × `}
              {part === "owned" ? where : `${line.languageCode} · ${setLabel(line.cardSetId)}`}
              {` · ${partWord(part, count, borrowed)}`}
              {part === "owned" && <LentMark count={line.lentQuantity ?? 0} />}
              {part === "owned" && <BorrowedMark count={borrowed} />}
              {pending}
            </span>
            {many && <PartStepper row={row} line={line} part={part} context={context} />}
            {removePart(
              t(REMOVE_PART_KEYS[partKind(part, borrowed)], { card: who(row, line) }),
              partWrite(line, part, "remove"),
              part,
            )}
            {/* Ces boutons valent pour toute la ligne : au bout de sa première rangée, sans rangée à eux (maquettes du 2026-12-13). */}
            {index === 0 && reprintButton}
            {index === 0 && returnButton}
            {index === 0 && removeLine}
          </div>
        ))
      )}
      {borrowed > 0 && !locked && (
        <p className="hint" data-testid="deck-card-borrowed-hint">
          {t("decks.lineBorrowedHint", {
            real: t("decks.realCopyCount", { count: line.quantity - line.proxyQuantity }),
            count: borrowed,
          })}
        </p>
      )}
      {returning && <ReturnFromDeck deck={context.deck} line={line} who={who(row, line)} onDone={() => context.toggleReturning(line, false)} />}
      {reprinting && !locked && (
        <ReprintPanel
          id={reprintId}
          deckKey={context.deck.key}
          line={line}
          who={who(row, line)}
          setLabel={setLabel}
          busy={busy}
          onClose={() => setReprinting(false)}
        />
      )}
    </li>
  );
}

/**
 * Détail d'une carte, sous sa ligne (P2) : chaque ligne langue × extension,
 * son stepper quand la carte en a plusieurs, la conversion de proxies, le
 * retrait ; puis les exemplaires libres d'autres langues ou extensions (P3)
 * et l'ajout d'un proxy.
 */
function CardLinesDetail({ row, context, id }: { row: DeckTableRow; context: EditContext; id: string }) {
  const { db, actions: offline } = useVtesOffline();
  const { deck, locked, actions, stock, setLabel } = context;
  const busy = actions.pending.has(row.cardId);
  const replaceOpen = context.replacingOpen(row.cardId);
  const lent = locked ? [] : context.borrowed.filter((option) => option.cardId === row.cardId);
  const replaceId = useId();
  const options = (stock.get(row.cardId) ?? []).filter((entry) => entry.available > 0);

  const addFrom = (entry: StockAvailability) => {
    const existing = row.lines.find(
      (line) => line.languageCode === entry.languageCode && line.cardSetId === entry.cardSetId,
    );
    return actions.run(row.cardId, () =>
      offline.saveDeckCard(deck.key, {
        cardId: row.cardId,
        languageCode: entry.languageCode,
        cardSetId: entry.cardSetId,
        quantity: (existing?.quantity ?? 0) + 1,
        proxyQuantity: existing?.proxyQuantity ?? 0,
      }),
    );
  };

  // Une carte empruntée (D24, D33) : elle remplace d'abord un proxy de la carte, d'une autre
  // impression comprise ; sans proxy à remplacer, la ligne de son impression entre en proxy puis
  // l'emprunt prend sa place.
  const addBorrowed = (option: BorrowedOption) => {
    const existing = row.lines.find(
      (line) => line.languageCode === option.languageCode && line.cardSetId === option.cardSetId,
    );
    return actions.run(
      row.cardId,
      async () => {
        const source = { ...option, available: option.quantity };
        const plan = planBorrowOne(await readDeckCards(db, deck.key), source, 1);
        if (plan) {
          const { saved, dropped, borrows } = plan;
          await offline.serveDeckFromStock(deck.key, { saved, dropped, borrows });
          return;
        }
        await offline.saveDeckCard(deck.key, {
          cardId: row.cardId,
          languageCode: option.languageCode,
          cardSetId: option.cardSetId,
          quantity: (existing?.quantity ?? 0) + 1,
          proxyQuantity: (existing?.proxyQuantity ?? 0) + 1,
          borrows: [intentOf(option, 1)],
        });
      },
      { entered: borrowedSentence([{ lender: option.lender, count: 1 }]) },
    );
  };

  // La carte joue des proxies : un exemplaire du stock en remplace un au lieu d'ajouter une carte (2026-12-10).
  const replacing = replacesProxy(row.lines);
  const replaceFrom = (entry: StockAvailability) =>
    actions.run(row.cardId, async () => {
      const snapshot = await readStockSnapshot(db, [row.cardId]);
      const plan = planReplaceOne(await readDeckCards(db, deck.key), row.cardId, entry, deck.inventoryKey, snapshot);
      if (!plan) throw new Error(t("decks.copyNotFree"));
      const { saved, dropped, transfers, takes } = plan;
      await offline.serveDeckFromStock(deck.key, { saved, dropped, transfers, takes });
    });

  const addProxy = () => {
    const line = row.lines[0];
    return actions.run(row.cardId, () =>
      offline.saveDeckCard(deck.key, {
        cardId: line.cardId,
        languageCode: line.languageCode,
        cardSetId: line.cardSetId,
        quantity: line.quantity + 1,
        proxyQuantity: line.proxyQuantity + 1,
      }),
    );
  };

  const free = options.reduce((sum, entry) => sum + entry.available, 0);
  // `extra` : « + Un proxy » à la suite des boutons d'ajout, sur la même rangée (2026-12-13).
  const stockChips = (extra?: ReactNode) =>
    !locked &&
    options.length > 0 && (
    <div className="deck-card-detail__add">
      <p className="deck-card-detail__kicker" data-testid="deck-card-stock-kicker">
        {replacing ? STOCK_REPLACE_KICKER : STOCK_ADD_KICKER}
      </p>
      {options.map((entry) => (
        <button
          key={`${entry.languageCode}|${entry.cardSetId}`}
          type="button"
          className="chip-action"
          disabled={busy}
          data-testid="deck-card-stock-option"
          data-language={entry.languageCode}
          data-card-set-id={entry.cardSetId}
          data-replaces={replacing}
          onClick={() => void (replacing ? replaceFrom(entry) : addFrom(entry))}
        >
          <PlusIcon size={14} />
          {entry.languageCode} · {setLabel(entry.cardSetId)} · {t("decks.availableCount", { count: entry.available })}
        </button>
      ))}
      {extra}
    </div>
  );
  const proxyChip = !locked && deck.proxyAllowed && (
    <button type="button" className="chip-action" disabled={busy} data-testid="deck-card-add-proxy" onClick={() => void addProxy()}>
      <PlusIcon size={14} />
      {t("decks.oneProxy")}
    </button>
  );
  const proxyLines = locked ? [] : row.lines.filter((line) => line.proxyQuantity > 0);
  const proxies = proxyLines.reduce((sum, line) => sum + line.proxyQuantity, 0);

  // D15 (2026-12-13) : les lignes d'abord ; la rangée des ajouts (boutons du stock quand la carte ne joue pas
  // de proxy, puis la pilule « Remplacer des proxies » et « + Un proxy ») ; la section dépliée dessous.
  return (
    <div className="deck-card-detail" id={id} data-testid="deck-card-detail">
      <ul className="deck-card-detail__lines">
        {row.lines.map((line) => (
          <DetailLine key={`${line.languageCode}|${line.cardSetId}`} row={row} line={line} context={context} />
        ))}
      </ul>
      {proxies === 0 && stockChips(proxyChip)}
      {proxies === 0 && proxyChip && options.length === 0 && <div className="deck-card-detail__add">{proxyChip}</div>}
      {/* Après les exemplaires du stock (C37) ; avec des proxies, le remplacement est dans la section dépliée. */}
      {proxies === 0 && (
        <BorrowedChips options={lent} busy={busy} setAbbrev={context.setAbbrev} onAdd={(option) => void addBorrowed(option)} />
      )}
      {proxies > 0 && (
        <>
          <div className="deck-card-detail__add">
            <ReplaceProxiesToggle
              proxies={proxies}
              open={replaceOpen}
              panelId={replaceId}
              onToggle={() => context.toggleReplacing(row.cardId)}
            />
            {proxyChip}
            <AddBorrowedControl options={lent} busy={busy} setAbbrev={context.setAbbrev} onAdd={(option) => void addBorrowed(option)} />
          </div>
          {replaceOpen && (
            <ReplaceProxiesPanel
              id={replaceId}
              deck={deck}
              cardId={row.cardId}
              name={row.name}
              proxyLines={proxyLines}
              free={free}
              busy={busy}
              chips={stockChips()}
              setLabel={setLabel}
              onBorrow={(line) => context.borrowFor(line, row.name)}
              onClose={() => context.toggleReplacing(row.cardId)}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Composition éditable du deckbuilder (lot Affichage des decks, D4) : les
 * tableaux de `DeckTables`, avec un stepper par carte et un détail au clic sur
 * le nom. Lecture locale ; les modifications passent par la file.
 */
export function DeckComposition({
  deck,
  lines,
  locked,
}: {
  deck: LocalDeck;
  lines: LocalDeckCard[] | undefined;
  /** Deck archivé : le serveur refuse toute modification. */
  locked: boolean;
}) {
  // Appelés avant tout retour anticipé (règle des hooks).
  const recent = useRecentIncreases(lines);
  const isDesktop = useIsDesktop();
  const cardSets = useCardSetOptions();
  const actions = useRowActions();
  const detailPrefix = useId();
  const [openCards, setOpenCards] = useState<ReadonlySet<number>>(new Set());
  const [returningLines, setReturningLines] = useState<ReadonlySet<string>>(new Set());
  const [replacingCards, setReplacingCards] = useState<ReadonlySet<number>>(new Set());
  const [borrowing, setBorrowing] = useState<{ line: LocalDeckCard; name: string } | null>(null);
  const cardIds = useMemo(() => (lines ?? []).map((line) => line.cardId), [lines]);
  // Les faits de la liste vide (avant l'arrivée des lignes) ne se gardent pas : relayés pendant la lecture des
  // vraies cartes, ils rendraient tout « Hors catalogue local » un instant, puis remonteraient les détails ouverts.
  const readFacts = useDeckCardFacts(cardIds);
  const keptFacts = useLastDefined(cardIds.length > 0 ? readFacts : undefined);
  const facts = cardIds.length > 0 ? keptFacts : readFacts;
  const stock = useLastDefined(useDeckStockAvailability(cardIds));
  const borrowed = useLastDefined(useBorrowedOptions());
  const tables = useMemo(() => (lines && facts ? buildDeckTables(lines, facts) : null), [lines, facts]);
  const catalogLoading = useCatalogLoading();

  // Lot 12 (A8) : tant que le catalogue arrive, les lignes seraient « Hors
  // catalogue local » ; la composition attend, sans rien bloquer (1b-78).
  if (lines !== undefined && lines.length > 0 && catalogLoading) {
    return <CatalogLoadingComposition variant="list" />;
  }
  if (lines === undefined || tables === null || stock === undefined || borrowed === undefined) {
    return <LoadingState groups={2} caption={t("decks.readingComposition")} />;
  }
  if (lines.length === 0) {
    return (
      <>
        {actions.removed && <RemovedBorrowedNotice removed={actions.removed} onClose={actions.dismissRemoved} />}
        <p className="empty-state__body" data-testid="deck-cards-empty">
          {t("decks.deckEmptyAdd")}
        </p>
      </>
    );
  }

  const flip = (current: ReadonlySet<number>, cardId: number) => {
    const next = new Set(current);
    if (next.has(cardId)) next.delete(cardId);
    else next.add(cardId);
    return next;
  };
  const toggle = (cardId: number) => {
    // Un détail refermé oublie sa section « Remplacer des proxies ».
    if (openCards.has(cardId)) setReplacingCards((current) => new Set([...current].filter((id) => id !== cardId)));
    setOpenCards((current) => flip(current, cardId));
  };
  // Le `+` qui fait choisir ouvre le détail ; s'il y a une carte empruntée, sa section de remplacement aussi (D31).
  const openChoice = (cardId: number) => {
    setOpenCards((current) => new Set(current).add(cardId));
    if (borrowed.some((option) => option.cardId === cardId)) setReplacingCards((current) => new Set(current).add(cardId));
  };
  const detailId = (row: DeckTableRow) => `${detailPrefix}-${row.cardId}`;
  const context: EditContext = {
    deck,
    locked,
    actions,
    stock,
    borrowed,
    setLabel: (cardSetId) => cardSetLabelById(cardSetId, cardSets.byId),
    setAbbrev: (cardSetId) => cardSets.byId.get(cardSetId)?.abbrev ?? t("decks.setShortNumber", { id: cardSetId }),
    replacingOpen: (cardId) => replacingCards.has(cardId),
    toggleReplacing: (cardId) => setReplacingCards((current) => flip(current, cardId)),
    openDetail: openChoice,
    toggleDetail: toggle,
    openDetailId: (cardId) => (openCards.has(cardId) ? `${detailPrefix}-${cardId}` : undefined),
    borrowFor: (line, name) => setBorrowing({ line, name }),
    returningOf: (line) => returningLines.has(lineKey(line)),
    toggleReturning: (line, open) =>
      setReturningLines((current) => {
        const key = lineKey(line);
        const next = new Set(current);
        if (open ?? !next.has(key)) next.add(key);
        else next.delete(key);
        return next;
      }),
  };
  const recentOf = (row: DeckTableRow) =>
    row.lines.reduce((sum, line) => sum + (recent.get(lineKey(line)) ?? 0), 0);
  const showProxies = deck.proxyAllowed || lines.some((line) => line.proxyQuantity > 0);

  return (
    <>
    {actions.removed && <RemovedBorrowedNotice removed={actions.removed} onClose={actions.dismissRemoved} />}
    <DeckTables
      tables={tables}
      editable={!locked}
      showProxies={showProxies}
      renderQuantity={locked ? undefined : (row) => <RowQuantity row={row} context={context} />}
      renderRowEnd={locked ? undefined : (row) => (row.lines.length === 1 ? <LineTrash row={row} line={row.lines[0]} context={context} /> : null)}
      renderName={(row) => {
        const delta = isDesktop ? recentOf(row) : 0;
        return (
          <>
            <button
              type="button"
              className="deck-table__name-btn"
              aria-expanded={openCards.has(row.cardId)}
              aria-controls={openCards.has(row.cardId) ? detailId(row) : undefined}
              data-testid="deck-card-open"
              onClick={() => toggle(row.cardId)}
            >
              {row.name}
            </button>
            {delta > 0 && <span className="deck-table__recent">{t("decks.justAdded", { total: delta })}</span>}
          </>
        );
      }}
      rowClassName={(row) => (isDesktop && recentOf(row) > 0 ? "deck-table__row--recent" : undefined)}
      renderDetail={(row) => (
        <>
          {actions.errors.has(row.cardId) && (
            <p className="error-text deck-table__error" role="alert">
              <RefusalMessage message={actions.errors.get(row.cardId) ?? ""} />
            </p>
          )}
          {actions.entered.has(row.cardId) && (
            <p className="feedback-text" role="status" data-testid="deck-card-borrowed-entering">
              {actions.entered.get(row.cardId)}
            </p>
          )}
          {actions.notices.has(row.cardId) && (
            <p className="deck-card-notice" role="status" data-testid="deck-card-borrowed-leaving">
              <WarningIcon size={20} weight="fill" aria-hidden="true" className="deck-card-notice__icon" />
              <span className="deck-card-notice__text">
                <LeavingText text={actions.notices.get(row.cardId) ?? ""} />
              </span>
            </p>
          )}
          {openCards.has(row.cardId) && <CardLinesDetail row={row} context={context} id={detailId(row)} />}
        </>
      )}
    />
    {borrowing && (
      <LoanForm
        direction="in"
        backLabel={deck.name}
        prefill={{
          cardId: borrowing.line.cardId,
          cardName: borrowing.name,
          languageCode: borrowing.line.languageCode,
          cardSetId: borrowing.line.cardSetId,
          source: { kind: "deck", key: deck.key },
        }}
        onClose={() => setBorrowing(null)}
      />
    )}
    </>
  );
}
