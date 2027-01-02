# v2 roadmap

> Status: in progress, authoritative for the scope and order of the lots; v2.0.0 in production on 2026-12-08, v2.5.0 on 2026-12-28, v2.5.1 on 2026-12-29, v2.6.0 on 2026-12-30, v2.7.0, v2.7.1 and v2.8.0 on 2026-12-31, v2.9.0 on 2027-01-01; v2.10.0 (Lot 23) in preparation; v2 stays open, without an announced last version (V28 of [roadmap-v3.md](roadmap-v3.md))
> Lot: delivered, Lots 14, 14b, 15 (with the help and tutorials of Lot 19, v2.6.0, V25 of [roadmap-v3.md](roadmap-v3.md)), 17, 18, 20 (v2.7.0, V27 of [roadmap-v3.md](roadmap-v3.md)), 21 (v2.8.0) and 22 (v2.9.0) and VDB import lot; to deliver: Lot 23 (v2.10.0); Lot 16 dropped on 2027-01-01 (V28 of [roadmap-v3.md](roadmap-v3.md)); Lot 15b moved to v3 (V26 of [roadmap-v3.md](roadmap-v3.md))
> See also: [roadmap.md](roadmap.md), [roadmap-v1.md](roadmap-v1.md), [CHANGELOG.md](CHANGELOG.md), [lots/a-venir/inventaires-plan.md](lots/a-venir/inventaires-plan.md)

Split from `docs/roadmap.md` on 2026-12-16 (V21), in view of the split towards v3, without
changing the text of the lots or of the decisions. The points keep the numbering of
the common list from before the split (17 to 28); points 1 to 16 are in
[roadmap-v1.md](roadmap-v1.md). Decisions V1 to V22, below, were taken
from the production release of v1.0.0 onwards: they therefore also cover v1.1
and v1.2. Points 23 (comments), 26 (Archon sync) and 28 (help
centre and dedicated domain) are in v3 and will be taken up by its roadmap. On 2026-12-17, v3 also took
points 20 (Lot 15) and 21 (Lot 15b); point 28 becomes Lot 19 (V23 of
[roadmap-v3.md](roadmap-v3.md)).

**v2 roadmap**, settled by the user on 2026-11-17 and
completed on 2026-11-21 with the tournament report (decisions V1 to V7, O1 and
O2 in the section "Decisions of v2", below, which is authoritative for the detail; Lots 12, 13 and Report, in v1.x, are described in [roadmap-v1.md](roadmap-v1.md)).
Versions: v1.1 at the end of Lot 12, v1.2 at the end of Lot 13, v1.2.1 for
issue #71, the VDB order of types and the Report lot together (decision of
2026-11-23, which replaces the planned v1.3), v1.2.2 for issues #72 and #73
and the note on an opponent (decision of 2026-11-26), v2.0.0 with Lot 14, the identity of a collection entry
changing with it; the following lots give v2.x versions.

## Lots

