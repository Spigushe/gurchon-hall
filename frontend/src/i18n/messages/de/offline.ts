import type { Translation } from "../../types";
import type en from "../en/offline";

export default {
  // Deck legality (mirrors deck_issues)
  cryptGroupsIncompatible: "Unvereinbare Kryptagruppen: {groups}. Höchstens zwei aufeinanderfolgende Gruppen (G1+G2, G2+G3…), „Any“ ausgenommen.",
  libraryTooSmall: {
    one: "Bibliothek zu klein: {count} Karte, mindestens {limit}.",
    other: "Bibliothek zu klein: {count} Karten, mindestens {limit}.",
  },
  libraryTooLarge: {
    one: "Bibliothek zu groß: {count} Karte, höchstens {limit}.",
    other: "Bibliothek zu groß: {count} Karten, höchstens {limit}.",
  },
  cryptTooSmall: {
    one: "Krypta zu klein: {count} Karte, mindestens {limit}.",
    other: "Krypta zu klein: {count} Karten, mindestens {limit}.",
  },
  bannedCards: {
    one: "Verbotene Karte: {cards}.",
    other: "Verbotene Karten: {cards}.",
  },
  notYetLegalCards: {
    one: "Noch nicht legale Karte: {cards}.",
    other: "Noch nicht legale Karten: {cards}.",
  },

  // Championship refusals (lent cards, proxies)
  thisDeck: "Dieses Deck",
  lentDeck: {
    one: "{deck} hat {count} verliehene Karte während des Turniers: Es kann weder bei einer nationalen Meisterschaft noch bei einem Grand Prix oder einer Kontinentalmeisterschaft gespielt werden, solange sie verliehen ist (mit einem Proxy an ihrer Stelle wäre es nicht zugelassen).",
    other: "{deck} hat {count} verliehene Karten während des Turniers: Es kann weder bei einer nationalen Meisterschaft noch bei einem Grand Prix oder einer Kontinentalmeisterschaft gespielt werden, solange sie verliehen sind (mit Proxies an ihrer Stelle wäre es nicht zugelassen).",
  },
  proxyDeck: {
    one: "{deck} spielt {count} Proxy-Karte während des Turniers: Proxies sind weder bei einer nationalen Meisterschaft noch bei einem Grand Prix oder einer Kontinentalmeisterschaft zugelassen (VEKN 4.5). Eine ausgeliehene Karte zählt nur dann als echt, wenn sie vom ersten bis zum letzten Turniertag im Deck ist.",
    other: "{deck} spielt {count} Proxy-Karten während des Turniers: Proxies sind weder bei einer nationalen Meisterschaft noch bei einem Grand Prix oder einer Kontinentalmeisterschaft zugelassen (VEKN 4.5). Eine ausgeliehene Karte zählt nur dann als echt, wenn sie vom ersten bis zum letzten Turniertag im Deck ist.",
  },
  refusalQuantity: "\\d+ (?:verliehene|Proxy-)[ ]?Karten?(?= während des Turniers)",
  tournamentIssue: "Turnier „{name}“: {issue}",

  // Loans refused locally
  dueBeforeLoan: "Das geplante Rückgabedatum liegt vor dem Tag der Leihe.",
  returnBeforeLoan: "Eine Rückgabe liegt vor dem Tag der Leihe.",
  noLoanToMe: "An „Ich“ kann man nichts verleihen: wähle eine andere Person aus dem Adressbuch.",
  lendingDeckMissing: "Dieses Deck ist nicht auf diesem Gerät: Es kann keine Karten verleihen.",
  notEnoughInDeck: {
    one: "Das Deck hat nur {count} echtes, nicht verliehenes Exemplar dieser Karte im Besitz (eine ausgeliehene Karte wird nicht verliehen): {wanted} angefragt.",
    other: "Das Deck hat nur {count} echte, nicht verliehene Exemplare dieser Karte im Besitz (eine ausgeliehene Karte wird nicht verliehen): {wanted} angefragt.",
  },
  storageMissing: "Diese Ablage gibt es auf diesem Gerät nicht.",
  notEnoughAvailable: "Nicht genug verfügbare Exemplare: {wanted} zu verleihen, {free} in dieser Ablage verfügbar.",
  borrowedHasNoStorage: "Eine ausgeliehene Karte kommt in keine Ablage: Sie kann nur in einem Deck verwendet werden.",
  borrowingDeckGone: "Dieses Deck ist nicht auf diesem Gerät (gelöscht?): Es kann keine ausgeliehene Karte aufnehmen.",
  borrowingDeckArchived: "Das Deck {name} ist archiviert: Hole es aus dem Archiv, bevor du eine ausgeliehene Karte hineinlegst.",
  notEnoughProxies: {
    one: "Das Deck {name} hat nur {count} Proxy dieses Drucks zu ersetzen: {wanted} ausgeliehene Karten angefragt.",
    other: "Das Deck {name} hat nur {count} Proxies dieses Drucks zu ersetzen: {wanted} ausgeliehene Karten angefragt.",
  },
  loanMissing: "Diese Leihe ist nicht auf diesem Gerät.",
  lineNotInLoan: "Diese Zeile gehört nicht zur Leihe.",
  returnExceeds: {
    one: "{count} Exemplar zurückgegeben, aber nur {outstanding} noch verliehen.",
    other: "{count} Exemplare zurückgegeben, aber nur {outstanding} noch verliehen.",
  },

  // Borrowed cards and concurrent loan changes
  staleLoan: {
    one: "Diese Leihe hat sich geändert, seit diese Änderung vorbereitet wurde, zum Beispiel durch eine Rückgabe, die auf einem anderen Gerät erfasst wurde. Geänderte Zeile: {lines}. Nichts wird gespeichert: Sieh dir die Leihe unter „Meine Leihen“ erneut an und wiederhole die Änderung.",
    other: "Diese Leihe hat sich geändert, seit diese Änderung vorbereitet wurde, zum Beispiel durch eine Rückgabe, die auf einem anderen Gerät erfasst wurde. Geänderte Zeilen: {lines}. Nichts wird gespeichert: Sieh dir die Leihe unter „Meine Leihen“ erneut an und wiederhole die Änderung.",
  },
  sourceNotFound: "Quelle nicht gefunden",
  sourceDeck: "Deck {name}",
  sourceNoDeck: "ohne Deck",
  sourceStorage: "Ablage {name}",
  unsortedStorage: "Unsortiert",
  borrowMissing: "Diese Ausleihe ist nicht auf diesem Gerät.",
  borrowCountInvalid: "Die Anzahl der ausgeliehenen Karten ist eine ganze Zahl, 1 oder mehr.",
  notEnoughUnserved: {
    one: "Diese Ausleihe hat nur {count} Exemplar dieses Drucks ohne Deck: {asked} angefragt.",
    other: "Diese Ausleihe hat nur {count} Exemplare dieses Drucks ohne Deck: {asked} angefragt.",
  },
  borrowingDeckMissing: "Dieses Deck ist nicht auf diesem Gerät: Es kann keine ausgeliehene Karte aufnehmen.",
  unknownCard: "Karte {id}",
  unknownSet: "Edition {id}",

  // Changing the printing of a deck line
  transferFromDeckStorage: "Exemplare aus der Ablage des Decks werden nicht umgelagert.",
  transferCountInvalid: "Eine Umlagerung umfasst eine ganze Anzahl von Exemplaren, mindestens eines.",
  storageNotEnough: "Diese Ablage hat nicht genug verfügbare Exemplare dieses Drucks.",
  deckMissing: "Dieses Deck ist nicht auf diesem Gerät.",
  unarchiveToReprint: "Hole das Deck aus dem Archiv, um den Druck einer Karte zu ändern.",
  printingNotInDeck: "Diese Karte ist nicht in diesem Druck im Deck.",
  samePrinting: "Der neue Druck ist derselbe wie der der Zeile.",
  reprintTooMany: {
    one: "{count} Exemplar kann nicht geändert werden: Die Zeile enthält {held} dieses Anteils.",
    other: "{count} Exemplare können nicht geändert werden: Die Zeile enthält {held} dieses Anteils.",
  },
  proxyNeedsNoTransfer: "Ein Proxy-Anteil braucht keine Umlagerung.",
  printingNotEnough: "Nicht genug verfügbare Exemplare dieses Drucks.",

  // Deck and game writes
  gameTableUnknown: "Der Tisch dieser Partie ist auf diesem Gerät nicht bekannt: Er kann nicht geändert werden.",
  acquiredNotInteger: "Die Anzahl der erworbenen Exemplare ist null oder eine positive ganze Zahl.",
  acquiredTooMany: {
    one: "Der Erwerb von {count} Exemplar übersteigt die {added} tatsächlich zur Zeile hinzugefügten.",
    other: "Der Erwerb von {count} Exemplaren übersteigt die {added} tatsächlich zur Zeile hinzugefügten.",
  },
  unarchiveToUpdate: "Hole das Deck aus dem Archiv, um es zu aktualisieren.",
  cardNotInDeck: "Diese Karte ist nicht im Deck.",
  convertTooMany: {
    one: "{count} Proxy kann nicht umgewandelt werden: Die Zeile enthält {held}.",
    other: "{count} Proxies können nicht umgewandelt werden: Die Zeile enthält {held}.",
  },
  storageNumbered: "Ablage Nr. {id}",
  storageUnnamed: "Ablage",

  // Refresh and sync failures
  noNetwork: "offline",
  refreshStepError: "{step}: {error}",
  settledDuringRead: "eine Synchronisierung hat während des Lesens Vorgänge abgeschlossen",
  refreshTimeout: "Aktualisierung nach {ms} ms ohne Antwort",
  catalogTimeout: "Katalog nach {ms} ms ohne Antwort",
  readAuthRequired: "{request}: Anmeldung erforderlich",
  readHttpError: "{request}: HTTP {status}",
  stockNotFiled: "GET /stock: Der Server ordnet die Sammlung nicht (Ablagen fehlen)",
  operationRefused: "Vorgang vom Server abgelehnt.",
  incompleteResponse: {
    one: "Unvollständige Antwort: {count} Vorgang ohne Ergebnis.",
    other: "Unvollständige Antwort: {count} Vorgänge ohne Ergebnis.",
  },
  fieldError: "{field}: {error}",
  listSeparator: "; ",
  batchRefused: "Paket abgelehnt (422).",
  authRequired: "Anmeldung erforderlich.",
  unexpectedResponse: "Unerwartete Antwort vom Server.",
  networkUnavailable: "Netzwerk nicht verfügbar.",

  // Tutorial titles
  tutorialDiscover: "Die App kennenlernen",
  tutorialAddCard: "Eine Karte zur Sammlung hinzufügen",
  tutorialScan: "Karten scannen",
} satisfies Translation<typeof en>;
