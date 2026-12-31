# Help inside the tool: first thoughts (for v3.0.0)

> Status: written on 2026-12-15 for Lot 15, then postponed the same day to v3.0.0 (V19 of the roadmap); working basis, not a decided plan
> Lot: to be assigned when v3 opens, point 28 of the roadmap
> See also: [../../roadmap.md](../../roadmap.md), Lot 15 plan on the `feat/accueil-guide` branch (paused, V21), [../../reference/deploiement.md](../../reference/deploiement.md), [../12-consolidation/decisions.md](../12-consolidation/decisions.md)

## Decision of 15 December 2026 (V19)

The user read what follows and postponed the help to the release of v3.0.0 in
production, in the form of a help centre with detailed step-by-step guides, at
the same time as a domain name of its own for the tool:

- `gurchon-hall.org`, the application;
- `account.gurchon-hall.org`, the accounts, on the model of barrins-project's
  identity;
- `wiki.gurchon-hall.org`, the help centre;
- perhaps `share.gurchon-hall.org`, the public pages (shared lists, reports).

The tool is served today under `spigushe.com` (`gurchon.spigushe.com`,
`api-gurchon.spigushe.com`, staging included). The rest of this document is the
thinking from before the postponement, written for help integrated into Lot 15.
It remains valid for the content (modules, form of the step-by-step guides, “New”
tag, keeping it up to date); the form of the help centre is framed when v3 opens.

Points to frame at that time, in addition to questions H2 to H6 below:

- **the help centre offline**: a wiki on its own domain only opens online,
  whereas entry happens at the club without a reliable network. Keep in the
  application, in cache, at least the step-by-step guides for the things done at
  the club (noting a game, entering a tournament), or have the service worker
  cache them all;
- **where the content lives**: in the repository and reviewed in the PRs that
  change a screen, or in a separate wiki tool;
- **`account.gurchon-hall.org`**: a separate identity service changes the session
  cookie authentication described in `docs/reference/contrat-api.md`, and affects
  the replay of offline queues (§3 of CLAUDE.md); to be designed with the
  architect;
- **the domain change**: an installed PWA stays tied to its origin. Devices with
  it installed under `gurchon.spigushe.com` will have to reinstall it, after
  replaying their queue; plan the redirect and the communication to users.

## The thinking from before the postponement

## The need

Lot 15's getting started says where to begin (fill the collection, create a deck,
note a game); nothing then says how to go about it. Several actions in the tool
cannot be guessed: adding a whole product, importing a VDB list and serving its
cards from the collection, playing proxies then replacing them, entering a
tournament at the club without a network, sharing a list or a report. Today, the
user learns them by trying, or because the tool's author shows them.

Two audiences: the person discovering the tool, who wants a step-by-step guide
for the task in front of them, and the regular, who wants to know what has
changed since their last visit and where to find it.

## What already exists

- The update popup (v2.0.1, `features/sync/AppUpdateDialog.tsx`) shows once the
  notes of the GitHub release, read online, at the moment the new version
  installs.
- `ReleaseNotesView` and `releaseNotesMarkdown.ts` render Markdown (headings,
  lists, emphasis, links) as React elements, with no injected HTML.
- The `?` key opens the shortcut legend on desktop (Lot 12, P8). The phone has no
  equivalent.
- The application knows its version (`__APP_VERSION__`, shown in Account).
- `docs/CHANGELOG.md` describes each version for the repository, not for the
  user.

## The proposed format: step-by-step guides in the application

A “Help” screen (`#/aide`, `#/aide/<module>`), served by the shell like the rest.
It is part of the build, hence of the precache: it opens offline, at the club,
where it is needed. This is the main reason to rule out a GitHub wiki, which only
opens online, outside the application, and whose pages do not go through the PRs
that change the screens.

The content lives in the repository, one Markdown file per module, imported as it
is by Vite (`?raw`) and rendered by `ReleaseNotesView`:

