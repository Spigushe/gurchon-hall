# Decisions: Lot 13, Sharing (v1.2.0)

> Status: closed on 23/11/2026, text copied on 2026-11-28 from the “Décisions” section of CLAUDE.md (full version: commit `5376a8c`), punctuation retouched on 2026-11-29
> Lot: Lot 13, Sharing (v1.2.0)
> See also: [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

The substance of this text is frozen: only its punctuation (em dashes, bold in
bullet points) was retouched on 2026-11-29. A decision replaced since then stays in it, with its
“*Amended*” or “*Settled*” of the time. What applies today is in `docs/reference/`. The
references “§5”, “§6” and “§7” point to CLAUDE.md as it
was at commit `5376a8c`.

Settled during Lot 13 (P1 to P10 settled by the user on 2026-11-20 at
step A0, design decisions A1 to A12, feedback on the preview on 2026-11-21;
plan, deliveries by step and deviations in `docs/lots/13-partage/plan.md`, which is authoritative
for the detail; no handoff, screens validated on screenshots):

- Two kinds of link (P1). A live one follows the deck at each read; a frozen one has its
  own copy (`deck_share_card`), of the current list or of a played version. A
  share never creates a Lot 8 version, whose statistics do not see the links.
- What is public (P2). Deck name without discriminator, archetype, user
  name (always, read at viewing time) and composition card × quantity;
  the notes only if the box is ticked. Never language, set, proxies, versions,
  games or anything from the collection.
- Short token, in clear text (P3). Eight characters from `[A-Za-z0-9_]` (63⁸, 47.8 bits),
  drawn by `secrets.choice`, with no case folding: the link is copied by hand and
  can be found again from the Account screen. It is the **per-IP rate limit** that makes
  enumeration pointless, more than the length of the token.
- **Online only (P4)**, an exception to §10 of the same order as the Account screen. A
  frozen link waits until the queue has no more operations on the deck (“2 changes to
  sync before freezing the list”); a live one does not wait, nor does a frozen one taken
  from a played version.
- **Purging is the only way to revoke (P5)**: a selection, the links of deleted
  decks, or everything. The selection, at first limited to non-deleted decks, has taken
  all links since 2026-11-22 (user feedback on staging). Modified or archived, a
  deck keeps both kinds of link; deleted, its live ones fall in the same
  transaction (also through `/sync`) and its frozen ones remain, which the deletion
  confirmation announces.
- Public page outside `AuthGate` (P6). `src/app/Root.tsx` intercepts `#/liste/…`:
  no session, no IndexedDB database, no sync engine, one `GET` without a cookie. Crossing the
  boundary between public page and application reloads the page, rather than
  tearing down a runtime that nothing knows how to undo cleanly. The token lives in the hash,
  so it is never sent to the PWA server nor in a `Referer`.
- **Duplicate and Compare (P7)** move into the application through a hash intent
  (`#/decks?action=dupliquer|comparer&liste=<jeton>`), the first to survive the sign-in
  screen; kept in module memory until the sheet is closed.
  Duplicating is the Lot 9 import without matching (everything as proxy, draft, no
  link kept). Comparing goes from the shared list (start) to my deck (end), on
  Lot 8's `versionChanges`, read-only.
- **Revise (P8)** on the model of VDB's review: signed, relative differences in
  the address (`?revision=100845=1;102366=-1`), with no account and no server write. The
  differences stay marked, so that a revision cannot pass for the author's
  list; an unreadable difference or an unknown card is ignored and reported.
- **`TWD`, `JOL`, `LACKEY` exports (P9)**, checked byte for byte against real
  VDB exports, choice remembered per device. Two deliberate differences on `TWD` (crypt
  by decreasing capacity then name, `[Format]` line absent); event header
  filled in for a version played in a tournament; `(G6)` only in `TEXT`
  and `TWD`, no fixture establishing it elsewhere.
- **Set art (P10)** in the hover preview of the table and in the entry
  sheet, online only, not in the mobile list.
- **Account export in form 2 (A5)**: the links appear in it, never their token.
- **One-minute cache (A4)**: a purge takes effect within one minute at most for someone who
  had already opened the page; a list opened within the minute can even be read offline.
- **Crypt, four aligned columns** (feedback of 2026-11-21), in all the
  tables: see the amendment to P5 of the Deck display lot.
- **`data-testid`**: closing baseline `docs/qa-baselines/testids-lot13-cloture.txt`
  (768 distinct static literals, 674 at the close of Lot 12), none disappeared.

Applied on 2026-11-22 (release of v1.2.0 to production, step F; checklist and
full readings in “Progress on F” of `docs/lots/13-partage/plan.md`):

- **Staging first**: R16 applied on `gurchon-staging.spigushe.com`, live and
  frozen links opened in a private window, three purges, Revise, Duplicate and
  Compare, set art gone through; “Application 1.2.0 · Server 1.2.0”.
- Two pieces of feedback on staging. Purging a selection offered no checkbox
  for the links of deleted decks, and the inactive “Purge the selection” looked
  active (`.btn-danger-text` without a `:disabled` style): P5 amended, a checkbox on all
  links, fix merged by PR #70, with no route, migration or `/sync` type,
  staging run again. A deck that seemed duplicated after “Cancel” was not
  reproduced against a real backend nor found in the staging database; two vitest
  tests pin it down.
- **R16 tried on a copy of production** (backup from before the deployment
  of v1.1.1, `compare_db.py`): the 28 existing tables identical row by row
  (11 decks, 387 rows, 2 accounts, 414 journal operations), `integrity_check`
  `ok`, `foreign_key_check` empty; on a second copy, 22 links created and read without
  a cookie, downgrade refused.
- **Tag `v1.2.0` on `2b26ab1`**, full release “On the Qui Vive v1.2.0”,
  `--tags backend` then `--tags frontend`; pre-deployment backup present
  and copied to the computer. R16 is the second revision applied in production.
- **On the phone**, from v1.1.1 with an entry queued: the banner of `prompt`
  mode waits for the queue then offers the update, first check in
  production (Lot 12 limit); entry replayed without refusal or loss, IndexedDB database
  in place, opening in airplane mode, footer “Application 1.2.0 · Server 1.2.0”.
- **Without an account, over HTTPS**: a live link and a frozen one open with the right list, the
  live one follows the deck and the frozen one does not; “Copy link” writes to the
  clipboard; a purge takes the link down, deleting the deck takes down
  the live one and keeps the frozen one; a revision opens by its address on another
  device; a second account duplicates the list and compares it to one of its decks.
- **The rest of the completion criterion**: the four formats pasted back into VDB give the
  same list; set art online, pictogram offline; on the VPS,
  `/listes/zzzzzzzz` returns 404 without `Set-Cookie`, and `journalctl` carries only the
  template `/listes/{token}`, never the token.

Known limits at the close of Lot 13:

- **nginx logs**: the API host writes the full path there, hence the tokens
  (`/listes/<jeton>`); the API's logs only have the template. Acceptable on a VPS that
  only the user administers (`docs/reference/deploiement.md`).
- **A revision cannot be purged**: it falls with its original list.
- **A reprinted vampire added by a revision is exported without a group**:
  `reprinted_card_ids` comes from the original list.
- **e2e teardown on Windows**: the ephemeral database can stay locked for a moment
  after the backend stops (`EPERM` on `rmSync`), and a Playwright worker can crash
  (`0xC0000409`); each observed once on 2026-11-21, green on rerun.
- **vitest instabilities under load** (`search`, `games`, `tournaments`, `gamesLot8`,
  `decks`), of the same nature as in Lots 5c and 6, never reproduced alone.
- **Reference tests**: `backend/tests/test_lot13_shares.py`,
  `test_lot13_contract.py`, “Lot 13” section of `test_migrations.py`; client side
  `tests/unit/features/share/`, `exportVdbFormats.test.ts`, `stockArt.test.tsx`,
  `tests/unit/ui/shares.test.tsx` and `listIntents.test.tsx`; e2e `lot13-liste-publique`,
  `lot13-revision`, `lot13-dupliquer-comparer` and `lot13-cycle-de-vie` at both
  widths against the real backend.
