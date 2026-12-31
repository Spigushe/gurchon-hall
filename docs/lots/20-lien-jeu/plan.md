# Link with Master of the Night: opening an already filled-in game

> Status: opened on 2026-12-30 at commit `fe4119b`; link format settled with the partner, D1 to D6 decided and P1 to P12 approved by the user the same day, P2, P3 and P6 clarified in [decisions.md](decisions.md), which takes precedence; delivered in v2.7.0, in production since 2026-12-31
> Lot: 20, version v2.7.0 (D3)
> See also: [../../roadmap.md](../../roadmap.md), [../07-parties/decisions.md](../07-parties/decisions.md), [../08-analyse/decisions.md](../08-analyse/decisions.md), [../13-partage/decisions.md](../13-partage/decisions.md), [../../reference/sync.md](../../reference/sync.md)

## Aim

A player copies their deck from Gurchon Hall, plays it in Master of the Night, then
clicks “Send to Gurchon”. The application opens on a new game already filled in, with the
right deck. They check and save.

The user's request: **the link is captured on the fly whenever possible**.
No pasting step when the platform knows how to open the application, and as few
gestures as possible when it does not.

## The user's decisions (2026-12-30)

- **D1. The list played is recorded.** If it differs from the current list of the deck,
  first reread the deck from VDB to confirm. If the gap remains, the list played becomes
  the version preceding the current version.
- **D2. The application captures the link on the fly.**
- **D3. Delivery in v2.7.0**; Lot 16 is delayed.
- **D4. “Master of the Night”** may appear in the interface.
- **D5. At the v3 domain change**, the old address redirects to the new one for as long as
  it takes the partner and the players to follow.
- **D6. A version number may change.** When the current list is already frozen, the list
  played takes its number and the current one moves to the next (P11, case D).

D3 changes V21, which places Lot 16 before the cut-over to v3. At opening, add a decision
V27 and the matching point in the roadmap.

## Scope

Front end and back end. One more optional field in `GameCreate`, hence in the
`POST /parties` route and in the `game.create` operation of `/sync`. No new route, table,
Alembic revision or `/sync` type.

Outside the lot:

- saving without the player's confirmation (any link would then add a game to the
  account);
- creating a deck from the received list;
- changing the list played of a game after the fact;
- receiving the opponents, which the game does not send;
- the domain change itself;
- `share_target` and `protocol_handlers` in the manifest.

## The format, settled with the partner

### Gurchon to the game

```
https://gurchon.spigushe.com/#/decks/id:42?vdb=7ba857a1c&nom=Guruhi%20Powerbleed&deck=100059=1;100131=3;100518=6;201478=2
```

| Parameter | Presence | Content |
| --- | --- | --- |
| `id:42` (path) | required | server identifier of the deck (`LocalDeck.id`) |
| `vdb` | optional | `LocalDeck.vdbDeckId` |
| `nom` | optional | deck name, passed through `encodeURIComponent` |
| `deck` | required | `VEKN=quantity`, separated by `;`, each card only once |

### Game to Gurchon

```
https://gurchon.spigushe.com/#/parties?action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=5&siege=3&pv=2.5&gw=1&ref=g-h:42&vdb=7ba857a1c&deck=100059=1;100131=3;100518=6;201478=2
```

| Parameter | Content | Missing or unreadable |
| --- | --- | --- |
| `v` | format version, `1` | missing: ordinary “New game” link; other value: message, no field filled in |
| `id` | 16 hexadecimal characters, stable for one game and one player | no exact duplicate check |
| `le` | start of the game, UTC, `Z` suffix | now |
| `joueurs` | 2 to 5 | 5, the current default |
| `siege` | 1 = first to play | seat not chosen |
| `pv` | half points, with a full stop | VP not entered (`null`), not 0 |
| `gw` | `1` or `0`, never `1` below 2 VP | GW not entered (`null`) |
| `ref` | `g-h:42` (Gurchon deck) or `vdb:7ba857a1c` (deck from VDB) | matching by the list |
| `vdb` | VDB identifier, in addition to `ref=g-h:…` | ignored |
| `deck` | list played, crypt and library, sorted by number | list not compared |

An unreadable field stays empty and does not cancel the others. A damaged list is ignored
**entirely**: a truncated list would designate the wrong deck.

