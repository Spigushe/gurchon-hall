# Lot 13, Sharing (v1.2): implementation plan

> Status: closed on 23/11/2026, v1.2.0 in production since 2026-11-22
> Lot: 13, Sharing (v1.2)
> See also: [../09-import-vdb/plan.md](../09-import-vdb/plan.md)

Status: **proposed on 2026-11-20, P1 to P10 settled the same day (A0)**,
design decisions revised accordingly; **A1, B1, B2, C1 and D1 to
D6 delivered on 20 and 21/11/2026** (see “Delivered at …” and the two
“Integration check” sections), A1, D1 and D4 committed (`ffceb6b`), B1, B2
and C1 (`9afde94`), D2 and D3 (`8a38175`), D5 and D6 (`db45029`), hashes after the rebase
of 2026-11-21; **E (QA) delivered on 2026-11-21 (`1cfd7fa`), F (release to
production of v1.2.0) done on 2026-11-22, lot closed on 2026-11-23**: full release
v1.2.0 on `2b26ab1`, completion criterion checked in production, see “Progress on F”. Written on the
branch `lot13-partage`, opened from `main` at `ddb2cf3` (v1.1.0 in
production since 2026-11-20). Lot 12 is not quite closed: two
readings of F are waiting for 2026-11-21 (renewal of a session more than
24 hours old, the night's backup copied by `fetch_backups.sh`), and its
closure in CLAUDE.md remains to be written (*closed since, on 2026-11-21*). Nothing in this plan depends on it. The
decisions A1 to A12 are design decisions that the layer agents
will take up or amend in this file. The form follows
`docs/lots/12-consolidation/plan.md`.

## Scope

The roadmap (`docs/roadmap.md`, point 15, and
its v2 decisions) gives Lot 13 three subjects, independent
of inventories, hence its place before them (V4):

- **a public link to a decklist**, live or frozen, which opens without an
  account and shows the list read-only; initial design and five
  open points in the idea backlog of `docs/roadmap.md` (section “Lien public vers
  une decklist”); A0 added “Duplicate”, “Compare” and “Revise”
  from the public page;
- **export in VDB's `TWD`, `JOL` and `LACKEY` formats**, alongside the `TEXT`
  delivered in Lot 9;
- **set art in the Collection**: the image of the printing of the
  copy, and no longer the generic image of the card, frontend only.

What the lot does not do:

- no sharing of the collection, of an inventory, of a game or of statistics:
  only decklists;
- no deck editable by several people, no comment on the public page,
  no view counter;
- no comparison of a shared list with the collection (“what I am
  missing”): that is the Lot 17 missing-cards list;
- no image per language in the Collection: krcg does not publish scans per
  set and per language (ruled out by the user on 2026-11-12);
- no `XLSX` export nor export to Amaranth;
- nothing from inventories (Lot 14) nor from usage feedback (V5), which run in
  parallel.

### Starting state recorded on 2026-11-20

Production: v1.1.0 served since 2026-11-20 on `gurchon.spigushe.com`,
tag `v1.1.0` on `ddb2cf3`, the head of `main`. The repository has two
uncommitted modified files, the README update and the progress on F in
`docs/lots/12-consolidation/plan.md`: they belong to Lot 12 and followed
onto the branch without being committed there.

Public access and sessions:

- apart from catalogue and authentication, every route requires a session
  (CLAUDE.md §7); an authenticated response carries
  `Cache-Control: private, no-store`;
- the session token is 32 bytes long, only its SHA-256 is in the database
  (`auth_session.token_hash`);
- `slowapi` per-IP rate limiting exists for sign-in,
  registration, password change and the VDB route
  (`VDB_RATE_LIMIT`);
- the API's JSON logs write only the route template, never the
  raw path (`app/observability.py`, A5 of Lot 12): a token in a
  path would not appear there. nginx, for its part, keeps its access logs with the
  full path;
- the account export test (A4 of Lot 12) fails on any table with
  `user_id` that is neither exported nor excluded by decision.

Client side:

- `main.tsx` renders `AuthGate` before anything: without a session, the shell shows
  the sign-in screen; with a session, it opens the account's
  IndexedDB database (`dbNameForAccount`). No screen is displayed today without
  going through it;
- `DeckTables` and `buildDeckTables(lines, facts)` (Deck display lot)
  take `LocalDeckCard` lines and card facts (`CardRow`,
  `CardDetailRow`) read from the mirror. `cardRowOf` and `cardDetailRowOf`
  (`offline/vtes/refresh.ts`) build them from a `CardSearchItem` of the
  contract;
- `exportVdbText` (`features/decks/export/`) writes VDB's `TEXT` from
  the same facts; `DeckExportSheet` offers “Copy” and “Download
  (.txt)” from a deck and from a played version;
- the fixtures `frontend/tests/fixtures/vdb/` already contain real
  VDB exports of the reference decks and of the difficult cases in the four formats
  (`ref-twd.txt`, `ref-twd-hints.txt`, `ref-jol.txt`, `ref-lackey.txt`, and
  their `difficile-*` counterparts): the new exports can be checked
  byte for byte, like `TEXT` in Lot 9;
- `ChosenCardImage` (Search lot) reads `GET /cartes/{id}` on demand
  (`useCardOnline`), takes the printing's image, then the generic one, then the
  pictogram. The Collection does not benefit from it: the hover preview of the desktop
  table reads `CardRow.imageUrl` (`features/stock/StockList.tsx`), mobile
  displays no image, neither in the list nor in the entry sheet
  (`StockForm.tsx`);
- `API_ROUTE_PREFIXES` (`offline/apiRoutes.ts`) must list every resource
  of the API, a test checks it against the contract.

Starting figures, recorded at the close of Lot 12 and to be recounted at A1 (two
Dependabot updates and PR #66 have gone in since): 3026 backend tests
(2 `xfail`), 1720 vitest tests in 97 files, 98 Playwright e2e, 674
distinct `data-testid`, empty CRAP baselines on both sides, 57 operations
on 36 paths in the contract, 28 tables, fifteen revisions (head `c4e8a1f2d7b3`).

## Proposals settled by the user (A0)

The points follow the order of the journey: what a link shows, how it is
created and disappears, what the person who receives it sees and can do, then the
two subjects independent of the link. P1, P2, P3, P5 and P6 take up the five
open points of the idea; the others come from writing the plan. Each
point keeps the options proposed, recommendation first, then the
decision. The numbers were put back in this order on 2026-11-20, after the
answers: the exchanges of the day quote the old numbering (old P5 →
P2, P2 → P3, P3 → P5, P10 → P8, P8 → P9, P9 → P10).

**Settled on 2026-11-20**:

| Point | Subject | Decision |
| --- | --- | --- |
| P1 | frozen link | recommendation: the frozen one has its own copy (`deck_share_card`); a played version is shared as frozen |
| P2 | page content | deck name, archetype and user name on all links, with no choice; notes only if the box is ticked, unticked by default |
| P3 | token | **other**: 8 characters out of 63 (`[A-Za-z0-9_]`, 63⁸), in clear text in the database |
| P4 | offline | recommendation: online only, the frozen one waits for the deck's queue |
| P5 | life cycle | modified and archived, both links work; deleted, the frozen one is kept and the live ones revoked; **purging is the only way to revoke**: links of deleted decks, all, or a selection among the links of non-deleted decks |
| P6 | page in the shell | recommendation: `#/liste/<jeton>` intercepted before `AuthGate` |
| P7 | page actions | recommendation (copy, download), **plus “Duplicate”, “Compare” and “Revise”** |
| P8 | revise | recommendation: revision in the address, with no account and no server write |
| P9 | exports | recommendation: `TWD`, `JOL`, `LACKEY`, without `TWD_HINTS`, `TWD` header filled in for a tournament version |
| P10 | set art, design | recommendation: no image in the mobile list, no handoff |

### P1. The frozen link: own copy or Lot 8 version?

A **live** link follows the deck: each viewing shows the composition of the
moment. A **frozen** link shows the list as it was when it was created.
`deck_version` already keeps card × quantity, exactly what needs to be shown.

1. **Recommended: a copy of its own for the link** (`deck_share_card`, card ×
   quantity, on the pattern of `deleted_deck_card` and `deck_version_card`).
   Lot 8 versions remain tied to play alone, and the statistics per version
   do not see a v4 appear, born of a share, with no game. Price: a
   third table of frozen list, a few rows per link.
2. Cut a version at share time. One table fewer, but a version with no
   game, which the statistics and the list of a deck's versions will have to filter or
   explain, and a Lot 8 freeze rule (“versions are born from play”)
   that no longer holds.

In both cases, one can also freeze **a played version** from its page
(`#/decks/<clé>/versions/<n>`, “Share this list”): that is the case of the
list given to an organiser after the fact. With option 1, the link copies the
version; the copy costs nothing and keeps a single mechanism.

**Decision**: option 1, with the sharing of a played version.

### P2. What does the public page show?

Always: the deck name (without the discriminator, which tells a third party nothing),
the archetype, the composition in a read-only `DeckTables`, crypt then
library, with groups, average capacity, blood and pool totals;
for a frozen one, the date of the list. Never: language, set, proxies,
availability, versions, games, or anything from the collection.

Offered as choices when the link is created, off by default: the user
name (`username`), as the idea anticipated, and the deck's
notes, which often carry the author and the description of a deck imported from
VDB but may contain private remarks.

For a frozen one, name, archetype and notes are copied at creation, like the
list: renaming the deck does not change the page.

**Decision**: deck name, archetype **and user name** on all
links, with no checkbox. The user name (the public handle of Lot 6) is
read at viewing time, for a frozen one as for a live one: no
route allows it to be changed today, and the day a route does
allow it, the pages will follow. The notes are public only if
the user ticks “Show the notes” at creation, box unticked by
default, with a preview of what will be public.

### P3. The token: form and storage

The public route works by an opaque token, never by the identifier of the
deck, which is sequential. Starting proposal: 32 bytes (43 characters in
URL base64).

1. Recommended: in clear text in the database. The link can be copied again later
   from the deck or the Account screen. A decklist is not a secret, and a
   copy of `vtes.db` that gave the links would only give lists that
   the user chose to publish.
2. Hash only, like `auth_session`: the link is shown only once, at
   creation. Stricter, but a lost link means creating another one.

**Decision**: in clear text, and a token of **8 characters over an alphabet of
63**, that is 63⁸, rather than 43 characters. The choice went in the course of the day
through 8 characters over 62, then 10, before coming back to 63⁸. The link stays
short and can be copied by hand (`gurchon.spigushe.com/#/liste/aB3x_9pQ`). What
this changes:

- the alphabet is `[A-Za-z0-9_]`: the 62 letters and digits, plus `_`, safe
  in an address as in a hash. `-` would have been too, but a
  messaging app can break the line on a hyphen; `_` has the opposite flaw,
  hidden by the underlining of a link. `_` confirmed by the user on
  2026-11-20;
- 63⁸, about 2.5 × 10¹⁴ tokens (47.8 bits, against 256). At 60 attempts
  per minute and per IP (A4), 86,400 attempts per day have about three and a half
  chances in ten million of hitting one of a thousand existing
  links. The rate limit becomes the real protection against
  enumeration, no longer just a brake;
- the token is drawn by `secrets.choice`, unique in the database; the service draws again
  on collision, as for a deck's discriminator (20 attempts, then
  409, in practice never);
- case matters: no folding, which would divide the space by more than a hundred;
- a token that does not match `^[A-Za-z0-9_]{8}$` returns 422 before any read.

### P4. Creating a link offline?

1. **Recommended: online only**, like legality, the update
   from VDB or the Account screen. A link is meant to be sent, so it assumes
   a network. No new `/sync` operation type; the list of a deck's
   links is an online read, outside the mirror. It is one more exception
   to §10 of CLAUDE.md (“every frontend write must work offline”),
   of the same order as those of Lot 12.
2. Token drawn by the client, `share.create` operation in the queue: the link
   is created at the club, but only works after sync, and a link copied
   before that could be sent while it returns 404.

With option 1, the server freezes the list that **it** knows. If the queue
still contains changes to the deck, the frozen one would not have them. The
share sheet therefore waits until the queue has no more pending operations
on this deck, and says so (“2 changes to sync before freezing the
list”), on the model of the Lot 12 update banner. The live one does not
have this problem: it will show the changes as soon as they have arrived.

**Decision**: option 1, the frozen one waiting for the deck's queue.

### P5. Life cycle and purging

What becomes of the links when the deck changes state, first proposed
like this:

| The deck is… | Live link | Frozen link |
| --- | --- | --- |
| modified | shows the new list | does not move |
| archived | still works (“put away” is not “withdrawn”) | still works |
| deleted | 404 | proposed: revoked with the deck |

For the frozen link of a deleted deck, two options: revoke it with the deck
(recommended, “deleted” meaning “nothing public any more”), or let it
survive, since it no longer depends on the deck, with a list of all links
in the Account screen, the only place to find those of a deleted deck again. The
proposal also provided for revocation link by link.

**Decision**:

- modified and archived, both kinds of link work;
- deleted: the frozen list is kept, the live links are
  revoked. Deleting a deck removes its live ones in the same
  transaction; its frozen ones stay public until a purge, and the
  deletion confirmation says how many remain;
- “Shared lists” goes into the Account screen, with all the account's
  links, deleted decks included;
- purging is the only way to revoke. There is no “Revoke”
  button on a link, but three purges, each confirmed with the
  number of links targeted:
  - **a selection**: the user ticks the links to purge, among those
    of **non-deleted** decks; in “Shared lists” as in the
    share sheet of a deck;
  - **the links of deleted decks**: their surviving frozen ones (the live ones
    fell at deletion);
  - **everything**: all the account's links, live and frozen.

A link of a deleted deck cannot be selected individually: it goes with the
purge of deleted decks or with the total purge. Purging goes through an
account route and not a deck route (A1), since a deleted deck refuses all
writes.

**Amended at F (2026-11-22, user feedback on staging)**: a checkbox
on **all** links. Those of deleted decks, still kept apart, are
ticked like the others and go into “Purge the selection”; the 409 that
refused them disappears. The two overall purges remain.

### P6. The public page in the shell

Without a session, `AuthGate` shows the sign-in screen. The public page must
display for anyone, signed in or not, on any device.

1. Recommended: a hash route `#/liste/<jeton>`, intercepted in
   `main.tsx` before `AuthGate`. The page reads no session, opens
   no IndexedDB database and does not start the sync engine; it makes a
   single `GET /listes/{jeton}` without a cookie. It takes up the font, the
   Nocturne theme and the glyphs of the application, with no tab bar or top bar,
   with a footer “List shared from Gurchon Hall” and a link to
   the application. The token stays in the hash: it is never sent to the
   PWA server, nor in a `Referer` header.
2. An HTML page served by the API, rendered server-side. Lighter for someone who
   only wants to read, but a second way of displaying a decklist to
   maintain next to `DeckTables`, and without the glyphs.

Offline, the page says it needs the network. The service worker serves it
like the whole shell (precache), so a first display offline
shows this message rather than a browser error.

**Decision**: option 1.

### P7. What can be done from the public page?

1. **Recommended: “Copy” and “Download” in VDB's formats**, the
   same as in the application (P9). It is the most useful action for someone who
   receives the link: paste the list into VDB, into Amaranth, or into the
   Lot 9 import if they have an account.
2. In addition, for a signed-in visitor, “Import into my decks”, which
   would open the Lot 9 import pre-filled. Proposed for postponement:
   copy and paste does the same thing in two actions.

**Decision**: option 1, **plus three actions**:

- **Duplicate** turns the shared list into a deck of the visitor's account, as a
  draft. It is the Lot 9 import with one more source: the cards
  already arrive by identifier, hence with no matching and no report of unrecognised
  lines. Same rules as an import: everything as proxy, in English and
  under the latest set, `proxy_allowed` set, name and archetype taken over,
  notes taken over if the link shows them, then “Duplicated from the shared list
  of …”; no link kept with the original list (no “update
  from the list”). Written through the queue: reading the list requires
  a network, writing does not (A8);
- **Compare** puts the shared list side by side with one of my decks, chosen in
  a sheet: cards added, removed and quantities changed, on the
  presentation of the “changes since the previous version” of Lot 8.
  Read-only. No comparison with the collection: “what I am missing”
  belongs to Lot 17 (A9). *Specified on 2026-11-21*: the shared list is the
  start, **my deck the end**, and my deck is also shown as tables
  marked like a revision (“User feedback on the preview”);
- **Revise**: modify the list and share the link to the modified list,
  “same behaviour as VDB”; its form is the subject of P8 (A10).

Duplicate and Compare require an account. The public page, which opens
no database (P6), only offers them: it shows them when the device
knows an account (`rememberActiveAccountId`), and sends back into the application,
under `AuthGate`, through a hash intent
(`#/decks?action=dupliquer&liste=<jeton>`,
`#/decks?action=comparer&liste=<jeton>`), consumed once like the other
intents. With no known account, a link “Sign in to duplicate or
compare” leads to the sign-in screen, which resumes the intent afterwards. The
owner can duplicate their own link: it is a way of starting again
from a frozen list. Revise, for its part, works without an account (P8).

### P8. “Revise” someone else's list

The need: someone receives a link, tweaks the list (“I would add two more
Deflection and remove the Govern”) and sends back a link to the
tweaked list. On VDB, to my knowledge, it is the **deck in
the address**: a list encoded in the URL (`vdb.im/decks/deck?name=…#200001=2;…`,
the form the Lot 9 import already knows how to read), which anyone modifies without
an account, the address following each change. To be checked on VDB during
A1: if “same behaviour” meant something else (a clone in one's account),
option 3 would come close to it.

1. Recommended: a revision in the address, with no account and no server
   write. On the public page, “Revise” switches the list to editing:
   `+` and `−` on each line, adding a card through an online
   catalogue search (`GET /cartes?q=…`, already public). The address becomes
   `#/liste/<jeton>?revision=<écarts>`, where the differences are a sequence
   `identifiant=quantité` relative to the original list. The page of a
   revision shows the tweaked list **with its differences marked** (additions,
   removals, quantities changed, the presentation of “Compare”), under a
   header “Revision of @alice's list”. Since the original list is still read
   by its token, nobody can attribute to @alice a list they did not
   write: one always sees what comes from them and what comes from the
   reviser. Nothing is stored, nothing is purged (it is an address), and the
   visitor needs no account, which will be the most common case. If
   the original list is purged, the revision falls with it. The contract
   needs a way to read the facts of added cards by identifier
   (`GET /cartes?ids=…`, one more public filter on an existing route),
   no table.
2. A revision saved by the server, for a signed-in visitor: a
   frozen link of **their** account, with no deck, with `parent_share_id` pointing to the
   revised list. Short, purgeable link, but an account is needed, `deck_id`
   becomes nullable, and one more creation route.
3. “Revise” = duplicate into one's account, open the deckbuilder, then
   share that deck. No new mechanism, but one more deck in the
   visitor's collection for each revision, and a mandatory account.

Option 1 could additionally produce an address in VDB's format
(`vdb.im/decks/deck?…`), since the export already knows how to write VDB's names:
a revision would then also open in VDB.

**Decision**: option 1. The address in VDB's format was not settled:
out of the lot by default, to be reopened at D6 if it costs almost nothing.

**VDB behaviour, specified by the user on 2026-11-20**: it is not
the deck in the address but the **review** of a deck,
`vdb.im/review/<identifiant>#<carte>=<écart>;…`, for example
`https://vdb.im/review/cc01794e1#100845=1;102366=-1;201436=-1`. The differences
are **signed and relative** to the original list (`+1` adds a copy,
`-1` removes one), not quantities. Option 1 takes up this form as
is in the hash (A10). A VDB review could one day be imported by
Lot 9; out of the lot.

### P9. Exports in the other formats

Formats offered alongside `TEXT`: `TWD`, `JOL`, `LACKEY`, each checked
byte for byte against the real exports already in fixtures. Two questions:

- **`TWD` with hints** (`TWD_HINTS`, the export where VDB comments on the list
  with `#`): recommended to leave it out, nobody asked for it and it doubles
  the test cases;
- **the `TWD` event header** (`[Event Name]`, `[Location]`,
  `[Date]`…): VDB writes it empty, with its square brackets. Recommended: empty for a
  live deck, like VDB; **filled in for a version played in a tournament** (tournament
  name, venue, date, number of players when entered), since the
  version is precisely the list of that tournament. The winner and the event
  link stay empty: the tool does not know them.

On screen, the export sheet gains a choice of format (four chips,
`TEXT` by default and remembered per device), and the downloaded file keeps
its Lot 9 name with the format as a suffix for the new ones
(`Banu Princes#1234 (JOL).txt`). Offline, as today.

**Decision**: recommendations adopted.

### P10. Set art and design

**Set art**, online only like any image (P7 of the Search
lot):

- desktop: the hover preview of the table shows the image of the printing of
  the line, then the generic one;
- entry sheet, at both widths: the image follows the set
  selector during a creation, and shows that of the entry
  when editing;
- recommended: no image in the mobile list. It would require a
  card record read per visible line, and the entry sheet is enough to see
  the art of a copy. The deckbuilder's mobile picker already works this way.

**Design**:

1. **Recommended: no handoff**, as in Lot 9. The public page is a
   read-only `DeckTables` under a header, the share sheet and
   the Account screen reuse existing components. Screenshots at 390 and
   1440 px validated by the user before closing.
2. A Claude Design handoff for the public page and the share sheet,
   if one wants to take care of what someone who does not know the
   application will see. Count one brief round trip as in Lot 12.

**Decision**: recommendations adopted, no image in the mobile list and
no handoff.

## Design decisions

Revised after the A0 decisions (2026-11-20), in layer order:
contract and data, server, then client.

### A1. Contract: five operations

| Route | Role |
| --- | --- |
| `GET /decks/{id}/partages` (`listDeckShares`) | links of the deck, under session; 404 for another account's deck, like every deck route; readable for a deleted deck (its frozen ones) |
| `POST /decks/{id}/partages` (`createDeckShare`) | creates a link (`kind`: `live` or `frozen`, `show_notes`, and to freeze a played version `deck_version_number`); 201 `DeckShareRead` with the token; 409 for a deleted deck; 422 for `deck_version_number` on a live link |
| `GET /moi/partages` (`listMyShares`) | all the account's links, deleted decks included, each with the state of its deck, for the Account screen (P5) |
| `DELETE /moi/partages` (`purgeShares`) | purge, the only way to revoke (P5). `scope` mandatory: `selected`, `deleted_decks` or `all`; with `selected`, repeated `share_id` (1 to 200, 422 if missing or if it comes with another scope). A selection is refused **as a whole** if one of the links is unknown or belongs to another account (404 “Link N not found.”) (*the 409 for a link of a deleted deck was removed at F*). 200 `{"revoked": n}`; `deleted_decks` and `all` are idempotent (0 on the second call). Under `/moi`: a deleted deck refuses all writes |
| `GET /listes/{token}` (`readSharedDecklist`) | **public**, no session or cookie: `SharedDecklistRead`; token with the pattern `^[A-Za-z0-9_]{8}$` (422 otherwise) |

`SharedDecklistRead` carries `name`, `archetype`, `kind`, `frozen_at` (null for
a live one), `author` (always, P2), `notes` (null if not shown), and `cards`
as `{card: CardSearchItem, quantity}`. Reusing `CardSearchItem` gives the
client what it needs to call `cardRowOf` and `cardDetailRowOf`, hence
`buildDeckTables` and `exportVdbText` without a mirror. The versions
of crypt names are also needed to mark `(G6)` a reprinted vampire at export: a
`reprinted_card_ids` field, computed by the server, avoids sending the
catalogue. A list of 40 distinct cards weighs about forty KB, about
ten compressed.

`GET /cartes` gains an `ids` parameter (repeated identifiers, 1 to 200), for
the cards a revision adds (P8, A10): one more filter on an existing
public route, no new operation. `/listes` joins
`API_ROUTE_PREFIXES` (`/moi` is already there). Contract at 62 operations on 39
paths. Duplicate and Compare add no route: they read
`GET /listes/{token}` and write through `/sync`.

**Specified at A1 (2026-11-20)**:

- `DeckShareRead`, returned by the owner's three routes, carries `id`,
  `token`, `kind`, `show_notes`, `created_at`, `frozen_name` (the name that
  the page of a frozen one shows, null for a live one), `deck_version_number` (the
  version a frozen one copied, “v3”, rather than its identifier, which the
  client does not handle) and `deck`, the state of the deck (`SharedDeckState`: `id`,
  `name`, `discriminator`, `archived_at`, `deleted_at`). A single schema for
  both lists: the share sheet of a deck and “Shared lists”
  read the same shape, and `deck.deleted_at` tells the client which links to keep
  apart, without a checkbox (P5; with a checkbox since F). Both lists go from most recent to
  oldest;
- the 422 of `deck_version_number` on a live link is held by the schema
  (`DeckShareCreate`), a rule of form; the cross-check of `scope` and
  `share_id` is held by the route (`check_purge_selection`, 422 in FastAPI's
  format, `loc` `["query", "share_id"]`), which deduplicates the selection;
- `reprinted_card_ids` follows exactly the client's `reprintedCardIds`
  (`features/decks/export/exportVdbText.ts`): the non-*advanced* crypt cards
  of the list whose folded name is carried by another non-*advanced* crypt
  card with a smaller VEKN identifier; by increasing
  identifier;
- the public route documents in the contract its two response headers
  (`Cache-Control`, `X-Robots-Tag`) and its 429, so that B2 does not have to
  touch the contract;
- **deviation from the breakdown**: the `ids` filter of `GET /cartes` is implemented
  as early as A1 (two lines, `Card.id.in_(ids)`), rather than at B2: a parameter
  declared but ignored would silently have returned the whole catalogue. It combines
  with the other filters, and `limit` and `offset` still apply (the client
  sets `limit` to the number of identifiers);
- tag `partages` for the five operations, all in
  `app/routers/shares.py`.

### A2. Revision R16: `deck_share` and `deck_share_card`

`deck_share`: `id` in `AUTOINCREMENT` (a deleted identifier is never
reassigned, see R11), `user_id`, `deck_id` with the composite FK
(`deck_id`, `user_id`) → `deck` (the deck row survives its soft
deletion, so that the frozen link of a deleted deck keeps its FK), `token`
(`VARCHAR(8)`, unique, length CHECK), `kind` (named CHECK),
`show_notes`, `created_at`, and for a frozen one `frozen_name`,
`frozen_archetype`, `frozen_notes`, `deck_version_id` (provenance, nullable,
composite FK to `deck_version`). `deck_share_card`: PK (`deck_share_id`,
`card_id`), `quantity` ≥ 1, FK to `card` only. `ON DELETE CASCADE` from
`deck_share` to `deck_share_card`.

Two new tables, without touching existing tables or converting
data: upgrade and downgrade can be rendered offline, the downgrade refuses
to run if a link exists (an entry by the user, like
`deck.vdb_deck_id` at R14). Second revision applied to production, after
a trial on a copy of the served database as for R15. Model at 30 tables,
sixteen revisions.

**Amended at A1 (2026-11-20)**:

- **the downgrade cannot be rendered offline**, contrary to the above:
  its guard reads the database (how many links?), and a downgrade rendered without a
  guard would delete the links without warning. Same choice as R10, R13 and R14.
  The upgrade, for its part, can be rendered offline;
- the token CHECK carries the whole form, not only the length:
  `length(token) = 8 AND token NOT GLOB '*[^A-Za-z0-9_]*'`
  (`ck_deck_share_token_format`), `GLOB` being case-sensitive and specific
  to SQLite, like the discriminator CHECK;
- one more CHECK, `ck_deck_share_frozen_fields_match_kind`: a live one has
  neither `frozen_*` nor `deck_version_id`, a frozen one always has its `frozen_name`;
- no simple foreign key from `user_id` to `user_account`: the composite
  one to `deck` implies it, as for `deck_version`;
- an index (`user_id`, `deck_id`), `ix_deck_share_user_id_deck_id`, for the
  links of an account and those of a deck; token uniqueness carries its own
  index;
- no `updated_at`: a link is not modified, it is created then purged;
- revision `dda2c510a2f2`, model in `app/models/share.py`, kind in
  `DeckShareKind` (`app/models/enums.py`).

### A3. Service

`app/services/shares.py`, `user_id` mandatory everywhere except in the public
read. The token is drawn by `secrets.choice` over `[A-Za-z0-9_]`, eight times,
with a new attempt if the database refuses the duplicate (P3). Purging deletes the
targeted rows in one transaction and returns their number; a selection is
checked as a whole before any deletion. The public read distinguishes
nothing: unknown or purged token return the same 404 (“List not found.”),
in comparable time; a live link of a deleted deck no longer exists,
since it was revoked with it. A live one is read from `deck_card` (quantities
summed per card, languages and sets combined, like Lot 8's `freeze_decklist`);
a frozen one from `deck_share_card`, with its copied name, archetype and
notes. Deleting a deck (`DELETE /decks/{id}`) removes its live
links in the same transaction and keeps its frozen ones (P5).

**Amended at B1 (2026-11-20)**: a frozen one copies the deck's notes only if
`show_notes`; without the box, they are nowhere in the link.

### A4. Public route: what changes compared with the others

- no session dependency, and the order of checks becomes 422 (form
  of the token), then limit, then 404;
- per-IP rate limiting, `SHARED_LIST_RATE_LIMIT`, 60 per minute by
  default, against enumeration: with an 8-character token, it is what
  protects (P3), and a test checks it;
- `Cache-Control: public, max-age=60` for both kinds: a purge
  takes effect within one minute at most. A frozen one could have been cached
  longer, but at the price of a slow purge;
- `X-Robots-Tag: noindex`;
- CORS: the route is read from the PWA's origin without `credentials`, the
  closed list of origins is enough;
- the authorisation matrix (`test_lot6_authorization_matrix.py`) gains the
  public route in its list of exceptions, with a test that checks that it
  ignores a session cookie (it returns the same thing with or without).

### A5. Account export

`deck_share` and `deck_share_card` go into `GET /moi/export` (the test
of A4 of Lot 12 requires it): kind, options, dates, deck, frozen list. **The
token does not appear in it**: the file can lie around, and a token is enough to read.
`format_version` goes to 2, form 1 remaining described in the schema.

**Specified at B2 (2026-11-20)**: `format_version` is `[1, 2]` in the contract, and
`shares` carries the links (`ExportedDeckShare`, `ExportedDeckShareCard`), without token.

### A6. Client: share sheet and “Shared lists”

In the detail of a deck (mobile and desktop, next to “Export”) and on the
page of a version: “Share”, online only. The sheet lists the
deck's links (kind, date, “Copy link”) with a checkbox per link for
purging a selection, then “New link”: live or frozen, box
“Show the notes” unticked, preview of what will be public (deck name,
archetype and user name always, P2). A frozen one waits for the deck's queue
(P4).

“Shared lists”, in the Account screen, lists all the account's links,
grouped by deck, those of deleted decks apart (without a checkbox, until F). Three confirmed
purges, with the number of links: “Purge the selection”, “Purge the
links of deleted decks”, “Purge everything” (P5). The confirmation of
deleting a deck says how many of its frozen links will stay public and
refers to “Shared lists”.

Outside a secure context, “Copy” selects the link, like the export. Hook
`useShares`, direct reads and writes through the typed client, outside the mirror
and outside the queue.

### A7. Client: public page

`features/share/PublicDecklistPage.tsx`, mounted by `main.tsx` when the hash
starts with `#/liste/`, under `ApiClientProvider` alone. It converts the
response into lines and facts (`cardRowOf`, `cardDetailRowOf`), renders
`DeckTables` read-only, the export sheet (P7, P9), “Revise”
(A10) and, when the device knows an account, “Duplicate” and “Compare”
(A8, A9). The glyphs go through `preloadGlyphFonts`, already called at
startup. The vitest test of `API_ROUTE_PREFIXES` and an e2e check that a
navigation to `/listes/...` is not served by the shell.

### A8. Duplicating a shared list (P7)

In the application, under `AuthGate`, the intent
`#/decks?action=dupliquer&liste=<jeton>` opens the Lot 9 import sheet
with the list already read: `GET /listes/{token}` online, then the usual
preview (editable name, pre-filled archetype, language, editable notes). The
write plan takes up `importDeck` (`deck.create` then `deck_card.upsert`,
`Outbox.enqueueAll`): the `{card_id, quantity}` lines of the response
replace the output of the matching, and `vdbDeckId` stays null. The card
facts come from the visitor's mirror, not from the response, as for any
deck of the account; a card missing from the mirror (catalogue lagging) blocks
“Create” with a message, rather than writing a line that the server
would refuse. Offline, the intent says that the list requires the network, like
the link of a VDB deck. A revision (A10) is duplicated like a list: the
tweaked list is what gets duplicated.

### A9. Comparing a shared list with one of my decks (P7)

The intent `#/decks?action=comparer&liste=<jeton>` reads the list, then
asks which of my decks (not deleted, archived included) to put
side by side. The comparison is a pure function over card × total quantity,
languages and sets combined, the same list rule as the Lot 8
versions: cards only in the shared list, only in my deck,
different quantities, with the crypt and library counts of both
sides. It reuses the change calculation of `deckVersionModel.ts` if it
lends itself to it, without duplicating it; the page of a revision (A10) uses it too.
Read-only display, as a screen
(`#/decks/<clé>/comparer/<jeton>`, reloadable and shareable between one's
own devices); no button to apply the differences to my deck
in this lot.

*Specified on 2026-11-21 (user feedback)*: the shared list is the
**start** and my deck the **end** (`versionChanges(liste, mon deck)`). The
block of differences is read in this order: only in my deck, different
quantities (shared list → my deck), only in the shared list;
with no footnote to the block. Under the block, my deck as read-only
`DeckTables`, each line marked with its difference as in a revision, and the cards
of the list that are missing from my deck reinstated at 0, name struck through.

### A10. Revising a shared list (P8)

On the public page, without an account. “Revise” switches the list to editing:
`+` and `−` on each line, removal at 0, and an online catalogue search
(`GET /cartes?q=…`) to add a card. Each change
rewrites the address without a history entry (`history.replaceState`), in the
form `#/liste/<jeton>?revision=<écarts>`. The differences follow VDB's
review (P8): a sequence `identifiant=écart`, separated by `;`, sorted by
identifier, where the difference is **signed and relative** to the original list
(`100845=1;102366=-1;201436=-1`); a zero difference is not written, and a total
removal is the opposite of the original quantity. Since the hash already carries
`#/liste/<jeton>`, the sequence lives in the `revision` parameter, read to the end
without splitting on the `=` it contains. “Copy the link of the revision” gives
it.

When a revision address is opened, the page reads the original list by
its token, applies the differences, reads the facts of the added cards through `GET /cartes?ids=…`,
and shows the tweaked list with its differences marked, under
“Revision of @alice's list”. An unreadable difference or an unknown card
is ignored and reported (“1 unreadable change ignored”), never guessed.
A revision is exported, duplicated and compared like a list, and can be
revised in turn. The difference calculation code is a pure function,
tested on a table of cases (addition, partial and total removal, zero difference,
difference that would take a quantity below zero, brought back to zero and reported,
unknown card, truncated address, VDB example above).

### A11. Exports (P9)

One pure function per format in `features/decks/export/`
(`exportVdbTwd`, `exportVdbJol`, `exportVdbLackey`), on the same inputs
as `exportVdbText`, tested against the eight real fixtures. `LACKEY` puts
the library first, padded to 8 characters, names in ASCII without `/`;
`JOL` writes `2xNom` without a header. The exact rules are read off the
fixtures, not from memory.

### A12. What does not change

No `/sync` operation type, no Dexie version, no VEKN rule. The
freezing of Lot 8 versions does not see the links. Legality is not
shown on the public page (it would require one more call, and a deck
under construction is often illegal; to be reopened if an organiser
asks for it).

## Breakdown into ordered steps

| Step | Content | Agent |
| --- | --- | --- |
| A0 | P1 to P10 settled, this file updated | user, orchestrator |
| A1 | contract (five operations, `ids` filter of `GET /cartes`), R16, schemas, TS client regenerated, starting figures recounted: **done on 2026-11-20** (see “Delivered at A1”) | architecte-contrat |
| B1 | links service, routes under session, three purges, deck deletion that revokes the live ones and keeps the frozen ones: **done on 2026-11-20** (see “Delivered at B1”) | backend-fastapi |
| B2 | public route: limit, cache, uniform 404, authorisation matrix; `ids` filter; account export, **done on 2026-11-20** (see “Delivered at B2”) | backend-fastapi |
| C1 | `API_ROUTE_PREFIXES`, interception of `#/liste/` in `main.tsx` without database or engine: **done on 2026-11-20** (see “Delivered at C1”) | pwa-offline |
| D1 | `TWD`, `JOL`, `LACKEY` exports and format choice in the export sheet: **done on 2026-11-20** (see “Delivered at D1”) | frontend-react |
| D2 | share sheet (deck, version), “Shared lists” and its purges in the Account screen: **done on 2026-11-20** (see “Delivered at D2”) | frontend-react |
| D3 | public page, at both widths: **done on 2026-11-20** (see “Delivered at D3”) | frontend-react |
| D4 | set art in the Collection: **done on 2026-11-20** (see “Delivered at D4”) | frontend-react |
| D5 | “Duplicate” and “Compare”: intents, resumption after sign-in, import sheet fed by the list, comparison screen, **done on 2026-11-20** (see “Delivered at D5”) | frontend-react, pwa-offline for the intent that crosses `AuthGate` |
| D6 | “Revise”: editing on the public page, differences in the address, display of a revision, **done on 2026-11-20** (see “Delivered at D6”) | frontend-react |
| E | missing tests, e2e, CRAP, `data-testid` census, screenshots: **done on 2026-11-21** (see “Delivered at E”) | qa-tests |
| F | release of v1.2.0: staging, trial of R16 on a copy of production, release, production, check on phone and from a device without an account, **prepared on 2026-11-22** (see “Progress on F”) | user, devops-deploiement |

D1 and D4 depend neither on the contract nor on R16: they can start as soon as
A0, in parallel with A1.

### Delivered at A1 (2026-11-20)

- **Starting figures recounted** before any change, on the branch
  at `28e14ae`: 3028 backend tests collected (3026 green and 2 `xfail`), 57
  operations on 36 paths in the contract, 28 tables, fifteen revisions (head
  `c4e8a1f2d7b3`). Those of the close of Lot 12 hold: the Dependabot
  updates and PR #66 added no backend test. On the frontend, A1
  adds no vitest test; the full suite, run during A1 with the
  work of D1 and D4 in progress in the tree, counts 1753 tests in 99
  files, all green (1720 in 97 at the close of Lot 12, the difference
  coming from D1 and D4).
- **Model and R16**: `DeckShare` and `DeckShareCard` in
  `app/models/share.py`, `DeckShareKind` (`live`, `frozen`) in
  `app/models/enums.py`, constants `SHARE_TOKEN_LENGTH` and
  `SHARE_TOKEN_ALPHABET` (63 characters, `_` last). Revision
  `dda2c510a2f2`
  (`migrations/versions/20261120_dda2c510a2f2_liens_publics_vers_une_decklist.py`):
  two `CREATE TABLE` and one index, no conversion, upgrade rendered offline,
  downgrade guarded (refusal before any change as soon as a link exists,
  number quoted) and not rendered offline (A2 amended). **30 tables, sixteen
  revisions.** No `upgrade` run on `backend/vtes.db`.
- **Schemas** (`app/schemas/share.py`): `DeckShareCreate` (`kind`
  mandatory, `show_notes` false by default, `deck_version_number` bounded,
  refused on a live one), `DeckShareRead`, `SharedDeckState`,
  `SharePurgeScope`, `SharePurgeResult`, `SharedDeckCardRead`
  (`{card: CardSearchItem, quantity}`), `SharedDecklistRead`
  (`reprinted_card_ids` defined in the “Specified at A1” paragraph of A1). No
  `user_id`; no token in the public read.
- **Routes** (`app/routers/shares.py`, tag `partages`):
  `GET`/`POST /decks/{deck_id}/partages`, `GET`/`DELETE /moi/partages`,
  `GET /listes/{token}` (no session dependency, token pattern on the
  path, 404, 429, `Cache-Control` and `X-Robots-Tag` declared). `ids` filter
  of `GET /cartes` implemented (A1 specified). Contract at **62 operations on 39
  paths**, `contracts/openapi.json` exported, TS client regenerated, `/listes`
  added to `API_ROUTE_PREFIXES`.
- **Temporary guard**: the body of the five routes returns **501** (“Route not
  delivered yet (Lot 13, step B1).”, B2 for the public route), after the
  session check, validation of path, body and query,
  and the cross-check of `scope` and `share_id`. **To be removed at B1 and B2**,
  with `test_each_session_route_is_not_delivered_yet` and
  `test_the_public_route_is_not_delivered_yet_but_needs_no_session`. The
  rate limit of the public route is in the contract but not set: it
  comes at B2 (`SHARED_LIST_RATE_LIMIT` to be created in
  `app/services/rate_limit.py`, on the pattern of `VDB_RATE_LIMIT`, decorator
  `@limiter.limit` with `request` as a parameter).
- **Account export**: `deck_share` appears in
  `PENDING_EXPORT_TABLES` of `test_lot12_account_export.py`, so that the
  private-table coverage test stays green; **B2 moves it into
  `EXPORTED_TABLES`** by exporting it (A5), and removes the set.
- **Tests**: `backend/tests/test_lot13_contract.py` (45: declaration of the
  five routes, responses, parameters of the purge and of the `ids` filter, schemas
  without owner, rules of `DeckShareCreate`, 422 of the token and of the
  purge before the guard, `ids` filter for real, tables in the model); section
  “Lot 13” of `test_migrations.py` (24: named CHECKs, index, fourteen
  refusals by the database, cascade, identifier never reassigned, frozen link of a
  deleted deck, upgrade on a populated database without loss, downgrade without a link,
  downgrade refused with two links, round trip down to the DDL, offline
  rendering of the upgrade, offline refusal of the downgrade); four more
  routes in the authorisation matrix; table, operation
  and revision counters updated; one more frozen link in the complete set of
  `test_models_smoke.py` (“every table accepts a row”).
- **Checks at the end of A1**: `ruff check` clean; pytest under
  coverage, **3099 green and 2 `xfail`** (3101 collected, 73 more than at the
  start: 45 for the contract, 24 for migration, 4 for the matrix); backend CRAP on
  447 functions, none above 30 (worst 21), no regression against
  the baseline; `export_openapi.py --check` up to date; on the frontend,
  `npm run lint`, `tsc -p tsconfig.app.json` and `npm run typecheck:tests`
  clean, vitest tests of the contract and routes (`apiRoutes`, `api-client`,
  `barrel`, `routes`) green, 28 in 5 files. The full vitest suite,
  rerun in parallel with pytest with D1 and D4 in progress, gave 1752 green
  out of 1753: the failure (`decks.test.tsx`, “borne le nombre de proxies à
  convertir…”) touches no file of A1 and passes alone (52 out of 52),
  instability under load of the type already noted in Lots 5c and 6.
- **What remains for B1**: `app/services/shares.py` (token draw,
  copy of a frozen one, from the current list or a version, owner's
  reads sorted from most recent to oldest, three purges), body of the
  four routes under session, deck deletion that removes its live ones
  in its transaction. **For B2**: body of the public route (live read from
  `deck_card` summed per card, frozen from `deck_share_card`, author, notes
  according to `show_notes`, `reprinted_card_ids`), limit, headers, uniform 404,
  authorisation matrix (public exception, cookie ignored), account
  export (A5, `format_version` 2).

### Delivered at C1 (2026-11-20)

- **Routing**: `src/app/Root.tsx`, rendered by `main.tsx` instead of `AuthGate`.
  A `#/liste/…` hash mounts `PublicDecklistPage` and **never** `AuthGate`: no
  session, no IndexedDB database, no sync engine, no `GET /moi`. Any other hash
  goes through `AuthGate`, as before. `registerServiceWorker`,
  `preloadGlyphFonts` and `requestPersistentStorage` are still called by
  `main.tsx` in both cases (none opens a database).
- Mechanics at the crossing: reload. The side (public or
  application) is fixed at first render; a `hashchange` that crosses the
  boundary does `location.reload()` (the target hash is already in the address),
  without mounting the other side. Reason: tearing down `AuthGate` mid-route would leave
  the Dexie runtime, sync engine and subscriptions to be undone one by one, which nothing
  is designed to do cleanly; the reload guarantees that a public
  page has never opened a database. It is served by the precache, even
  offline. Between two public lists, or between two screens of the application,
  no reload. **D5** (intents `#/decks?action=dupliquer&liste=…`)
  benefits from this choice: the link from the public page to the application
  reloads, then `AuthGate` consumes the intent from a cold start.
- **Pure function** `parsePublicListHash` (`features/share/publicListRoute.ts`):
  `none`, `invalid` (prefix `#/liste/` but token outside `^[A-Za-z0-9_]{8}$`,
  sub-path included) or `list` with `token` and `revision` (**raw** value
  of the parameter, cut only at `&`, never decoded; empty or absent =
  `null`). Decoding is left to D6.
- **Page** `PublicDecklistPage` (+ `usePublicDecklist`): client through
  `useApiClient` (the default context, there is no dedicated
  `ApiClientProvider`), `GET /listes/{token}` with `credentials: "omit"` passed to the request
  (the application's client sends `include`). States: loading, no
  network (“This list requires a network connection.”), 404 (“List
  not found.”), any other status (501, 5xx, 429) as a generic error,
  malformed token (“Invalid link.”, no call), success (name, author,
  number of cards). Footer “List shared from Gurchon Hall” and link to
  the application; no tab bar or top bar; layout on
  `.auth-screen` / `.auth-card` for the time being.
- **Service worker**: `/listes` was already in `API_ROUTE_PREFIXES` (A1);
  added a case to the `apiRoutes` test and an e2e in
  `tests/e2e/offline-layer.spec.ts` (`chromium` project, on the pattern of
  `/sync`): offline, `/#/liste/<jeton>` is served by the service worker and
  shows the network message, whereas `/listes/<jeton>` is not served.
- **Deviation from the plan**: none on P6 or A7. The test “`main.tsx` goes through
  `AuthGate`” bears on `Root` (`main.tsx` only has side effects and cannot be
  tested without launching the application).
- **Left for D3**: read-only `DeckTables` (conversion through `cardRowOf` and
  `cardDetailRowOf`), layout for two widths instead of the authentication
  card, notes, archetype, date of the frozen one, exports, “Revise”
  (D6, which reads `revision` already returned by the routing), “Duplicate” and
  “Compare” (D5, via `rememberActiveAccountId` / `readActiveAccountId`, already
  readable without a database). The catalogue loading state does not exist on this
  page: the card facts come from the response (`CardSearchItem`).

### Delivered at B1 (2026-11-20)

Service and routes under session; no contract change at this step.

- **Service** (`app/services/shares.py`): `user_id` mandatory everywhere except
  `read_shared_decklist`. `pick_token` (`secrets.choice`, 8 draws over the 63
  characters of `SHARE_TOKEN_ALPHABET`); `create_deck_share` draws the token again
  when the database refuses the duplicate (rollback then new attempt, 20 attempts, then
  409), `pick` injectable for tests; `list_deck_shares` (deleted deck
  included), `list_my_shares` (from most recent to oldest, `created_at` then
  `id`); `purge_shares`; `revoke_live_shares`. The module does not import
  `services/decks.py` (which imports it), so it has its own `_get_deck`, with the same
  message as that of decks.
- **Creation**: live one without a copy; frozen one copied from `deck_card` (sum per
  card, languages and sets combined) or from `deck_version_card` when
  `deck_version_number` is given (404 “Version N of deck D not found.”, the
  message of a version's legality), with the name and archetype of the moment.
  409 for a deleted deck, archived accepted. No version is created by a
  share.
- **Purges**: `selected` is checked as a whole before any deletion (404
  “Link N not found.” for an unknown link or one of another account, same
  message, then 409 for a link of a deleted deck, which names the identifier);
  `deleted_decks` and `all` are idempotent; one transaction, `{"revoked": n}`.
  The route deduplicates the selection (`check_purge_selection`, from A1).
- **Deck deletion**: `decks.delete_deck` calls
  `shares.revoke_live_shares` before its `commit`, hence in the transaction of the
  deletion, also for a `deck.delete` replayed by `/sync` (tested).
- **Deviation from A3**: a frozen one copies the notes only if `show_notes` (amendment
  to A3 above).
- **501 guards removed** (`_not_yet_delivered` and
  `test_each_session_route_is_not_delivered_yet`).

### Delivered at B2 (2026-11-20)

Public route, account export.

- **`GET /listes/{token}`**: `@limiter.limit(shared_list_rate_limit)` with
  `request` and `response` as parameters, like the VDB route; order 422 (form
  of the token, FastAPI), 429, 404. No session dependency: the cookie is
  never read (tested with another account's session and with a bogus cookie,
  same body, same headers), so that `current_session` never sets
  `Cache-Control: private, no-store` here. `Cache-Control: public, max-age=60` and
  `X-Robots-Tag: noindex` are set on the 200 only.
- **Body**: live one read from `deck_card` (sum per card), frozen one from
  `deck_share_card`; name, archetype and notes of the deck for a live one, copied for
  a frozen one; `author` = `username` read at viewing time, always; `notes` null
  without `show_notes`; `frozen_at` = `created_at` of a frozen one; `cards` by
  increasing identifier, `{card: CardSearchItem, quantity}` returned by
  `catalog.list_cards(ids=…)`, hence exactly the shape of `GET /cartes` (same
  preloads: the number of queries does not depend on the size of the list);
  `reprinted_card_ids` computed like the client's `reprintedCardIds` (name folded by
  `fold_text`, non-*advanced* crypt, smallest VEKN identifier).
- **Uniform 404**: unknown or purged token, or live link of a deleted deck
  (defensive guard, deletion having already removed them): “List
  not found.”. A single read of the token before any computation: the time of a
  404 stays close to that of a 200 for a small list; no artificial
  wait is added, the rate limit being the real protection.
- **`SHARED_LIST_RATE_LIMIT`**: `shared_list_rate_limit()` in
  `app/services/rate_limit.py`, `60/minute` by default, read at each call.
- **Authorisation matrix**: `test_the_shared_list_route_is_public_and_ignores_a_session_cookie`.
- **Account export (A5)**: `export_shares`; `deck_share` joins
  `EXPORTED_TABLES`, `deck_share_card` `EXPORTED_THROUGH_DECK`,
  `PENDING_EXPORT_TABLES` disappears. **Only contract change of B1 and B2**
  (see “Specified at B2” of A5): `format_version` as `[1, 2]`, `shares`,
  `ExportedDeckShare` and `ExportedDeckShareCard`; `contracts/openapi.json` and
  `schema.d.ts` regenerated. The token is in no field and nowhere in
  the file (tested on the raw text).
- **`test_the_public_route_is_not_delivered_yet_but_needs_no_session`** removed.
- **Tests**: `backend/tests/test_lot13_shares.py` (40: token and collision,
  live and frozen, played version, notes, archived, deleted, purges and refusals,
  isolation, uniform 404, headers, rate limit before the 404,
  `reprinted_card_ids`, `/sync`, export); `test_lot6_authorization_matrix.py`
  (+1), `test_lot12_contract.py` and `test_lot12_account_export.py` updated
  (form 2, tables), `test_lot13_contract.py` lightened of its seven 501 guard cases.
  On the frontend, a single change: the real e2e `tests/e2e-real/support/lot12.ts`
  expected `format_version` at 1 against the real backend, it expects 2.
- **Checks**: `ruff check` clean; pytest under coverage, 3133 green and
  2 `xfail` (3135 collected, 34 more than at the end of A1: 3101), the full
  suite ran once, with 3 failures which were Lot 12 tests not
  yet updated (form 2), fixed and rerun with the tests of the matrix,
  contract and links (190 green); the service `shares.py` at 99% of
  lines and the router one at 100%; backend CRAP on 466 functions, none
  above 30 (worst 21), no regression; `export_openapi.py --check` up to
  date.
- **Left for the frontend**: D2 (share sheet and “Shared lists”:
  `GET/POST /decks/{id}/partages`, `GET/DELETE /moi/partages`), D3 (public page
  on `GET /listes/{token}`: `cards` as `CardSearchItem` for `cardRowOf` and
  `cardDetailRowOf`, `reprinted_card_ids` for the export, 404 “List not found.”
  and 429 to display), D5 and D6 (same route, as well as `GET /cartes?ids=…`). The
  CORS of the public route was not modified (closed list of origins, without
  `credentials`); `Retry-After` is already exposed there.

### Delivered at D1 (2026-11-20)

`TWD`, `JOL` and `LACKEY` exports, frontend only: no route, no contract
field, no `/sync` type, no migration, no Dexie version.

- **One pure function per format**, in `features/decks/export/`:
  `exportVdbTwd.ts`, `exportVdbJol.ts`, `exportVdbLackey.ts`, on the same
  inputs as `exportVdbText`. The common part stayed in `exportVdbText.ts`,
  now exported (`splitDeck`, `cryptName`, `compareFolded`, `sumQuantity`,
  `groupBlock(group, underlined)`, `cryptLines(rows, reprinted)`); the
  output of `TEXT` did not move. `exportFormats.ts` holds the register of the
  four formats (label, file suffix, help), `exportAs` and the
  remembering of the choice.
- **Rules read off the eight fixtures, not from memory**:
  - `TWD`: seven header lines in square brackets, `-- [Scores]`, `Deck Name:`,
    `Description:` followed by the literal template `[Description]` (the deck's notes
    are not taken over, no author line); crypt underlined with `-` over the
    length of its title; `Library (n cards)` and type titles **without
    underlining**; groups separated by an empty line;
  - `JOL`: `2xNom`, with no space or header, crypt then library, each
    by folded name; `(ADV)` kept;
  - `LACKEY`: library first by name, `Crypt:`, then the crypt by name;
    quantity padded to 8 characters; names in ASCII (`lackeyName`: accents
    removed, `ł ø œ æ ß…` transcribed, `/` deleted, any other non-ASCII
    character removed).
- **Two deliberate differences from VDB on `TWD`** (user decisions of
  2026-11-20): the crypt is ordered **by decreasing capacity, then by name**,
  like `TEXT`, where the real export (`ref-twd.txt`) orders it by decreasing
  quantity then name; and the `[Format]` line of the header is not written,
  live deck or tournament version alike. The real fixtures are not touched:
  the test derives the expected output from the fixture (crypt taken in the order of
  `TEXT`, `[Format]` removed) and names the difference. `JOL` and `LACKEY` stay faithful
  to the fixtures (alphabetical crypt, code distinct from that of `TWD`). ISO date
  and “name, city” venue of the header kept (decision of the same day).
- **Accepted difference, `(G6)`**: only `TEXT` and `TWD` write the group mark
  of a reprinted vampire. No fixture establishes it for `JOL` and `LACKEY`;
  a name alone is read back, at the Lot 9 import, as the original version or the one
  that the crypt makes legal.
- **`TWD` header of a version played in a tournament** (`useVersionEvent`,
  `useDeckExportText.ts`): read from the mirror only, offline. Tournament
  name, venue (name and city of the tournament venue, failing that the venue of the game
  that froze the version), start date (`AAAA-MM-JJ`, the form of the
  description of `ref-text.txt`), number of players when entered.
  Winner and event link keep their `[…]` template, as does any
  field not entered; version without tournament or live deck: empty header (without
  `[Format]`). `TWD_HINTS` is not written.
- **Export sheet** (`DeckExportSheet`): four chips `TEXT | TWD | JOL |
  LACKEY` (`segmented`, `role="radiogroup"`, `deck-export-format-<id>`), `TEXT`
  by default, choice remembered per device under `gurchon-hall:export-format`
  (`localStorage` under `try/catch`, unknown value: `TEXT`). The sheet receives
  the four texts (`useDeckExportTexts`) and the file name by suffix;
  `exportFileName` gains the suffix: `Banu Princes#1234 (JOL).txt`,
  `Banu Princes#1234 v2 (TWD).txt`. From a deck and from the list of a
  played version, at both widths (same component).
- **Tests**: `exportVdbFormats.test.ts` (15) compares the three formats with the
  six `ref-*` and `difficile-*` fixtures byte for byte, on decks
  rebuilt from the `TEXT` exports of the same fixtures (a safeguard
  checks that the rebuild gives back the `TEXT`), then the header filled in or
  empty, the edge cases (ASCII, empty list) and the register; `exportFile.test.ts`
  (+5, suffixes); `deckExport.test.tsx` (+5: four chips, remembering,
  unknown value, downloaded file name, `TWD` of a tournament version
  and without tournament).
- **Screenshots** (`tests/visual-baseline/lot13-d1-d4.spec.ts`, throwaway test
  backend, output `docs/qa-baselines/lot13-d1-d4/mobile-390x844/` and
  `desktop-1440x900/`): `01` to `04` export sheet from a deck (TEXT, TWD,
  JOL, LACKEY); `05` version v1 played at the “Championnat de Lyon” in TWD,
  header filled in (Le Repaire, Lyon; 2026-10-24; 13 players).
- **`data-testid`** added: `deck-export-format-text`, `-twd`, `-jol`,
  `-lackey`, `deck-export-hint`. None disappeared.

### Delivered at D4 (2026-11-20)

Set art in the Collection, frontend only, online only.

- **`PrintingImage`** (`features/catalog/PrintingImage.tsx`): image of the
  printing read by `useCardOnline` and `printingImage`, then the generic image
  from the mirror, then the pictogram, without the picker's layout. The hover
  preview of the desktop table (`StockList`) uses it: the component is mounted only
  when the preview opens, so that no card record is read for the lines
  that are not hovered. It replaces the reading of `CardRow.imageUrl` alone.
- **Entry sheet** (`StockForm`, at both widths): `ChosenCardImage` in
  a `stock-form-image` container. At creation, the image follows the set
  selector (preselected on the latest version, then the choice); when
  editing, it is that of the printing of the entry. Desktop: `sm` image;
  mobile: `enlargeable` variant (tap to enlarge), absent offline
  (empty container hidden by `:empty`). The generic fallback image of an
  edited entry is read from the mirror (`useCardsById`).
- **No image in the mobile list** (decision): no card record is read
  for the list, checked by a test.
- **Offline**: the table keeps its pictogram, the creation sheet a
  container without image, no call.
- **Deviation**: `ChosenCardImage` did not receive a test-identifier prop; its
  `deck-card-form-image` remains that of the image itself, including in the
  Collection (the `data-testid` census counts it as a literal), and the
  Collection container carries `stock-form-image`.
- **Screenshots** (same spec, same folders; krcg images load on
  this machine, they are real images): `06` desktop, hover preview
  online (`06-collection-apercu-en-ligne`) then offline (`07`, pictogram);
  mobile, `06-collection-liste-sans-image`; `08` creation sheet
  (latest set) then `09` after a change of set, `10` on
  mobile with the image enlarged; `11` edit sheet, `12` on mobile with the image
  enlarged; `13` edit sheet offline.
- **Tests**: `tests/unit/ui/stockArt.test.tsx` (7): hover preview,
  generic fallback then pictogram offline, desktop sheet when editing,
  creation that follows the set, mobile sheet (enlarge, nothing offline),
  creation offline, mobile list without image or read.
- **`data-testid`** added: `stock-form-image`. None disappeared (777 in
  the baseline, all present).

### Figures at the close of D1 and D4

`npm run lint`, `tsc --noEmit -p tsconfig.app.json` and `npm run typecheck:tests`
clean. 1753 vitest tests in 99 files (1720 in 97 at the close of Lot 12:
+32 tests from D1 and D4, +2 files). CRAP check: “Aucune régression”.
`testid-census --check`: no identifier disappeared. No Playwright e2e added
or modified.

### Delivered at D3 (2026-11-20)

Public page of a shared list, at both widths, frontend only: no route,
no contract field, no `/sync` type, no migration, no Dexie version.

- **Layout** (`PublicDecklistPage.tsx`): the provisional authentication
  card of C1 is replaced by `main.public-list` (column capped at 1200 px,
  desktop margins from 1024 px up, footer stuck to the bottom). Name, then
  “by @author · archetype · N cards” (labels of `DECK_ARCHETYPE_LABELS`; on
  2026-11-21, at the user's request, the total becomes “12 crypt ·
  90 library”, read from the two sections of the tables), for
  a frozen one “List of 20 November 2026” (date in UTC), notes under a `deck-notes`
  (line breaks kept, raw Markdown), then read-only `DeckTables`.
  Desktop: crypt and library side by side as 3 fr / 2 fr (at equal shares, the
  five discipline columns clipped the crypt names); mobile: stacked.
  Rules in a “Lot 13 D3” block at the end of `src/index.css`.
- **Mounting unchanged**: `<LoadedList key={token}>`, `credentials: "omit"`, no
  database, no session, no local catalogue; C1's `indexedDB.open` tests
  pass as they are.
- **Pure conversion** (`sharedDecklistModel.ts`): `sharedListLines` (one
  `LocalDeckCard` line per card, total quantity, `proxyQuantity` 0, language `EN`
  never displayed, set = `latest_card_set_id`), `sharedListFacts`
  (`cardRowOf` and `cardDetailRowOf` on `cards[].card`), `buildSharedListModel`
  (`buildDeckTables` and total), `sharedListTexts` (four formats through `exportAs`, `(G6)`
  through `reprinted_card_ids`, notes as description when the link shows them, TWD
  event header empty), `sharedListFileName` (without discriminator), `formatListDate`.
  `showProxies` is false: no proxies column or total.
- **Export**: `DeckExportSheet` (D1) is already pure, it receives the texts and the
  file name; **`features/decks/export/` is not modified**. “Export” button
  (`public-list-export`) which opens the sheet with the four formats.
- **States**: loading, offline, 404 “List not found.”, **429** (“Too many
  requests, try again in N s” according to `Retry-After` in whole seconds, “in a
  moment” otherwise; `usePublicDecklist` gains the `rate-limited` state, and the message keeps
  the `data-testid` `public-list-error` with `data-reason="rate-limited"` for C1's
  tests), invalid token, generic error. Footer and link to the application in all states.
- **Document**: `<title>` = deck name (“List not found.” on a 404), and
  `<meta name="robots" content="noindex">` set then removed by the page, without touching
  `index.html`.
- D5 and D6 slots: omitted. No disabled button or “Sign in to…”
  link: the page has nothing to say as long as they do nothing.
  `public-list-actions` contains only “Export”; D5 adds “Duplicate” and
  “Compare” to it (visible if `readActiveAccountId` gives an account, link to
  `#/decks?action=dupliquer&liste=<jeton>` which **reloads**, C1), otherwise a link
  “Sign in to duplicate or compare”; D6 adds “Revise” to it and reads
  `revision` from `parsePublicListHash`, already returned raw.
- **Cache deviation**: the public route carries `Cache-Control: public, max-age=60`: a
  reload within the minute serves again the list from before a change to the deck. Normal
  (B2), but the e2e has to read in a fresh context.
- **Tests**: `sharedDecklistModel.test.ts` (conversion on a table of three cases,
  facts, exports, file name, date) and `PublicDecklistPageD3.test.tsx` (header,
  read-only tables, dated frozen one and notes, title and `noindex`, no database and
  no cookie, TEXT export with `(G6)` copied, JOL, TWD, LACKEY, download, 429
  with and without `Retry-After`, 404); fixture of `PublicDecklistPage.test.tsx` (C1)
  completed with real cards (`crypt` and `library`), the tests themselves unchanged.
  Real e2e `lot13-liste-publique` at both widths (`tests/e2e-real/` and
  `tests/e2e-desktop-real/`, scenario in `support/lot13share.ts`): deck, live link
  and frozen link created under session, read in a context without cookie or IndexedDB database;
  the live one follows an added card, the frozen one does not; JOL export; unknown token as 404.
- **Screenshots** (`tests/visual-baseline/lot13-d3.spec.ts`, output
  `docs/qa-baselines/lot13-d3/mobile-390x844/` and `desktop-1440x900/`): `01` live
  list without notes, `02` frozen with notes, `03` export sheet (TEXT), `04` TWD,
  `05` “List not found”, `06` offline.
- **`data-testid`** added: `public-list-actions`, `public-list-export`,
  `public-list-frozen`, `public-list-notes`. None disappeared.
- **Fixes of 2026-11-20, after review of the screenshots**:
  1. *Crypt on mobile.* Cause: below 440 px, beyond five discipline columns
     (P5) they move under the name, but the grid kept 19 px per column and
     overflowed onto the clan and the group as soon as the crypt had many. The
     flaw also existed in the application (deck detail at 390 px, where the stepper
     takes 40 px more). Fixed in `DeckTables` for both uses. A first
     fix shrank the glyphs to the remaining space, down to 9 px, unreadable.
     User's choice: keep the first six and add “…” as needed.
     Keeping the first six *columns* could leave a vampire with only “…”
     (the columns are shared across the crypt): so it is the first six
     disciplines **of each vampire**. Under the name (section less than 440 px wide, more
     than five columns), the disciplines no longer align: empty cells and
     disciplines beyond the sixth hidden (`deck-table__disc-slot--empty`,
     `--overflow`), glyphs at 19 px, and a “…” (`deck-table-disc-more`) whose accessible
     name and tooltip give the hidden disciplines. Above 440 px,
     nothing changes. `cryptDisciplineColumns` is intact; a test in
     `PublicDecklistPageD3.test.tsx` covers the “…”.
  2. *Desktop top bar.* Cause: `Kbd` chips, “Online” and account name
     could wrap when the “server unreachable” alert took up room.
     Fixed at the end of `index.css`: `nowrap` on tabs, chips, status and account,
     `.topbar__actions` elements at `flex: none`, and only the search field
     shrinks (`flex: 0 1 280px`, `min-width: 120px`).
  3. Screenshots redone at both widths, with `07-application-detail-deck` (detail of the
     same deck in the application, tables only) and, on desktop,
     `08-barre-haute-alerte` (“server unreachable” alert, bar on one line).
     The screenshot spec has a 240 s timeout: the machine was saturated by other
     runs.

### Delivered at D6 (2026-11-20)

“Revise” on the public page, frontend only: no route, no contract field
(the `ids` filter of `GET /cartes` has existed since B2), no `/sync` type, no
migration, no Dexie version. No account, no database, `credentials: "omit"`.

- **Pure module** `features/share/revisionModel.ts`: `parseRevision`, `encodeRevision`,
  `applyRevision` (interface agreed with D5), plus `normalizeDeltas`, `withQuantity`
  (the difference becomes “wanted quantity − original quantity”), `splitKnown`,
  `formatDelta` and `noticeMessages`. Table of cases in `revisionModel.test.ts`: addition,
  partial and total removal, zero difference, going below zero, unknown card, truncated
  address, VDB example, non-numeric identifier, duplicate.
- Duplicate identifier: summed, not reported. `5=1;5=2` is `5=3`, and a zero
  sum disappears like a zero difference. A duplicate is not a read error: it has
  only one meaning, and reporting it would have suggested a damaged address.
- Strict reading, nothing guessed. A readable part is `identifiant=écart` with
  the identifier an integer from 1 to 2,147,483,647 and the difference a signed integer (`+` accepted) of
  999 at most in absolute value; everything else is counted “unreadable” (truncated,
  non-numeric, decimal, out of bounds). A final `;` and empty parts do not
  count. The value goes through `decodeURIComponent` (an address copied with
  `%3D` and `%3B` can be read), raw if decoding fails.
- **Three distinct notices**, said above the tables (`revision-notices`):
  “N unreadable change(s) ignored”, “N unknown card(s) ignored”
  (or, when reading the added cards failed for lack of network, “could not
  be read (network) and is ignored”), “N removal(s) greater than the quantity
  brought back to zero”. Computed once on the opened address and kept for the
  session, although the first change rewrites the address without them.
- **Address.** `useExternalRevision`: `write` rewrites by `history.replaceState`
  (`#/liste/<jeton>?revision=<écarts>`, without a history entry). `replaceState` does not
  trigger `hashchange`; `Root` sees nothing go by and does not reload (the
  public/application boundary is not crossed). An address changed by hand
  triggers `hashchange`: if its parameter differs from **what the page last
  wrote**, the body starts again from the new address (key on a counter). One compares with
  what was written and not with what `Root` kept, which stays stale after a `replaceState`:
  going back to the original address is therefore read again. Another token remains `Root`'s business.
- **Display.** `PublicListBody.tsx` (new) holds the header, actions, tables
  and revision; `PublicDecklistPage.tsx` only keeps the states and the frame.
  `public-list-actions` contains “Export”, “Revise” (“Finish revising”
  while editing) and, as soon as there is a difference, “Copy the link of the revision” (selected
  fallback outside a secure context, D2's `CopiedLink`). **D5 mounts “Duplicate” and
  “Compare” in this same container, hence in `PublicListBody.tsx`.** Banner
  “Revision of @author's list” under the name.
- **Editing.** `DeckTables` through its render functions (`renderQuantity`, `rowClassName`),
  **without modifying it**: `qty-stepper` stepper (`−`, value, `+`, cap 99), difference
  marked (`+1`, `−1`, “new”), tinted line. A card at 0 leaves the tables and
  goes under “Removed cards” (struck through, with its difference, “Restore” while editing).
  Search (`RevisionSearch`): `GET /cartes?q=…&limit=8`, after a 250 ms pause, two
  characters at least, “Search requires a network connection” without network.
  Outside editing, a revision is shown read-only with its differences.
- What the revision keeps from the list. Original name, archetype and notes
  remain those of @author's list; the card total follows the revision. The
  exports (four formats) and, later, Duplicate and Compare read the tweaked
  list through `revisedList` (same shape as the response of `/listes/{token}`).
- Deviation from the plan: `(G6)` of added cards. `reprinted_card_ids` comes from the original
  list; a reprinted vampire **added** by the revision is therefore exported without a
  group mark. Nothing is guessed.
- Deviation from the plan: address in VDB's format. Not done (out of the lot by default, P8):
  it does not cost “almost nothing”, since it requires VDB's names for each
  tweaked card and a decision on the review one would open there.
- **A difference for a card already in the original list** calls for no read: its
  facts are in the response. Only added cards are read, in batches of 200
  identifiers.
- **Tests**: `revisionModel.test.ts` (table of cases), `PublicRevision.test.tsx`
  (editing and address, removal and restoring, search, opening a revision,
  notices, network absent, address changed by hand and back to the original, copied link,
  export of the tweaked list). Real e2e `lot13-revision` at both widths
  (`tests/e2e-real/` and `tests/e2e-desktop-real/`, scenario in `support/lot13revision.ts`):
  revision made in a context without account, address read back in a fresh context,
  revised in turn and exported, unreadable difference reported. Screenshots:
  `tests/visual-baseline/lot13-d6.spec.ts`, output `docs/qa-baselines/lot13-d6/`.
  **Not run** by the agent (shared machine): the e2e and the screenshots.
- **`data-testid`** added: `public-list-revise`, `revision-banner`, `revision-copy-link`,
  `revision-copied`, `revision-notices`, `revision-notice`, `revision-quantity`,
  `revision-delta`, `revision-minus`, `revision-plus`, `revision-removed`,
  `revision-removed-row`, `revision-restore`, `revision-search-panel`, `revision-search`,
  `revision-search-results`, `revision-search-result`, `revision-search-failed`,
  `revision-add`. None disappeared.

### Delivered at D2 (2026-11-20)

Share sheet and “Shared lists”, frontend only: no route, no contract
field, no `/sync` type, no Dexie version. Everything lives in
`features/share/`, with D3's public page (moved from `features/sharing/` on 2026-11-20, see fixes).

- **Direct reads and writes**, outside the mirror and outside the queue (P4): `shareApi.ts`
  (four calls on the typed client, same result shape as `accountApi.ts`,
  whose `attempt` and `failureOf` are now exported), `useShares` (with
  `deckId`: links of the deck; without: all those of the account; `create`, `purge` which
  rereads the list afterwards, a 404 or 409 on a selection meaning it is
  stale).
- **“Share”** next to “Export”, in the detail of a deck (at both
  widths) and on the page of a played version. Greyed out offline, with the reason
  as a tooltip and underneath, and for a deck created offline and not yet known to the
  server; present for an archived deck; absent from a deleted deck, which has no
  page.
- **Sheet** (`ShareSheet`): the deck's links (kind, date, source version,
  checkbox, “Copy link”), “Purge the selection” confirmed with the number,
  then “New link” (live or frozen, “Show the notes” off, preview of
  what will be public). From a played version: a frozen link of that version, without
  a choice of kind (`deck_version_number`).
- **The frozen one waits for the queue** (P4): `pendingOperationsOnDeck` counts, in
  `usePendingOperations`, the `deck.create`, `deck.update`, `deck.delete` and
  `deck_card.*` of the deck (by identifier or by `client_ref`); “Create” is
  disabled with “N change(s) to sync before freezing the list”. The
  live one does not wait. **Deliberate deviation**: from a played version, the queue
  prevents nothing, the version being already known to the server.
- **Copy**: `${origin}/#/liste/<jeton>`, the export's fallback (link selected and
  said outside a secure context).
- **Account screen**: “Shared lists” section (`AccountShares`): links grouped
  by deck, those of deleted decks apart, without a checkbox; three purges confirmed
  with the number of links targeted; feedback (`revoked`); selection refused (404,
  409): list reread. Mobile: after Sync; desktop: right column,
  under sessions.
- **Deck deletion confirmation** (`DeleteSharesNote`): online, the
  number of frozen links that will stay public and of live ones revoked, with a link
  to “Shared lists”; nothing if the deck has no link; offline, a cautious
  sentence with no number.
- **Tests**: `tests/unit/ui/shares.test.tsx` (30: button offline, deck not
  synced, archived, mobile; empty sheet and preview, links, live creation,
  frozen with notes, non-empty queue, secure copy and fallback, purge of the selection,
  404, read and creation failures; played version; deletion
  confirmation; Account screen, three purges, 409, empty, offline, mobile) and
  `tests/unit/features/share/shareModel.test.ts` (13); the test bench
  `harness.tsx` gains `ui.shares` (the four routes).
- **Screenshots** (`tests/visual-baseline/lot13-d2.spec.ts`, throwaway backend, output
  `docs/qa-baselines/lot13-d2/mobile-390x844/` and `desktop-1440x900/`, ten each):
  `01` empty sheet, preview without notes; `02` frozen with notes; `03` two links;
  `04` confirmation of a purge; `05` frozen blocked by the queue; `06` from a
  played version; `07` Account, “Shared lists” with a deleted deck; `08`
  and `09` purge confirmations (selection, deleted decks); `10` deletion
  of a deck that has frozen ones. On desktop, the Account screenshots stay at
  1440 × 900: a full-page screenshot resizes the window and remounts
  the Account screen, which then loses its confirmation in progress (cause not
  investigated, no effect outside screenshots).
- **`data-testid`** added: `deck-share`, `deck-version-share`, `deck-share-offline`,
  `deck-version-share-offline`, `deck-delete-shares`, `deck-delete-shares-link`, and the
  prefixes `share-…` (sheet and lines) and `account-shares-…` (Account screen). None
  disappeared (777 in the baseline).
- **Figures**: lint, `tsc` (application and tests) clean; vitest 1858 green in
  106 files (tree shared with D3 in progress); CRAP check without regression on
  D2's files (`ShareSheet`, at 33 on the first run, was split into
  `ShareSheetParts.tsx`).
- **Fixes of 2026-11-20, after review of the screenshots**: the checkboxes
  (the browser's white squares) take the Nocturne style, no styled checkbox
  existing in the application (filter chips hide their `input`):
  `appearance: none`, 22 px box with `--color-neutral-600` border, ticked in
  `--color-accent` with a tick, visible focus, inside a 44 px `<label>` for
  the touch target, accessible label kept (`aria-label` of each box);
  rules in the “Lot 13 D2” block of `index.css`. D2's files leave
  `features/sharing/` for `features/share/` (same names, no collision), the
  tests for `tests/unit/features/share/`. The ten screenshots of each width are
  redone, the sheet being captured only once its opening transition is finished
  (opacity at 1, stable position); the desktop `03` had been taken
  translucent.

### Delivered at D5 (2026-11-20)

“Duplicate” and “Compare” a shared list, frontend only: no API route, no `/sync`
type, no migration, no Dexie version.

- **Intents in the address** (`app/routes.ts`): `#/decks?action=dupliquer&liste=<jeton>` and
  `#/decks?action=comparer&liste=<jeton>`, with `&revision=<brut>` for a revision. The
  `decks` route gains `list` (`SharedListRef`); an intent without a valid token is ignored. The
  revision is read and rewritten **raw** (never decoded here, its `=` and `;` stay as they are).
  `consumeIntent` removes intent and list in one go, the `filtre` tab stays. New route
  `compare`: `#/decks/<clé>/comparer/<jeton>[?revision=…]`, reloadable.
- **Public page**: `PublicListAccountActions` (`{ token, revision }`) reads
  `readActiveAccountId()` once. With an account: “Duplicate” and “Compare” (links
  `public-list-duplicate`, `public-list-compare`); without: a single link “Sign in to
  duplicate or compare” (`public-list-sign-in`), which carries the **Duplicate** intent (choice:
  a link can carry only one intent, and Compare already assumes decks to compare, hence an
  account already used on the device). **Not mounted** by D5 (`PublicListBody` belongs to D6):
  the orchestrator places it in `public-list-actions`. The hash change crosses the
  boundary and reloads (test of `Root` on both address forms, target hash kept).
- **Resumption after sign-in**: `AuthGate` did not touch the hash, nothing to fix (test: the address
  with an intent stays intact on the sign-in screen, then the sheet opens after sign-in).
  **One gap, fixed**: `DecksPage` consumes the intent as soon as it has read it, and an expired session
  tears down the application (`AuthWatcher`, locked screen) then remounts it, bare hash. The intent is therefore
  kept in module memory (`listIntent.ts`, never stored) until the sheet is closed, and
  `DecksPage` reopens it on remount.
- **Duplicate (A8)**: `ListIntentSheet` reads the list through `usePublicDecklist` (reused: same
  `GET /listes/{token}`, `credentials: "omit"`), then the preview of the Lot 9 import (name,
  pre-filled archetype, proxy language EN, notes: those of the link if it shows them, then
  “Duplicated from the shared list of …”) and `actions.importDeck` (queue, `enqueueAll`). Pure plan:
  `duplicateModel.ts` (`planDuplicate`); everything as proxy, latest set, draft,
  `proxyAllowed`, no `vdbDeckId`. Card facts read from the **mirror** (`useDeckCardFacts`):
  a missing card blocks “Create” with a message. Offline, 404, 429 and errors: a message
  (`list-intent-read-error`, `data-reason`), no write. `previewLines` and `importEffectText` of
  Lot 9 are loosened (types only) to accept the plan.
- **Compare (A9)**: the sheet reads the list then offers my decks (`useLocalDecks({ state: "all" })`,
  archived included, the queue of deleted ones not being in the mirror); the choice opens
  `ComparePage`. `compareModel.ts`: total quantities per card (`deckQuantities`), crypt and
  library counts of both sides, and **`versionChanges` of Lot 8 reused as is** (before = my deck,
  after = the list: additions = only in the list, removals = only in my deck; direction
  reversed on 2026-11-21, my deck becoming the end, see “User feedback on the
  preview”). The groups
  are displayed by `ChangeGroup` of `DeckVersionPage` (exported render, only retouch of that file). Read-only,
  no apply button.
- **Revision**: `effectiveList.ts` calls `parseRevision` and `applyRevision` of `revisionModel.ts` (D6) and
  keeps the lines with a positive quantity; “N unreadable change(s) ignored” like the public page.
  **Deviation**: the facts of cards added by a revision come from the mirror, not from
  `GET /cartes?ids=` nor from `revisedList` (advised after the fact by D6): Duplicate and Compare
  need them in the mirror anyway, and neither has to wait for a second network read.
  Differences that would go below zero (`clamped`) are not reported in these two screens, only on the page.
- **Deviations from the plan**: none on A8, A9; the link without account carries only Duplicate (above); Compare
  does not offer “my deck” per version, only the live deck.
- **Tests**: `listIntentModels.test.ts` (effective list, plan, comparison), `PublicListAccountActions.test.tsx`,
  `routes.test.ts` (intents, comparison), `Root.test.tsx` (links of the public page), `authGate.test.tsx`
  (intent through sign-in), `tests/unit/ui/listIntents.test.tsx` (11: duplication, revision,
  unknown card, offline, 404, intent kept on remount; comparison, reload, revision,
  identical, network, unknown deck); the test bench `harness.tsx` gains `ui.lists` (`GET /listes/{token}`).
  Real e2e `lot13-dupliquer-comparer` at both widths (second account registered through the UI, intent resumed,
  deck created through the queue, comparison with and without revision, reload), which assumes the mounting of
  `PublicListAccountActions`. Screenshots `tests/visual-baseline/lot13-d5.spec.ts` (output `docs/qa-baselines/lot13-d5/`):
  `01` duplication preview, `02` unknown card, `03` deck choice, `04` identical, `05` with revision, `06` offline.
  **Neither e2e nor screenshots run** at D5.
- **`data-testid`** added: `public-list-duplicate`, `public-list-compare`, `public-list-sign-in`,
  `list-intent-sheet`, `list-intent-read-error`, `list-intent-missing`, `list-intent-unreadable`,
  `list-duplicate-*`, `list-compare-*`, `compare-*`. None disappeared.

### Integration check after B1, B2 and C1 (2026-11-20)

Since the agents had not rerun their full suites after their last
fixes, and B2 had regenerated the TS client after C1's vitest run,
both suites were rerun in full on the combined tree:
`uv run ruff check .` clean, `uv run pytest` at **3133 green and 2 `xfail`**
(20 min 24 s); `npm run lint`, `tsc -p tsconfig.app.json` and
`npm run typecheck:tests` clean, vitest at **1792 green in 102 files**.
A temporary disappearance of the changes to
`test_lot6_authorization_matrix.py`, noted by the B1/B2 agent and redone
by it, was checked: the test of the public route is indeed there. Probable
cause: a OneDrive resync.

### Integration check after D5 and D6 (2026-11-21)

D5 and D6 were written in parallel, without Playwright or a full suite, with
a split of files fixed in advance (D6 alone on the public page, interface
of `revisionModel.ts` imposed on both). What integration added or
fixed:

- **Mounting** of `PublicListAccountActions` in `public-list-actions`
  (`PublicListBody.tsx`), with the revision **in progress** (`encodeRevision` of the
  session's differences): the Duplicate and Compare links follow each
  change without reloading.
- Difference mark moved into the name cell. Rendered in that of the
  quantity, too narrow, “new” overlapped the capacity and “+1” the name
  on mobile (“4+19 Operation”). It goes through `renderName` of `DeckTables`
  (`RevisionName`, `RevisionParts.tsx`): the name truncates, the mark keeps its
  place, like the “pending” icon. `RevisionQuantity` now only carries the
  quantity; `revision-delta` keeps its name.
- **Plural** of the comparison screen: “5 carte distinctes” becomes
  “5 cartes distinctes”.
- **Two unstable unit tests** of `listIntents.test.tsx`, failing two
  times out of three: the replay engine is running (online), so that the
  operations are sometimes in the queue, sometimes already gone to the simulated server, and
  the page of the created deck may launch one more online read. The test now
  reads the queue **and** the `/sync` batches sent (`writtenOperations`), and
  only counts the reads of `/listes/…`. Four runs out of four green.
- **e2e Duplicate and Compare**: from the comparison screen, going to
  `#/liste/…` makes `Root` itself reload the page (C1); the
  scenario's `page.reload()` raced with that reload
  (`net::ERR_ABORTED`). The scenario waits for the public page instead.
- **Screenshots**: D6's spec asked for thirteen cards from a test catalogue
  that has fewer; D5's expected the offline message on a link already
  read, which the browser serves again from its cache (`Cache-Control: public,
  max-age=60`, B2) even offline. It is not a defect: the screenshot now targets
  a link never read. To keep in mind for the check on
  phone: a link opened within the minute still displays in airplane mode.

Results on the combined tree: `npm run lint`, `tsc -p tsconfig.app.json`,
`npm run typecheck:tests` clean; vitest under coverage at **1931 green in
111 files**; no CRAP regression; `data-testid` census with none
disappeared (777 in the baseline). Real e2e of the lot at both widths: public
list, revision, Duplicate and Compare, **6 out of 6**. Screenshots `lot13-d5`
(six per width) and `lot13-d6` (four per width) reviewed.

vitest instabilities noted during the full runs, each only
once and green alone: `games.test.tsx`, `tournaments.test.tsx` (deck name not
yet loaded when the assertion fires), `gamesLot8.test.tsx` (5 s timeout),
`decks.test.tsx` (proxy conversion). Unrelated to the lot; the same
nature as the flakiness of Lots 5c and 6. To be taken up at E if they come back.

### User feedback on the preview (2026-11-21)

- **Header of the public page**: “102 cards” becomes “12 crypt ·
  90 library”, read from the two sections of the tables (it follows a
  revision).
- Compare: my deck is the end. `compareLists` passes the shared
  list as the start (`versionChanges(shared, mine)`): the additions are the
  cards only in my deck, the removals those only in the list, and
  “Different quantities (shared list → my deck)” goes from its quantity to
  mine. Block reordered: only in my deck, different quantities,
  only in the shared list. The `data-testid` stay attached to their
  label (`compare-only-out` = only in my deck, `compare-only-in` =
  only in the list). Cards: the list on the left, my deck on the right.
- **Compare: note removed** (“Card × total quantity only… N distinct
  cards…”).
- **Compare: my deck as tables, like a revision**: read-only `DeckTables`,
  without proxies, each line marked with its difference from the list
  (`RevisionName`, `revisionRowClass`, now in `revisionModel.ts`), and
  the cards of the list missing from my deck **reinstated in the tables**
  at 0, name struck through, marked “−N” (`revision-row--removed`). Crypt groups
  and average capacity remain those of my deck alone.
- Revision: the whole line of a search result adds the card. The
  `revision-add` button covers the line; “Add” stays on it as a visible label.
- Crypt, everywhere (`DeckTables`): four aligned discipline columns,
  then packed. The four most widespread stay in columns; beyond that,
  each vampire packs its other disciplines one after another, into as many cells
  as the vampire who has the most (`ALIGNED_DISCIPLINE_COLUMNS`,
  `disciplineSlots`, `packedDisciplineSlots`, `deckTablesModel.ts`). The user's
  reason: it saves space, and a deck rarely plays on more than
  three disciplines. Moving under the name on mobile (P5) now counts the
  cells displayed, not the columns. Crypt names are no longer cut off on
  desktop.
- **False defect ruled out**: `/sync` returning 401 just after a successful sign-in
  came from a preview opened through `localhost:4173` while the build's API is
  on `192.168.1.91:8000` (`SameSite=Lax` cookie not sent), a pitfall noted in
  `frontend/.env.local`.

Checked: lint, `tsc`, `typecheck:tests` clean; vitest under coverage at
**1935 green in 111 files**; no CRAP regression; census with none
disappeared; e2e of the lot and `deck-tables` at both widths, **11 out of 11**;
screenshots `lot13-d3`, `lot13-d5`, `lot13-d6` redone and reviewed.

### Delivered at E (2026-11-21)

The step began with an inventory: each point of “Expected tests (E)” was
matched against the tests written during A1, B1, B2, C1 and D1 to D6. Almost everything was already
covered, and E only added what was missing. On the backend, the points asked for (token of
seven or nine characters, hyphen, accent, public route identical with or without a cookie and
without `Cache-Control: private`, draw repeated on collision, selection refused as a whole
for an unknown link, one of another account or of a deleted deck, `deleted_decks` purge
limited to frozen ones, round trip of R16, export without token) existed in
`test_lot13_shares.py`, `test_lot13_contract.py`, `test_lot6_authorization_matrix.py` and
the “Lot 13” section of `test_migrations.py`. On the frontend, the byte-exact exports
(`exportVdbFormats.test.ts`, the three formats against the `ref-*` and
`difficile-*` fixtures, and `exportVdbText.test.ts` for `TEXT`), the `TWD` header of a tournament version, the conversion of the
public response, the share sheet offline and with a non-empty queue, the
purges, the duplication plan, the comparison, the differences of a revision and the intent
resumed after sign-in had their tests too. The real gap was on the e2e side.

- **Backend, three cases added** to `test_lot13_shares.py` (four with parametrisation):
  a malformed token returns 422 with the owner's session as without a cookie, without
  `private` in `Cache-Control`; the frozen link of a deleted deck can be read as long as the purge
  of deleted decks has not happened, then falls, while the live one of the same deck is
  already a 404, read by a client without a cookie; purging a selection also works for the
  links of an archived deck.
- e2e, two scenarios added. `lot13-cycle-de-vie`, at both widths and against the real
  backend (`tests/e2e-real/support/lot13cycle.ts`, common to both specs): a live and a
  frozen link of the same deck; the visitor, in a fresh context at each read, reads them; the
  selection of the live one is purged from the Account screen and it falls, the frozen one remains; a
  second live one is created, the deck is archived then deleted, the live one falls and the frozen one
  remains; the Account screen puts that frozen one among the deleted decks, the dedicated purge
  takes it down and the list becomes empty. The `Api` harness gains `delete`. And
  `tests/e2e-desktop/liste-hors-ligne.spec.ts`, the desktop counterpart of the scenario in
  `offline-layer.spec.ts`: offline, `#/liste/<jeton>` is served by the shell and
  `/listes/<jeton>` is not.
- **No vitest test added**: the inventory found no point of the frontend without a test.
- `data-testid` census. Check against `testids-lot12-cloture.txt`: no
  identifier disappeared. New baseline `docs/qa-baselines/testids-lot13-cloture.txt`,
  **768 distinct static literals** (674 at the close of Lot 12), **895 entries**
  all families combined (777 in the Lot 12 baseline, the figure quoted above
  as the “777 in the baseline”).
- vitest instability. A first run, launched while pytest was running on the same
  machine, saw a test of `search.test.tsx` fail (the add sheet of Search did not
  close within the `waitFor` timeout). The file passes alone (30 out of 30) and the full
  suite rerun alone is green: same nature as the instabilities of Lots 5c and 6,
  under load. The four tests noted during D5 and D6 (`games`, `tournaments`,
  `gamesLot8`, `decks`) did not come back.
- **Screenshots.** The specs `lot13-d3`, `lot13-d5` and `lot13-d6` pass, at both widths
  (six runs out of six). Their PNGs were regenerated then restored to the committed state, the
  difference being only rendering noise.

Figures at the close of E: `ruff check` clean; pytest under coverage **3139 green and
2 `xfail`** (3133 at the integration run of B1 and B2, six more), 99.4% of the lines of
`app/` covered including 98.5% for `services/shares.py` and 100% for the three other
link files; backend CRAP on 466 functions, none above 30 (worst 21);
`npm run lint`, `tsc` (application and tests) clean; vitest under coverage **1935 green
in 111 files**; frontend CRAP on 3626 functions, none above 30 (worst 30.0,
not exceeded), no regression; `npm run test:e2e` **108 green out of 108**, that is
9 `chromium`, 55 `real-backend`, 4 `desktop` and 40 `desktop-real-backend` (98 at the
close of Lot 12), the number expected at execution as with `--list`. No application
defect found.

### Progress on F

Checklist fixed on 2026-11-22, on the model of that of Lot 12, kept up to date as
the release to production went. The steps are in the order in which they are done. The
`ansible-playbook` commands are run from `ops/` (WSL), the `uv` commands
from `backend/`.

#### 0. Starting readings (2026-11-22)

- [X] Production: **v1.1.1** (tag on `c954d51`, full release of 2026-11-21),
  but `/health` answers `1.1.0` on production as on staging: the versions
  had not been bumped for the fix. v1.2.0 brings tag and version back in line.
- [X] `main` at `ae63dec`, `lot13-partage` on top of it at `1cfd7fa`, pushed. Dependabot
  PR #64 (`@types/node` 22 → 26) has its frontend check failing, and the VPS like
  the CI are on Node 22: it stays out of v1.2.0.
- [X] **Before touching production**, on the phone still on v1.1.1: leave
  an offline entry in the queue (airplane mode, close the application), to check at 5
  that the banner waits and that the entry is replayed without loss.

#### 1. Preparation on the computer

- [X] Versions at `1.2.0` in `frontend/package.json`, `backend/pyproject.toml` and the
  two lockfiles. Contract re-exported: only its version changes; TS client unchanged.
- [X] CLAUDE.md (header, §6, §7, `docs/lots/13-partage/decisions.md`, `docs/roadmap.md`), README, `docs/reference/deploiement.md`,
  the idea backlog of `docs/roadmap.md`.
- [X] Suites rerun on the prepared tree, rebased on `ae63dec` (the tests of #67
  explain the increase since E): `ruff` clean, pytest **3159 green and 2 `xfail`**,
  `export_openapi.py --check` up to date; lint, `tsc` (application and tests) clean, vitest
  **1938 green in 111 files**; no CRAP regression, no `data-testid` disappeared.
  e2e: 108 out of 108 on 2026-11-21 on the rebased branch (106 on the first run, two
  environment failures green on rerun), not rerun since the version
  bump alone.
- [X] Review and commit.

#### 2. Merge and staging

- [X] PR `lot13-partage` → `main`, CI green, merge.
- [X] `ansible-playbook gurchon_hall.yml -e deploy_env=staging`: R16 is applied there.
- [X] On `gurchon-staging.spigushe.com`:
  - “new version” banner on a device that has been before;
  - Account footer at `1.2.0`, like `/health`;
  - create a live and a frozen link, open them in a private window, without an account;
  - the three purges of “Shared lists”;
  - Revise in the private window, then open the revision's address elsewhere;
  - Duplicate and Compare with an account, then “Sign in to duplicate or
    compare” from the private window;
  - set art in the Collection, online then in airplane mode.
- [X] Version read on staging on 2026-11-22: “Application 1.2.0 · Server
  1.2.0”; a deleted deck does keep its frozen ones in “Shared lists”.
- [X] **Feedback on staging, fixed**: with only links of deleted decks,
  no checkbox, and the inactive “Purge the selection” looked like an active
  button (`.btn-danger-text` had no `:disabled` style, fixed everywhere). P5
  amended: a checkbox on all links. No route, migration or `/sync` type; in
  the contract, only descriptions change. Tests: three service
  cases (one in place of the 409), four vitest cases (1942 green in 111 files,
  CRAP and `data-testid` without regression), e2e `lot13-cycle-de-vie` completed, green at both
  widths. Full pytest: **3161 green and
  2 `xfail`**.
- [X] **Feedback cleared, not a defect**: “Sign in to duplicate”, sign-in, “Cancel”,
  the deck seemed duplicated anyway. **Not reproduced** on 2026-11-22 against a real backend
  (owner account or new account; “Cancel”, cross or Escape; 1440 and 390 px):
  no write request after sign-in, no deck created, nothing more after a
  reload. Two vitest tests pin it down. Reading of the staging database: three decks in all, all on
  account `1`, none in duplicate and none whose notes end with “Duplicated from the shared
  list”. Signed in as the owner account, one lands on `#/decks`, where the original
  deck bears the name of the list.
- [X] Fix merged into `main`, staging run again (“new version” banner
  expected), purge of a selection of links of deleted decks checked.

#### 3. Trial of R16 on a copy of production

- [X] Done on 2026-11-22 on `vtes-avant-deploiement-20261121T142919Z.db` (v1.1.1, the
  most recent on the computer), copied into `ops/sauvegardes/essai-r16/copie.db` by
  `compare_db.py backup`. `upgrade head`: `c4e8a1f2d7b3` → `dda2c510a2f2`. The **28
  existing tables identical row by row** (11 decks, 387 rows, 2 accounts,
  414 journal operations), `deck_share` and `deck_share_card` empty,
  `integrity_check` `ok`, `foreign_key_check` empty.
- [X] Functional check on a second copy of this database (thrown away afterwards): the API
  starts (`/health` at `1.2.0`, `/decks` 401 without session); a live and a frozen link
  created for each of the 11 decks, **22 links read without a cookie**, each with the number of
  cards of its deck, without notes, in `public, max-age=60`; unknown token 404;
  downgrade refused (22 links quoted).
- [ ] Optional, not done: replay the trial on the backup from the day before the deployment
  (`bash ops/fetch_backups.sh`), if entries were made in the meantime.

#### 4. Release and production

- [X] Tag `v1.2.0` on the head of `main`, **full release, not a pre-release**
  (`fastapi_backend` ignores pre-releases). Done on 2026-11-22: tag on `2b26ab1`
  (merge of #70), release “On the Qui Vive v1.2.0” published at 21:17 UTC.
- [X] `ansible-playbook gurchon_hall.yml --tags backend` then `--tags frontend`
  (`--tags deploy` does not work).
- [X] `vtes-avant-deploiement-<date>.db` present in `~/backups/gurchon-hall/`, then
  `bash ops/fetch_backups.sh`. Rollback: restore this copy, then
  `-e gurchon_release_tag=v1.1.1` (R16 cannot be downgraded as soon as a link exists; the
  links created since are lost).

#### 5. Checks in production

On the phone, from v1.1.1 with an entry queued:

- [X] The banner is displayed and **waits** for the queue (“It will be installed once…”), then
  offers “Update” once the entry is synced, without refusal or loss.
- [X] After the update: footer “Application 1.2.0 · Server 1.2.0”, IndexedDB database
  in place, opening in airplane mode (§3 of CLAUDE.md).

From a phone **without an account** (or a private window), over HTTPS:

- [X] A live link and a frozen link open and show the right list; the live one
  follows a change to the deck (wait a minute or open elsewhere), the frozen one does not.
- [X] “Copy link” does write to the clipboard.
- [X] A purge takes the link down (“List not found.”, one minute at most for someone who
  had opened it); deleting the deck takes down the live one and keeps the frozen one.
- [X] A revision made without an account opens by its address on another device.
- [X] A second account duplicates the list and compares it to one of its decks.

The rest of the completion criterion:

- [X] The four formats (`TEXT`, `TWD`, `JOL`, `LACKEY`) pasted back into VDB give the
  same list.
- [X] Set art in the Collection online, pictogram offline.
- [X] On the VPS: `curl -si https://api-gurchon.spigushe.com/listes/zzzzzzzz` returns 404
  without `Set-Cookie`; a `http.request` line with the route `/listes/{token}`, never
  the token, in `journalctl -u gurchon-api`.

#### 6. Closing

- [X] This file (status, readings), CLAUDE.md (`docs/lots/13-partage/decisions.md` “Applied on 2026-11-22”, `docs/roadmap.md`) and
  the README updated on 2026-11-23.

## Expected tests (E)

- **Backend**: unknown or purged token with the same 404, malformed token (7 or 9
  characters, hyphen, accent) as 422; public route identical with or without a
  cookie, without `Cache-Control: private`; rate limit; token draw
  repeated on collision; live one that follows a change to the deck, frozen one
  that does not move; frozen one of a played version; user name always
  present, notes according to the option; archived deck; deleted deck: live ones
  404, frozen ones still readable; purge of a selection (refused as a whole
  for an unknown link, one of another account or of a deleted deck), `deleted_decks`
  purge that only touches the frozen ones of deleted decks, `all`
  purge that empties everything, each limited to the account; `ids` filter of
  `GET /cartes`; isolation between accounts on the four routes under
  session; account export without token; round trip of R16 on a populated
  database.
- **Frontend**: byte-exact exports on the eight fixtures; `TWD` header
  of a tournament version; conversion of the public response into facts;
  share sheet offline (disabled, message) and with a non-empty
  queue (P4); selection and purges; duplication plan (everything as proxy,
  notes, card missing from the mirror); comparison on a table of cases (additions,
  removals, quantities, same card on several lines); differences of a
  revision on their table of cases; intent resumed after sign-in.
- **e2e**, at both widths against the real backend: create a live link,
  open it in a browser context **without session**, modify the deck,
  reload the public page; create a frozen one, modify the deck, the page does not
  move; purge a selection, the page says “List not found”;
  delete the deck, the live one falls and the frozen one remains, then falls at the purge
  of deleted decks from the Account screen; a visitor without account revises
  the list and opens the revision's address in another context; a
  second account duplicates the list (deck created offline after the read,
  then replayed) and compares it to one of its decks. Offline navigation to
  `/listes/...` not served by the shell.

## Risks and points of attention

- First private data readable without a session, behind a short token.
  With 63⁸ (P3), it is the per-IP rate limit that makes enumeration
  pointless; an attacker with many addresses partly gets round it. What
  they would find is still a list that the user chose to publish,
  with their user name and without notes by default. Lengthening the token
  later would only take a revision, without breaking existing links.
- *(Lifted at F)* A link of a deleted deck could not be purged individually (P5):
  it now has its checkbox.
- **A frozen one survives the deletion of its deck** (P5): deleting a deck therefore does not
  make it invisible. The deletion confirmation says so when the
  deck has frozen links, and gives their number.
- **A revision belongs to nobody** (P8): it lives in an address,
  cannot be purged, and only falls with the original list. Since its differences
  are marked, it cannot pass for the author's list.
- **Logs.** The API's only write the route template; those of
  nginx keep the full path, hence the tokens. Acceptable on a VPS that
  only the user administers, to be noted in `docs/reference/deploiement.md`.
- **A live link shows what the deck contains at the moment of reading**,
  including a card added by mistake; the share sheet says so.
- **The intent that crosses sign-in** (A8, A9) is the first to
  survive the sign-in screen; it must not replay at every
  start. Consumed once, like the others.
- **The one-minute cache** delays a purge by as much, for a visitor
  who had already opened the page.
- **`main.tsx` gains a branch before `AuthGate`**: an error there would break
  the whole application, not just the public page. Unit tests of
  the routing, e2e on both paths.
- **The exports follow undocumented third-party formats**, read off
  real exports; VDB may change them without warning.

## Lot completion criterion

A live link and a frozen link open from a phone without an account, over
HTTPS in production, and show the right list; a purge takes them
down, deleting the deck takes down the live one and keeps the frozen one; a
visitor revises the list and shares the revision; a second account duplicates
the list and compares it to one of its decks; the four export formats
pasted back into VDB give the same list; set art is displayed
in the Collection online and the pictogram offline; the four achievements
of v1 (§3 of CLAUDE.md) hold, queue replayed after the update
included; v1.2.0 in production, CLAUDE.md up to date.
