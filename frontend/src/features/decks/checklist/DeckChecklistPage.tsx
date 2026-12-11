import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { PrinterIcon } from "@phosphor-icons/react";
import { Link } from "../../../app/Link";
import { navigate } from "../../../app/routes";
import { LoadingState } from "../../../components/Loading";
import { BackRow } from "../../../components/Sheet";
import { plural } from "../../../labels";
import { useLocalDeck, useLocalDeckCards, type DeckKey, type LocalDeck } from "../../../offline/vtes";
import { buildDeckTables, type DeckCardFacts } from "../deckTablesModel";
import { useDeckCardFacts } from "../useDeckCardFacts";
import { placeBubble } from "./bubblePlacement";
import { buildChecklist, describeShares, type Checklist, type ChecklistCard, type ChecklistPart, type ChecklistSection } from "./checklistModel";
import { clampNotes, notesPrintable } from "./checklistNotes";
import { freeCover, freeCoverByInventory, podSetIds, useChecklistSource, type ChecklistSource } from "./checklistSource";
import "./checklistPrint.css";

/**
 * Checklist d'assemblage d'un deck (Lot 17, P6), `#/decks/<clé>/checklist` :
 * une page à imprimer, une case par exemplaire, et pour chaque carte le
 * rangement où la prendre. Elle remplace la skill `checklist-assemblage-vtes`
 * hors de l'application, sans son chapeau d'analyse (les notes du deck peuvent
 * tenir ce rôle).
 *
 * Mise en page : sections dans l'ordre des types de l'outil, en deux colonnes.
 * À l'impression (`checklistPrint.css`), seul le bloc `.ck-sheet` reste, sur
 * une page A4 quand le deck y tient, sans compteur ni pied de page.
 */

type BoxState = "in-deck" | "in-collection" | "to-get";

const STATE_LABEL: Record<BoxState, string> = {
  "in-deck": "déjà dans le deck",
  "in-collection": "un exemplaire libre de la collection peut le remplacer",
  "to-get": "à se procurer",
};

const STATE_OF_KIND: Record<ChecklistPart["kind"], BoxState> = { real: "in-deck", free: "in-collection", proxy: "to-get" };

/** Une case ; les cases vides (à se procurer) n'ont pas de `data-state`. */
function Box({ state, label, focusable = true }: { state: BoxState; label: string; focusable?: boolean }) {
  return (
    <input
      type="checkbox"
      className="ck-box"
      data-state={state === "to-get" ? undefined : state}
      aria-label={`${label}, ${STATE_LABEL[state]}`}
      tabIndex={focusable ? undefined : -1}
    />
  );
}

function Boxes({ count, label, state, focusable = true }: { count: number; label: string; state: BoxState; focusable?: boolean }) {
  return (
    <span className="ck-boxes">
      {Array.from({ length: count }, (_, index) => (
        <Box key={index} state={state} label={`${label}, exemplaire ${index + 1}`} focusable={focusable} />
      ))}
    </span>
  );
}

/**
 * Les cases « in-collection » d'une ligne en un seul arrêt de tabulation : au
 * survol, au focus et au toucher, une bulle dit où sont les exemplaires libres.
 * Les cases du groupe restent cliquables mais sortent de l'ordre de tabulation ;
 * Entrée ou Espace sur le groupe coche la suivante. Rien ne s'imprime (la bulle
 * n'existe qu'ouverte, et `checklistPrint.css` la masque).
 */
