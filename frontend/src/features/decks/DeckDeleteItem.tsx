import { useEffect, useRef, useState } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { navigate } from "../../app/routes";
import { ActionMenuItem } from "../../components/ActionMenu";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useVtesOffline, type LocalDeck } from "../../offline/vtes";
import { DeleteSharesNote } from "../share/DeleteSharesNote";
import { t } from "../../i18n/translate";

/** Ce que la suppression emporte, puis « Oui, supprimer ce deck » ou « Garder ». */
function DeleteConfirm({ deck, onKeep }: { deck: LocalDeck; onKeep: () => void }) {
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const ref = useRef<HTMLDivElement>(null);
  // Fenêtre basse : la confirmation dépliée se montre.
  // Corps en accolades : Chrome rend une promesse, que React prendrait pour le nettoyage de l'effet.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <div className="action-menu__confirm" ref={ref}>
      <p className="hint">
        {t("decks.deleteWarning")}
      </p>
      {deck.borrowedCount > 0 && (
        <p className="hint" role="alert" data-testid="deck-delete-borrowed">
          {t("decks.deleteBorrowed", { count: deck.borrowedCount })}
        </p>
      )}
      <DeleteSharesNote deck={deck} />
      {action.error && (
        <p className="error-text" role="alert">
          {action.error}
        </p>
      )}
      <div className="confirm-row" role="group" aria-label={t("decks.confirmDeletion")}>
        <button
          type="button"
          className="chip-action chip-action--accent"
          disabled={action.pending}
          data-testid="deck-delete-confirm"
          onClick={() =>
            void action.run(() => actions.deleteDeck(deck.key)).then((done) => done && navigate({ name: "decks" }))
          }
        >
          {t("decks.yesDelete")}
        </button>
        <button type="button" className="chip-action chip-action--neutral" disabled={action.pending} onClick={onKeep}>
          {t("decks.keepDeck")}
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
        label={t("decks.delete")}
        description={t("decks.deleteDescription")}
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