```text
frontend/src/features/help/content/
├─ collection.md
├─ decks.md
├─ parties.md        ← games and tournaments
├─ bilan.md
├─ chercher.md
├─ partage.md        ← shared lists and reports
└─ compte.md         ← account, sync, offline
```

Each file begins with two lines on what the module does, then a few step-by-step
guides, one per task, of three to six steps. The steps quote the exact labels of
the buttons, without screenshots: a screenshot ages with every visual touch-up
(the V16 redesign changed many), a label rarely changes and can be found by a
search in the code.

Example of the form, to be reread against the application before being written
for good:

```markdown
## Import a VDB list
<!-- depuis: 2.2 -->

1. Open Decks, then “Import from VDB”.
2. Paste the address of the list or its text.
3. For each card, choose the copies from your collection to take;
   the rest is set as proxies.
4. Later, “Update from VDB” shows what has changed in the list.
```

## The “New” tag

Set by hand, a “New” tag would never be removed. Each step-by-step guide instead
carries the minor version that added or changed it (`depuis: 2.5`, in an HTML
comment that the rendering ignores). The Help screen shows “New” on a guide whose
version is the current minor or the previous one, and on the module that contains
it. The rule is a pure function, tested separately, that compares `depuis` with
`__APP_VERSION__`.

Variant to decide (H3): “New” as long as the user has not opened the guide, kept
in the local mirror. Fairer to the regular, but it is one more state to keep per
device.

The update popup remains the place where one learns that a version has arrived.
It could end with a “See in the help” link to the guides marked “New” (H4).

## The entry points

- In Lot 15's getting started: a “How do I do this?” link under each step, to the
  matching step-by-step guide (collection, first deck, first game). That is where
  the help and the getting started reinforce each other.
- In the account menu, at both widths: “Help”.
- On desktop, the `?` legend gains an “Open the help” link.
- Later, on a screen, a discreet link to the guide for what it does (for example
  on the assembly checklist). Not in this lot.

## Keeping it up to date

One more convention in §10 of CLAUDE.md: a PR that changes a user path (a renamed
button, a step added or removed) updates its step-by-step guide and its `depuis`
version, as it updates `docs/reference/` when it changes a rule. The
orchestrator's integration review checks it.

An automatic check is possible: a test that verifies that each label quoted
between « » in the help still exists in `frontend/src`. It would catch renames,
not paths that have become wrong. To be seen with use (H5).

## What it costs

No data: no table, route, `/sync` type or IndexedDB database version. The content
is static, which remains compatible with a Lot 15 without data changes.

- Code: the Help screen (list of modules, one module, the rendering), the tag
  rule, the three entry points, a new route in `app/routes.ts`.
- Tests: vitest for the tag rule and the screen; an e2e that opens the help
  offline on phone and desktop.
- Content: the bulk of the work. It is up to the user to say which tasks deserve
  a step-by-step guide; a first draft can be proposed from the screens and the
  release notes, then reread against the application.

## Proposed breakdown

In Lot 15, if the user keeps it (H1): the Help screen, the tag rule, the entry
points, and the three getting-started modules (Collection, Decks, Games and
tournaments), all marked `depuis: 2.5`.

Then, lot by lot: Search, Statistics, Sharing, Account and sync; each lot that
touches a module writes or updates its step-by-step guide.

## Questions for the user

**H1.** Does the help go into Lot 15 (D7), reduced to the three getting-started
modules, or into a small separate lot just after, or into the ideas reserve?

**H2.** Which tasks deserve a step-by-step guide in the first three modules?
Starting proposal: Collection (add a card, add a product, store and transfer
cards); Decks (create a deck, import from VDB, play proxies then “Take from
stock”, print the assembly checklist); Games and tournaments (note a game, enter
a tournament round by round, enter offline at the club).

**H3.** “New” according to the version (two minors), or as long as the guide has
not been opened on the device?

**H4.** Does the update popup point to the help?

**H5.** The test of quoted labels: straight away, or after a few releases?

**H6.** The tone: informal *tu*, as in the home page mockup (“Remplis ta
collection”, fill your collection), or formal *vous*?