Three confusions to avoid:

- `ref=g-h:42` is not the internal key `id:42`. And `ref:<uuid>` already exists on our side
  for a deck created offline: never pass `ref` as it is to a function that expects a
  `DeckKey`;
- `deck` gives total quantities, `revision` (Lot 13) signed differences:
  `parseRevision` is not suitable;
- `deck` carries VEKN identifiers, deck rows carry catalogue `cardId`s. A conversion is
  needed.

## What the code does today

- `parseHash` recognises `#/parties?action=nouvelle` and ignores the other parameters.
  A link from the game opened before this lot therefore gives an empty game, with no error.
- `#/decks/id:42?…` already opens the deck: the router cuts the path at the `?`. Nothing to
  change in the routes for the outbound direction.
- `GamesPage` opens the form when `intent !== seenIntent`, then `consumeIntent` cleans the
  address with `replaceState`, which does not emit `hashchange`. Two “next” links both
  carry `"new"`: the second may be ignored.
- `GameFormInitial` only carries `tournamentKey` and `roundType`. `GameFormBody` computes
  its draft only once, on mount.
- `initialDraft` proposes by default the last deck played and the last venue. For a game
  coming from the game client, both would be wrong with nothing showing it.
- `createGame` always draws a new `clientRef`.
- The client never sends a version or a list: when a game is created, `assign_versions`
  then `freeze_decklist` freeze **the current list** of the deck. They reuse the last
  version if it is identical, otherwise create the next one.
- `deck_version` carries the uniqueness (`deck_id`, `number`). Games and tournaments
  designate a version by its `id`, not by its number.
- Updating from VDB exists (`DeckRefreshStep`, `useReadVdbDeck`, `planDeckRefresh`,
  `actions.refreshDeck`), for a deck that has a `vdbDeckId`, online and not archived.
- `AuthGate` unmounts the application when the session expires.
  `features/share/listIntent.ts` already keeps an intention in module memory for this case:
  that is the pattern to follow.

## Capturing the link on the fly

| Situation | Targeted behaviour |
| --- | --- |
| Browser, application closed or new tab | captured at start-up |
| Browser or PWA, application already open | captured on `hashchange`, without reload |
| Computer, PWA installed from Chrome | captured by the PWA (`launch_handler`) |
| Android, PWA installed from Chrome | captured by the PWA |
| Android, PWA installed otherwise | not guaranteed: browser, or pasting |
| iPhone, PWA installed | impossible: iOS opens Safari, whose storage is separate; paste in the PWA |
| Session missing or expired | kept during sign-in, resumed afterwards |
| Offline, application already loaded once | captured: the application comes from the precache |

