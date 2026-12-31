# Decisions: Lot 21, interface languages

> Status: opened on 31 December 2026 on the user's request; not released yet
> Lot: 21, on branch `feat/i18n`; English, French, Spanish, German and Brazilian Portuguese
> See also: [../../../frontend/src/i18n/README.md](../../../frontend/src/i18n/README.md), [../../reference/sync.md](../../reference/sync.md), [../../reference/contrat-api.md](../../reference/contrat-api.md)

## Decided by the user

- **D1, English by default, existing accounts included.** A device with nothing
  stored shows English, even for an account that has only seen the application in
  French. A null account language changes nothing.
- **D2, the choice is kept on the account** (`PUT /moi/langue`, offline
  `account.set_locale`), and on the device (`gurchon:locale`) so that it applies
  before sign-in and without network.
- **D3, Portuguese is Brazilian** (`pt-BR`).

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

## Known limits

- A refusal of a whole batch (422) is translated when it is received, not when it
  is displayed.
- Choosing a language reloads the page: text typed and not saved on the Account
  or sign-in screen is lost.
- The Spanish, German and Brazilian texts have not been read by a native speaker.
- Development tools (`scripts/run.*`, `ops/`, some reports of `frontend/scripts/`) and
  the comments of the frontend code are still partly in French.
