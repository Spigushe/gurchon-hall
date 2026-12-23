import { useMemo, useState } from "react";
import { plural } from "../../labels";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { formatDay, personName } from "./loansModel";
import {
  useLocalLoans,
  useLocalPlayers,
  useVtesOffline,
  type LocalDeck,
  type LocalDeckCard,
  type LocalLoan,
} from "../../offline/vtes";
import { splitIntoDeck, unservedLines } from "./borrowDeckModel";
import { serveDeck } from "./serveDeck";

/**
 * « Remplacer par une carte empruntée » (Lot 14b, D19, C19), dans le détail d'une carte
 * du deckbuilder quand elle joue des proxies : soit un emprunt en cours sans deck de la
 * même carte, dont une partie entre dans ce deck (`loan.update`, la ligne coupée en deux),
 * soit un emprunt neuf, que la saisie d'un prêt ouvre déjà rempli (la carte, son
 * impression, le deck). La carte empruntée prend la place d'un proxy ; elle repart en
 * proxy quand on la rend.
 */

const lineLabel = (line: Pick<LocalDeckCard, "languageCode">, set: string) => `${line.languageCode} · ${set}`;

function UnservedRow({
  deck,
  loan,
  index,
  proxies,
  who,
  setLabel,
}: {
  deck: LocalDeck;
  loan: LocalLoan;
  index: number;
  /** Les proxies de la carte dans le deck, toutes lignes : la borne de ce qui peut entrer. */
  proxies: number;
  who: string;
  setLabel: (cardSetId: number) => string;
}) {
  const { actions, db } = useVtesOffline();
  const players = useLocalPlayers();
  const action = useGuardedAction();
  const line = loan.lines[index];
  const max = Math.max(1, Math.min(line.outstanding, proxies));
  const [count, setCount] = useState(1);
  const value = Math.min(count, max);
  const put = () =>
    action.run(async () => {
      await serveDeck({ db, actions }, deck.key, line, value);
      await actions.updateLoan(loan.key, { lines: splitIntoDeck(loan, index, value, deck.key) });
    });
  return (
    <div className="deck-card-borrow__row" data-testid="deck-card-borrow-existing" data-loan-key={loan.key}>
      <span className="deck-card-detail__label">
        Emprunté à {personName(players, loan)} le {formatDay(loan.lentOn)} · {lineLabel(line, setLabel(line.cardSetId))} ·{" "}
        {plural(line.outstanding, "exemplaire")} à rendre
      </span>
      <Stepper
        label={`Exemplaires à mettre dans ce deck : ${who}`}
        value={value}
        min={1}
        max={max}
        variant="row"
        onChange={setCount}
      />
      <button type="button" className="chip-action chip-action--accent" disabled={action.pending} data-testid="deck-card-borrow-put" onClick={() => void put()}>
        Mettre dans ce deck
      </button>
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-card-borrow-error">
          {action.error}
        </p>
      )}
    </div>
  );
}

export function BorrowForDeck({
  deck,
  cardId,
  name,
  proxyLines,
  setLabel,
  onBorrow,
}: {
  deck: LocalDeck;
  cardId: number;
  name: string;
  /** Les lignes de la carte qui jouent des proxies. */
  proxyLines: readonly LocalDeckCard[];
  setLabel: (cardSetId: number) => string;
  /**
   * Ouvre la saisie d'un emprunt neuf pour cette ligne. La feuille vit dans la composition, hors du
   * détail de la carte : le détail se remonte à chaque relecture locale et fermerait la saisie.
   */
  onBorrow: (line: LocalDeckCard) => void;
}) {
  const loans = useLocalLoans({ direction: "in", state: "running" });
  const unserved = useMemo(() => (loans ? unservedLines(loans, cardId) : []), [loans, cardId]);
  const proxies = proxyLines.reduce((sum, line) => sum + line.proxyQuantity, 0);

  return (
    <div className="deck-card-detail__way deck-card-borrow" data-testid="deck-card-borrow">
      <p className="deck-card-detail__heading">Remplacer par une carte empruntée</p>
      {unserved.map(({ loan, index }) => (
        <UnservedRow key={`${loan.key}|${index}`} deck={deck} loan={loan} index={index} proxies={proxies} who={name} setLabel={setLabel} />
      ))}
      <div className="deck-card-borrow__row">
        {proxyLines.map((line) => (
          <button
            key={`${line.languageCode}|${line.cardSetId}`}
            type="button"
            className="chip-action"
            data-testid="deck-card-borrow-new"
            data-language={line.languageCode}
            data-card-set-id={line.cardSetId}
            onClick={() => onBorrow(line)}
          >
            Emprunter une carte ({lineLabel(line, setLabel(line.cardSetId))})
          </button>
        ))}
      </div>
      <p className="hint">La carte empruntée prend la place d'un proxy ; un proxy revient dans le deck quand vous la rendez.</p>
    </div>
  );
}
