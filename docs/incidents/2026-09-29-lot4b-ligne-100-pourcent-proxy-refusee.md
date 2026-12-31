# Lot 4b: a 100% proxy deck line can never be written

> Status: closed, fixed by revision `f3a91c47b2de` (off-lot fix of 2026-09-29)
> Lot: after Lot 5
> See also: [../lots/04-inventaire/04b-acquisition-depuis-deck.md](../lots/04-inventaire/04b-acquisition-depuis-deck.md)

Observed on 2026-09-29 on the Synchronisation screen: 19 operations refused on the
“Banu Princes” deck, all with the same message:

> Card 899 is not in the collection in EN: add it to stock before using it in a
> deck, or declare the copies acquired with the line
> (`acquired_quantity`).

Four examples read on screen, all entered between 15:26 and 15:30: 1 ×
Kasim Bayar (EN, NB2), 4 × Oluwafunmilayo (EN, NB2), 2 × Farah Sarroub (EN,
NB2), 2 × Kassandra Tassaki (EN, V5A). What they have in common: each line is
**entirely in proxy** (“of which 4 in proxy” for 4 copies), and none of the four
cards has a collection entry in EN.

## Diagnosis

The message suggests a way forward (declare `acquired_quantity`) which
is in reality **impossible to write** for this kind of line.

### The mechanism, in the code

`backend/app/services/decks.py`, `add_card`:

```python
copy = db.get(CardCopy, (payload.card_id, code, payload.card_set_id))
if copy is None:
    if not acquired:
        raise ConflictError(
            f"La carte {payload.card_id} n'est pas en collection en {code} : "
            "l'ajouter au stock avant de l'utiliser dans un deck, ou déclarer "
            "les exemplaires acquis avec la ligne (`acquired_quantity`)."
        )
...
_check_acquisition(acquired, 0, payload.quantity - payload.proxy_quantity)
```

and the bound:

```python
added = max(real_after - real_before, 0)
if acquired > added:
    raise InvalidRequestError(...)  # 422 / `invalid` through /sync
```

For a new line where `quantity == proxy_quantity` (all in proxy), `added`
is 0. So `acquired_quantity = 0` falls into the `ConflictError` above,
and any value `> 0` exceeds the bound. **There is no value of the field
that lets the write go through.** This affects every 100% proxy line for a
card absent from the collection, whatever the deck: it is not an incident
isolated to the “Banu Princes” deck.

The client (`frontend/src/features/decks/AddDeckCardForm.tsx`) is not at
fault: `owned` is 0 by default, so without any action from the user on the
“already owned” counter, the operation goes out with `acquiredQuantity: 0`, the
only value the schema allows for a line without a real copy. The
field is carried correctly from end to end (contract, TS client,
`/sync` schemas): no plumbing regression.

`backend/tests/test_deck_acquisition.py` already covered each half
separately (the 422 of the bound on the `all-proxies` side, the 409 without
acquisition on the absent collection side), without anyone noticing that they
closed in on each other for this precise case.

## Fix adopted (A1): the FK of `deck_card` no longer points to `card_copy`

First lead considered (creating a ghost entry with `quantity_owned = 0`)
**ruled out**: it amounts to making a card one does not own appear in the
collection, simply because a deck plays it in proxy, contrary to the
intent.

Decision adopted instead: **a deck line that consumes no real copy
(`quantity == proxy_quantity`) neither creates nor requires any
collection entry.** The apparent obstacle (`deck_card` carries a composite
FK to `card_copy`, so the database seemed to forbid a line without an
entry) is lifted by changing the target of that FK rather than
removing it.

### The precedent already exists in the model

`DeletedDeckCard` has exactly the same columns and the same PK as
`DeckCard`, but three separate FKs (`card_id → card.id`,
`language_code → language.code`, `card_set_id → card_set.id`) instead of a
composite FK to `card_copy`: precisely because “a frozen decklist
reserves nothing”. The pattern is already written, tested and migrated (revisions
`5dc50e3c1701`, `b7e41d0c9a52`); what remains is to apply it to `deck_card`,
keeping one extra notch of integrity.

### Design (lead A1)

`DeckCard.__table_args__` replaces the composite FK to `card_copy` with:

- `ForeignKeyConstraint(["card_id", "card_set_id"], ["card_printing.card_id", "card_printing.card_set_id"])`:
  the same constraint that `card_copy` already carries, which keeps decision D2
  of Lot 4 (“every entry points to a real printing”) right into the
  deck lines;
- `language_code` as a simple FK to `language.code`.

Without `ondelete`, as for `card_copy`: a printing or a language
used by a deck cannot be deleted. `DeckCard.card_copy` and
`CardCopy.deck_allocations` become `viewonly=True` relationships without a
direct FK path, on the model of what `CardCopy.printing` already does.

