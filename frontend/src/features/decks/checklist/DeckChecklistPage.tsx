import { useMemo } from "react";
import { PrinterIcon } from "@phosphor-icons/react";
import { Link } from "../../../app/Link";
import { navigate } from "../../../app/routes";
import { LoadingState } from "../../../components/Loading";
import { BackRow } from "../../../components/Sheet";
import { plural } from "../../../labels";
import { useLocalDeck, useLocalDeckCards, type DeckKey, type InventoryKey, type LocalDeck } from "../../../offline/vtes";
import { computeMissing, type MissingInput } from "../../missing/missingCards";
import { useMissingInput } from "../../missing/readMissing";
import { buildDeckTables, type DeckCardFacts } from "../deckTablesModel";
import { useDeckCardFacts } from "../useDeckCardFacts";
import { buildChecklist, partText, type Checklist, type ChecklistCard, type ChecklistSection } from "./checklistModel";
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

function Boxes({ count, label }: { count: number; label: string }) {
  return (
    <span className="ck-boxes">
      {Array.from({ length: count }, (_, index) => (
        <input key={index} type="checkbox" className="ck-box" aria-label={`${label}, exemplaire ${index + 1}`} />
      ))}
    </span>
  );
}

function CardRow({ card }: { card: ChecklistCard }) {
  return (
    <li className="ck-card" data-testid="checklist-card" data-card-id={card.cardId}>
      <span className="ck-qty">{card.quantity}</span>
      <span className="ck-name">{card.label}</span>
      <span className="ck-parts">
        {card.parts.map((part, index) => (
          <span key={index} className="ck-part" data-kind={part.kind} data-testid="checklist-part">
            <Boxes count={part.count} label={card.label} />
            <span className="ck-where">{partText(part)}</span>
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
      <div className="ck-columns">
        <Section section={checklist.crypt} />
        {checklist.library.map((section) => (
          <Section key={section.key} section={section} />
        ))}
      </div>
    </article>
  );
}

/** Le deck lu dans la projection (rangement, libres ailleurs) et dans le miroir du catalogue. */
function useChecklist(
  deck: LocalDeck,
  lines: NonNullable<ReturnType<typeof useLocalDeckCards>>,
  facts: Map<number, DeckCardFacts>,
  input: MissingInput,
): Checklist {
  return useMemo(() => {
    const names = new Map(input.inventories.map((inventory) => [inventory.key, inventory.name]));
    const nameOf = (key: InventoryKey) => names.get(key) ?? "Rangement";
    const takes = new Map(computeMissing(input, { only: deck.key }).toTake.map((line) => [line.cardId, line]));
    return buildChecklist(buildDeckTables(lines, facts), nameOf(deck.inventoryKey ?? input.unsortedKey), takes, nameOf);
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
  input: MissingInput;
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
          <p className="page-meta">Une case par exemplaire, le rangement où le prendre à côté.</p>
        </div>
        {checklist.hasFree && (
          <p className="quote-block" data-testid="checklist-take-stock">
            Des exemplaires libres de la collection couvrent des proxies de ce deck. Faites{" "}
            <Link to={{ name: "deck", key: deck.key, intent: "take" }} data-testid="checklist-take-stock-link">
              « Prendre au stock »
            </Link>{" "}
            avant d'imprimer : la collection suivra ce qui sortira du classeur.
          </p>
        )}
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
  const input = useMissingInput();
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
