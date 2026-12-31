# Decisions: Lot 21, interface languages

> Status: opened on 31 December 2026 on the user's request; delivered in v2.8.0, in production since 31 December 2026
> Lot: 21, on branch `feat/i18n` (PR #112 merged as `4352677`); English, French, Spanish, German and Brazilian Portuguese
> See also: [../../../frontend/src/i18n/README.md](../../../frontend/src/i18n/README.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/contrat-api.md](../../reference/contrat-api.md)

## Decided by the user

- **D1, English by default, existing accounts included.** A device with nothing
  stored shows English, even for an account that has only seen the application in
  French. A null account language changes nothing.
- **D2, the choice is kept on the account** (`PUT /moi/langue`, offline
  `account.set_locale`), and on the device (`gurchon:locale`) so that it applies
  before sign-in and without network.
- **D3, Portuguese is Brazilian** (`pt-BR`).
- **D4, the card language proposed by default is English** (it was French), and an
  account setting changes it: "Default card language", on the Account page, under
  the interface language, from which it is independent.

## Set while building

- **A1, the language is loaded before the application, a change reloads the
  page.** One chunk per language, all precached, so switching works offline.
- **A2, a choice is stored before the reload.** Signed in, the page reloads only
  once the operation is in IndexedDB. A device that refuses `localStorage` is
  told so, and neither the account nor the queue is touched.
- **A3, the account wins over the device**, unless an `account.set_locale` is
  pending or being sent. It is read at sign-in and at start-up (`GET /moi`, in
  the background).
- **A4, no reload under the user's hands.** At start-up the page reloads only if
  nothing has been touched and no entry is open; a reconnection from the banner
  never reloads, nor does a sign-in that has legacy entries to offer for
  adoption. The language is then stored for the next start.
- **A5, signed out, the choice is for the device only.** Registration sends it
  only when a language is stored on the device. The locked screen (same account
  signing in again) has no selector: the account would override it at once.
- **A6, refusals travel as codes** (`reason`, `params`, `causes`,
  `contracts/error-codes.json`) and are translated when displayed, with the
  server's English sentence as fallback. The queue keeps them as optional fields:
  no Dexie version, older rows stay readable.
- **A7, the unit suite runs in French** (`tests/setup.ts`), which keeps the
  interface that existed under test; `tests/unit/i18n` covers the other
  languages. The Playwright suites store `fr` for the same reason; the overflow
  check runs on the phone in the five languages.
- **A8, a legality verdict carries its reasons as codes** (`issue_details`, next
  to `issues`), so that the deck and tournament pages show them translated.
- **A9, the reserved storage place is shown in the interface language**
  (“Unsorted”, « Non rangé »…). Its stored name stays "Non rangé", in the
  database, the export and `/sync`, and stays the only reserved name.
- **A10, user data is never translated**: the player "Moi" created with an
  account keeps that name until the user renames it.
- **A11, where the default card language applies** (D4). Every form that proposes a
  language with nothing owned to decide: add to the collection, add a product, add a
  card to a deck, borrow a card, the search add sheet (which still starts from the
  copies owned), and the proxies of a VDB import, of an update from VDB and of a
  duplicated list. A language picked in a form wins until that form closes. Nothing
  already recorded changes.
- **A12, stored like the interface language**: `user_account.card_language`,
  nullable, a foreign key to `language`, added to R24 in place since that revision had
  not left the branch; `PUT /moi/langue-cartes` and `account.set_card_language`. Its
  foreign key is written on the column (`ADD COLUMN`), so SQLAlchemy reads it back
  without its name; the DDL has it. The
  device keeps it in its local account copy, so forms follow at once and offline.
- **A13, notes from VDB compared whatever the language** (merge of v2.7.1). An import writes
  “Author: …” in the interface language of that day. “Update from VDB” recognises this line
  by the author's name, so that changing language does not make identical notes look different.

## Going live (31 December 2026)

- **Staging**: branch `feat/i18n` deployed at `9b68630`, whose files are identical to those
  of the merge commit. The user checked by hand the update of a device on v2.7.1, the
  interface language and its follow-up on a second device, the default card language, a
  change made offline, and the display in German, Spanish and Portuguese.
- **R24 tried on a copy of the production database** (backup of 18:41 UTC, 9 accounts,
  1,009 journal rows). Upgrade in under 4 seconds, no row lost or added, only the new
  columns differ, all null; schema identical to that of a new database. Downgrade then
  upgrade again gives the same data back. Once an account has a language, the downgrade is
  refused and the file is unchanged. The catalogue import replayed on it changes nothing.
- **Production**: release `v2.8.0`, tag on `4352677`; copy taken just before,
  `vtes-avant-deploiement-20261231T212745Z.db`.

## Known limits

- A refusal of a whole batch (422) is translated when it is received, not when it
  is displayed.
- Choosing a language reloads the page: text typed and not saved on the Account
  or sign-in screen is lost.
- The Spanish, German and Brazilian texts have not been read by a native speaker.
- The development tools, the playbook (`ops/`) and the workflow messages are in
  English since 31 December 2026. Two CI job names stay as they were, in case branch
  protection requires them by name. The comments of the frontend code are still partly
  in French, and so are the backup names `vtes-avant-deploiement-*` and the directory
  `ops/sauvegardes/`, which existing copies use.
- The two images of “Playing on Master of the Night” show French menus in every language;
  their description says so.
