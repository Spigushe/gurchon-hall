# VDB import lot: short acceptance testing and release (A5)

> Status: closed on 10 December 2026, v2.2.0 in production (PR #89, tag on `a71a86e`); proposed the same day, revised after P10, P11 and the touch-ups to the detail of a card
> Lot: VDB import (v2.2), decided on 2026-12-09 (V11), moved to v2.2 (V12)
> See also: [plan.md](plan.md) (P9, P10, P11, A5), [decisions.md](decisions.md), [../../reference/deploiement.md](../../reference/deploiement.md)

No revision, no contract, no `/sync` type, no Dexie version: only the order of the
writes in a deck transaction changes. The testing therefore covers offline
entry and replay. Nothing is written in production: everything is played locally or
on staging. The playbook does not change (`docs/reference/deploiement.md`).

Since A4, the lot received, on 10 December 2026:

- **P10**: “Take from stock” for a single card, from its detail;
- in the detail of a card, **owned copies and proxies of the same printing on
  two rows**, each with its own removal;
- the stock copy buttons that **replace a proxy** instead
  of adding a card, when the card plays proxies;
- the **change list** of “Update from VDB” which follows the
  form's counters.

## Tests

- [X] **T1. Full suites on the up-to-date branch**: pytest (3488 green,
  2 `xfail`, green on 10 December 2026 after the rebase, nothing in the back end has changed
  since), full vitest after the proxy replacement, Playwright (132
  tests, including the P6 e2e with the new warning text), CRAP without increase in both
  layers, `data-testid` census with no disappearance (new:
  `deck-card-line-part`, `deck-card-take`, `deck-card-take-stock`,
  `deck-card-take-hint`, `deck-card-stock-kicker`).
- [X] **T2. Locally, import and “Take from stock”**, at both widths
  (`scripts\run.ps1 preview`): import a VDB deck some of whose cards are
  available in “Unsorted”, under another printing and in a binder;
  counters at zero, “Take all from Unsorted”; check the collection and
  the deck (remaining proxies, permission removed with no proxy). Then “Take from
  stock” on the whole deck.
- [X] **T3. Locally, “Update from VDB”**: a card added as 2
  with 1 available; the change list goes from “2 proxies” to
  “2 copies: 1 from the collection, 1 proxy” when the counter is raised;
  after “Apply”, the line counts 2 copies including 1 proxy.
- [X] **T4. Locally, the detail of a card** (development database: the
  proxy masters of the “Aaradhya in the Sky” deck have had one available copy
  since 10 December 2026):
  - “Take from stock” for the card alone: the sheet shows only it,
    the permission stays as long as another card plays proxies;
  - a “+ EN · … · N available” button under “Replace a proxy with a
    copy from stock”: the line count does not move, a proxy becomes
    owned; without a proxy, the same button adds a card;
  - a line with owned and proxy: two rows, “Remove from deck”
    removes only its own, the conversion stays on the proxy row.
- [X] **T5. Staging, phone over HTTPS, queue across the update**: with
  staging on `main` (v2.1.0), record a game and a card offline;
  deploy the branch
  (`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-import-vdb`),
  then, still offline, import a deck with a take and replace a
  proxy from the detail of a card; restore the network: everything replays with
  neither loss nor refusal.
- [X] **T6. Staging, refused take**: offline phone that takes the
  last available copies of a card (“Take from stock” or detail button), online
  desktop that puts them elsewhere; when the network returns, the phone's line
  stays as a proxy and the deck keeps its count.
  **Passed on 10 December 2026**: Lost in Crowds in “💥 Dummy Banu Resist”,
  replaced from the detail on the offline phone, transferred into the
  binder from the desktop; when the network returned, only the take was refused
  (“1 réel(s) demandé(s), 0 disponible(s)”) and the line stayed at 4, 4 of them
  proxies. The detail then offers the copy in the binder, with transfer.
- [X] **T7. Staging, addition from stock refused on replay** (2026-12-10, played
  before T6, hence P11): the offline phone adds
  3 Abuse of Power EN · SV5, the 3 available copies, to “Deck importé” through
  the deck's card adding; the online desktop puts them as owned copies
  in “Recette R20 en cours”. **Observed**: when the network returned, the phone's only
  write (3 owned, 0 proxy) was refused (`conflict`,
  “Exemplaires insuffisants”) and “Deck importé” lost the line. Card
  adding, the `+` of the table and the steppers wrote the real copies in one go,
  outside the “proxy first, taking second” order. **Expected after P11**: the
  line stays at 3 cards, all in proxy, and only the take is refused. To be
  replayed after P11 is deployed to staging.
  **Passed on 10 December 2026 after P11** (staging on `ee7afb0`): same scenario;
  when the network returned, the proxy line went through (3 Abuse of Power, 3 proxies
  in “Deck importé”) and only the take, queued in the same transaction,
  was refused.

### Staging data (prepared on 10 December 2026)

Staging (account `spigushe`, `main` at `8b1cb5b`, v2.1.0) had only
“Unsorted” and four VDB decks entirely in proxy. Copy made before any
write: `backend/vtes.db.avant-recette-v2.2-2026-12-10` in the staging
clone, through the SQLite backup API. Added in one transaction:

- the storage place **“Classeur recette v2.2”** (binder, id 3), with
  **2 Decapitate EN · Third**;
- **1 Lost in Crowds EN · V5C** in “Unsorted”.

What each test uses:

- **T5, import**: re-import VDB deck `9b82b48f4` (“🔮 SSH Tunnel”). The
  form offers Taste of Vitae (4 available, same printing), Majesty
  (1 available, EN · V5 instead of SV5) and Decapitate (2 in the binder, hence a
  transfer to “Unsorted”). Reading VDB requires the network: read the
  deck, then cut the network before “Import”.
- **T5, replacement**: Govern the Unaligned in “Allons ! Ventrue de la
  Patrie” (9 proxies; available: 2 EN · Jyhad and 1 FR · Jyhad).
- **T6**: Lost in Crowds in “💥 Dummy Banu Resist” (4 proxies, only 1
  available). The phone, offline, replaces a proxy with that copy; the
  desktop, online, transfers it into “Classeur recette v2.2”. When the
  network returns, the phone's take is refused and the line stays at 4, 4 of them proxies.

To roll back: stop `gurchon-api-staging`, put the copy back in
place of `vtes.db` (mode `0600`), restart the service.

## Release

1. [X] Commits: the lot and its touch-ups are done (`a8c15cc` for P11 and the
   test fixes); what remains is `chore(release): v2.2.0` (versions in
   `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`, already ready in the working copy), the acceptance testing and the
   steering documents (roadmap V13 to V16, plan). Push, PR, green CI,
   merge.
2. [X] Release `v2.2.0` on `main` with the notes below, then
   `ansible-playbook gurchon_hall.yml`.
3. [X] Read-only readings: `/health`, version on the Account screen, release notes
   popup on the phone, `scripts/sync_report.py` in the following days
   (no rise in refusals of `deck_card.upsert`). On 10 December 2026: `/health`
   answers `2.2.0`, deployment validated by the user; `sync_report.py`
   since 2026-12-01: 242 operations, no refusal, no entry yet
   made under v2.2.0. To be read again in the following days.
   *Read again on 28 December 2026*, on a copy of that night's production
   backup: no entry under v2.2.0 (10 and 11 December); since
   2026-12-12, 116 `deck_card.upsert` among 271 operations, none refused.
4. [X] Closure: `docs/CHANGELOG.md`, current state of `CLAUDE.md`, lot status
   in `docs/roadmap.md` and `docs/README.md`, “Take from stock” plan
   (`docs/lots/a-venir/prendre-au-stock-plan.md`) marked as done, the lot's
   `decisions.md` completed (release).

## Release notes (draft)

To be pasted into the GitHub release `v2.2.0`. Simple Markdown, written for
the user (`docs/reference/deploiement.md`, “Notes de release dans
l'application”).

```markdown
## What's new

- **Import a deck with your own cards.** When you import a VDB deck, a form shows, card by card, the available copies in your collection, storage place by storage place. Nothing is ticked in advance: raise the counters, or “Take all from Unsorted”. What you do not take goes in as a proxy, as before. A card taken from a binder or a box moves to “Unsorted”.
- **Update from VDB and serve the additions.** The change form offers the available copies for added cards and increased quantities, and the change list says what comes from the collection.
- **Take from stock.** On a deck that plays proxies, this button replaces its proxies in one go with the available copies in the collection, in any language or set. When no proxy is left, the permission is removed. The same button exists in the detail of a card, for that card alone.
- **Replace a proxy with a card from the collection.** In the detail of a card that plays proxies, copies from stock replace a proxy instead of adding a card to the deck. “Add to my collection” replaces “One more proxy”, for a card you have just acquired.
- **Owned and proxy made readable.** A line that mixes owned cards and proxies is shown on two rows, each with its own “Remove from deck”.

Everything works offline. If another device has taken the same cards in the meantime, the line stays as a proxy instead of disappearing, whether the cards come from the import, from “Take from stock” or from a simple addition to the deck: the deck loses no card, and the Synchronisation screen reports the refused take, which you can discard. In a deck that does not allow proxies, a refused addition is removed, as before.

No data changes, no migration.

**Full history**: https://github.com/Spigushe/gurchon-hall/compare/v2.1.0...v2.2.0
```