**Migration**: a single revision (the seventh), on `deck_card` only,
in batch mode. **No data conversion and no D3-style guard**:
every existing row already references a `card_copy`, which already references
`card_printing` and `language`, so the new constraints are
automatically satisfied by the rows in place. Unlike the two migrations
of Lot 4, this is a revision **that can run on a populated
database**. The `downgrade` must refuse (or warn) if an all-proxy line
without an entry exists, so as not to make the `foreign_key_check` of
`migrations/env.py` fail when the FK to `card_copy` is restored.

**Service fixes to make in the same move** (non-negotiable,
otherwise the fix opens a hole):

- `add_card` (`decks.py:560-573`): make the refusal conditional on
  `payload.quantity > payload.proxy_quantity`, an all-proxy line without
  an entry becomes accepted, without any entry being created.
- `_check_allocation` (`decks.py:491-500`): **latent bug that A1 would make
  active if not fixed**. The computation of `allocated_real` is
  currently skipped when `copy is None`, which is harmless as long as the
  FK guarantees that an existing line always implies an entry. Once the
  FK is relaxed, lines can exist without an entry, and skipping this computation
  would amount to silently over-allocating. Fix: call
  `allocated_real` unconditionally, on the key rather than on the object.
- `add_card`, duplicate check: currently in an `elif`, hence ignored
  when `copy is None`. Rare today, this path becomes the common case
  after the fix (every all-proxy line): to be taken out of the `elif`.
- `update_card`: **does not need to be modified** (see below), but its
  docstring wrongly states that the collection entry necessarily exists, to be
  corrected.
- Catalogue import (`catalog_import.py:440-447`): the purge of the placeholder
  set (D2c) currently counts only `CardCopy`. An all-proxy deck line
  on this set must now also count in the `still_used`
  tally, otherwise the import fails with `IntegrityError`.
- `stock.delete_copy`: today refuses the deletion as soon as **one**
  deck line exists on the key, even if it consumes nothing. To be
  loosened: refuse only if `allocated_real(...) > 0`. Otherwise we get
  the absurdity “the line can be born without an entry, but the entry cannot
  disappear because of the line”.

**OpenAPI contract**: no change of shape (no new field, no new
operation, no new `/sync` type). Two schema descriptions
become false and are to be rewritten
(`CardCopyRead.quantity_owned`, `ACQUIRED_QUANTITY_DESCRIPTION` in
`backend/app/schemas/collection.py`), then `contracts/openapi.json` and the
TS client regenerated (identical types, different texts).

**Offline layer: zero lines of code.** `frontend/src/offline/vtes/overlay.ts`
and `runtime.ts` already require a stock entry nowhere to project or
write a deck line: the client already does what the decision asks.
Only one docstring sentence in `runtime.ts` (“without acquisition, a card
absent from stock is refused by the server”) becomes false and must be
corrected.

### Stock accounting: checked, it holds

The invariant of §6 of CLAUDE.md (sum of `quantity - proxy_quantity` over the
live decks ≤ `quantity_owned`) remains true without an entry: an all-proxy
line contributes 0, and the sum functions (`stock.allocated_real`,
`stock.proxies_allocated`) already treat an absent key as an empty sum
(`coalesce(..., 0)`). The transition from an all-proxy line to real
consumption naturally requires an entry (it is created via
`acquired_quantity`, a path already written in `_acquire`): the decision closes the
door to ghost entries without opening a breach in the accounting.

### Why `update_card` (PATCH) does not have the same deadlock

Checked by reading and by three tests added to
`backend/tests/test_deck_acquisition.py`, run (48 pass, 0
regression):

- `test_converting_a_fully_owned_line_to_all_proxies_keeps_the_entry_intact`
- `test_growing_an_all_proxy_line_needs_no_acquisition`
- `test_stock_entry_used_by_a_deck_line_cannot_be_deleted`

`update_card` has no guard equivalent to that of `add_card`: its
entry precondition (`_load_line` requires a line already in the database) guaranteed
until now that the entry necessarily existed, through the composite FK. `_check_acquisition`
there compares with the previous state of the line, not with zero as for a creation:
so there is no deadlock to fix on the PATCH side, neither before A1 nor after.

### What it changes in the project's doctrine

With A1, a 100% proxy deck, fully legal and activatable, becomes possible
for a player who owns none of the cards: a logical consequence of the
decision, not a side effect (legality only reads `deck_card` and `card`,
never `card_copy`, and “proxies count in the totals”, §5). The
sentence of `docs/lots/00-02-socle/decisions.md` (decision 2), “a card must be in the
collection to be added to a deck”, should now read: *a card must be in the
collection for a deck to consume a real copy of it; a deck that
allows proxies can play a card one does not own.*

Costs accepted by this choice, to be stated as they are rather than minimised:

1. Loss of a database safety net. Today the FK guarantees that a deck
   line cannot reference a non-existent copy; after A1, only the
   services guarantee it. The race “deletion of an entry during
   the addition of a real line” becomes silently possible in direct
   writing (already an accepted limit for online writes outside `/sync`,
   `docs/lots/03-sync/decisions.md`, with its dedicated `xfail`): A1 widens an already
   documented breach, it does not by nature create a new one. Closed for `/sync`
   batches by the existing write lock.
