import type { Catalog } from "../../types";

export default {
  // Deck legality (mirrors deck_issues)
  cryptGroupsIncompatible: "Incompatible crypt groups: {groups}. At most two consecutive groups (G1+G2, G2+G3…), “Any” aside.",
  libraryTooSmall: {
    one: "Library too small: {count} card, {limit} minimum.",
    other: "Library too small: {count} cards, {limit} minimum.",
  },
  libraryTooLarge: {
    one: "Library too large: {count} card, {limit} maximum.",
    other: "Library too large: {count} cards, {limit} maximum.",
  },
  cryptTooSmall: {
    one: "Crypt too small: {count} card, {limit} minimum.",
    other: "Crypt too small: {count} cards, {limit} minimum.",
  },
  bannedCards: {
    one: "Banned card: {cards}.",
    other: "Banned cards: {cards}.",
  },
  notYetLegalCards: {
    one: "Card not yet legal: {cards}.",
    other: "Cards not yet legal: {cards}.",
  },

  // Championship refusals (lent cards, proxies)
  thisDeck: "This deck",
  lentDeck: {
    one: "{deck} has {count} lent card during the tournament: it cannot be played in a national championship, a Grand Prix or a continental championship while the card is on loan (with a proxy in its place, it would not be allowed).",
    other: "{deck} has {count} lent cards during the tournament: it cannot be played in a national championship, a Grand Prix or a continental championship while they are on loan (with proxies in their place, it would not be allowed).",
  },
  proxyDeck: {
    one: "{deck} plays {count} proxy card during the tournament: proxies are not allowed in a national championship, a Grand Prix or a continental championship (VEKN 4.5). A borrowed card only counts as real if it is in the deck from the first to the last day of the tournament.",
    other: "{deck} plays {count} proxy cards during the tournament: proxies are not allowed in a national championship, a Grand Prix or a continental championship (VEKN 4.5). A borrowed card only counts as real if it is in the deck from the first to the last day of the tournament.",
  },
  refusalQuantity: "\\d+ (?:lent|proxy) cards?(?= during the tournament)",
  tournamentIssue: "Tournament “{name}”: {issue}",

  // Loans refused locally
  dueBeforeLoan: "The expected return date is before the day of the loan.",
  returnBeforeLoan: "A return is before the day of the loan.",
  noLoanToMe: "You cannot lend to “Me”: choose another person from the address book.",
  lendingDeckMissing: "This deck is not on this device: it cannot lend cards.",
  notEnoughInDeck: {
    one: "The deck only has {count} real owned copy of this card that is not lent (a borrowed card cannot be lent): {wanted} requested.",
    other: "The deck only has {count} real owned copies of this card that are not lent (a borrowed card cannot be lent): {wanted} requested.",
  },
  storageMissing: "This storage does not exist on this device.",
  notEnoughAvailable: "Not enough available copies: {wanted} to lend, {free} available in this storage place.",
  borrowedHasNoStorage: "A borrowed card does not go into any storage place: it can only serve a deck.",
  borrowingDeckGone: "This deck is not on this device (deleted?): it cannot receive a borrowed card.",
  borrowingDeckArchived: "Deck {name} is archived: unarchive it before putting a borrowed card in it.",
  notEnoughProxies: {
    one: "Deck {name} only has {count} proxy of this printing to replace: {wanted} borrowed requested.",
    other: "Deck {name} only has {count} proxies of this printing to replace: {wanted} borrowed requested.",
  },
  loanMissing: "This loan is not on this device.",
  lineNotInLoan: "This line is not part of the loan.",
  returnExceeds: {
    one: "{count} copy returned for {outstanding} still on loan.",
    other: "{count} copies returned for {outstanding} still on loan.",
  },

  // Borrowed cards and concurrent loan changes
  staleLoan: {
    one: "This loan has changed since this edit was prepared, for example through a return entered on another device. Line that changed: {lines}. Nothing is written: reread the loan in “My loans” and make the edit again.",
    other: "This loan has changed since this edit was prepared, for example through a return entered on another device. Lines that changed: {lines}. Nothing is written: reread the loan in “My loans” and make the edit again.",
  },
  sourceNotFound: "source not found",
  sourceDeck: "deck {name}",
  sourceNoDeck: "no deck",
  sourceStorage: "storage {name}",
  unsortedStorage: "Unsorted",
  borrowMissing: "This borrowing is not on this device.",
  borrowCountInvalid: "The number of borrowed cards is a whole number, 1 or more.",
  notEnoughUnserved: {
    one: "This borrowing only has {count} copy of this printing without a deck: {asked} requested.",
    other: "This borrowing only has {count} copies of this printing without a deck: {asked} requested.",
  },
  borrowingDeckMissing: "This deck is not on this device: it cannot receive a borrowed card.",
  unknownCard: "card {id}",
  unknownSet: "set {id}",

  // Changing the printing of a deck line
  transferFromDeckStorage: "Copies already in the deck's storage cannot be moved.",
  transferCountInvalid: "A transfer carries a whole number of copies, at least one.",
  storageNotEnough: "This storage does not have enough available copies of this printing.",
  deckMissing: "This deck is not on this device.",
  unarchiveToReprint: "Unarchive the deck to change a card's printing.",
  printingNotInDeck: "This card is not in the deck in this printing.",
  samePrinting: "The new printing is the one the line already has.",
  reprintTooMany: {
    one: "Cannot change {count} copy: the line has {held} of this part.",
    other: "Cannot change {count} copies: the line has {held} of this part.",
  },
  proxyNeedsNoTransfer: "A proxy part needs no transfer.",
  printingNotEnough: "Not enough available copies of this printing.",

  // Deck and game writes
  gameTableUnknown: "The table of this game is not known on this device: it cannot be edited.",
  acquiredNotInteger: "The number of acquired copies is zero or a positive whole number.",
  acquiredTooMany: {
    one: "Acquiring {count} copy exceeds the {added} actually added to the line.",
    other: "Acquiring {count} copies exceeds the {added} actually added to the line.",
  },
  unarchiveToUpdate: "Unarchive the deck to update it.",
  cardNotInDeck: "This card is not in the deck.",
  convertTooMany: {
    one: "Cannot convert {count} proxy: the line has {held}.",
    other: "Cannot convert {count} proxies: the line has {held}.",
  },
  storageNumbered: "Storage #{id}",
  storageUnnamed: "Storage",

  // Refresh and sync failures
  noNetwork: "offline",
  refreshStepError: "{step}: {error}",
  settledDuringRead: "a sync settled operations during the read",
  refreshTimeout: "refresh: no answer after {ms} ms",
  catalogTimeout: "catalogue: no answer after {ms} ms",
  readAuthRequired: "{request}: sign-in required",
  readHttpError: "{request}: HTTP {status}",
  stockNotFiled: "GET /stock: the server does not file the collection (storage places missing)",
  operationRefused: "Operation refused by the server.",
  incompleteResponse: {
    one: "Incomplete response: {count} operation without a verdict.",
    other: "Incomplete response: {count} operations without a verdict.",
  },
  fieldError: "{field}: {error}",
  listSeparator: "; ",
  batchRefused: "Batch refused (422).",
  authRequired: "Sign-in required.",
  unexpectedResponse: "Unexpected response from the server.",
  networkUnavailable: "Network unavailable.",

  // Tutorial titles
  tutorialDiscover: "Discover the app",
  tutorialAddCard: "Add a card to your collection",
  tutorialScan: "Scan cards",
} satisfies Catalog;
