import type { Translation } from "../../types";
import type en from "../en/offline";

export default {
  // Deck legality (mirrors deck_issues)
  cryptGroupsIncompatible: "Grupos de cripta incompatibles: {groups}. Como máximo dos grupos consecutivos (G1+G2, G2+G3…), sin contar «Any».",
  libraryTooSmall: {
    one: "Biblioteca demasiado pequeña: {count} carta, mínimo {limit}.",
    other: "Biblioteca demasiado pequeña: {count} cartas, mínimo {limit}.",
  },
  libraryTooLarge: {
    one: "Biblioteca demasiado grande: {count} carta, máximo {limit}.",
    other: "Biblioteca demasiado grande: {count} cartas, máximo {limit}.",
  },
  cryptTooSmall: {
    one: "Cripta demasiado pequeña: {count} carta, mínimo {limit}.",
    other: "Cripta demasiado pequeña: {count} cartas, mínimo {limit}.",
  },
  bannedCards: {
    one: "Carta prohibida: {cards}.",
    other: "Cartas prohibidas: {cards}.",
  },
  notYetLegalCards: {
    one: "Carta aún no legal: {cards}.",
    other: "Cartas aún no legales: {cards}.",
  },

  // Championship refusals (lent cards, proxies)
  thisDeck: "Este mazo",
  lentDeck: {
    one: "{deck} tiene {count} carta prestada durante el torneo: no puede jugarse en un campeonato nacional, un Grand Prix ni un campeonato continental mientras esté prestada (con un proxy en su lugar no sería admitido).",
    other: "{deck} tiene {count} cartas prestadas durante el torneo: no puede jugarse en un campeonato nacional, un Grand Prix ni un campeonato continental mientras estén prestadas (con proxies en su lugar no sería admitido).",
  },
  proxyDeck: {
    one: "{deck} juega {count} carta proxy durante el torneo: los proxies no se admiten en un campeonato nacional, un Grand Prix ni un campeonato continental (VEKN 4.5). Una carta tomada prestada solo cuenta como real si está en el mazo desde el primer hasta el último día del torneo.",
    other: "{deck} juega {count} cartas proxy durante el torneo: los proxies no se admiten en un campeonato nacional, un Grand Prix ni un campeonato continental (VEKN 4.5). Una carta tomada prestada solo cuenta como real si está en el mazo desde el primer hasta el último día del torneo.",
  },
  refusalQuantity: "\\d+ cartas? (?:prestadas?|proxy)(?= durante el torneo)",
  tournamentIssue: "Torneo «{name}»: {issue}",

  // Loans refused locally
  dueBeforeLoan: "La fecha de devolución prevista es anterior al día del préstamo.",
  returnBeforeLoan: "Una devolución es anterior al día del préstamo.",
  noLoanToMe: "No se presta a «Yo»: elige otra persona de la agenda.",
  lendingDeckMissing: "Este mazo no está en este dispositivo: no puede prestar cartas.",
  notEnoughInDeck: {
    one: "El mazo solo tiene {count} copia real en propiedad sin prestar de esta carta (una carta tomada prestada no se presta): {wanted} solicitadas.",
    other: "El mazo solo tiene {count} copias reales en propiedad sin prestar de esta carta (una carta tomada prestada no se presta): {wanted} solicitadas.",
  },
  storageMissing: "Esta ubicación no existe en este dispositivo.",
  notEnoughAvailable: {
    one: "No hay suficientes copias disponibles: {wanted} por prestar, {free} disponible en esta ubicación.",
    other: "No hay suficientes copias disponibles: {wanted} por prestar, {free} disponibles en esta ubicación.",
  },
  borrowedHasNoStorage: "Un préstamo recibido no se guarda en ninguna ubicación: solo puede servir a un mazo.",
  borrowingDeckGone: "Este mazo no está en este dispositivo (¿eliminado?): no puede recibir una carta tomada prestada.",
  borrowingDeckArchived: "El mazo {name} está archivado: desarchívalo antes de meter en él una carta tomada prestada.",
  notEnoughProxies: {
    one: "El mazo {name} solo tiene {count} proxy de esta impresión por sustituir: {wanted} cartas tomadas prestadas solicitadas.",
    other: "El mazo {name} solo tiene {count} proxies de esta impresión por sustituir: {wanted} cartas tomadas prestadas solicitadas.",
  },
  loanMissing: "Este préstamo no está en este dispositivo.",
  lineNotInLoan: "Esta línea no está en el préstamo.",
  returnExceeds: {
    one: "{count} copia devuelta para {outstanding} aún en préstamo.",
    other: "{count} copias devueltas para {outstanding} aún en préstamo.",
  },

  // Borrowed cards and concurrent loan changes
  staleLoan: {
    one: "Este préstamo ha cambiado desde que se preparó esta modificación, por ejemplo por una devolución anotada en otro dispositivo. Línea que ha cambiado: {lines}. No se escribe nada: revisa el préstamo en «Mis préstamos» y repite la modificación.",
    other: "Este préstamo ha cambiado desde que se preparó esta modificación, por ejemplo por una devolución anotada en otro dispositivo. Líneas que han cambiado: {lines}. No se escribe nada: revisa el préstamo en «Mis préstamos» y repite la modificación.",
  },
  sourceNotFound: "origen no encontrado",
  sourceDeck: "mazo {name}",
  sourceNoDeck: "sin mazo",
  sourceStorage: "ubicación {name}",
  unsortedStorage: "Sin ordenar",
  borrowMissing: "Este préstamo recibido no está en este dispositivo.",
  borrowCountInvalid: "El número de cartas tomadas prestadas es un entero, 1 o más.",
  notEnoughUnserved: {
    one: "Este préstamo recibido solo tiene {count} copia de esta impresión sin mazo: {asked} solicitadas.",
    other: "Este préstamo recibido solo tiene {count} copias de esta impresión sin mazo: {asked} solicitadas.",
  },
  borrowingDeckMissing: "Este mazo no está en este dispositivo: no puede recibir una carta tomada prestada.",
  unknownCard: "carta {id}",
  unknownSet: "expansión {id}",

  // Changing the printing of a deck line
  transferFromDeckStorage: "Las copias de la ubicación del mazo no se transfieren.",
  transferCountInvalid: "Una transferencia lleva un número entero de copias, al menos una.",
  storageNotEnough: "Esta ubicación no tiene suficientes copias disponibles de esta impresión.",
  deckMissing: "Este mazo no está en este dispositivo.",
  unarchiveToReprint: "Desarchiva el mazo para cambiar la impresión de una carta.",
  printingNotInDeck: "Esta carta no está en el mazo con esta impresión.",
  samePrinting: "La nueva impresión es la que ya tiene la línea.",
  reprintTooMany: {
    one: "No se puede cambiar {count} copia: la línea tiene {held} de esta parte.",
    other: "No se pueden cambiar {count} copias: la línea tiene {held} de esta parte.",
  },
  proxyNeedsNoTransfer: "Una parte en proxy no requiere ninguna transferencia.",
  printingNotEnough: "No hay suficientes copias disponibles de esta impresión.",

  // Deck and game writes
  gameTableUnknown: "La mesa de esta partida no se conoce en este dispositivo: no se puede modificar.",
  acquiredNotInteger: "El número de copias adquiridas es un entero positivo o cero.",
  acquiredTooMany: {
    one: "La adquisición de {count} copia supera las {added} realmente añadidas a la línea.",
    other: "La adquisición de {count} copias supera las {added} realmente añadidas a la línea.",
  },
  unarchiveToUpdate: "Desarchiva el mazo para actualizarlo.",
  cardNotInDeck: "Esta carta no está en el mazo.",
  convertTooMany: {
    one: "No se puede convertir {count} proxy: la línea tiene {held}.",
    other: "No se pueden convertir {count} proxies: la línea tiene {held}.",
  },
  storageNumbered: "Ubicación n.º {id}",
  storageUnnamed: "Ubicación",

  // Refresh and sync failures
  noNetwork: "sin conexión",
  refreshStepError: "{step}: {error}",
  settledDuringRead: "una sincronización resolvió operaciones durante la lectura",
  refreshTimeout: "actualización sin respuesta tras {ms} ms",
  catalogTimeout: "catálogo sin respuesta tras {ms} ms",
  readAuthRequired: "{request}: es necesario iniciar sesión",
  readHttpError: "{request}: HTTP {status}",
  stockNotFiled: "GET /stock: el servidor no ordena la colección (faltan las ubicaciones)",
  operationRefused: "Operación rechazada por el servidor.",
  incompleteResponse: {
    one: "Respuesta incompleta: {count} operación sin resultado.",
    other: "Respuesta incompleta: {count} operaciones sin resultado.",
  },
  fieldError: "{field}: {error}",
  listSeparator: "; ",
  batchRefused: "Lote rechazado (422).",
  authRequired: "Es necesario iniciar sesión.",
  unexpectedResponse: "Respuesta inesperada del servidor.",
  networkUnavailable: "Red no disponible.",

  // Tutorial titles
  tutorialDiscover: "Descubrir la aplicación",
  tutorialAddCard: "Añadir una carta a tu colección",
  tutorialScan: "Escanear cartas",
} satisfies Translation<typeof en>;
