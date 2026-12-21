import { HandArrowUpIcon } from "@phosphor-icons/react";
import { plural } from "../../labels";
import type { LocalDeck } from "../../offline/vtes";
import { lentDeckNote } from "./loansModel";
import "./loans.css";

/**
 * Ce qu'un prêt laisse voir dans les decks (Lot 14b, D2, D12, C18) : une ligne
 * dont des exemplaires sont prêtés porte `HandArrowUp` et leur nombre, et le
 * deck qui en a au moins un le dit sous son nom, à côté de son statut. Les
 * exemplaires prêtés restent comptés dans le deck, réels et non proxies.
 */

/** L'icône « prêtée » et le nombre d'exemplaires prêtés ; rien quand aucun ne l'est. */
export function LentMark({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = plural(count, "exemplaire prêté", "exemplaires prêtés");
  return (
    <span className="lent-mark" data-testid="deck-card-lent" data-count={count} title={label}>
      <HandArrowUpIcon size={14} aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * La mention sous le nom d'un deck, à côté de son statut : précédée de son séparateur
 * « · », elle se pose à la suite du texte du statut. Rien quand aucune carte n'est prêtée.
 */
export function LentDeckNote({ deck }: { deck: Pick<LocalDeck, "lentCount"> }) {
  const note = lentDeckNote(deck);
  if (note === null) return null;
  return (
    <>
      {" · "}
      <span className="lent-note" data-testid="deck-lent-note">
        {note}
      </span>
    </>
  );
}
