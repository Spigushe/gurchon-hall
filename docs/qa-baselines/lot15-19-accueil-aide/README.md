# Lot 15 and Lot 19: screenshots of the guided home page, help and tutorials

> Status: snapshot of 2026-12-27, on the branch `feat/accueil-guide`
> Lot: 15 (home page) and 19 (help centre, tutorials)
> See also: [Lot 19 decisions](../../lots/19-aide-utilisateur/decisions.md), [Lot 15 decisions](../../lots/15-accueil/decisions.md)

Seven screens at 390 × 844 (`mobile-390x844/`) and at 1440 × 900 (`desktop-1440x900/`),
for a new account: home page at first launch with the tour offer,
help centre, two steps of the “Discover the app” tour, an article, two
steps of the “Add a card to your collection” tour (adding sheet open).

Taken with Chromium on the development server, against a throwaway database
migrated to `d4b7e2a91c6f`, the ten-card catalogue of `backend/tests/fixtures` and
a test account, without a service worker. No element of `backend/vtes.db`.

To be read with two reservations: `01-accueil-premier-lancement.png` is a full-page
screenshot, so the phone's fixed tab bar ends up in the
middle of the page, which it does not do on screen; and `05-article-ma-collection.png`
shows “Replay the guided tour” on desktop, the tour having been finished before in the
same session, and “Start the guided tour” on the phone.