2. **`deck_card` becomes a second place** where card × language × set
   triplets without a collection entry live, alongside `deleted_deck_card`.
3. **Loss of a cross-cutting view “the cards I play in proxy”**:
   there is no longer a collection row to filter for that. One would have to
   open each deck, or build a derived read if the need is
   felt (Lot 5c or Search lot, not this fix).

Alternative lead considered to keep the database safety net (two SQLite
triggers reproducing a conditional FK) ruled out: DDL invisible to
SQLAlchemy and to Alembic autogeneration, porting debt towards Barrin for
a risk already covered by the `/sync` lock.

## Open questions: state after investigation

- The 19 operations already queued (resolved → purge). These are 19 rows of
  the `outbox` table of the IndexedDB database `gurchon-hall-offline`, in state
  `rejected`. The Synchronisation screen already has a “Discard” button per
  row (`Outbox.discard`), which refuses anything that is not `rejected`:
  no risk of deleting an operation still in flight. No “discard all”
  button: 19 clicks and confirmations. The purge is strictly local
  (no network call, no consequence on the server side, whose
  `sync_operation` journal keeps the 19 `operation_id` as `rejected` forever,
  as planned in `docs/lots/03-sync/decisions.md`). The “Banu Princes” deck itself does not disappear:
  only the 19 card lines leave its display. Once the fix is
  delivered, re-entering the 19 lines by hand will produce new idempotency
  keys (new UUIDs): it will be a new evaluation by the
  server, never a replay of the 19 old ones.
- `available === undefined` in `AddDeckCardForm.tsx` (resolved → unfounded,
  a separate minor defect remains). On the evidence:
  `frontend/src/offline/vtes/overlay.ts` returns `0`, not `undefined`, for a
  card without a collection entry; the feared scenario (a user who
  declares owning copies of a card never seen in the collection and
  still gets a refusal) does not happen. There remains a minor and
  separate defect: if the user confirms **during** the loading of the
  availability, `available` is still `undefined`, which forces
  `acquired = 0` and sends the line without acquisition, silently.
  To be handled separately (disable confirmation while `available` is not
  resolved), unrelated to the problem of this report.
- `update_card` (PATCH), same deadlock? (resolved → no). See the dedicated
  section above: `update_card` never had this deadlock, no
  change is needed there.
- Semantic impact of the fix on the collection (resolved → accepted, see
  “What it changes in the project's doctrine” above).

## State: A1 approved on 2026-09-29

The user approved lead A1, and implementation started the same day.
Done by architecte-contrat: the model (`backend/app/models/collection.py`),
the migration (seventh revision, `f3a91c47b2de`), the contract descriptions
that had become false, `contracts/openapi.json`, the TS client, and the documentation
(sections “VtES glossary and rules”, “Data model” and “Decisions” of CLAUDE.md, today `docs/reference/regles-vtes.md`,
`docs/reference/modele-donnees.md` and `docs/lots/04-inventaire/decisions.md`; `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`). Entrusted to
other agents: the service fixes listed above, the docstring of
`frontend/src/offline/vtes/runtime.ts`, and the tests (shape of the foreign key,
revision count, missing cases).

## What remained to be done

- Write the decision brief in `docs/` (on the model of
  `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`) and amend CLAUDE.md: §5 (sentence
  on proxy permission), §6 (Collection table, description of the FK
  of `DeckCard`), `docs/lots/00-02-socle/decisions.md` (decision 2) (“a card must be in the collection…”), `docs/lots/04-inventaire/decisions.md`
  D2a (the justification holds for the deck line, no longer for
  the entry).
- Update `docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`: the table row
  “Entry absent, `acquired_quantity = 0` → 409” and the opening sentence
  “there is still no deck line without a collection entry”
  become false for an all-proxy line.
- Write the migration (7th revision) and the service fixes listed
  above; rework the tests that check the shape of the FK
  (`backend/tests/test_models_constraints.py`,
  `backend/tests/test_models_relationships.py`,
  `backend/tests/test_migrations.py`); add the missing case (100%
  proxy line, absent card, `proxy_allowed` deck → accepted, no entry created)
  and its counter-test without `proxy_allowed` (409).
- Check the state of the development database before migration (at the time of
  diagnosis: `deck_card` = 0 rows, so nothing to convert immediately).

Two findings from the implementation, which were not in the design:

- Alembic's batch mode is not suitable for this revision. It copies
  the constraints of the recreated table in the order it takes them out of a Python
  set, which changes from one process to the next: three successive `upgrade head`
  give the same schema but two different DDL texts. A round trip
  compared to the exact text (existing test) would only have been green one time in two.
  The revision therefore renames the old table, creates the new one with a fixed DDL,
  copies the rows and drops the old one: this is what batch mode does, apart from
  the order of the constraints. Unexpected benefit: the upgrade can be rendered
  offline (`--sql`), which no revision since the first could do.
- **The downgrade reproduces the previous revision byte for byte**, whole schema
  included (checked). This was not an objective, it came with the fixed DDL.
