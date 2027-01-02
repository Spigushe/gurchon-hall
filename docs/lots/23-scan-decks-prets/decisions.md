# Decisions: Lot 23, card scan for decks and loans

> Status: in progress, opened on 1 January 2027 at the user's request; scope settled that day, no code yet
> Lot: 23 (v2.10.0), item 32 of the v2 roadmap, on branch `feat/scan-decks-loans`
> See also: [plan.md](plan.md), [Lot 22](../22-card-scan/decisions.md), [Lot 14b](../14b-prets/decisions.md), [Lot 17](../17-manques-assemblage/decisions.md), [../../roadmap-v2.md](../../roadmap-v2.md)

Since v2.9.0, a scanned card can only join the Collection. This lot lets it go to a deck or to a
loan. The user settled D1 to D26 on 1 January 2027, then D27 to D34 the next day, in answer to
questions asked before any interface code.

## Readings

- **D1, each target has its own list.** The scan is opened from a deck or a loan, and its readings
  wait there. “Scans to review” keeps those of the Collection.
- **D2, the sure readings of a deck or a loan can be confirmed together**, with one button. Those
  whose card, set or language is uncertain are answered one by one. In the Collection, D3 of Lot 22
  still holds: one answer per card.
- **D3, one line per photo.** Three copies of a card make three lines.
- **D4, the target follows the account.** A deck scanned on the phone can be confirmed on the
  computer, so the server keeps the target with the reading.
- **D5, the study takes these photos under the rules of Lot 22** (same draw, same setting), without
  any mention of the deck or the loan. On 2 January 2027, the user confirmed it for **all** photos, returns and
  checklist included: one correction in two, one validation in three.
- **D25, readings whose target is deleted are deleted too**, photos included, on the whole account.
- **D27, a reading is sure when its name, set and language all are** (rule chosen by the user among
  three that were measured, 2 January 2027):
  - name: the first card leads the second by 0.10 or more;
  - language: read on the card, never the default English;
  - set: the card has a single printing, or its set symbol or its year is read and a single printing
    fits what was read.

  On the 180 study photos, 110 readings are sure (61%) and 107 of them are entirely right (97.3%);
  the three errors are about the set. Measurement in the
  [study](../a-venir/card-scan-etude.md).
- **D28, an archived target is locked** (2 January 2027). No scan can be started for an archived deck or a
  fully returned loan, and its waiting readings cannot be confirmed. They stay visible, can be
  deleted, and go after 7 days like the others; unarchiving the deck unlocks them.

## Decks

- **D6, four uses**: fill an existing deck, create a deck, replace proxies, tick the assembly
  checklist.
- **D7, a new deck gets its name first.** The current form creates it empty, then opens the scan. An
  interrupted scan resumes in that deck.
- **D8, a setting above the list says where the cards come from**: “already in my collection”, the
  default, or “new cards”, which all join the Collection.
- **D9, with “already in my collection”, the deck takes a free copy of the same printing** from
  “Unsorted” first, otherwise from the only storage place that has one. If several have one, the
  reading waits for a choice.
- **D10, without a free copy, the card joins the Collection and the deck**: the person has it in hand.
- **D11, a scanned card replaces a proxy of the same card first**, even of another set or language,
  and the deck takes the printing that was scanned. Once no proxy is left, the card is added.
- **D12, a box of the checklist is ticked as soon as the card is read**, whatever its language and
  set. Cards that are not in the deck, or not recognised, are listed apart. What the ticks change in the
  deck is in D29, which replaces the first version of this rule (“the deck and the Collection do not
  change”).
- **D13, ticks are kept on the device, per deck**, made by hand or by the scan, with an “Untick all”
  button. Until now they were lost on leaving the page. The ticks stay on the device; the readings behind them
  follow the account (D4).
- **D29, the boxes ticked by the scan update the deck** with the set and the language that were read (2 January
  2027, at the user's request). The box is ticked as soon as the card is read; one button, “Update the deck”,
  applies the sure readings, and the others are answered one by one. A box ticked by hand carries no
  printing and changes nothing.
- **D30, a card already in the deck in another set or language asks for a confirmation**, even if the reading is
  sure. The card read takes the place of the recorded copy, which goes back to “Unsorted”.
- **D31, a card that is not in the deck, or read in excess, is set apart** with an “Add to the deck” button.
- **D32, a card put in a deck leaves its storage place, and goes back to “Unsorted” when it leaves the deck.** The
  user recalled this existing rule; a card scanned for a deck follows it.
- **D34, the ticks are only visual, the scanned cards prevail** (2 January 2027). Unticking a box, or “Untick all”,
  leaves its reading waiting and changes nothing in what “Update the deck” applies. Deleting a reading unticks
  its box.

## Loans

- **D14, four uses**: lend, borrow, record a return, add cards to a running loan or borrowing.
- **D15, the person comes first**, with the direction and the date, then the scan. The loan is saved
  with the first confirmation, with its cards.
- **D16, the source of a lent card is taken if there is only one.** With several, storage places or
  decks, the reading waits for a choice and proposes none.
- **D17, a card to lend that has no free copy joins the Collection, in “Unsorted”, then is
  lent.** A message says so, and the reading is not part of the sure ones.
- **D18, a borrowing can serve a deck**: “For a deck” is chosen above the list, no deck by default,
  and can be changed on each reading.
- **D19, a return is scanned from its loan.** Cards that are not in that loan are pointed out.
- **D20, a returned card read in another set or language is proposed for the line of the same card**,
  and needs an answer. Confirming it returns the printing recorded in the loan.
- **D26, a loan prepared and never confirmed is deleted after 7 days**, like the photos.
- **D33, confirmed on the mock-up** (2 January 2027): the scan opens from a round button next to “Add cards” on a
  deck, and from a button in the forms of a loan and of a return; a prepared loan lasts 7 days or until its
  last photo expires, and its person cannot be deleted meanwhile; without a proxy to replace, a borrowed card
  joins a deck only if the deck allows proxies; the day of a return is today and can be changed above the
  list; two lines of a loan with the same printing and different sources make the return wait for a choice.

## Delivery

- **D21, one lot, v2.10.0**: the common base, then decks, then loans, on one branch and in one release.
- **D22, Lot 16 (import of a VDB collection) is dropped**, and v2 stays open: no last version is
  announced (V28 of [roadmap-v3.md](../../roadmap-v3.md)).
- **D23, the user approves a mock-up**, mobile and desktop, before the interface is coded.
- **D24, the scan stays in beta.** The help article “Scan cards” covers decks and loans in the five
  languages; the guided tour does not change.