function FreeBoxes({ part, label }: { part: ChecklistPart; label: string }) {
  const where = describeShares(part.where ?? []);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const bubbleId = useId();
  const open = (hover || focus || pinned) && where !== "";
  // La bulle est en `position: fixed`, placée à gauche du groupe de cases (`bubblePlacement.ts`) : une bulle absolue dans les
  // colonnes CSS déborde de la dernière colonne et fait regrandir la feuille (les cases bougent sous le pointeur).
  const [place, setPlace] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (rect) setPlace(placeBubble(rect, document.documentElement.clientWidth));
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open]);
  useEffect(() => {
    if (!pinned) return;
    const close = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [pinned]);
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Escape") {
      setPinned(false);
      setHover(false);
      return;
    }
    if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    const boxes = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input.ck-box"));
    const next = boxes.find((box) => !box.checked);
    if (next) next.click();
    else boxes[boxes.length - 1]?.click();
  };
  if (where === "") return <Boxes count={part.count} label={label} state="in-collection" />;
  return (
    <span
      ref={ref}
      className="ck-free"
      role="group"
      tabIndex={0}
      aria-label={`${label}, ${part.count} exemplaire${part.count > 1 ? "s" : ""} libre${part.count > 1 ? "s" : ""} de la collection : ${where}`}
      aria-describedby={open ? bubbleId : undefined}
      data-testid="checklist-free"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setFocus(false);
        setPinned(false);
      }}
      onClick={() => setPinned(true)}
      onKeyDown={onKeyDown}
    >
      <Boxes count={part.count} label={label} state="in-collection" focusable={false} />
      {open && (
        <span id={bubbleId} role="tooltip" className="ck-free__where" data-testid="checklist-free-where" style={place}>
          {where}
        </span>
      )}
    </span>
  );
}

function CardRow({ card }: { card: ChecklistCard }) {
  return (
    <li className="ck-card" data-testid="checklist-card" data-card-id={card.cardId}>
      <span className="ck-name">
        {card.quantity}x {card.label}
      </span>
      <span className="ck-right">
        {card.pod && (
          <span className="ck-pod" data-testid="checklist-pod">
            POD
          </span>
        )}
        {card.parts.map((part, index) => (
          <span key={index} className="ck-part" data-kind={part.kind} data-testid="checklist-part">
            {part.kind === "free" ? (
              <FreeBoxes part={part} label={card.label} />
            ) : (
              <Boxes count={part.count} label={card.label} state={STATE_OF_KIND[part.kind]} />
            )}
          </span>
        ))}
      </span>
    </li>
  );
}

function Section({ section }: { section: ChecklistSection }) {
  if (section.cards.length === 0) return null;
  return (
    <section className="ck-section" data-testid="checklist-section" data-section={section.key}>
      <h3 className="ck-section__title">
        <span>{section.title}</span>
        <span className="ck-section__total">{section.total}</span>
      </h3>
      <ul className="ck-list">
        {section.cards.map((card) => (
          <CardRow key={card.cardId} card={card} />
        ))}
      </ul>
    </section>
  );
}

const rowCount = (checklist: Checklist) =>
  [checklist.crypt, ...checklist.library].reduce((sum, section) => sum + section.cards.length, 0);

function Notes({ notes, printable }: { notes: string | null; printable: boolean }) {
  const clamped = clampNotes(notes);
  if (clamped === null) return null;
  return (
    <div className="ck-notes" data-testid="checklist-notes" data-truncated={clamped.truncated ? "true" : "false"}
      data-print={printable ? "shown" : "hidden"}
    >
      <p className="ck-notes__text">{clamped.text}</p>
      {clamped.truncated && (
        <p className="ck-notes__hint" data-testid="checklist-notes-truncated">
          Notes tronquées : le texte complet est sur la page du deck.
        </p>
      )}
    </div>
  );
}

function Legend() {
  const items: Array<[BoxState, string]> = [
    ["in-deck", "déjà dans le deck"],
    ["in-collection", "proxy qu'un exemplaire libre de la collection peut remplacer"],
    ["to-get", "proxy à se procurer"],
  ];
  return (
    <footer className="ck-legend" data-testid="checklist-legend">
      {items.map(([state, text]) => (
        <span key={state} className="ck-legend__item" data-testid="checklist-legend-item" data-legend={state}>
          <input type="checkbox" className="ck-box" data-state={state === "to-get" ? undefined : state} disabled aria-hidden="true" tabIndex={-1} />
          {text}
        </span>
      ))}
      <span className="ck-legend__item" data-testid="checklist-legend-item" data-legend="pod">
        <span className="ck-pod">POD</span>
        carte disponible en impression à la demande
      </span>
    </footer>
  );
}

