# Decisions: Lot 20, link with Master of the Night

> Status: delivered in v2.7.0 (D3), in production since 2026-12-31; acceptance of the link on devices still to be done
> Lot: 20
> See also: [plan.md](plan.md), [../08-analyse/decisions.md](../08-analyse/decisions.md), [../../reference/sync.md](../../reference/sync.md)

D1 to D6 are in the [plan](plan.md). The user approved P1 to P12 on 2026-12-30,
with the clarifications below, which take precedence over the text of the plan.

**P2, clarified.** `launch_handler: navigate-existing` is kept. Chrome 139 and later
captures by default the links to an installed PWA on Windows, macOS and Linux, unless
the player has set it otherwise. Only navigations that create a context without an
`opener` are captured
([Chrome documentation](https://developer.chrome.com/docs/capabilities/pwa-navigation-management)):
the game must open the link with `target="_blank" rel="noopener"`. The absence of a
reload when only the `#` changes follows from the HTML navigation rules, without Chrome
documenting it for this case: to be checked during acceptance testing.

**P3, replaced: a queue.** A link received while something is being entered unmounts
nothing and replaces nothing. First reserved for the entry of a game, the wait has applied
since the same day to any open sheet (deck, tournament, collection, loan…), the note of a
report and the names in the Address book, at the user's request. The previous address is
restored, the sheet announces the pending game, and the latter opens when the current
entry is saved or closed. Several links follow one another in the order received; a link
identical to one already waiting is not added. The queue is copied into `sessionStorage`:
it survives a reload, not the closing of the tab. Corrections already made to a received
game, however, do not survive a reload: it reopens as the link describes it.

The acceptance testing of 2026-12-30 showed that in-place entries, outside a sheet, were
lost. Six of them now make the link wait and announce it (`InlineEditorHold`): adding a
card in the desktop side panel of a deck, once the card is chosen, returning a borrowed
card and changing the printing in a deck row, the standings of a tournament, the display
name of the account and the correction of a refused operation on desktop. A simple search
in the panel of a deck, with no card chosen, does not hold the link. In passing, the
correction on desktop now starts again from the values of the chosen operation: it kept
those of the operation displayed before.

**P4, thresholds set at 10 and 10.** Measured on the backup of 2026-12-29: 13 decks,
of which the two closest in one account are 137 apart.

**P6, modified: a default venue.** A received game proposes the venue “Master of the
Night” instead of proposing none. If it does not exist in the address book, it is created
on saving, never when the form opens. The deck keeps the rule of the plan.

**Tests, reduced.** Cases A to D and server-side refusals, reading the link, matching,
duplicates, queue, and a single end-to-end test. The full suite runs in the PR's CI;
locally, only the files touched are run.

## Opening of the link by the game (partner's answer, 2026-12-30)

- **Web version**: `window.open(url, "_blank", "noopener")`, in place.
- **Windows and Android versions**: the game passes the address to the system, which opens
  it in the default browser; `noopener` has no meaning there. Nothing then guarantees that
  the installed PWA captures the link. If the default browser is not the one where the
  player uses Gurchon Hall, they find separate storage there, and perhaps no session:
  “Paste a link” remains the fallback.

To add to the device acceptance testing of the plan:

- [ ] Windows game, Chrome by default, PWA installed, closed then open
- [ ] Windows game, another default browser
- [ ] Android game, PWA installed from Chrome, closed then open
- [ ] Web game, PWA installed on computer

## Page of a game (2026-12-30)

“View game” leads to the detail page, redone for all games (`GamePageView`): the VP in
large type, “Game Win” as a label, the date and venue below, then my deck and the table.
With no opponent entered, which is the case of a received game, the seats read as one row,
with my seat, my prey and my predator, and “Edit table” becomes “Name the opponents”. The
panel to the right of the list, on desktop, took it over afterwards (next section).

## Games, Tournaments and Statistics in the same style (2026-12-30)

Asked for by the user after the page of a game: the three tabs take up its layout. The
result comes in large type, “Game Win” as a label, the rest in cards.

- **Desktop.** The list stays on the left and the detail in a panel on the right. Games
  keep their sortable table, tournaments move to cards. The width of the panel, not that
  of the screen, decides its layout (`@container`).
- **Phone.** Cards everywhere, grouped by day for games.
- **Tournament.** My place in large type, or “In progress” as long as it is not entered: in
  that case, “Add round” and “Enter final” move to the top. A round reads by the names of
  the opponents, the deck below.
- **Statistics.** One axis at a time, on desktop as on the phone, in the order Decks, Seat,
  Opponents, Venues, Months. The capsules wrap to the line, with no sideways scrolling. On
  desktop, the first row is chosen automatically and the panel shows its last eight games,
  then all on request. Sorting, which was in the table headers, becomes a “Sort by” row.
  Still no percentage (P8 of Lot 8).

The shared styles are in `playModule.css`, `tournamentPage.css` and `bilan.css`.
The `data-testid` census reports two rows, `static bilan-axis-deck` and
`dynamic bilan-axis-*`: the identifier is still set, but it is now written as a prop. The
baseline is redone at v2.7.0 (`docs/qa-baselines/testids-v2.7.0.txt`).

**Report and tabs**, taken up again after the staging acceptance testing. The report of a
tournament, on screen and on its public page, follows the same style: place in large type,
figures in boxes, one card per round with the “Game Win” label, final highlighted, “Edit”
next to the note. Printing does not change. The “Tournaments” tab carries a badge with the
number of tournaments in progress, those whose standings are not entered, on all three
pages; in Statistics, it showed no number.

**“Enter standings”** is added to the actions at the top of a tournament in progress: alone
after the final, next to “Enter final” when the planned rounds are played, for whoever is
not a finalist. It leads to the place field, at the bottom of the page. Without it, nothing
said that a tournament only ends once its standings are entered.

## Copied VDB link (2026-12-30)

Added to the lot, asked for by the user: copying the address of a deck on VDB is enough
for the application to offer to import it. It is, like the links from the game, a link
coming from another application.

| Address | Reading | Link kept with VDB |
| --- | --- | --- |
| `vdb.im/decks/<id>`, live deck | by the server, online | yes, the deck gets updated |
| `vdb.im/decks/<id>`, snapshot | by the server, online | no |
| `vdb.im/decks/deck?…#id=n;…` | on the device, offline included | no |

- **Recognising a snapshot.** Its address has the same form as that of a live deck.
  VDB signals it in its response by `isNonEditable`, also true for the TWDA and the
  precons, which the shape of their identifier rules out. `VdbDeckRead.snapshot` carries
  the result. The VDB field is not documented: if it disappears, a snapshot will be treated
  as a live deck.
- **As early as possible, on any page.** The clipboard is read when the application opens
  and at each return to it. Chrome and Edge ask for permission, at most once per opening
  as long as the player has not answered, and never after a refusal. Safari and Firefox
  require a gesture: “Paste a VDB link” on the mobile home page, “Paste the copied link”
  in the import sheet, or Ctrl+V outside a field.
- **A banner, never an automatic import.** “Import” opens the preview over the current
  page, and the deck is only created when it is confirmed. A deck already linked offers
  “Update”. The banner waits for the current entry to end, and a link that has been
  imported or dismissed is not offered again until another has replaced it.
- **Privacy.** Any content that is not a VDB deck link is ignored, neither kept nor sent.
  The device only remembers the deck identifier of the last link, or a fingerprint of the
  list.

Acceptance testing done by the user on staging on 2026-12-30 (`8d6be31`): banner on
Chrome, already linked deck, snapshot, list read offline, waiting during an entry and home
page button on iPhone, all as expected.

**Home page button, revised in v2.7.1**, at the user's request: “Paste a VDB link”
becomes a pill and only appears where it is useful, that is when the browser cannot read
the clipboard without a gesture (Safari, Firefox) or when the player has refused the
permission. Chrome on Android, which offers the link by itself, no longer shows it.

## Final won on standings (2026-12-30)

Reported by the user: a final won with 1.5 VP, tied but first after the rounds, was not
saved with its Game Win. The rules (3.7.5) do give the victory to the best ranked. The
form and the server now accept this Game Win from 0.5 VP in a final, and the help under
the toggle states the rule
([regles-vtes.md](../../reference/regles-vtes.md), “GW en finale”). Rounds and casual
games keep the threshold of 2 VP. Neither migration nor contract change.

## Production release (2026-12-31)

v2.7.0, PR #110 merged as `29bc222`. No revision. v2.7.1, the same day, revises the home
page button and adds a help article ([Lot 19](../19-aide-utilisateur/decisions.md)).

Still to be done: the acceptance of the link on devices, whose boxes are open above and in
the [plan](plan.md).

## Known limit

A share designates a version by its number. A screen left open during a shift (case D of
P11) may therefore share the other list.
