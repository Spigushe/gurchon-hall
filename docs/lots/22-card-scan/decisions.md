# Decisions: Lot 22, card scan in beta

> Status: opened on 31 December 2026 at the user's request; delivered in v2.9.0, in production since 1 January 2027
> Lot: 22, on branch `feat/lot-22-card-scan` (PR #121 merged as `42c9ceb`)
> See also: [study of the recognition](../a-venir/card-scan-etude.md), [card-scan/README.md](../../../card-scan/README.md), [offline layer](../../../frontend/src/offline/README.md), [../../reference/sync.md](../../reference/sync.md), "Card scan"

Cards are photographed one after the other, read on the device, then validated or corrected one by
one in the Collection. The recognition had been studied since 12 December 2026 in `card-scan/`, with
a temporary collection page kept out of this branch. This file states the rules in force; the
measurements and the trials set aside are in the study.

## Decided by the user

**Scanning**

- **D1, a beta open to every account.** There is no scan without a Gurchon Hall account.
- **D2, cards are scanned in a burst**, and the reading stays on the device, whatever screen is open.
- **D3, nothing enters the collection without an answer.** Each reading waits in “Scans to review”,
  under “My loans”. There is no “validate all”. Validating or correcting adds **one** copy, in the
  storage place chosen above the list.
- **D4, English, French and Spanish are read.** When the language is not found, English, always. The
  Tesseract models are `eng` and `fra`; Spanish cards are recognised by their translated texts.
  Spanish has not been tested on real photos: it ships anyway, and the help says so.
- **D5, set symbols are part of the scan**, under the Dark Pack notice.
- **D6, promos missing from krcg** come from a local complement of `import_catalog.py`, which gives
  way to krcg once it has them. A “Promo” set is never proposed by default unless it is the card's only
  one. The images krcg lacks are downloaded and cropped on the server, never put in the repository.
- **D7, “Scan cards” follows “Add a card”** in the Collection, with the shortcut `S`.

- **D16, a guided tour, “Scan cards”**, started from the help, next to the article of the same name. It takes no
  photo and saves nothing. The tour “Discover the app” always starts from the home page and shows the
  scan too, in nine steps; from the second on, each step opens the screen it talks about.
- **D18, a refused camera is said, and only the person closes the burst.** The message stays until it is
  closed; then the burst button gives way to a line saying that the mode exists once the camera is
  allowed. The button returns with the permission. The camera turns off when the application is
  hidden and opens again on return.

**Catalogue**

- **D17, a new catalogue reaches devices by itself.** After an import that changes something, each device
  downloads the whole catalogue again in the background, at its next refresh. The old copy serves
  until then.

**Photos waiting for an answer**

- **D8, they are on the server, tied to the account**, and visible from its other devices. They are
  deleted once answered, and after 7 days at most, recognised or not.
- **D9, signing out erases no scan.** Photos not sent yet stay on the device and leave at the next
  sign-in of the same account.
- **D10, limits**: 200 waiting scans per account, 5 GiB for all the photos together.

**Study set**

- **D11, sharing is on by default, after a message.** The first time the person opens the scan, they answer
  “Got it” or “Don't share”; closed without an answer, the message returns at the next opening. Nothing goes to the study before that answer, which is stored on the account and can
  be changed on the Account screen.
- **D12, the server draws**: one correction in two, one validation in three. A scan deleted by its
  owner never joins the study.
- **D13, no link to the account**, except when the card, the language and the set were all wrong and the
  photo was drawn: the application then asks whether the person agrees to be contacted, for that
  photo only.
- **D14, study photos are kept as long as the study lasts.** Those given by users never go into a git
  repository. The 180 photos taken for the study are in the private repository `card-scan-corpus`
  and are imported without touching any collection.
- **D15, `#/etude` is open to the roles `tester` and `admin`.** A tester sees their own photos, an
  administrator sees them all. It takes, straightens and labels photos. The lens and straightening
  data are shown there and nowhere else.

## Set while building

- **A1, a scan has its own operations** (`scan.confirm`, `scan.delete`, `account.set_scan_sharing`).
  `stock.upsert` sets a quantity, whereas two scans of the same card must count for two. A scan is
  closed once only: of two devices that answer, one adds the card, the other gets
  `scan_already_handled`.
- **A2, photos are sent outside the `/sync` queue**, one at a time. A photo that fails never holds back a
  game or a deck.
- **A3, scans have their own IndexedDB database**, `<account's database>-scans`. The mirror keeps its
  Dexie version.
- **A4, the files that read cards stay out of the precache**: about 10 MB, served by the application
  itself and downloaded at first use, then kept for offline use.
- **A5, the date is not a link either.** In the study, a photo carries a day, not a time, and the sync
  journal names neither the scan nor the card. The server strips the metadata of every image, GPS
  position included.
- **A6, photos are files, outside the database and its backups.** A backup would keep a photo its owner has
  discarded.
- **A7, when no card stands out, the title is read again** with more contrast (Mister Schwartz, missed on
  a sharp photo).

- **A8, the version of the catalogue is the fingerprint of what devices download** (`GET /cartes/version`,
  R26). Replaying the same import keeps it; a changed card, or a new field in the route, changes it. The
  device keeps the version read before the cards: an import that lands during a download leads to one more.
  After a failure, it waits 15 minutes before trying again, without a message.

## Measurements

On a PC, with the 180 study photos: the right card comes first 171 times and is among the first three 174
times. Measured with the previous reading of the title, the right set came first for 145 of the 169
cards found. On 1 January 2027, the user scanned two bursts, of 8 then 7 cards, on a phone over the local
network: the camera and the review list worked. The burst feels a little slow and is left as it is for
the beta.

## Known limits

- Reading time and memory have not been measured on a phone, and nothing has been tried on an iPhone.
- The end-to-end tests read drawn cards: they prove that the chain works. The success rate is measured
  by the bench.
- A photo given without agreeing to be contacted cannot be withdrawn: nothing links it to its author. The
  application says so next to the setting.
- No link to the account does not make a photo anonymous for certain. With few users, a rare phone
  model can point to someone, and a photo can show more than the card. The nginx logs hold the IP
  address and time of each request; how long the VPS keeps them has not been checked.
- Sharing on by default has not been reviewed by a lawyer.
- Labels that come from users are not reread: a validation made too fast becomes a wrong label. An
  administrator can correct it.
- The Spanish, German and Brazilian texts have not been read by a native speaker.

## Going live (1 January 2027)

Release `v2.9.0`, tag on `42c9ceb`; copy taken just before,
`vtes-avant-deploiement-20270101T210257Z.db`. Read right after: head R26, integrity and foreign keys
correct, the same number of accounts, collection lines, decks, games and journal rows as in the copy,
93 more printings, the 71 promo images downloaded (one opened through the API), and the catalogue version written by the import.

## Acceptance, before merging

On `gurchon-staging.spigushe.com` with a phone, never in production:

1. Sign in, then open the scan: the message about the study appears there only. Answer it, and find the setting on the Account screen.
2. Scan five cards in a burst, each placed on the previous one: five readings, no duplicate. Note the
   time of a reading.
3. Validate one, correct another, delete a third: the collection gets two copies, in the storage place
   chosen, and the three readings disappear.
4. Open “Scans to review” on a second device: the remaining readings are there, with their photo.
   Answer one: it disappears from the first device.
5. Cut the network, choose a photo: it is read. Validate it, then restore the network: one copy is added.
6. Refuse the camera: a message says so until it is closed, then the burst button is replaced by an
   explanation and “Choose photos” remains. Allow the camera again: the button returns.
7. Sign out with a photo not sent, then sign in again: it is still there and leaves.
8. As an administrator, open `#/etude`: some of the answered photos are there, without an account name.
9. Correct a reading whose card, language and set are all wrong until the question comes up, and accept: the
   name and address show on that photo only.
10. Turn sharing off, answer several readings: nothing new in `#/etude`.
11. Import a catalogue that differs, then reopen the application: the new card appears without pressing
    “Update”.
12. Start “Discover the app” then “Scan cards” from the help, on the phone: the first starts from the home
    page, and each step shows the right button, over the screen it talks about.

On 2027-01-01, points 1 to 9, 11 and 12 passed, point 6 after D18 and point 12 once each step of
“Discover the app” opened its own screen. Point 10 is covered by the tests of the server
(`test_nothing_is_shared_without_a_yes`).

Also before production:

- R25 and R26 on a copy of the production database: tried on 2027-01-01, on the backup of the night
  before (v2.8.0, R24). Every existing row is unchanged, the downgrade gives R24 back as long as
  nobody has answered about sharing and is refused afterwards, and the import adds 93 printings and
  117 occurrences;
- the promo images: Black Chantry publishes them itself, like those of its recent cards, so no
  separate agreement is asked for (2027-01-01);
- the new tasks of the playbook: run on staging on 2027-01-01 (commit `96c8c19`), photo folder created
  and the 71 promo images downloaded and linked. On the phone, a card took 4.4 to
  6.7 seconds to read on five photos kept by the study, and 9.5 seconds on a sixth.
