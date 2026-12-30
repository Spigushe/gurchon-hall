import { useId, useMemo, useState } from "react";
import { Stepper } from "../../components/Stepper";
import { useGuardedAction } from "../../components/useGuardedAction";
import { plural } from "../../labels";
import {
  todayLocal,
  useLocalLoans,
  useLocalPlayers,
  useVtesOffline,
  type LocalDeck,
  type LocalDeckCard,
} from "../../offline/vtes";
import { useLastDefined } from "../decks/useLastDefined";
import { InlineEditorHold } from "../games/InlineEditorHold";
import { loansServing } from "./borrowDeckModel";
import { formatDay, personName } from "./loansModel";

/**
 * « Rendre » depuis la ligne d'un deck (Lot 14b, D19, C24) : une carte empruntée qui sert
 * le deck se rend sans passer par « Mes prêts ». C'est un `loan.return` dont la ligne est
 * désignée par son impression et le deck qu'elle sert. Une ligne servie par plusieurs
 * emprunts en appelle autant : on choisit lequel rendre. Le proxy qui reprend sa place
 * dans le deck est celui que la projection remonte (C21).
 */

export function ReturnFromDeck({
  deck,
  line,
  who,
  onDone,
}: {
  deck: LocalDeck;
  line: LocalDeckCard;
  /** « Élan vital (FR) » : la carte, pour les libellés accessibles. */
  who: string;
  onDone: () => void;
}) {
  const { actions } = useVtesOffline();
  // Les relectures gardent l'affichage d'avant : le panneau ne disparaît pas, ni ne perd ce qu'on y a saisi.
  const loans = useLastDefined(useLocalLoans({ direction: "in", state: "running" }));
  const players = useLastDefined(useLocalPlayers());
  const action = useGuardedAction();
  const id = useId();
  const serving = useMemo(() => (loans ? loansServing(loans, deck, line) : []), [loans, deck, line]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const [day, setDay] = useState(() => todayLocal());
  const current = serving.find((item) => item.loan.key === chosen) ?? serving[0];

  const confirm = async () => {
    if (!current) return;
    const quantity = Math.min(count, current.line.outstanding);
    const done = await action.run(() =>
      actions.returnLoan(current.loan.key, {
        returnedOn: day,
        lines: [{ cardId: line.cardId, languageCode: line.languageCode, cardSetId: line.cardSetId, quantity, deck: deck.key }],
      }),
    );
    if (done) onDone();
  };

  if (loans === undefined) return null;
  if (!current) {
    return (
      <div className="deck-card-borrow" data-testid="deck-card-return-none">
        <p className="hint">Aucun emprunt en cours ne sert cette ligne.</p>
      </div>
    );
  }
  const max = current.line.outstanding;
  const quantity = Math.min(count, max);
  return (
    <div className="deck-card-borrow" data-testid="deck-card-return">
      <InlineEditorHold />
      {serving.length > 1 && (
        <div className="field">
          <label htmlFor={`${id}-loan`}>Emprunt à rendre</label>
          <select
            id={`${id}-loan`}
            className="underline-field"
            value={current.loan.key}
            data-testid="deck-card-return-loan"
            onChange={(event) => {
              setChosen(event.target.value);
              setCount(1);
            }}
          >
            {serving.map((item) => (
              <option key={item.loan.key} value={item.loan.key}>
                {`Emprunté à ${personName(players, item.loan)} le ${formatDay(item.loan.lentOn)} (${plural(item.line.outstanding, "à rendre", "à rendre")})`}
              </option>
            ))}
          </select>
        </div>
      )}
      {serving.length === 1 && (
        <p className="hint" data-testid="deck-card-return-loan-name">
          Emprunté à {personName(players, current.loan)} le {formatDay(current.loan.lentOn)}
        </p>
      )}
      <div className="deck-card-borrow__row">
        <Stepper label={`Exemplaires à rendre : ${who}`} value={quantity} min={1} max={max} variant="row" onChange={setCount} />
        <div className="field">
          <label htmlFor={`${id}-day`}>Jour du retour</label>
          <input
            id={`${id}-day`}
            type="date"
            className="underline-field"
            value={day}
            min={current.loan.lentOn}
            data-testid="deck-card-return-day"
            onChange={(event) => setDay(event.target.value)}
          />
        </div>
      </div>
      <p className="hint" data-testid="deck-card-return-hint">
        {`Le deck retrouve ${plural(quantity, "proxy", "proxies")} à la place de cette carte.`}
      </p>
      <div className="confirm-row">
        <button type="button" className="chip-action chip-action--accent" disabled={action.pending || players === undefined} data-testid="deck-card-return-confirm" onClick={() => void confirm()}>
          {`Rendre ${plural(quantity, "carte")}`}
        </button>
        <button type="button" className="chip-action chip-action--neutral" disabled={action.pending} data-testid="deck-card-return-cancel" onClick={onDone}>
          Annuler
        </button>
      </div>
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-card-return-error">
          {action.error}
        </p>
      )}
    </div>
  );
}
