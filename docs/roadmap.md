# Roadmap

> Status: table of contents of the roadmaps by version and backlog of ideas; the roadmap of the current version is authoritative for the scope and order of lots
> Lot: all
> See also: [roadmap-v1.md](roadmap-v1.md), [roadmap-v2.md](roadmap-v2.md), [CHANGELOG.md](CHANGELOG.md)

Split on 2026-12-16 (V21), ahead of the split towards v3: the list of lots and the
decisions of the roadmap are filed by major version, and this file
only keeps the table of contents and the ideas backlog, common to all versions.
References written before the split ("point 20", "V17 of
`docs/roadmap.md`") are read in the file of the version concerned.

History of the file, before the split:

Copied from the "Roadmap" section of CLAUDE.md on 2026-11-28 (commit `5376a8c`), which now only keeps
a summary, then retouched on 2026-11-29 for the punctuation of lot titles. References "§5" to "§7" target CLAUDE.md as it
was at that commit; the decisions of each lot are in `docs/lots/`.

Since 2026-11-29 this file has gathered three texts: the list of lots, the
decisions of the v2 roadmap (section "Decisions of v2", which until then formed
`roadmap-v2-proposition.md`) and the backlog of undecided
ideas (section "Ideas backlog", until then `pistes-evolution.md`). The last
two are copied as they are, apart from their mutual references.

## Roadmaps

| Version | File | Status |
| --- | --- | --- |
| v1 (v1.0.0 to v1.2.2) | [roadmap-v1.md](roadmap-v1.md) | closed, points 1 to 16 |
| v2 | [roadmap-v2.md](roadmap-v2.md) | in progress, authoritative: v2.0.0 to v2.9.0 delivered, including Lot 20 in v2.7.0 (V27), Lot 21 in v2.8.0 and Lot 22 in v2.9.0, then Lot 23 in v2.10.0, in preparation; Lot 16 dropped and v2 left open (V28), Lot 15b moving to v3 (V26); points 17 to 32 and decisions V1 to V22 |
| v3 | [roadmap-v3.md](roadmap-v3.md) | in preparation: Lot 19 (help centre, dedicated domain, PostgreSQL), of which the help and tutorials are delivered in v2.6.0 with Lot 15 (V24, V25), i18n, GDPR, comments, conditional Archon; Identity and SSO delayed; decisions from V23 |

Outside the roadmap, a backlog of undecided ideas (remaining VDB filters,
shared inventory, version history, deck statistics,
optimistic guard and per-account lock of `/sync`, image cache) is kept in
the section "Ideas backlog", below. An idea only enters the list of lots
by decision of the user.

## Ideas backlog

Backlog of ideas recorded on 2026-11-03, at the same time as the plan of the
Inventories lot (`docs/lots/a-venir/inventaires-plan.md`). Nothing here is decided or planned:
an idea only enters the list of lots by a decision
of the user. Each idea says where it comes from, what it would bring, and
where it would find its place.

The sorting first followed two criteria, in the order of the former §1 of CLAUDE.md:
what makes the offline base more reliable for Barrin, then what serves the
practice of VtES. Since 2026-11-17, gurchon-hall is decoupled from
barrins-project: only the second criterion remains.

### Ideas that entered the v2 roadmap (2026-11-17)

The v2 roadmap (list of lots and decisions of v2, [roadmap-v2.md](roadmap-v2.md)) has
taken up the following ideas. Those that carried a written design keep it
further below, marked with the lot that takes it up; the others have left this file.

| Idea | Lot |
| --- | --- |
| Password change, list of sessions and revocation, full account export, minimal observability | Lot 12 |
| `prompt` mode of the service worker | Lot 12 |
| Sorting on `fold_text`, shortcut legend `?`, "catalogue loading" state, vitest flakiness | Lot 12 |
| Public link to a decklist, live or frozen | Lot 13 (design further below) |
| Export of a deck in the `TWD`, `JOL`, `LACKEY` formats | Lot 13 |
| The set art in the Collection | Lot 13 (design further below) |
| VDB import: take from stock before putting in proxy | VDB import lot, v2.2 (V11, V12) |
| Take from stock in a deck (replace its proxies with the free copies, decided on 2026-11-23) | VDB import lot, v2.2 (V11, V12; plan in `docs/lots/a-venir/prendre-au-stock-plan.md`) |
| The list of missing cards, the assembly checklist | Lot 17, v2.3 (V11, V12): checklist delivered; the list of missing cards, withdrawn during the lot, is read on the empty boxes of the checklist |
| Not in TWD (Search filter), suggestions from the opponents' decks | with the decklist suggestions, v2.5 (V11, V12, V15) |

### Collection and decks

| Idea | What it would bring | Proposed place |
| --- | --- | --- |
| Inventory shared between accounts | the club box, used by several members (P5 of the Inventories lot) | after Lots 14 and 15, when several real accounts exist; low priority as long as usage feedback does not ask for it (P9 of Lot 14, 2026-11-29) |
| Export of the collection | the collection as a file, to VDB or as a backup; it was part of Lot 16, dropped on 2027-01-01, and came back here the same day (V28) | when the need appears; the full account export (Lot 12) already contains the collection |
| Trade binder and wish list | mark copies offered for trade, note cards wanted without owning them | after Lot 14, if P2 does not absorb them |
| Fine location in a binder | page and pocket of a copy | only if the need appears in use |
| Link or unlink a VDB deck | link afterwards to a VDB deck a deck created otherwise, or cut the link; Lot 9 only links at import through the URL of a deck (P7, P8) | when the need appears |
| Update a deck from a text list | apply the update rules of P7 to pasted text, for a deck VDB does not know by its identifier; Lot 9 only updates through the kept link (P8) | when the need appears, the update plan (`planDeckRefresh`) already takes any list |
| Deck statistics | distribution of the library's disciplines and cost curve; the count by type, blood and pool totals, groups and average crypt capacity are delivered by the Deck display lot | when the need appears, the mirror already has everything |
| Version history of a deck | compare any two versions, go back to a past version; Lot 8 delivers the versions frozen at play and the changes since the previous version | when the need appears, the versions are in the mirror |
| Legality of a live deck at a chosen date | `GET /decks/{id}/legalite` is still evaluated today; Lot 8 only opened the date for a played version | if a retrospective verdict on an unplayed deck is asked for |

#### Public link to a decklist, live or frozen (delivered in Lot 13)

*Delivered in Lot 13 (`docs/lots/13-partage/plan.md`, P1 to P8, which is authoritative); the text
below is the initial design, kept for the record.*

Asked for by the user on 2026-11-08, entered Lot 13 on 2026-11-17; the
points to settle below are settled at the opening of the lot. It is about sharing a deck with
someone who has no account: a link one pastes into a message, which
opens without a session and displays the decklist read-only. The
option is chosen when creating the link.

The **live** link follows the deck: each viewing shows the composition of the
moment. It is the one sent during construction, to ask for an
opinion. The **frozen** link (snapshot) shows the list as it was at its
creation, even if the deck changes afterwards; it is the one given to a
tournament organiser, or kept for a published list.

The page would show the name of the deck, its archetype and its composition by card,
in the icon tables of the Deck display lot (`DeckTables` read-only).
Nothing from the collection: neither language, nor set, nor proxies, nor
availabilities. The account handle (`username`) only if the user chooses
it.

Points to settle, noted while writing the idea:

1. Frozen and the Lot 8 versions. `deck_version` (A1 of
   `docs/lots/08-analyse/plan.md`) already keeps card × quantity, without language or
   set, that is exactly what a frozen link must show. One can cut
   a version at the moment of sharing, but a version would then be born without
   a game and the per-version analysis would see one more. Or else a copy
   specific to the link, on the pattern of `deleted_deck_card`, which leaves the
   Lot 8 versions tied to play only at the price of a third frozen list
   table.
2. First public route on private data. Outside catalogue and
   authentication, every route today requires a session (CLAUDE.md §7).
   A route like `GET /listes/{jeton}` would be an exception: opaque token
   impossible to guess (32 bytes, like the session; never the deck's
   identifier, which is sequential), same 404 for an unknown, revoked token or one targeting
   a deleted deck, rate limiting against enumeration, short `Cache-Control`
   for the live one and long for the frozen one. Keeping the token in clear allows
   the link to be copied again later; keeping only its hash, like
   `auth_session`, forces it to be shown only once. A decklist not being
   a secret, clear text is defensible.
3. Revocation and life cycle. Several links per deck, each
   revocable. It remains to say what becomes of the links of an archived deck, and
   of a deleted deck: the live one would fall to 404, the frozen one could survive
   since it no longer depends on the deck.
4. Offline. Creating a link implies sending it, hence a network: an
   online gesture, like legality, rather than one more `/sync` operation
   type. A token drawn by the client (UUID v4) would allow creating it
   offline, but the link would only work after sync.
5. Public page on the client side. Without a session, the shell displays the
   sign-in screen. A hash route `#/liste/<jeton>` should display without an account
   and without opening an IndexedDB database.

The link only served once the application was reachable from the Internet, which
has been the case since Lot 11 (HTTPS, 2026-11-17).

### Catalogue search (after the Search lot)

#### VDB filters not taken up by the Search lot

Recorded on 2026-11-03, at step A0 of the Search lot (`docs/lots/07b-chercher/plan.md`,
P1). The user decided that the Search filters follow those of VDB,
at their core; what follows is the rest. Survey made in the source code of
VDB (`smeea/vdb`, branch `master`, commit
`99520ec991fac52c57cb629b0585d796aecb27ee`, 2026-11-01):
`frontend/src/utils/cardFilters.js` (`filterCrypt`, `filterLibrary`),
`frontend/src/components/search_forms/` for the forms,
`frontend/src/utils/traitsRegexMaps.js` for the traits. VDB filters on the client side
over files generated from the vtescsv CSVs
(`update/generate_crypt.py`, `update/generate_library.py`).

| VDB filter | What it does in VDB | Why it waits |
| --- | --- | --- |
| Crypt traits | +1 intercept, +1 stealth, +1/+2 bleed, +1/+2 strength, Maneuver, Additional Strike, Aggravated, Prevent, Press, Enter combat, Unlock, Black Hand, Seraph, Infernal, Red List, Flight, Hand Size, Advancement, Banned, Not in TWD, Playtest; combined with AND, through regular expressions on the text (`CryptTraitsRegexMap`) | a table of expressions to write, maintain and test; text search covers part of it |
| Library traits | about thirty (+Intercept/−Stealth, +Bleed, Dodge, Burn Option, Multi-Type, Multi-Discipline, No Requirement…), combined with AND, through regular expressions | same reason |
| Free regex | a line of text can be a regular expression (`RegExp(saisie, "i")`); an invalid expression makes everything match | useful to advanced players; if it enters, an invalid expression will match nothing and will say so |
| Required capacity (library) | `≤` or `≥` followed by 1 to 11, through a regular expression on the text | to be done with the raw requirements of `vteslibmeta.csv` ("capacity 7 or …"), better than by reading the text |
| Artist | exact equality | a single column `card.artist`, artists joined by a comma |
| Precon | OR between products, with Only In, First Print, Reprint | the `precon` occurrences are in the database; requires a per-product read in the mirror |
| Not in TWD | cards never played in a deck of the TWDA (`twd` count computed from the archive) | depends on the import of the TWDA, planned with the decklist suggestions (v2.5, V11, V12, V15) |
| Set options | for a single set: Or Newer, Or Older, Not Newer, Not Older; Only In, First Print, Reprint; "ANY BCP (incl. Promo)", sets dated 2018-01-01 or later | Or Newer would be cheap (set dates in the mirror); First Print and Reprint require a chronology of printings per card |
| Name aliases | `aka` in VDB | krcg publishes `name_variants`, not imported (decision 1 of `docs/lots/00-02-socle/decisions.md`) |
| Merged title | an *advanced* also answers to a title named after `[MERGED]` | the Search lot takes the title of the face; 52 `[MERGED]` texts |
| Library requirements other than sect and title | `non-sterile`, `Gehenna`, `capacity …`, `black hand`, `red list`, read in `vteslibmeta.csv` | stored raw by the Search lot, not filtered |
| Limited format, playtest | global modes of VDB | unused today |

VDB's vote scale, taken up as is by the Search lot for the record:
primogen 1, prince 2, justicar 3, imperator 3, inner circle 4, bishop 1,
archbishop 2, priscus 3, cardinal 3, regent 4, 1 vote 1, 2 votes 2, magaji 2,
kholo 2, baron 2.

VDB behaviours that the Search lot does not take up, by choice: accent-sensitive
text search (Search folds with
`fold_text`), an invalid expression that makes everything match, the exclusion
of "Any" group cards as soon as a group is ticked, and the substring sense of
the AND and ONLY modes of library disciplines (Search
reads the `mono` / `choice` / `combo` requirement of krcg).

#### Other search ideas

| Idea | What it would bring | Proposed place |
| --- | --- | --- |
| `ETag` on the catalogue | a reread of the catalogue without change would cost a 304 instead of 440 KB; derived from the date of the last import (backend review of the Search lot) | when the catalogue is reread more often; the catalogue version planned in Lot 22 ([roadmap-v2.md](roadmap-v2.md)) answers most of this need |
| Cache of card images | keep the images already seen offline (Workbox, bounded expiry); requires `crossOrigin="anonymous"` on `CardImage`, otherwise the response is opaque and weighs very heavily in the quota | if the image is missed in use at the club |
| Images per printing in the mirror | about 0.8 MB per account database | if on-demand reading proves too slow |
| Black Hand and Seraph required by a library card | these are Sabbat traits: a card that requires a Black Hand or Seraph vampire in fact requires a Sabbat vampire. The Search lot leaves them in the other values of the requirement (`other_requirements`), without implying the Sabbat or making them filterable (user's decision of 2026-11-03, after A1). Treating them would require deciding whether they imply the Sabbat, as a title implies its sect, and making them a filter value, on the library side as on the crypt side (where VDB files them among the traits) | with the VDB traits above, or as soon as a Black Hand deck asks for it |

#### The set art in the Collection (→ Lot 13)

Asked for by the user on 2026-11-12, entered Lot 13 on 2026-11-17. A collection entry designates a
precise copy (card × language × set), but the Collection still shows
the generic image of the card: the hover preview of the desktop table
reads `CardRow.imageUrl` from the mirror (`StockList.tsx`), and mobile displays
no image, neither in the list nor in the entry sheet (`StockForm.tsx`).
We want to see the set art of the copy.

**The set.** The pattern has existed since the Search lot: `ChosenCardImage`
reads the sheet `GET /cartes/{id}` on demand (`useCardOnline`), takes the image
of the printing (`printingImage`), then the generic image, then the
pictogram. It is enough to connect it to the desktop preview, to the entry
sheet (the image follows the set selector during a creation) and, on
mobile, to an image to tap as in the picker. Coverage recorded in
the development database: 9397 printings out of 10,131 have an image.

**The language, later.** Ruled out by the user on 2026-11-12: krcg does
not publish a scan per set and per language. Its printings only have the
English scan (`card/set/<extension>/<nom>.jpg`), its translations a single scan
per language without set (`card/fr/<nom>.jpg`, 370 cards in French and 297
in Spanish out of 428 translations), and `card/set/<extension>/fr/<nom>.jpg`
answers 404 (verified the same day). Showing the French scan would amount to
losing the set art, since this scan may come from another set.
The idea comes back if a source publishes the image per set and per language.

Online only, like all images (P7 of the Search lot): offline,
the Collection keeps its pictogram. Front end only, with no route, contract field,
`/sync` operation type, migration or Dexie version.

### Offline base

| Idea | What it would bring | Proposed place |
| --- | --- | --- |
| Optimistic guard by version | refuse a write made on a stale state, instead of "last write wins"; extension noted in Lot 3, more useful since several devices enter games | if conflicts between devices appear in use |
| `/sync` lock per account | known limit of Lot 6; under Postgres, `pg_advisory_xact_lock(user_id)` | if the Postgres migration takes place (Lot 11 stayed on SQLite) |
| Background Sync of the service worker | replay the queue even with the application closed; Chromium only, the current engine already covers network return and foreground | low priority |
| Close the race between `/sync` and an online write | last `xfail` tied to Lot 3 | if an online write gains in use |
