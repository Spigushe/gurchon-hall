import { useEffect, useRef, useState } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { navigate } from "../../app/routes";
import { ActionMenuItem } from "../../components/ActionMenu";
import { useGuardedAction } from "../../components/useGuardedAction";
import { plural } from "../../labels";
import { useVtesOffline, type LocalDeck } from "../../offline/vtes";
import { DeleteSharesNote } from "../share/DeleteSharesNote";

/** Ce que la suppression emporte, puis « Oui, supprimer ce deck » ou « Garder ». */
function DeleteConfirm({ deck, onKeep }: { deck: LocalDeck; onKeep: () => void }) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const ref = useRef<HTMLDivElement>(null);
  const many = deck.borrowedCount > 1;
  // Fenêtre basse : la confirmation dépliée se montre.
  // Corps en accolades : Chrome rend une promesse, que React prendrait pour le nettoyage de l'effet.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <div className="action-menu__confirm" ref={ref}>
      <p className="hint">
        La suppression est définitive côté decks : la composition est figée et les exemplaires
        réservés sont rendus à la collection. L'historique des parties reste.
      </p>
      {deck.borrowedCount > 0 && (
        <p className="hint" role="alert" data-testid="deck-delete-borrowed">
          {`${plural(deck.borrowedCount, "carte empruntée", "cartes empruntées")} ${many ? "servent" : "sert"} ce deck : ${many ? "elles quittent" : "elle quitte"} le deck mais ${many ? "restent" : "reste"} dans « Mes prêts », jusqu'à leur retour.`}
        </p>
      )}
      <DeleteSharesNote deck={deck} />
      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}
      <div className="confirm-row" role="group" aria-label="Confirmer la suppression">
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="deck-delete-confirm"
          onClick={() =>
            void action.run(() => actions.deleteDeck(deck.key)).then((done) => done && navigate({ name: "decks" }))
          }
        >
          Oui, supprimer ce deck
        </button>
        <button type="button" className="chip-action chip-action--neutral" disabled={action.pending} onClick={onKeep}>
          Garder
        </button>
      </div>
    </div>
  );
}

/**
 * « Supprimer » d'un deck archivé, dans le menu « Éditer » : la confirmation se
 * déplie sous l'action, et se perd à la fermeture du menu.
 */
export function DeckDeleteItem({ deck, disabled }: { deck: LocalDeck; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const keep = () => {
    setConfirming(false);
    buttonRef.current?.focus();
  };
  return (
    <>
      <ActionMenuItem
        data-testid="deck-delete"
        label="Supprimer"
        description="Définitif : les exemplaires réservés retournent à la collection."
        icon={<TrashIcon size={16} aria-hidden="true" />}
        disabled={disabled}
        buttonRef={buttonRef}
        keepOpen
        expanded={confirming}
        onSelect={() => setConfirming((value) => !value)}
      />
      {confirming && <DeleteConfirm deck={deck} onKeep={keep} />}
    </>
  );
}
