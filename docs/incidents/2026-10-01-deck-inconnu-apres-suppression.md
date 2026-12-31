# “Unknown deck” refusal after deleting a deck that had pending lines

> Status: closed, settled on 2026-10-01
> Lot: 5c
> See also: [../lots/05c-symetrie/plan.md](../lots/05c-symetrie/plan.md)

Observed on 2026-10-01 during the Lot 5c audit, by qa-tests, in an exploratory
Playwright run (throwaway script, outside the versioned suite) played against a real
back end on an ephemeral database. One operation came back refused, with this message:

> Deck unknown deck: 3 × Awe
> [«Deck deck inconnu : 3 × Awe»]

The run had just deleted a deck while composition lines of that same deck were still
waiting in the offline queue.

## What is known

Little, and on purpose: the subject was opened without investigation, so as not to
widen Lot 5c, to which it does not belong (no mobile / desktop asymmetry at stake).

- The refusal appeared once, as a side effect of the order of the script's steps; it
  was not reproduced deliberately.
- The wording “Deck unknown deck” («Deck deck inconnu») doubles the word “deck”. It may
  be a simple wording flaw, it may be a sign that the message is assembled from a
  missing deck identifier.
- The order in question is plausible for a real user: building a deck offline,
  archiving it then deleting it before the queue has emptied.

## Questions to settle

1. Is the refusal the right verdict? A line aimed at a deleted deck no longer makes
   sense, but would the server have refused it in the same way online (CLAUDE.md
   `docs/lots/03-sync/decisions.md`: “the only refusals are those the server would
   already have made online”)?
2. If the refusal is legitimate, can the user get out of it cleanly from the
   Synchronisation screen (is “Discard” enough, is the message understandable)?
3. Should the client rather purge from the queue the lines of a deck it deletes, or is
   that contrary to the principle “the queue is authoritative”?
4. Where does the wording “Deck unknown deck” come from?

## Next

Entrusted to **pwa-offline**, with architecte-contrat if the answer to question 1
touches the `/sync` contract (`docs/lots/03-sync/brief.md`). First step: write a
reproducible scenario (preferably a `real-backend` e2e) before any fix.

## Resolution (2026-10-01)

**Verdict: the refusal is legitimate, only the wording was wrong.** Fixed on the client
side. The `/sync` contract and the backend do not change, and architecte-contrat did not
have to step in.

### Reproduction

`real-backend` scenario: `frontend/tests/e2e-real/deck-supprime-file.spec.ts`.

1. The server has two copies of Awe (EN), and a deck “Déjà servi” allocates one. The
   local mirror therefore sees one available copy.
2. The app goes offline. During the outage, another device raises “Déjà servi” to two
   copies.
3. Still offline, the user creates “Éphémère”, adds 1 × Awe to it, archives it then
   deletes it. The queue counts four operations.
4. When the network comes back, a single `POST /sync` goes out, in entry order:
   `deck.create`, `deck_card.upsert`, `deck.update` (archiving), `deck.delete`.
5. Creation, archiving and deletion are applied. The line is refused as `conflict`
   (not enough copies), and the Synchronisation screen displayed
   “Deck unknown deck: 1 × « Awe » …”.

The other sequences tried give nothing. When the line is valid, it goes through before
the deletion. The UI locks the composition of an archived deck, so no line can be added
to it afterwards. Finally, the queue neither reorders nor merges any operation. The
exploratory run of Lot 5c therefore fell into this case: a line refused for another
reason, then a deleted deck.

### Answers to the questions

1. The refusal is the right verdict. The first refusal owes nothing to the deletion:
   online, the addition would have received the same 409 for lack of copies
   (`_execute`, `DeckCardUpsertOperation` branch to `decks.add_card`, in
   `backend/app/services/sync.py`). If the line is sent again after the deletion, the
   journal resolves the `client_ref` to the deck, then `add_card` refuses the write on
   a deleted deck: verdict `conflict`. Online, the same call would have received a 409.
   The principle “the only refusals are those the server would already have made
   online” holds. The code `unresolved_client_ref` only comes out if the creation was
   never applied, which is not the case here.
2. “Discard” is enough. The scenario checks it: after confirmation, the refusal
   disappears and the queue is empty. The reason displayed (“not enough copies”, then
   “deleted deck” after a resend) is understandable. The wording remained, fixed
   (point 4). “Resend as is” could be hidden when the targeted deck is known to be
   deleted, but this is not done: resending breaks nothing, it only receives a refusal
   of the same kind.
3. No purge. Removing from the queue the lines of a deck being deleted would rewrite
   the queue. That would contradict “the queue is authoritative” and the idempotency
   keys drawn at entry time. It would also be useless: with the entry order, the valid
   lines are applied before the deletion. Only those the server refuses stay visible,
   and all that remains is to discard them.
4. The wording came from the client, not from the server. In
   `frontend/src/features/sync/useOperationLabels.ts`, the description of a line starts
   with “Deck”, followed by the name of the deck. For a deck created offline then
   deleted, the name is no longer available: the deck has left the local mirror, its
   applied creation is no longer in the queue, and only a `client_ref` remains. The
   fallback “unknown deck” («deck inconnu») then ended up stuck to “Deck”. The function
   now returns a complete noun phrase: “deck « Name »” [«deck « Nom »»], “deck no. N”
   [«deck n° N»] or “deck not found locally (deleted?)” [«deck introuvable localement
   (supprimé ?)»]. A capital is added at the start of a sentence. The mirror does not
   keep deleted decks, so the exact name remains out of reach.

### Files touched

- `frontend/src/features/sync/useOperationLabels.ts`: the wording.
- `frontend/tests/unit/ui/sync.test.tsx`: two vitest tests, one for a deck not found
  designated by `client_ref`, the other for “deck no. N” on a line and a deletion.
- `frontend/tests/e2e-real/deck-supprime-file.spec.ts`: new scenario. It checks the
  single batch and its order, the `conflict` refusal, the corrected wording, the resend
  refused for a deleted deck, then the discard and the empty queue.