Sources: [firt.dev iOS PWA notes](https://firt.dev/notes/pwa-ios/) (capture and storage),
[Chrome, navigation to an installed PWA](https://developer.chrome.com/docs/capabilities/pwa-navigation-management)
(computer, Chrome 139 and later),
[state of link capturing](https://levelup.gitconnected.com/the-state-of-link-capturing-in-pwas-ba915a9fbb17)
(Android). To be checked again on devices during acceptance testing.

### P1. A single entry point

All sources write into a small store in module memory,
`features/games/gameLinkStore.ts`, read by `useSyncExternalStore`:

```ts
receiveGameLink(query: string): void  // increments a reception number
releaseGameLink(): void               // game saved, or link abandoned
useReceivedGameLink(): { seq: number; query: string } | null
```

The `seq` number distinguishes two receptions of the same link. Nothing is stored on the
device, like `listIntent`. Closing the tab loses the link; the player sends it again from
the game.

The sources:

1. **The address.** `parseHash` returns `{ name: "games", link: <raw query> }`, without
   `intent`, when `action=nouvelle` and `v` are present. An effect in `App`, on all pages,
   passes the query to the store then cleans the address. It rereads
   `window.location.hash` at the moment it acts: under `StrictMode`, the second pass finds
   nothing more and does not count two receptions. `consumeIntent` exits early without
   `intent`: extend it to `link`.
2. **Pasting anywhere.** A `paste` listener on `document`, in `App`. If the text is a game
   link, it receives it and opens Games. It does nothing if the target is an input field or
   an editable element, or if the text is something else.
3. **The “Paste a link” button** on Games. Fallback for the cases where the platform does
   not open the application, the iPhone first: iOS leaves no other way there. On click,
   `navigator.clipboard.readText()`; in case of refusal or absence, a field to paste into.

`GamesPage` reads the store. It opens `GameForm` with `key={seq}`.

### P2. The manifest

In `vite.config.ts`:

```ts
launch_handler: { client_mode: "navigate-existing" },
```

The type of `vite-plugin-pwa` 2.0.0 accepts it (checked). Nothing to change in the service
worker: it does not receive what follows the `#`.

To observe during acceptance testing: on an already open PWA, the navigation must come down
to a `hashchange`. If the browser reloads the page, the “at start-up” path takes over, but
an entry in progress is lost.

### P3. An entry already open

If a form is open on Games, a received link does not replace it. A callout at the top of
the form offers “Open the received game” (replaces the entry) and “Keep my entry” (abandons
the link). No second sheet on top of the first: two stacked `Sheet`s close together
(`ChoicePanel.tsx`).

Limit: a link opened through the address changes page. A form open elsewhere (home page,
tournament, detail of a game) is therefore unmounted, as for any link today.

## Reading the link

`features/games/gameLink.ts`, pure functions. This code was run on the example link, its
encoded variant (`%3D`, `%3B`) and damaged links:

```ts
import { VDB_DECK_ID_PATTERN } from "../decks/import";

export interface DeckOrigin {
  gurchonId: number | null;
  vdbDeckId: string | null;
}

export interface GameLink {
  id: string | null;
  playedAt: string | null;
  playerCount: number | null;
  seat: number | null;
  vp: number | null;
  gameWin: boolean | null;
  origin: DeckOrigin;
  /** VEKN identifier → quantity; `null` if missing or damaged. */
  deck: Map<number, number> | null;
}

export type GameLinkRead =
  | { kind: "none" }
  | { kind: "unsupported"; version: string }
  | { kind: "link"; link: GameLink };

const intIn = (raw: string | null, min: number, max: number): number | null =>
  raw !== null && /^\d{1,3}$/.test(raw) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null;

function parseDeck(raw: string | null): Map<number, number> | null {
  if (!raw) return null;
  const deck = new Map<number, number>();
  for (const part of raw.split(";").filter(Boolean)) {
    const match = /^(\d{1,10})=(\d{1,3})$/.exec(part);
    if (!match || Number(match[2]) === 0) return null;
    const veknId = Number(match[1]);
    deck.set(veknId, (deck.get(veknId) ?? 0) + Number(match[2]));
  }
  return deck.size > 0 ? deck : null;
}

function parseOrigin(ref: string | null, vdb: string | null): DeckOrigin {
  const own = /^g-h:(\d{1,10})$/.exec(ref ?? "");
  const candidate = ref?.startsWith("vdb:") ? ref.slice(4) : vdb;
  return {
    gurchonId: own ? Number(own[1]) : null,
    vdbDeckId: candidate && VDB_DECK_ID_PATTERN.test(candidate) ? candidate : null,
  };
}

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

export function parseGameLink(query: string): GameLinkRead {
  const params = new URLSearchParams(query);
  const version = params.get("v");
  if (params.get("action") !== "nouvelle" || version === null) return { kind: "none" };
  if (version !== "1") return { kind: "unsupported", version };
  const id = params.get("id");
  const playedAt = params.get("le");
  const rawVp = params.get("pv");
  const gw = params.get("gw");
  const playerCount = intIn(params.get("joueurs"), 2, 5);
  const vp = rawVp !== null && /^\d(\.[05])?$/.test(rawVp) ? Number(rawVp) : null;
  return {
    kind: "link",
    link: {
      id: id !== null && /^[0-9a-f]{16}$/.test(id) ? id : null,
      playedAt:
        playedAt !== null && UTC_INSTANT.test(playedAt) && !Number.isNaN(Date.parse(playedAt)) ? playedAt : null,
      playerCount,
      seat: intIn(params.get("siege"), 1, playerCount ?? 5),
      vp: vp !== null && vp <= (playerCount ?? 5) ? vp : null,
      gameWin: gw === "1" ? true : gw === "0" ? false : null,
      origin: parseOrigin(params.get("ref"), params.get("vdb")),
      deck: parseDeck(params.get("deck")),
    },
  };
}

/** Query of a game link in a pasted text, otherwise `null`. */
export function gameLinkQueryOf(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const [path, query] = url.hash.slice(1).split("?");
  return path === "/parties" && query && parseGameLink(query).kind !== "none" ? query : null;
}
```

The domain of a pasted link is not checked: nothing is loaded from that address, only
bounded fields are read. This also makes it possible to paste a production link on staging.
If `parseGameLink` exceeds the CRAP threshold, split it.

## Finding the deck

`features/games/gameLinkDeck.ts`, pure, on local data: `useLocalDecks({ state: "all" })`,
`useLocalDeckCardsByDeck`, `readAllDeckVersions`, `useImportCardIndex`.

Reuse `decklistOf` and `sameDecklist` (`freezeModel.ts`) as well as `versionChanges`
(`deckVersionModel.ts`). To be written: the distance between two lists, the sum of the
absolute values of the quantity differences (0 = identical, 2 = one card replaced). A card
missing from the local catalogue counts in the distance.

### P4. The order

1. `gurchonId`: the deck whose `LocalDeck.id` is this identifier.
2. `vdbDeckId`: **all** the decks that carry it. Uniqueness is not guaranteed
   (`backend/app/models/collection.py`). If there are several, take the closest by the
   list, or let the player choose in case of a tie. Do not use `linkedDeckOf`, which takes
   the most recent.
3. The list, compared with the current list and the played versions of each deck, keeping
   the smallest distance:
   - 0, a single deck: deck prefilled;
   - 1 to 10, and the next deck at least 10 further away: deck prefilled, with the mention
     “Similar list”;
   - otherwise: no deck, “Deck not recognised”, and the closest ones at the top of the
     choice.

An archived deck remains a candidate. A step with no result moves on to the next: `g-h:42`
finds nothing on another account, or if the deck has been deleted.

If `ref` finds a deck but the list is more than 10 away, the deck is prefilled **with a
visible warning**: the player may have made another deck of it.

Both thresholds of 10 are estimates. Make them constants and tune them at step 3, by
measuring the distances between the user's real decks.

### P5. Waiting for the data

Do not mount `GameFormBody` until decks, rows, versions and catalogue have been read.
Display the existing loading state. With an empty catalogue (`catalogEmpty`), `ref` is
enough to choose the deck, and the form says that the list could not be compared.

## Filling in the form

### P6. `GameFormInitial`

Add a `received` field (date, players, seat, VP, GW, deck found, differences, `id`) and a
`receivedDraft` function separate from `initialDraft`, so as not to weigh the latter down.

- Casual by default. The player can choose a tournament: the existing rules apply.
- **No default venue and no default deck**: `null`, never the last one used.
- Date through `toLocalInput`, in local time.
- Draft passed through `applyDraftChanges`, to keep the rule of the certain GW.
- `null` and “missing” remain distinct: a VP not received shows as “VP not entered”.
- The form says where the entry comes from: “Game received from Master of the Night”.

The form shows the differences between the list played and the current list (additions,
removals, quantities) and what will be saved.

## Recording the list played (D1)

### P10. Reread VDB before concluding there is a gap

The step takes place in the form, only if the lists differ, the deck has a `vdbDeckId`, is
not archived and the device is online.

| List read from VDB | What follows |
| --- | --- |
| Identical to the list played | Gurchon was behind: offer to update the deck, with the existing plan and “Apply” button |
| Different from the list played | The deck does not change; the list played will be the previous version |
| Unreadable (offline, VDB silent, deck not linked) | Same, with the reason displayed |

The update is never applied without agreement: it touches the proxies and the copies taken
from the collection. If the player declines it, the list played becomes the previous
version. Waiting for VDB does not block the “Save” button.

A `vdb` identifier received for a deck that is **not linked** is not used here:
`vdb_deck_id` is only set when the deck is created (Lot 9).

### P11. The list is always sent, the server decides

`GameCreate` gains an optional field, for example `played_decklist`, a list of
`{card_id, quantity}`: the list played with the deck of **my** row. The name and shape are
up to the architect. Refusals: no deck on my row, empty list, repeated card, zero
quantity, unknown card.

The front end sends it for any received game with a readable list, gap or not. The server
compares at the moment it applies: a VDB update placed earlier in the queue is then already
taken into account, and if it was refused the game keeps the right list.

With `N` the latest version, `C` the current list and `L` the list played:

| Case | Effect |
| --- | --- |
| A. `L` = `C` | Current behaviour (`freeze_decklist`) |
| B. `L` = an existing version | The game takes the most recent of those versions |
| C. `L` new, `C` not yet frozen | `L` becomes `N + 1`; `C` will take `N + 2` when it is played |
| D. `L` new, `C` = version `N` | `L` takes number `N`, the current version moves to `N + 1` |

With no version at all, case C gives v1 to `L`. Case B departs from the Lot 8 rule, which
only reuses the last version. This is intended: the list comes from the game, not from the
state of the deck.

Case D shifts **only one** version, the last one. First renumber `N` to `N + 1`, `flush`,
then insert, to respect uniqueness. Games already attached keep their version, designated
by `id`; only the displayed number changes. Consequences:

- touch `updated_at` of the games and tournaments that carry the shifted version, otherwise
  the mirror keeps the old number;
- `refreshDeckVersions` assumes a version never changes. The new version, designated by the
  game, causes the whole deck to be reread: check it with a two-device test, and correct
  the comment;
- a report already cut keeps the old number in its snapshot, and its next cut will create a
  version;
- an address `#/decks/<clé>/versions/<N>` noted earlier will show the other list;
- `docs/reference/modele-donnees.md` and `regles-vtes.md` say that a version is never
  modified: specify that its **list** never changes.

Ruled out (D6): giving `N + 1` to `L` without renumbering anything. The next game with `C`
would create a version `N + 2` identical to `N`, and the statistics would split the same
list in two.

Compatibility: the fingerprint of an operation only counts the fields provided
(`fingerprint`, `exclude_unset`). A `game.create` pending since the old version therefore
replays unchanged.

### P12. In a tournament

A deck has only one version per tournament. If the chosen tournament already has one for
this deck, it takes precedence, as today: the form says that the received list will not be
retained. Otherwise, `L` becomes the version of the tournament.

A card of the link that is missing from the local catalogue makes the list impossible to
send. The form says so and offers to save on the current list.

## Duplicates

### P7. `id` becomes the client reference

`createGame` accepts an optional `clientRef`. A received game takes `jeu-<id>`, which
gives the local key `ref:jeu-<id>`, matching the route pattern. The server accepts any
reference of 1 to 64 characters, unique per account.

- **Same device**: before opening the form, look for `ref:jeu-<id>` with `findByKey`.
  Found: “This game is already recorded”, with a link to it.
- **Other device**: the reference is not in the mirror. Warn if a local game has the same
  start minute and the same deck. If the player saves anyway, `/sync` refuses
  (`conflict`), and the refusal appears in Sync.
- **Deleted game**: its reference remains in the server journal, a new creation with it
  would be refused. Offer “Save anyway”, which draws a new UUID.
- **`id` missing**: new UUID, and only the “same minute, same deck” warning.

`DuplicateRefError` must not be displayed raw.

## Copying the link to the game

### P8. A button, not a format

In `LiveDeckExport`, a “Copy for Master of the Night” button, through `copyText` and its
fallback. Not a fifth `ExportFormat`: the chosen format is remembered and the same sheet
serves played versions, where this link makes no sense.

- Quantities added up by VEKN identifier, all printings and languages combined, proxies
  included, sorted by number, with no row at 0.
- Origin and path of the current page, like `revisionLink`.
- Disabled if `deck.id` is `null` (“Available after sync”) or if the deck is empty.
- `nom` through `encodeURIComponent`, never `encodeURI`, which lets `&` and `#` through.

## P9. Deployment

`registerType: "prompt"` leaves a device on the old version until the player agrees, and
the old version opens an empty game without warning. Production must therefore precede the
arrival of the button in the game.

The back end is deployed before the front end, or with it: `WriteModel` is in
`extra="forbid"`, so an old server would refuse the game because of the unknown field.

**Domain change (D5), to be taken up in the domain lot.** Two points:

- an HTTP redirect keeps what follows the `#` if the target address has none
  ([RFC 7231, 7.1.2](https://www.rfc-editor.org/rfc/rfc7231#section-7.1.2), taken up by
  RFC 9110). The game's link therefore survives, provided no `#` is put in the target;
- a device that has already opened the old address **will not see** the redirect: its
  service worker serves the page from the cache, and a redirected service worker script is
  refused, hence never updated
  ([specification discussion](https://lists.w3.org/Archives/Public/public-webapps-github/2018Oct/1082.html)).
  `sw.js` must be kept served directly on the old domain, with a last version that empties
  the queue then sends to the new address while keeping the `#`.

## Steps

Each step leaves the test suite green.

1. **Contract** (`architecte-contrat`). Field for the list played, table of cases A to D
   common to server and client, `openapi.json`, TypeScript client.
2. **Service** (`backend-fastapi`). `deck_versions.py`, `create_game`, `/sync`.
3. **Reading and matching** (`frontend-react`). `gameLink.ts`, `gameLinkDeck.ts`.
   Measurement of the distances between real decks, thresholds settled with the user.
4. **Form** (`frontend-react`). `received`, `receivedDraft`, differences, VDB reread, list
   played, optional `clientRef`, duplicates.
5. **Capture** (`pwa-offline`, then `frontend-react`). Store, route, paste listener,
   fallback button, entry already open, resumption after sign-in, manifest.
6. **Outbound** (`frontend-react`). Deck copy button.
7. **End-to-end tests and acceptance testing** (`qa-tests`).
8. **Documentation** (orchestrator). `docs/reference/lien-jeu.md` for the format, which
   commits a partner; `sync.md`, `contrat-api.md`, `modele-donnees.md`, `regles-vtes.md`;
   help article `enregistrer-une-partie.md`; roadmap, index, changelog, `decisions.md`.

## Tests

**Pytest**: cases A to D, with no version, with one then several; two games in a row with
the same list; old games still attached to their list after a shift; `updated_at` touched;
tournament with and without a version; refusals of P11; other account; replay of the
operation; operation without the field, fingerprint unchanged; deck update then game in the
same batch.

**Vitest, reading**: full link; encoded `=` and `;`; `v` missing, `v=2`; each field missing
then unreadable; `pv=2,5`; seat beyond the table; quantity 0; repeated card; truncated
list; `ref=g-h:42` with and without `vdb`; `ref=vdb:`; unknown `ref`; pasted text that is
not a link, deck link, ordinary “New game” link.

**Vitest, matching**: each step of P4; two decks with the same `vdb_deck_id`; same card on
two rows (languages, sets, proxies); identical old version; two close variants; archived
deck; card unknown to the catalogue; empty catalogue.

**Vitest, VDB reread**: identical, different, offline, error, archived deck, unlinked deck,
update declined, saving while waiting.

**Vitest, interface**: no default deck or venue; certain GW; second link; same link twice;
link received during an entry; pasting into an input field left intact; clipboard refused;
address cleaned; `StrictMode`; `#/parties` and `#/parties?action=nouvelle` unchanged.

**Playwright, real back end**: link opened cold, warm, offline, without a session then
after sign-in; game saved then reread on the server; same link reopened; round trip from
deck link to game link; version shift seen by a second device.

**Commands**: `scripts/run.ps1 test` (or `run.sh`), `npm run test:e2e`, `npm run lint:css`,
`npm run test:overflow` (390, 320 and 1440 px), `data-testid` census, CRAP score,
`node scripts/check-docs-links.mjs`.

**Acceptance testing on devices**, impossible to automate here:

- [ ] Android, PWA installed from Chrome, closed then open
- [ ] iPhone, PWA installed: the link opens Safari, “Paste a link” works in the PWA
- [ ] Computer, Chrome PWA closed then open: `hashchange` or reload?
- [ ] Link clicked from Master of the Night, not only typed in the address
- [ ] Device left on the previous version

## Acceptance criteria

1. Where the platform opens the application, one click in the game leads to the filled-in
   form, without pasting.
2. On iPhone, two gestures at most in the PWA, once on Games: “Paste a link”, then the
   system confirmation if it appears.
3. Nothing is saved without confirmation.
4. A deck is never chosen silently when the list differs, and the game carries the list
   actually played (except for an already frozen tournament, P12).
5. Everything works offline, once the application and the mirror are loaded.
6. The same game opened twice on the same device does not create a duplicate without an
   explicit request.
