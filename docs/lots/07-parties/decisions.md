# Decisions: Lot 7, Games and tournaments

> Status: closed, text copied on 2026-11-28 from the “Decisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation touched up on 2026-11-29
> Lot: Lot 7, Games and tournaments
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullets) was touched up on 2026-11-29. A decision replaced since then stays here, with its
“*Amended*” or “*Settled*” note from the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 7 (P1 to P9 decided by the user on 2026-10-28 and
2026-10-29, decisions A1 to A14 by the architect; plan, justifications and deliverables per
step in `docs/lots/07-parties/plan.md`, which is authoritative for the detail):

- VEKN rules reread and coded (P1). §5 corrected before the code (step A0);
  multi-deck and its checks are in the lot, not merely noted.
- Tracking is done from the player's point of view only, without tournament points (P7).
  You enter your VP, your GW, your seat and your final standing; no place at the table, no
  TP, no opponent scores. An opponent is a name (A13), with an optional seat
  and, where relevant, one of my decks on loan (P4, accepted in casual play as in
  tournaments; the mono-deck and final checks only look at my line). A table may
  contain only my own participation.
- **“Me” always exists (A1)**, and a game always contains it (A2). The account's
  `username` serves as its initial name; `claim-legacy` renames it along with the
  account if it still carries the old name, and `manage_accounts.py check-me` lists the
  accounts without “Me” (`--fix` creates it).
- **A game's table is replaced as a whole (A3)**, by `PUT` or within
  `game.update`: “the full desired state, not a delta” (Lot 3), and the only way to
  check the table rules without a false intermediate state.
- The GW is checked, not overwritten (A4). Refused under 2 VP or with no VP; set by the
  server when it is certain, and then a `false` is refused; otherwise the declaration
  is authoritative. Threshold corrected on 2026-11-02 (§5): 2.5 VP at five and not 3, a rule
  derived from the scoring scale and tested against the enumeration of every way a game can
  end. Offline, the client ticks the certain GW and locks it (A14), the only place where it
  prevents an entry the server would refuse; everywhere else it suggests, and the server
  decides.
- **Round and tournament hold together (A6)** through CHECK and partial indexes; no check
  of a game's date against the tournament's dates (UTC instant against local date).
- **A deck played need not be active or legal (A8)**; only a deleted deck is refused,
  on loan too. A game consumes and reserves no copy.
- Deletions (A9). Game: physical deletion, table included; tournament, venue or player
  still referenced: refused (409); “Me” never. No soft delete.
- Multi-deck (A11). `event_tier` forbids multi at the three championship levels
  (422 on the merged state). `final_deck_rule`: with free choice, the final deck is
  a deck from the preliminaries; with best deck, the one from the best round by GW then
  VP, all tied decks being admitted for lack of TP. An incomplete entry never
  causes a refusal (round without a deck or without VP). The check is therefore more
  permissive than the rulebook, never stricter, and it is replayed on every write that
  can break it; a refusal names the expected deck.
- Record and standing (A12). Preliminary record in GW then VP, rounds played,
  final VP and GW, computed by the server and recomputed offline, marked provisional.
  Standing entered by hand: at most the number of players, from 1 to 5 in the final (the
  rulebook ranks the beaten finalists joint second, but many organisers publish a
  full order), 1 with a GW in the final.
- **A tournament's number of players can be entered and corrected (P6)**, optional at
  creation; the optional final under 8 players remains a piece of information.
- Upsert by name through `/sync` (P5). `player.create` and `venue.create` bind their
  `client_ref` to the existing resource when the name (trimmed, compared by `fold_text`)
  already exists, without modifying anything: two offline entries of “Marc” do not leave
  every game that refers to him unresolved. Online, `POST /joueurs` and
  `POST /lieux` keep their 409.
- **The journal learns four identifiers (A10)**, on the model of `deck_id`; the
  resolution of a `client_ref` checks the kind, and a reference of the wrong kind is
  `unresolved_client_ref`. On the client side, the generic core's `RefBinding` stays
  `ref → id` and it is the `vtes/` adapter that reads the identifier by kind:
  no line of `core/` names a game or a tournament (Barrin port, Lot 10).
- **Identifiers never reassigned (R11)**, decided on 2026-10-29 after a defect
  found while reviewing B3 (`player.update` via the reference of a deleted player
  renamed the next one). A new revision rather than an amendment of R10, already pushed.
- **Dexie version 5**: four stores added (`players`, `venues`, `tournaments`,
  `games`, a game's table kept in its row), with no key change, hence
  no loss. An object created offline keeps its `ref:<uuid>` key after
  synchronisation, `id:<n>` being added to it as an alias.
- Screens (P2, P3, P8). Claude Design handoff (`docs/lots/07-parties/handoff/LOT7.md`);
  fifth tab **Games** between Decks and Search, “Games |
  Tournaments” selector, address book reached from Games, “New game” shortcut and
  “Current tournament” card in the Workshop, desktop shortcuts `N`, `E`, `T`, `R`, `F` and
  `G P`. Departures from the handoff: top bar search field still hidden
  (Search lot); “Save” for the standing active as soon as the place is entered,
  and not “when the tournament is over”, a notion defined nowhere.
- **Order of the following lots (P9)**: Lot 7, then Search, then Lot 8, so that
  real games pile up before the analysis (`docs/roadmap.md`).
- **Startup refused against an out-of-date database** (2026-11-02, after step E):
  the API compares `alembic_version` with the head of the scripts and refuses to start on
  a mismatch, rather than answering and then failing with a 500 on a missing column
  (`backend/app/db/schema_check.py`, setting `SCHEMA_REVISION_CHECK`).

Known limits at the close of Lot 7:

- The GW is declared. Without the opponents' VP, the server only checks it at the
  extremes: a GW with 2 VP at five, or its absence, is taken on trust, and a mistake
  can distort the best deck in the final without anything flagging it. An accepted
  trade-off of P7.
- **Incomplete tie-break for the best deck**: without TP, two rounds tied on GW and
  VP admit both their decks, where the rulebook would perhaps impose one.
- **Mono-deck on two devices**: two rounds entered offline with two different
  decks cause the second batch to be refused on replay (the queue is authoritative, the
  invariants are law); the correction is made from the Sync screen.
- **Reads of play data**: game tables are reread one per new or
  modified game, and tournaments one by one at each refresh, so that
  a first load of a long logbook is slow; address book counters and decks
  admitted to the final do not follow the queue (`frontend/src/offline/README.md`).
- **“Current tournament” card**: the last round is designated by `played_at`, rounded
  to the minute; two rounds entered in the same minute may be poorly separated. No
  effect in real use.
- **R10 downgrade blocked** as soon as a Lot 7 game, tournament or operation
  exists; this has been the case for `backend/vtes.db` since 2026-11-02.
- **Global `/sync` lock**: the Lot 6 limit is unchanged, but a club evening with
  several accounts will be its first real test.
- **Reference tests**: rules in `backend/tests/test_vtes_rules_play.py`, routes
  in `test_play_routes.py`, `/sync` in `test_sync_lot7.py`, gaps filled at step
  E in `test_lot7_qa_gaps.py`, authorisation matrix of 49 operations in
  `test_lot6_authorization_matrix.py`; “at the club without network” scenario at both
  widths in `frontend/tests/e2e-real/club-sans-reseau.spec.ts`.
