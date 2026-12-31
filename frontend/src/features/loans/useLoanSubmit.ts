import { useState } from "react";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useVtesOffline, writeLineOf, type LoanPatch, type LocalLoan, type LocalPlayer } from "../../offline/vtes";
import { deckDemand, heldInDeck } from "./borrowDeckModel";
import { serveDeck } from "./serveDeck";
import { draftOf, draftProblems, knownPlayer, sameLines, toLineInputs, type LoanDraft } from "./loanFormModel";

/**
 * L'enregistrement d'un prêt : les problèmes du brouillon d'abord (sans rien
 * écrire), puis l'écriture par la file hors ligne (`createLoan` ou `updateLoan`).
 * Les refus de la couche hors ligne (`LoanRefusedError`, `LentDeckError`) se lisent
 * dans `error`, déjà dans la langue affichée.
 */

/**
 * Ce qui change entre le prêt d'où le brouillon est parti et le brouillon : seuls
 * les champs modifiés partent, les lignes en liste complète avec leur base (D37).
 */
export function patchOf(loan: LocalLoan, draft: LoanDraft, player: LoanPatch["player"]): LoanPatch {
  const before = draftOf(loan, "");
  const patch: LoanPatch = {};
  if (player !== undefined) patch.player = player;
  if (draft.lentOn !== loan.lentOn) patch.lentOn = draft.lentOn;
  if (draft.dueOn !== before.dueOn) patch.dueOn = draft.dueOn === "" ? null : draft.dueOn;
  if (draft.notes.trim() !== before.notes.trim()) patch.notes = draft.notes.trim() === "" ? null : draft.notes.trim();
  if (!sameLines(before.lines, draft.lines)) {
    patch.lines = toLineInputs(draft.lines);
    patch.baseLines = loan.lines.map(writeLineOf);
  }
  return patch;
}

export function useLoanSubmit(
  loan: LocalLoan | undefined,
  players: readonly LocalPlayer[],
  onDone: () => void,
  /** Le prêt tel que le brouillon l'a lu à l'ouverture ; `loan`, lui, suit la projection. */
  origin: LocalLoan | undefined = loan,
) {
  const { actions, db } = useVtesOffline();
  const action = useGuardedAction();
  const [problems, setProblems] = useState<string[]>([]);

  /**
   * D19 : un emprunt qui sert un deck prépare d'abord ce deck (changement d'impression des
   * proxies ou proxy ajouté), par la file, avant le `loan.create` ou le `loan.update`.
   */
  const prepareDecks = async (draft: LoanDraft) => {
    if (draft.direction !== "in") return;
    for (const line of draft.lines) {
      const demand = deckDemand(line);
      if (demand === null) continue;
      await serveDeck({ db, actions }, demand.deck, demand.card, demand.need - heldInDeck(loan, demand.deck, demand.card));
    }
  };

  const write = async (draft: LoanDraft) => {
    // D37 : une ligne changée ailleurs se refuse avant toute écriture du geste (deck, carnet).
    if (loan && origin) await actions.checkLoanBase(loan.key, patchOf(origin, draft, undefined));
    await prepareDecks(draft);
    const known = draft.personKey ?? knownPlayer(players, draft.personName)?.key;
    const name = draft.personName.trim();
    if (!loan || !origin) {
      await actions.createLoan({
        direction: draft.direction,
        player: known ?? { name },
        lentOn: draft.lentOn,
        dueOn: draft.dueOn === "" ? null : draft.dueOn,
        notes: draft.notes.trim() === "" ? null : draft.notes.trim(),
        lines: toLineInputs(draft.lines),
      });
      return;
    }
    // Une personne nouvelle se crée d'abord au carnet, puis le prêt la désigne.
    const player = known ?? (await actions.ensurePlayer(name)).key;
    const patch = patchOf(origin, draft, player === origin.playerKey ? undefined : player);
    if (Object.keys(patch).length > 0) await actions.updateLoan(loan.key, patch);
  };

  const submit = async (draft: LoanDraft) => {
    const found = draftProblems(draft, players);
    setProblems(found);
    if (found.length > 0) return;
    if (await action.run(() => write(draft))) onDone();
  };

  return { submit, problems, pending: action.pending, error: action.error };
}