function Sheet({ deck, checklist }: { deck: LocalDeck; checklist: Checklist }) {
  return (
    <article className="ck-sheet" data-testid="deck-checklist">
      <header className="ck-head">
        <h2 className="ck-title" data-testid="checklist-title">
          {deck.name}
        </h2>
        <p className="ck-meta" data-testid="checklist-counts">
          Crypte : {plural(checklist.crypt.total, "carte")} · Bibliothèque : {plural(checklist.libraryTotal, "carte")}
        </p>
      </header>
      <Notes notes={deck.notes} printable={notesPrintable(rowCount(checklist))} />
      <div className="ck-columns">
        <Section section={checklist.crypt} />
        {checklist.library.map((section) => (
          <Section key={section.key} section={section} />
        ))}
      </div>
      <Legend />
    </article>
  );
}

/** Le deck lu dans la projection (rangement, libres ailleurs) et dans le miroir du catalogue. */
function useChecklist(
  deck: LocalDeck,
  lines: NonNullable<ReturnType<typeof useLocalDeckCards>>,
  facts: Map<number, DeckCardFacts>,
  input: ChecklistSource,
): Checklist {
  return useMemo(() => {
    return buildChecklist(
      buildDeckTables(lines, facts),
      freeCover(input, deck.key),
      podSetIds(input.cardSets),
      freeCoverByInventory(input, deck.key),
    );
  }, [deck, lines, facts, input]);
}

function ChecklistView({
  deck,
  lines,
  facts,
  input,
}: {
  deck: LocalDeck;
  lines: NonNullable<ReturnType<typeof useLocalDeckCards>>;
  facts: Map<number, DeckCardFacts>;
  input: ChecklistSource;
}) {
  const checklist = useChecklist(deck, lines, facts, input);
  const empty = lines.length === 0;
  return (
    <div className="page ck-page" data-testid="deck-checklist-page" data-deck-key={deck.key}>
      <div className="ck-screen">
        <BackRow label="Deck" onClick={() => navigate({ name: "deck", key: deck.key })} data-testid="checklist-back" />
        <div>
          <p className="kicker">{deck.name}</p>
          <h2 className="page-title">Checklist d'assemblage</h2>
          <p className="page-meta">Une case par exemplaire, la légende est en bas de la feuille.</p>
        </div>
        <div className="confirm-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={empty}
            data-testid="checklist-print"
            onClick={() => window.print()}
          >
            <PrinterIcon size={16} />
            Imprimer
          </button>
        </div>
      </div>
      {empty ? (
        <p className="empty-state__body" data-testid="checklist-empty">
          Ce deck n'a aucune carte : rien à assembler.
        </p>
      ) : (
        <Sheet deck={deck} checklist={checklist} />
      )}
    </div>
  );
}

export function DeckChecklistPage({ deckKey }: { deckKey: DeckKey }) {
  const deck = useLocalDeck(deckKey);
  const lines = useLocalDeckCards(deckKey);
  const cardIds = useMemo(() => (lines ?? []).map((line) => line.cardId), [lines]);
  const facts = useDeckCardFacts(cardIds);
  const input = useChecklistSource();
  if (deck === undefined || lines === undefined || facts === undefined || input === undefined) {
    return (
      <div className="page" data-testid="deck-checklist-loading">
        <LoadingState caption="Lecture du deck…" />
      </div>
    );
  }
  if (deck === null) {
    return (
      <div className="page" data-testid="deck-not-found">
        <h2 className="not-found__title">Deck introuvable</h2>
        <p className="not-found__body">Ce deck n'existe pas (ou plus) sur cet appareil.</p>
        <p>
          <Link to={{ name: "decks" }} className="btn-ghost">
            Retour aux decks →
          </Link>
        </p>
      </div>
    );
  }
  return <ChecklistView deck={deck} lines={lines} facts={facts} input={input} />;
}