17. **Lot 14: Inventories and binders (v2.0.0)**, *delivered, in production since
    2026-12-08* (issue #48 closed). Branch
    `lot14-inventaires`, merged by PR #82; tag `v2.0.0` on `fad8743`.
    R20 (`af86e280b054`) converted the production data: 7 accounts,
    189 entries, all in “Unsorted”, line-by-line reconciliation at 0 before
    and after the deployment. 33 tables, twenty revisions; contract at 77 operations
    on 48 paths, 24 `/sync` types, Dexie 10. 3470 backend tests (2 `xfail`);
    2300 vitest tests over 136 files; 122 Playwright tests (9 `chromium`, 62
    `real-backend`, 4 `desktop`, 47 `desktop-real-backend`); 1051 `data-testid`,
    none disappeared. Acceptance reduced to thirteen tests, locally, on a copy of
    production and on staging, rollback included
    (`docs/lots/14-inventaires/recette.md`, decisions and "Appliqué le
    2026-12-08" in `docs/lots/14-inventaires/decisions.md`). Closes issue #48. The
    Inventories lot, proposed on 2026-11-03 and postponed to after the go-live on
    2026-11-13, is **split** into four lots and a follow-up (V3, binders before
    suggestions); `docs/lots/a-venir/inventaires-plan.md` remains the design reference
    (P1 to P9, A1 to A11, to be settled at opening). This lot: an inventory
    resource private to the account, one main inventory always present (pattern of "Me"),
    kinds `collection`, `binder`, `box`, `other`; the inventory in the key of
    `card_copy` and `deck.inventory_id` set by the same revision, fixed to the main one
    for all decks; stock accounting per inventory; Collection with
    selector and “All” view, hidden while there is only one inventory; management
    of inventories and transfer of copies offline. First revision to
    **convert production data**: trial on a copy of the served
    database, dated backup, comparison by `scripts/compare_db.py`, inventory
    references optional in `/sync` for pending queues.
    *Specified at opening, on 2026-11-29* (P1 to P9 settled,
    `docs/lots/14-inventaires/plan.md`): on screen, **storage places** (kinds
    `binder`, `box`, `drawer`, `other`, each with a chosen pictogram and
    colour) and a reserved storage place “Unsorted” which replaces the
    main one; no more selector, the Collection opens on “All”, each
    line carrying the symbols of the storage places and decks where its
    copies are, with filters by storage place and by card type; a deck
    is shown there as a computed zone, without moving anything in the database; deleting
    a storage place pours its contents into “Unsorted”, after double
    confirmation.

    **v2.0.1, outside any lot**, *in production since 2026-12-09* (tag on
    `1ec0318`): “new version” popup with the release notes (#87),
    full name of the application and “Atelier” renamed “Home” (#85), an
    unstable test stabilised (#84); at deployment, the JS chunks of the previous
    builds remain served (`docs/lots/hors-lot/decisions.md`).

    **v2.1.0, outside any lot**, *decided on 2026-12-09 (V12), in production since the
    same day* (PR #88, tag on `bae18e4`): bulk deletion in
    the Collection, following usage feedback (a preconstructed deck added in the wrong
    language could only be removed line by line). “Select” mode with a
    “− 1/3 + to delete” stepper per line, and “Delete the N displayed lines”
    under a filter, a search or a storage place; offline, without a new
    `/sync` type (`docs/lots/hors-lot/decisions.md`).

18. **VDB import lot (v2.2.0)**, *decided on 2026-12-09 (V11), shifted to v2.2
    (V12), delivered, in production since 2026-12-10*. Branch
    `lot-import-vdb`, merged by PR #89; tag `v2.2.0` on `a71a86e`. Named
    and not numbered, like Search, so that Lot 15 keeps issue #49. It
    takes up the "import" part of the former Lot 15. When importing a VDB deck, a
    form offers, card by card, the free copies of the collection
    before putting the rest as proxies (Lot 9 idea "VDB import: stock, purchase
    or card left"). At “Update from VDB”, a form shows the
    changes to the list (cards added, removed, quantities modified) and
    lets one choose how to serve the additions. “Take from stock” on a deck,
    added on 2026-11-23 (`docs/lots/a-venir/prendre-au-stock-plan.md`), replaces
    in one action its proxies with the free copies; the lot takes any
    printing (P1, instead of the same printing only) and settles the
    wording of the detail of a card (P6, “Add to my collection”). As long as
    Lot 15 is not done, every deck draws from “Unsorted”; the forms
    also offer the free copies of the other storage places, and choosing
    one asks for their transfer to “Unsorted” (decided on 2026-12-09). Added
    during the lot on 2026-12-10: “Take from stock” for a single card and
    the replacement of a proxy from the detail of a card (P10, point 24
    below), then writing in two steps, the line as a proxy first, for
    any addition of owned cards taken from stock into a deck that allows
    proxies (P11, from the acceptance tests on staging). Plan, acceptance and
    decisions: `docs/lots/14c-import-vdb/`.
19. **Lot 17: Missing cards and assembly (v2.3.0, V12)**, *delivered on 2026-12-12,
    acceptance passed on staging and production release the same day (PR #93,
    tag `v2.3.0` on `a362a1a`).* Branch `lot-17-manques`.
    Delivered: the assembly checklist of a deck that plays proxies
    (`#/decks/<clé>/checklist`), one box per copy, grey for a
    real copy, coloured for a proxy that a free copy could
    replace (tooltip of the storage places on hover), empty for a proxy to obtain,
    with “POD”, legend, deck notes and printing on an A4 page; the ADV
    icon in the deck tables; a deck status computed by the server at
    read time, “Complete” (legal that day and without proxy) or “In preparation”,
    which replaces the manual transition (P11); the proxy permission removed by the
    server when a card write makes a deck complete (P12). The list
    of missing cards and its exports, written then removed during the lot, are not
    delivered: the empty boxes of the checklist take their place. Plan, acceptance and
    decisions: `docs/lots/17-manques-assemblage/`. The text that follows is that
    from before the lot; the label “Assembled” it announces became “Complete”
    during the lot (P11).

    List of missing cards (what my decks play
    as proxies, minus what is sitting in my inventories), exportable for a
    print-on-demand order; printable assembly checklist, one box per
    copy, which says from which inventory to take each card. Derived
    reads, with no table planned; they replace two Claude skills that
    the user uses today outside the application. Placed before
    Lot 15 on 2026-12-09 (V11): each deck then draws from “Unsorted”, and the
    checklist says from which storage place to take the cards to transfer there. Renaming of the
    deck statuses moved here on 2026-11-20 (user decision):
    `active` becomes “Assembled” (“Assembled” for the tab), a deck ready to
    be played physically, `draft` “In preparation”; labels only,
    codes unchanged. To be settled then: the legality that blocks the move to
    `active`, the return to draft of “Update from VDB”, and a
    deck in preparation that nevertheless reserves its real copies (rules
    kept as they are in the meantime).
20. **Lot 15: Home screen redesign (v2.6, V22)**, *to deliver before the split
    towards v3 (V21), after Lot 14b (V22); opened on 2026-12-15, paused
    from 2026-12-16 to 2026-12-19, resumed with Lot 19 (V24), delivered in v2.6.0
    on 2026-12-30 (V25, PR #97 merged as `93e74bb`).* Its branch,
    `feat/accueil-guide`, started from the guided home screen taken from `7b19a34` and rebased on v2.4.0 (`6b4f25b`),
    then from the plan and decisions D1 to D6 of the lot (`9eb7276`); *redefined on
    2026-12-14 (V17), content to be refined at opening.* No data
    change. The home screen follows the canvas "Gurchon Hall — Refonte de l'accueil"
    (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD, Nocturne design
    system): home on desktop and phone, first launch on desktop
    and phone. A deck stays in “Unsorted”: its cards are taken
    there, and the Collection shows them in a separate zone, “In a deck”,
    which is not a storage place (no `inventory_id`) and carries the name of the deck in
    place of the storage place, as since Lot 14. The lot no longer closes #49,
    which goes back to point 21. Choosing the inventory of a deck, its former
    content, moves to Lot 15b (V18, 2026-12-15).
21. **Lot 15b: Decklist suggestions and inventory of a deck (v3,
    V26)**, *moved to v3, after the PostgreSQL
    migration (V23, confirmed by V26 of [roadmap-v3.md](roadmap-v3.md)); V22 said: to deliver before the split towards v3 (V21), after Lot 15;
    content to be refined (V11), named Lot 15b on 2026-12-14 (V17),
    extended with the choice of the inventory of a deck on 2026-12-15 (V18).* Choosing
    the inventory of a deck and changing it (A5, `carry_copies`); picker, `+`
    of the tables and availabilities read from the inventory of the deck. Lot 14 put
    `deck.inventory_id` in place; the change will go through `deck.update`, without a
    new `/sync` type. VDB import and “Take from stock” (v2.2) will then read
    the free copies in the inventory of the deck and no longer in “Unsorted”.
    Also closes issue #49,
    "use a specific inventory to build a deck": searching for the
    decks that can be assembled with the cards of an inventory. Replayable import of krcg's TWDA
    (`static.krcg.org/data/v5/twda.json`, 4708 decks as of 2026-11-03), suggestions
    ranked by missing cards for one or several inventories, from the
    TWDA and the decks of the account, screen handoff, building a deck from
    a suggestion (P6, P8, P9, A11 of the Inventories plan). This is the purpose given
    to the Inventories lot by the user on 2026-11-03.
22. **Lot 14b: Loans (v2.5, V22)**, *first of the lots to deliver before the
    split towards v3 (V21, V22); added on 2026-11-29 (P2 of Lot 14), placed
    in v2.4 on 2026-12-09 (V11), then in v2.5 (V12), in v2.6 (V15), again
    in v2.5 on 2026-12-17 (V22); opened that day, plan, decisions D1 to D22
    and acceptance in `docs/lots/14b-prets/`; developed on 2026-12-23 (steps A1
    to E1, branch `lot-14b-prets`); delivered on 2026-12-28, acceptance passed on
    staging and production release the same day (PR #99, tag `v2.5.0` on
    `ed713c1`).* Delivered: “My loans” and its log in the Collection,
    lending from a storage place or a deck, partial return, borrowing, with
    a borrowed card taking the place of a proxy of the same printing
    in a deck (D19, D23); refusal of a deck with a lent card (D12) or with a proxy
    (D20, VEKN 4.5) at a national championship, Grand Prix and continental
    championship, except for a finished tournament (D22); “Borrow” and “Lend” on
    the sheet of a card, button and overdue items on the home screen, direct addition to the
    address book; R22 and four `loan.*` types. Follow-ups in issues #100 to #106,
    delivered in v2.5.1 on 2026-12-29 (PR #107 merged as `98bc2d2`, tag on the closing commit,
    `docs/lots/14d-suites-prets/`). The text that follows is that from before the lot. Tracking what one
    lends and what one is lent: to whom or from
    whom, date of the loan, detail, actual return date, comments, in a
    simple version (a text) or a detailed one (cards). Proposed on the pattern
    of the decks of Lot 14: an outgoing loan is a computed zone with its own symbol
    in the Collection, whose copies are no longer free. Replaces the
    idea "Lending cards to a friend" of the ideas backlog.
23. **Comments**, *v3 or later (V14, 2026-12-10), outside v2 like the help centre and the Archon sync (V20), number and place assigned at opening.*
    Postponed from the Report lot on 2026-11-21 (V7). Discussing a shared
    report, then a shared list of Lot 13 (last point of issue #68).
    A version of the report also locks the comments that precede
    it. It will be the first interaction between accounts in the tool. To
    be settled at opening: who can comment (accounts only or visitors),
    moderation, deletion, notification to the author.
24. **Serving a proxy line from the collection**, *added on 2026-12-09
    (V13), entered the VDB import lot (v2.2) on 2026-12-10 as P10.* In the composition
    of a deck, taking free copies from the collection for a line
    that plays proxies, replacing all or part of those proxies, without
    deleting the line to create it again. “Take from stock” (VDB import lot)
    does it for the whole deck in one action; here, the taking is done line by
    line. It takes up the two-step writing of the VDB import lot (line as
    proxy, then `proxy_quantity` lowered on the same key), without a new `/sync`
    type. Settled in the lot: a “Take from stock” button in the detail
    of the card, which offers all the printings like the form of the lot,
    and stock copy buttons that replace a proxy instead
    of adding a card when the card plays some.
25. **Lot 16: Import of a VDB collection**, *dropped on 2027-01-01, on a decision of
    the user (V28 of [roadmap-v3.md](roadmap-v3.md)). Before that: postponed on 2026-12-09 (V11);
    to deliver before the split towards v3 (V21), the only remaining lot of
    v2 (V26), version assigned at opening.* VDB only exports a collection by card name, without set
    or language, whereas the tool counts the stock by printing and by language:
    each imported entry would remain to be completed by hand. The rest still
    holds: a real export added to the fixtures before any line of code,
    matching on the client side as in Lot 9 or a Python twin on the same case
    table, export of the collection in addition. Depends only on Lot 14; reopened
    on a decision of the user.
26. **Archon sync**, *conditional, in v3 with the future account support (V20), number assigned at opening.*
    Sent back on 2026-11-12 to after the production release of v1; wish of
    2026-11-02, first filed under Lot 9. **Synchronising a tournament from Archon**
    (archon.vekn.net): the VEKN number of the account is entered on the Home screen or
    elsewhere, the sheet of a tournament receives its Archon link, and a button, greyed
    out when offline, starts the import. Archon's public API is read-only and
    publishes no name, only identifiers. It requires an OAuth2 client,
    hence the DEV role granted by an IC, the request for which remains to be confirmed by
    the user (V6). Feasibility to be assessed at opening; importing a played
    deck will reuse the card matching of Lot 9. Survey of the API, limits
    and points to settle in `docs/lots/a-venir/brief-archon.md`.
27. **Lot 18: Changing the printing of a deck line (v2.4.0)**, *added on
    2026-12-09 (V13) in v3, brought forward to v2.4 on 2026-12-10 (V15), opened as
    Lot 18 on 2026-12-12; delivered on 2026-12-14, acceptance passed on staging and
    production release the same day (PR #94, tag `v2.4.0` on `d7f6ab7`).*
    Branch `lot-v24`, which also carries the review of the appearance redesign
    (V16). Delivered: a “Printing” button on each line of a deck, which
    changes the printing of a part of the line in one block, through a new `/sync`
    type, `deck_card.reprint` (R21 widens the log); proxies
    freely, owned copies to a printing that has free ones, taken from
    “Unsorted” or from the storage places the user chooses (D10);
    merge with an existing line; “Replace proxies” folded into a
    pill, with a single “Confirm” for all the lines (D15); no more
    “Printing” or “Assembly checklist” on an archived deck (D17).
    Plan, acceptance and decisions: `docs/lots/18-impression-proxy/`. The text that
    follows is that from before the lot.

    Preceded by the review of the appearance redesign branch (V16), which
    also touches the display of the proxy lines of a deck. In a deck, changing the set and
    the language of a card played as a proxy, without removing the line. The idea is linked
    to point 24: the line is moved under a printing that one
    owns, then its proxies become physical cards. The set and the
    language are part of the key of `deck_card`: the change is written as
    a new line and the removal of the old one, in one transaction of
    the queue.
    Specified on 2026-12-12 by the user, at the V16 review:
    - proxies change set and language freely, in full or in
      part (a stepper from 1 to the number of proxies of the line, as for the
      conversion); the owned copies of the line too, but only
      to another printing present in the collection;
    - if the chosen printing already has a line in the deck, they are merged while
      keeping owned and proxies separate;
    - the choice offers at the top the printings present in the collection;
    - the assembly checklist does not show the chosen printing.
    The owned copies freed by a change return to “Unsorted”,
    like any card removed from a deck: no separate block in the
    detail of a card, changing the printing remains a single control.
28. **Help centre and dedicated domain name (v3.0.0)**, *added on 2026-12-15
    (V19), became Lot 19 on 2026-12-17 (V23 of [roadmap-v3.md](roadmap-v3.md),
    plan in [lots/19-aide-utilisateur/plan.md](lots/19-aide-utilisateur/plan.md)).* Put into production with v3.0.0:
    a help centre, detailed step-by-step guides per module, and a domain of
    its own for the tool, `gurchon-hall.org`, with subdomains
    `account.gurchon-hall.org` (on the model of barrins-project's identity),
    `wiki.gurchon-hall.org` and perhaps `share.gurchon-hall.org`. First
    thoughts, written for Lot 15 before the postponement:
    `docs/lots/a-venir/aide-plan.md`.
29. **Lot 20: Link with Master of the Night (v2.7, V27 of
    [roadmap-v3.md](roadmap-v3.md))**, *opened on 2026-12-30, before Lot 16;
    delivered, in production since 2026-12-31 (PR #110, tag `v2.7.0` on `29bc222`).* The
    game opens an already filled-in game in the tool, with the right deck and the list
    actually played; a deck is copied to the game, and the copied address of a deck
    on VDB offers to import it. Plan and decisions in
    [lots/20-lien-jeu/](lots/20-lien-jeu/plan.md), format in
    [reference/lien-jeu.md](reference/lien-jeu.md).

    **v2.7.1, out of lot**, *in production since 2026-12-31* (PR #117, tag on
    `8e14d01`): Hecata clan symbol (#111), desktop top bar (#113), notes offered
    when updating from VDB (#114), help article on Master of the Night
    (#115). Front end only ([CHANGELOG.md](CHANGELOG.md)).
30. **Lot 21: interface languages (v2.8)**, *opened on 2026-12-31 at the user's
    request; delivered, in production since 2026-12-31 (PR #112, tag `v2.8.0` on
    `4352677`).* The interface in English (default), French, Spanish,
    German and Brazilian Portuguese, the choice kept on the account, like the default card language (English); server
    refusals sent as codes and translated on the device; back end, documentation and
    release notes in English. Decisions in
    [lots/21-langues/](lots/21-langues/decisions.md).
31. **Lot 22: card scan (v2.9)**, *opened on 2026-12-31 at the user's request; delivered,
    in production since 2027-01-01 (PR #121, tag `v2.9.0` on `42c9ceb`).* Photograph cards one after the other, then validate or correct each
    reading; the reading is done on the device. Accepted on staging and on a phone on 2027-01-01. Decisions in
    [lots/22-card-scan/](lots/22-card-scan/decisions.md).

    **Automatic download of the catalogue**, *added and written on 2027-01-01.* The import
    computes a version of the catalogue from its content (R26); the device compares it at
    each refresh and, if it differs, downloads the whole catalogue again in the
    background, the old copy staying usable until the end. A device without a version
    updates once. Before that, new sets and promos stayed invisible until the user forced
    the update.
32. **Lot 23: card scan for decks and loans (v2.10.0)**, *opened on 2027-01-01 at the
    user's request (V28 of [roadmap-v3.md](roadmap-v3.md)); scope settled that day, no code yet.*
    Three parts, in this order, delivered together:

    - **common base**: a reading keeps its target, a deck or a loan, on every device of the
      account; the sure readings of a target are confirmed together, the others one by one;
    - **scan to a deck**: fill a deck, create one, replace its proxies with the scanned cards, or
      tick its assembly checklist, whose boxes are now kept on the device and update the deck;
    - **scan of loans and borrowings**: lend, borrow, add cards to a running loan, record a
      return.

    The user approved the mock-up on 2 January 2027, before any interface code. The scan stays in beta. One
    Alembic revision is expected (R27). Rules D1 to D34 in
    [lots/23-scan-decks-prets/decisions.md](lots/23-scan-decks-prets/decisions.md), steps in
    [plan.md](lots/23-scan-decks-prets/plan.md).

## Decisions of v2

Proposal drafted on 2026-11-17, the day v1.0.0 went into
production on `gurchon.spigushe.com` (Lot 11), then settled by
the user the same day (sections "Decisions of 2026-11-17" and "Open
points, then settled"), then **integrated into the repository the same day** (section
"Carried into the repository"). Only the request for the DEV role on Archon is still
pending (V6), without blocking anything. Closed on 2026-11-17: the list of lots, above,
carries the roadmap and is authoritative; this section keeps the analysis and
the decisions that justify it.

Sources reread: the ideas backlog ([roadmap.md](roadmap.md)), `docs/lots/a-venir/inventaires-plan.md`,
`docs/lots/a-venir/brief-archon.md`, the known limits of `docs/lots/11-deploiement/decisions.md` after the
first go-live, and the two open issues (#48 "Multiple
inventories", #49 "use a specific inventory to build a deck").

### Decisions of 2026-11-17

**V1. Barrin is decoupled from this product.** The decision goes further than the
recommendation, which kept Barrin as a second objective. gurchon-hall is no longer
the pilot of another project: the VtES tool becomes its only objective, and the
arbitration criterion of §1 ("favour what makes the transfer to Barrin
more reliable") disappears. The consequences are listed below.

**V2. Lot 10 is withdrawn entirely**, from v2 as from the roadmap.
The `prompt` mode of the service worker, which was filed there, moves to Lot 12 for
a reason specific to gurchon.

**V3. Inventories is split into as many lots as necessary, binders
before suggestions.** Decklist suggestions (TWDA) may come at the
end of v2 or in v3. Split proposed below, into four lots plus the
suggestions.

**V4. Sharing before Inventories.** Accepted.

**V5. A usage feedback period** after Lot 12, before opening the
inventories. Accepted.

**V6. The DEV role on Archon**: to be confirmed later. The Archon lot remains
conditional and unnumbered.

### Decision of 2026-11-21

**V7. The tournament report (issue #68) enters v2, just after
Lot 13.** It becomes the Tournament report lot (v1.3). First taken as a
whole, the issue was specified the same day by five answers from the user:

1. Offline and versioned. The report page works offline.
   Each change gives a new version. Any visitor of the link can read
   the earlier versions (`…/compte-rendu?v=1`) if the owner allows it
   in the settings of the report. *Amended on 2026-11-23 (V9)*: no
   address carries `?v=<n>`, the version is chosen in the page.
2. **Server-side PDF**, for a clean layout, to be asked of Claude
   Design. *Replaced on 2026-11-23 (V9)*: the PDF is the printing of the page
   of the application, on a dedicated print stylesheet.
3. Public names and decks. The names of opponents and the decks played
   appear in a shared report.
4. **Comments postponed to v2.x**, with their extension to the shared lists
   of Lot 13.
5. **A version locks** the entered notes, and later the comments.
   The sharing link is always live and shows the latest version.

Five clarifications followed, the same day:

6. **Cutting a version is a manual action**, “Update the
   report”, which integrates the changes to the notes. It is not an
   automatic save (specifies point 1).
7. **A change is a difference in any element needed to
   generate** the report: notes of the tournament and of the games, games,
   ranking, played lists. Without a difference, the update does not cut a
   version.
8. **Everything can be modified at regeneration**: nothing in the text of a
   version is frozen for the following ones.
9. **The server-side PDF library** is chosen during the lot. *Moot
   since 2026-11-23 (V9).*
10. The report must be regenerated to display a new list.
    A version of the report designates the Lot 8 decklist versions
    it shows, and these are never modified. A “Freeze on the
    current list” done afterwards on the tournament creates a new list
    version, which the report only shows after “Update the
    report”. An already published version keeps the list it showed.

It goes before the inventories for the same reason as sharing (V4): it
does not depend on them, and it takes up the public link of Lot 13 while that is
fresh. It converts no existing data, so it can be done
during the usage feedback period (V5). It is named and not numbered, like
Search, so that Lots 14 to 17 and issues #48 and #49 keep their
number.

### Decision of 2026-11-23

**V8. Issue #71 ships in patch version v1.2.1, and the Report lot
opens.** The issue ("shared decklist > card image on hover", opened on
2026-11-23, without description) asks for the image of the card on hover on the
public page of a shared list. It is a front-end-only fix, the
contract already returning `image_url`: it goes into v1.2.1, before v1.3, without
waiting for the Report lot or depending on it. The Report lot is opened
the same day, plan in `docs/lots/13b-compte-rendu/plan.md`.

**V9. A0 of the Report lot amends V7**, the same day (P1 to P12 of the plan).
The PDF is no longer rendered by the server: it is the printing of the page of
the application, on a dedicated print stylesheet, whose layout Claude
Design does for white paper (replaces points 2 and 9).
No address carries `?v=<n>` any more: an earlier version, when the
owner allows it, is chosen in the page (amends point 1). The
report is generated in a standard layout of the application and is modified
through the notes; the notes about opponents are only public if
the user includes them in the options of the report (specifies
point 3).

**V10. v1.2.1 takes up the whole branch `issue71-compte-rendu`**, the same
day: issue #71, the order of library types taken from VDB and the
Report lot ship together in v1.2.1. The v1.3 planned by V7 disappears; V8,
which made #71 a separate patch release, is replaced on this point.

### Decision of 2026-12-09

**V11. The rest of v2 is reordered**, the day after v2.0.0:

1. **v2.1: VDB import lot.** A form to take cards from the
   collection when importing a deck, a form of the changes when
   updating a decklist from VDB, and “Take from stock”. It is the
   "import" part of Lot 15, which leaves it.
2. **v2.2: Lot 17**, missing cards and assembly, with the renaming of the deck
   statuses.
3. **v2.3: issue #49 (Lot 15, decks by inventory) and decklist
   suggestions**, to be refined.
4. **v2.4: Lot 14b**, loans, planned in v2.1 since 2026-11-29. v2.4
   could be the last version of v2, unless other deliveries related
   to improving the collection are added.

**Lot 16** is postponed without a date: VDB only exports a collection by card
name, without set or language.

Specified the same day: the forms of the VDB import lot also offer the
free copies of storage places other than “Unsorted”, and choosing one
asks for their transfer to “Unsorted”.

The VDB import lot is named and not numbered, like Search (V7), so that
Lot 15 keeps issue #49 and the references that announce it (`docs/reference/sync.md`,
`docs/reference/contrat-api.md`). Lot 17 goes before Lot 15: as long as
the latter is not done, each deck draws from “Unsorted”.

**V12. v2.1.0 is bulk deletion in the Collection**, the same day,
following usage feedback: a preconstructed deck added in the wrong language could only be removed
line by line. Delivered outside any lot, it takes v2.1 and pushes back by one
minor version everything V11 had placed:

1. **v2.1: bulk deletion** (“Select” mode, partial removal per
   line, “Delete the N displayed lines” under a filter);
2. **v2.2: VDB import lot**;
3. **v2.3: Lot 17**, missing cards and assembly, with the renaming of the statuses;
4. **v2.4: Lot 15 (#49) and decklist suggestions**;
5. **v2.5: Lot 14b**, loans, which could close v2.

The order and content of the lots do not change.

**V13. Two ideas on the proxy lines of a deck**, added the same day by
the user:

- in **v2**, taking cards from the collection for a proxy line,
  replacing its proxies, without deleting the line (point 24 of the list of
  lots, place assigned at opening; entered the VDB import lot as P10
  on 2026-12-10);
- in **v3** (brought forward to v2.4 by V15), changing the set and language of a card played as a proxy in
  a deck (point 27), an idea linked to the previous one: the line moves under
  the owned printing, then its proxies become physical cards.

### Decision of 2026-12-10

**V14. Comments move to v3 or later**, on a decision of the user.
They had been in v2.x since V7; their content does not change (point 23 of the
list of lots). Issue #68, where they come from, is already closed on GitHub.

**V15. Changing the set and language of a proxy line moves to
v2.4**, the same day, on a decision of the user (point 27, in v3 since V13).
It takes v2.4 and pushes back by one minor version what was placed there:

1. **v2.2: VDB import lot**, P10 included;
2. **v2.3: Lot 17**, missing cards and assembly;
3. **v2.4: changing the set and language of a proxy line**;
4. **v2.5: Lot 15 (#49) and decklist suggestions**;
5. **v2.6: Lot 14b**, loans, which could close v2.

**V16. Review of the appearance redesign branch between v2.3 and
v2.4**, the same day, on a decision of the user. The branch redesigns
the appearance of the application, including the display of the proxy lines of a
deck: reviewing it before working on proxies again (v2.4) avoids
redoing the same screen twice. The version number of what it will deliver is
set at the review. *Done on the branch `lot-v24` and delivered with Lot 18
in v2.4.0, on 2026-12-14.*

### Decision of 2026-12-14

**V17. Lot 15 becomes the home screen redesign, and issue #49 goes back to the
decklist suggestions**, on a decision of the user, the day of the production
release of v2.4.0. The "Lot 15: decks by inventory" (choosing and
changing the inventory of a deck, A5, `carry_copies`) came from a
misreading of the issue, "use a specific inventory to build a
deck": the user wants the tool to say which decks they can assemble with
the cards of an inventory, which the Inventories plan already described
("the idea of taking an inventory or a binder would be to let the tool
suggest viable decklists") and point 21. Therefore:

1. Lot 15 (point 20) remains the next lot, in v2.5, without data
   change. It does not choose the inventory of a deck: a deck is part of
   “Unsorted”, its cards are taken there, and the Collection shows them in
   a separate zone, “In a deck”, which is not a storage place (no
   `inventory_id`) and carries the name of the deck in place of the storage place. This has been
   the case since Lot 14, without change. `deck.inventory_id` stays in the database,
   always “Unsorted”, fixed by the server. The lot includes the home screen
   redesign of the canvas "Gurchon Hall — Refonte de l'accueil"
   (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD);
2. the decklist suggestions (point 21) become **Lot 15b**, in
   v2.5, and close #49;
3. the closed documents that announce the former content of Lot 15 ("until
   Lot 15", `DeckUpdate.inventory`) stay as they are; the references in
   `docs/reference/` are corrected.

### Decision of 2026-12-15

**V18. Choosing the inventory of a deck comes back, in Lot 15b**, on a
decision of the user, at the opening of Lot 15. It goes back on point 1
of V17, which did not take up that choice: choosing the inventory of a deck and
changing it (A5, `carry_copies`), with the picker, the `+` of the tables and the
availabilities read from that inventory. It joins Lot 15b, which already requires
a lot of server-side development, and not Lot 15, which remains a
home screen redesign without data change. Until Lot 15b, every deck
draws from “Unsorted”, as since Lot 14.

**V19. Help inside the tool, postponed to v3.0.0 with a dedicated domain**, the
same day, on a decision of the user. During the preparation of the start-up
of Lot 15, step-by-step help was studied for this lot
(`docs/lots/a-venir/aide-plan.md`). It does not go in: it will ship with
v3.0.0, as a help centre with detailed step-by-step guides, at the same
time as the move to a domain name of its own, `gurchon-hall.org`. The
subdomains considered: `account.gurchon-hall.org`, on the model of
barrins-project's identity; `wiki.gurchon-hall.org` for the help; perhaps
`share.gurchon-hall.org`. The tool is served today under `spigushe.com`
(`docs/reference/deploiement.md`). The content of v3 is scoped at its
opening (point 28).

**V20. All current projects are done in v2.x, except comments and the
Archon sync**, the same day, on a decision of the user.
v3.0.0 carries the help centre and the dedicated domain (V19); comments
remain in v3 or later (V14). The Archon sync moves to v3
too: it links an account of the tool to a VEKN number and goes through an OAuth2
client, which attaches it to the future account support
(`account.gurchon-hall.org`). Everything else is delivered in v2.x: Lot 15 and
Lot 15b (v2.5), Lot 14b (v2.6), which therefore no longer closes v2, and Lot 16
if it is reopened. v2 lasts until v3.0.0.

### Decision of 2026-12-16

**V21. v2 is finished before the split towards v3**, on a decision of
the user. All the lots of the list and all those to come that are not
explicitly in v3 are delivered in v2.x before moving to v3, in the order
already planned:

1. Lot 15, home screen redesign (point 20, v2.5). Opened on 2026-12-15, it
   has been paused since 2026-12-16; its branch `feat/accueil-guide` stays
   as it is, unmerged (guided home screen rebased on v2.4.0, `6b4f25b`;
   plan and decisions D1 to D6, `9eb7276`);
2. Lot 15b, decklist suggestions and inventory of a deck (point 21,
   v2.5), which closes issue #49;
3. Lot 14b, loans (point 22, v2.6);
4. Lot 16, import of a VDB collection (point 25), postponed until then because
   VDB only exports a collection by card name, without set or
   language; how to lift this limit is settled at its opening. *Dropped on
   2027-01-01 (V28 of [roadmap-v3.md](roadmap-v3.md)).*

Remaining outside v2, in v3: comments (point 23, V14), the
Archon sync (point 26, V20), the help centre and the dedicated domain
(point 28, V19). A v3 roadmap will be imported later; it
will be authoritative for their scope and order. *Points 1 and 2 came back on
2026-12-17: Lots 15 and 15b move to v3 (V23 of [roadmap-v3.md](roadmap-v3.md)).* The roadmap is split by
major version the same day (`roadmap-v1.md`, `roadmap-v2.md`, contents in
`roadmap.md`).

### Decision of 2026-12-17

**V22. Lot 14b goes first, in v2.5**, on a decision of the user,
who opens it that day. Lots 15 and 15b move to v2.6, without other
change; Lot 15 stays paused on its branch. The order of V21 becomes:

1. Lot 14b, loans (point 22, v2.5), plan and decisions D1 to D16 in
   `docs/lots/14b-prets/`;
2. Lot 15, home screen redesign (point 20, v2.6);
3. Lot 15b, decklist suggestions and inventory of a deck (point 21,
   v2.6), which closes issue #49;
4. Lot 16, import of a VDB collection (point 25).

The marker for overdue loans on the home screen (D9 of Lot 14b) is therefore placed
on the current home screen; the Lot 15 redesign will take it up.

### What V1 changes

§1 of CLAUDE.md is to be rewritten: a single objective, tracking one's VtES
practice (collection, decks, games, tournaments), with offline-first as a
requirement of the tool (entering data at the club without network) and no longer as an object
of experiment. §3 ("what must be de-risked") becomes an achievement of
v1, to be kept as non-regression criteria: cached shell, offline
entry, sync, installability.

Elsewhere in the repository, Barrin appears as the recipient of a port:

- `frontend/src/offline/README.md` and the separation `core/` / `react/` /
  `vtes/` of the offline layer, "packaged for Barrin". Proposal: keep
  the separation, which remains a good organisation of the code, without
  defending it any more at the price of a detour. A change no longer has to ask whether
  `core/` stays generic;
- the description of the `devops-deploiement` agent and the
  `ci-cd-deploiement` skill ("preparing the port to barrins-project"),
  the `pwa-offline` agent ("reusable core of the pilot");
- the section "Offline base (value for Barrin)" of
  the ideas backlog, whose ideas remain but are now judged
  on what they bring to gurchon;
- the many historical mentions of the `decisions.md` of `docs/lots/` ("pilot choice, not to
  be reproduced on Barrin", "pattern proposed to Barrin"), which describe the
  past and may stay as they are.

One link remains that is not about the product but about infrastructure: the
deployment (open point O1).

### What the rereading had brought out

#### Ideas promised "before Lot 11" have not been done

Four lines of the ideas backlog (section "Accounts and go-live")
were filed before the go-live: password change
in the application, list of sessions and revocation by the user, full
export of the account, minimal observability. None was delivered, and
registration is open in production. In practice, someone who loses their
phone can today only close their session if the administrator runs
`manage_accounts.py revoke-sessions` on the VPS.

Added to this are the limits noted after the go-live (`docs/lots/11-deploiement/decisions.md`, "Limites
connues après la première mise en ligne"): release v1.0.0 does not reflect
the state of the repository (cut before the domain fix), the clipboard
copy and the response of `persist()` remain to be recorded over HTTPS, and the
backups only live fourteen days, on the VPS only.

#### Three ideas change status with the go-live

The **public link to a decklist** was waiting for HTTPS and an application
reachable from the Internet. That is done: the idea becomes feasible.

The **`prompt` mode of the service worker** was filed under Lot 10, "if Barrin
needs it". It is gurchon that needs it now. The inventories will bring
the first Dexie version upgrade and the first change of shape of the
`/sync` operations in production, with perhaps pending queues on
phones. In `autoUpdate`, the new version installs whenever it likes;
in `prompt`, the user takes it when their queue is empty, and they can be told
so.

The **per-account `/sync` lock** was dated "if the Postgres migration happens
(Lot 11 or later)". Lot 11 stayed on SQLite: the idea remains in the
backlog, without a date.

#### The Inventories lot was too big for a single lot

Its plan counts thirteen steps (A0 to F), two database revisions, the import of the
TWDA (about 30 MB, 4708 decks as of 2026-11-03), a new screen that calls for a
handoff, and the conversion of the real collection, which will now apply to
production data.

#### Two needs are already covered outside the application

The user today uses two Claude skills, one to produce
an assembly checklist of a deck as a PDF, the other to read a ticked
checklist and derive from it the list of missing cards to order as print
on demand. These are the ideas "list of missing cards" and "assembly
checklist" of the ideas backlog. They do not depend on the
suggestions, only on the inventories: they stay in v2.

### Proposed roadmap

Numbering continues from Lot 11; number 10 is not
reassigned.

#### Lot 12: consolidation (v1.1)

What an application in production lacks, without new business
functionality.

- Go-live: realign tag and release (v1.0.1), record over HTTPS the
  clipboard copy (Lot 9) and `persist()` (Search lot), copy
  the backups off the VPS, document `--tags backend` / `--tags frontend`
  instead of `--tags deploy` in `docs/reference/deploiement.md`.
- Accounts: password change in the application (with revocation of the
  other sessions, like `set-password`), list of one's sessions and revocation
  of a session, full export of the account as readable JSON.
- Minimal observability: structured logs on the API side, count of `/sync`
  refusals by reason.
- Service worker in `prompt` mode, with a “new version” banner that
  waits for an empty queue, or says so.
- Debts: sorting on `fold_text` (cards, collection and decks on the API side, lists
  of the mirror in `reads.ts`), "catalogue loading" state instead
  of the "0 / 0" of the first connection, `?` shortcut legend
  (remnant of Lot 5bis), attribution of the vitest flakiness if it comes back.

Sessions and password touch the contract (two or three routes).
`auth_session` keeps only the creation date and the expiry date: a
list of sessions that shows the device or the last use requires
additional columns, hence a revision, to be decided at opening.

#### Lot 13: sharing

- **Public link to a decklist**, live or frozen, on the design already
  written in the ideas backlog (five points to settle, including the
  relationship between the frozen link and the Lot 8 versions). First public route
  on private data: opaque token, same 404 for any invalid token,
  rate limiting.
- **Export to the other VDB formats**: `TWD`, `JOL`, `LACKEY`, beside the
  `TEXT` delivered in Lot 9.
- **Set art in the Collection**, front end only: connect
  `ChosenCardImage` to the desktop preview, the entry sheet and an image to
  touch on mobile.

#### Usage feedback period (V5)

After Lot 12 and, if it falls that way, during Lot 13. Its purpose: live
with v1.1 in production before the first conversion of real data,
collect the first feedback that several ideas of Lot 9 are waiting for (VDB
import that takes from stock, linking a deck after the fact), and keep a real
collection in the tool before designing the binders. It ends on a
decision of the user, not on a date. Feedback is recorded in
the ideas backlog or in issues.

#### Tournament report lot (v1.3)

Added on 2026-11-21 (V7). It answers #68, except the comments, and starts from
what the tool already knows about a tournament:

- its notes and those of its games (`tournament.notes`, `game.notes`,
  `participation.notes`, since Lot 7);
- my rounds, my final and my ranking;
- the played list of each deck: a single one, or several in multi-deck
  (Lot 8 versions, `tournament_deck_version`).

The lot delivers:

- **a text-format report** on the tournament, which opens, is generated
  and is modified offline (`#/tournois/<clé>/compte-rendu`, in French like
  the other routes, where the issue writes `/report`);
- **versions**, cut by a manual action, “Update the
  report” (point 6). It integrates everything that has changed since the
  previous version among the elements of the generation (point 7), and can
  modify all of the text (point 8). Each version locks what it
  contains, entered notes included;
- **an always live public link**, on the pattern of the Lot 13 lists
  (opaque token, same 404 for any invalid token, rate limiting, page
  outside `AuthGate`), but without a frozen link. It shows the latest version;
- **earlier versions**, readable by any visitor if the
  owner allows it in the settings of the report, chosen in
  the page and never through the address (V9);
- **a PDF obtained by printing the page**, on a print
  stylesheet laid out by a Claude Design handoff for white
  paper (V9). It therefore also works offline.

The names of opponents and the decks played are public in a shared
report: the tool publishes for the first time names taken from the address book.

A version of the report designates the Lot 8 decklist versions it
shows; a new list only appears at regeneration (point 10). The
back end gains no rendering dependency (V9).

The versions and the sharing settings require new tables, hence a
revision, but convert no data.

#### Comments (v3 or later, V14)

Postponed from the Report lot on 2026-11-21 (V7, point 4). They close #68:

- discussing a shared report, then a shared list of Lot 13;
- a version of the report locks the comments that precede it.

It will be the first interaction between accounts in the tool. To be settled at
opening: who can comment (accounts only or visitors), moderation,
deletion, notification to the author. Number and place assigned at opening.

#### Lot 14: inventories and binders

The base, which closes #48. Taken from steps A1, B1, C1 and D1 of the existing plan:

- the inventory resource, private to the account, with a main inventory
  always present (on the pattern of "Me" from Lot 7), and a kind
  (`collection`, `binder`, `box`, `other`; P1, P2);
- the inventory in the key of `card_copy` (A2), and `deck.inventory_id` set
  by the same revision, fixed to the main inventory for all decks: the
  stock accounting is already read per inventory (A4), but no deck
  changes inventory yet;
- the Collection with its inventory selector and its “All” view (P4),
  hidden as long as an account has only one inventory;
- management of inventories (create, rename, delete) and the **transfer**
  of copies from one inventory to another, offline (A6);
- the production data migration: trial on a copy of the served
  database, dated backup, comparison by `scripts/compare_db.py`, inventory
  references optional in `/sync` for pending queues (A8, A9).

The transfer already covers the use of a binder for a deck: one moves into
the main collection the cards one wants to play.

#### Lot 15: home screen redesign (formerly "decks by inventory")

*Delivered in v2.6.0 on 2026-12-30 (V25), with the help and tutorials of Lot 19;
decisions in `docs/lots/15-accueil/decisions.md`.*

*Redefined on 2026-12-14 (V17)*: Lot 15 includes the home screen redesign of
the canvas "Gurchon Hall — Refonte de l'accueil"
(https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD), without data
change; a deck stays in “Unsorted”, shown in the “In a
deck” zone of the Collection. The content that follows came from a misreading of
#49, which the decklist suggestions close (Lot 15b). *On 2026-12-15
(V18)*, choosing the inventory of a deck and what depends on it (the first
two points below) move to Lot 15b.

What closes #49. Taken from A3, A5 and D2:

- choosing the inventory of a deck at its creation, and changing it afterwards, refused
  then accepted with `carry_copies` (A5);
- the picker, the `+` of the tables (`plusDecision`) and the availabilities
  (`useDeckStockAvailability`) read from the inventory of the deck;
- the Lot 9 idea "VDB import: stock, purchase or card left": importing
  a deck first takes the free copies of the chosen inventory instead
  of putting everything as proxies. To be confirmed by usage feedback (V5).

Without a new revision if Lot 14 has indeed put `deck.inventory_id` in place;
changing the inventory on the other hand requires a `/sync` operation type.

*Split on 2026-12-09 (V11)*: the VDB import idea and “Take from
stock” form the VDB import lot (v2.1); the rest of Lot 15, which closes #49,
moves to v2.3 with the suggestions. Lot 14 put `deck.inventory_id` in place, and the
change of inventory will go through `deck.update`, without a new `/sync` type.

*Shifted on 2026-12-09 (V12)*: VDB import lot in v2.2, rest of Lot 15 in v2.4.
*Shifted to v2.5 on 2026-12-10 (V15), then to v2.6 on 2026-12-17 (V22).*

#### Lot 16: import of a VDB collection

*Dropped on 2027-01-01, on a decision of the user (V28 of [roadmap-v3.md](roadmap-v3.md)). The
text below is kept for the record.*

Step B3 of the plan, minus the TWDA (A10, P7). A separate lot because it is
blocked by a piece of data only the user can provide: a real collection export
taken from VDB, to be added as is to the fixtures before any line
of code. The two readings of 2026-11-03 do not say the same thing (CSV with
VEKN identifier, or Excel by name). It will also be necessary to choose where the
matching lives: client side, as in Lot 9, or in a Python twin on the
same case table. Export of the collection (to VDB, or as a backup)
may accompany it.

It may go before Lot 15 if the file is available earlier: it
depends only on Lot 14.

*Postponed on 2026-12-09 (V11)*: VDB only exports a collection by card
name, without set or language.

#### Lot 17: missing cards and assembly

The two needs the skills cover today, brought into the tool:

- the **list of missing cards**: what my decks play as proxies, minus what
  is sitting in my inventories, with a text export for a print
  on demand order;
- the printable **assembly checklist**, one box per copy, which says
  from which inventory to take each card, rendered by the browser's
  print stylesheet.

Derived reads, with no new table planned. Depends on Lot 15 to know
from which inventory each deck draws.

*Amended on 2026-12-09 (V11)*: v2.2, before Lot 15; each deck then draws
from “Unsorted”. *Shifted to v2.3 the same day (V12).* *Delivered on 2026-12-12
(v2.3.0)*: the checklist alone, without the list of missing cards or the mention of the
storage place beside the boxes (a tooltip says it on hover of the coloured boxes), with
the computed deck status (`docs/lots/17-manques-assemblage/decisions.md`).

#### Lot 15b: decklist suggestions

*Moved to v3, after the PostgreSQL migration (V26 of [roadmap-v3.md](roadmap-v3.md)).*

Step B3 for the TWDA, then B4, D0 and D3 of the existing plan: replayable import
of krcg's TWDA, suggestions ranked by missing cards (P8, P9, A11),
screen handoff (P6), building a deck from a suggestion. The
Inventories plan remains the reference for its
design; Lot 17 will have prepared for it the read "what a deck lacks
for this inventory".

*Amended on 2026-12-09 (V11)*: v2.3, with Lot 15 (#49), content to be refined.
*Shifted to v2.4 the same day (V12), then to v2.5 on 2026-12-10 (V15).* *On
2026-12-14 (V17)*: named Lot 15b, it is the one that closes #49, Lot 15 becoming
the home screen redesign. *On 2026-12-15 (V18)*: it also takes up the choice of
the inventory of a deck and its change (A5, `carry_copies`), with the picker,
the `+` of the tables and the availabilities read from that inventory (see "Lot
15: home screen redesign" above).

#### Archon lot (conditional)

On `docs/lots/a-venir/brief-archon.md`, unchanged. Blocked by the DEV role on Archon,
granted by an IC, the request for which is to be confirmed later (V6). Number
assigned at opening, at the place the user will choose then.

#### Summary

| Lot | Content | Depends on | Closes |
| --- | --- | --- | --- |
| 12 | consolidation v1.1: accounts, observability, `prompt`, §1 rewritten, debts | nothing | |
| 13 | sharing: public link, exports, set art | nothing | |
| | usage feedback | Lot 12 | |
| v1.2.1 | card image on hover on the page of a shared list | Lot 13 | #71 |
| Report | tournament report v1.2.1: offline layout, versions, live link, PDF by printing | Lot 13 | #68 in part |
| 14 | inventories and binders, transfer, production migration | Lot 12, feedback | #48 |
| v2.1.0 | bulk deletion in the Collection, outside any lot (V12) | Lot 14 | |
| VDB import | v2.2: taking from stock at import, changes at update, “Take from stock”; proxy first for any addition taken from stock (V11, V12, P11 of the lot) | Lot 14 | |
| 17 | v2.3: assembly checklist, computed deck status (“Complete”, “In preparation”), proxy permission removed on the move to “Complete” (V12, P11 and P12 of the lot); list of missing cards abandoned during the lot | VDB import lot | |
| 14b | v2.5.0: loans, added on 2026-11-29 (V11, V12, V15, V20); opened on 2026-12-17, delivered first (V21, V22) on 2026-12-28 (`loan.*`, R22) | Lot 14 | |
| v2.5.1 | follow-ups to the loans: borrowed card in a deck in one gesture, readable championship refusals, notes of all versions, line-by-line merge of `loan.update` (D37), overflows and the “Style et débordement” job (D38); delivered on 2026-12-29 | Lot 14b | #100 to #106 |
| 15 | v2.6: home screen redesign, without data change; a deck stays in “Unsorted” (V11, V12, V15, V17); delivered on 2026-12-30 in v2.6.0, with the help and tutorials of Lot 19 (V24, V25) | Lot 14 | |
| 15b | v2.6: decklist suggestions (TWDA), choosing and changing the inventory of a deck (V11, V12, V15, V17, V18); moved to v3, after PostgreSQL (V26) | Lot 17 | #49 |
| … | v3+: comments on a report, then on a shared list (V14, V20) | Report lot | follow-up to #68, closed |
| … | v3.0.0: help centre, detailed step-by-step guides, domain `gurchon-hall.org` and subdomains (V19) | nothing | |
| VDB import | v2.2: serving a proxy line from the collection, without deleting it (V13, P10 of the lot) | Lot 14 | |
| … | between v2.3 and v2.4: review of the appearance redesign branch (V16), delivered with Lot 18 | Lot 17 | |
| 18 | v2.4: changing the printing of a deck line, proxies and owned copies, in one block (`deck_card.reprint`, R21); “Replace proxies” folded (V13, V15, D15 of the lot) | review of the appearance redesign (V16) | |
| 20 | v2.7: link with Master of the Night, received game and played list (V27); delivered on 2026-12-31 in v2.7.0 | Lots 7, 8 and 9 | |
| 16 | import of a VDB collection, postponed (V11), dropped on 2027-01-01 (V28) | Lot 14, an export with set and language | |
| 23 | v2.10.0: card scan for decks and loans (V28); opened on 2027-01-01 | Lots 14b, 17 and 22 | |
| … | Archon, in v3 (V20) | DEV role (V6), v3 account support (V19) | conditional |

### Open points, then settled

**O1. The deployment depended on barrins-project.** The playbook
`ops/gurchon_hall.yml` took from `../../barrins-project/ops/my-server` the
roles, the inventory, the vault password file and the GitHub token
(`docs/lots/11-deploiement/decisions.md`). The product being decoupled (V1), a change to Barrin's
roles could break a gurchon deployment without anything having changed
in this repository.

*Settled on 2026-11-17: bring back in the necessary files, done the same
day, without waiting for Lot 12.* Copied as they are into `ops/` from commit
`3c5b48cd` of barrins-project: the five roles used (`github_token`,
`register_ssl`, `fastapi_backend`, `backend_website`, `react_frontend`) and
the inventory (`hosts.ini`). Added: `requirements.yml` (the collection
`community.general`, called by `react_frontend`) and the template
`secrets/github/token.txt.example`, the token itself staying out of git
(`.gitignore`). The vault is not taken over: none of the roles reads an
encrypted variable. `ops/ansible.cfg` now only points at this folder; the playbook
syntax and the effective configuration were checked in WSL
(`--syntax-check`, `ansible-config dump`), then by a first complete run
on staging the same day, without failure (certificates issued, API and PWA served,
catalogue imported, `/health` and `/cartes` at 200). Production followed the
same day, also without failure: database backup before the
deployment, migration, catalogue reimported, v1.0.0 served.
Up-to-date guide in `docs/reference/deploiement.md`.

**O2. When to cut v2.0.0.** *Settled on 2026-11-17, as proposed*:
v1.1 at the end of Lot 12, v1.2 at the end of Lot 13, then v2.0.0 when the
inventories are in production (Lot 14), because the identity of a collection
entry changes. The following lots give v2.x versions. The suggestions are
then a v2.x or v3, depending on their size.

### What remains in reserve

These ideas remain in the ideas backlog, outside v2, without a date:

- the VDB filters not taken up by the Search lot (traits, regex, preconstructed decks,
  set options, aliases);
- Background Sync, optimistic guard, per-account `/sync` lock and the race
  between `/sync` and an online write (last `xfail` of Lot 3), now judged
  on their value for gurchon alone;
- inventory shared between accounts, to be reconsidered when several real
  accounts exist; card lending, trade binder, fine position
  within a binder;
- version history and comparison, legality of a living deck at
  a chosen date, deck statistics;
- linking or unlinking a VDB deck after the fact, updating from a text;
- the `ETag` on the catalogue, the image cache and images per printing
  in the mirror, to be reopened if the image is missing at the club.

### Carried into the repository

Done on 2026-11-17:

- CLAUDE.md: header, §1 (a single objective, the VtES tool, with a history
  paragraph on the pilot), §3 (the four achievements of v1 as
  non-regression criteria), §4 and `docs/lots/11-deploiement/decisions.md` (standalone playbook, O1), §8 (scope of
  the DevOps agent), the list of lots (Lot 10 withdrawn, Lots 12 to 17, suggestions and Archon);
- the ideas backlog: table of the ideas that entered v2, lines
  removed or reclassified, sections "To look at first" and "Accounts and
  go-live" deleted, "Offline base" without Barrin;
- `docs/lots/a-venir/inventaires-plan.md`: revision of P0 which spreads its steps between
  Lots 14 to 17 and the suggestions;
- agents `devops-deploiement` and `pwa-offline`, skills `ci-cd-deploiement` and
  `pwa-offline`: no more port to Barrin; note at the top of
  `frontend/src/offline/README.md`;
- `ops/` and `docs/reference/deploiement.md`: roles, inventory and token brought back (O1).
