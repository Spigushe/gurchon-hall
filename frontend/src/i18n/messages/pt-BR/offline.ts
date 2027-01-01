import type { Translation } from "../../types";
import type en from "../en/offline";

export default {
  // Deck legality (mirrors deck_issues)
  cryptGroupsIncompatible: "Grupos de cripta incompatíveis: {groups}. No máximo dois grupos consecutivos (G1+G2, G2+G3…), sem contar “Any”.",
  libraryTooSmall: {
    one: "Biblioteca pequena demais: {count} carta, mínimo de {limit}.",
    other: "Biblioteca pequena demais: {count} cartas, mínimo de {limit}.",
  },
  libraryTooLarge: {
    one: "Biblioteca grande demais: {count} carta, máximo de {limit}.",
    other: "Biblioteca grande demais: {count} cartas, máximo de {limit}.",
  },
  cryptTooSmall: {
    one: "Cripta pequena demais: {count} carta, mínimo de {limit}.",
    other: "Cripta pequena demais: {count} cartas, mínimo de {limit}.",
  },
  bannedCards: {
    one: "Carta banida: {cards}.",
    other: "Cartas banidas: {cards}.",
  },
  notYetLegalCards: {
    one: "Carta ainda não legal: {cards}.",
    other: "Cartas ainda não legais: {cards}.",
  },

  // Championship refusals (lent cards, proxies)
  thisDeck: "Este deck",
  lentDeck: {
    one: "{deck} tem {count} carta emprestada durante o torneio: não pode ser jogado em campeonato nacional, Grand Prix ou campeonato continental enquanto ela estiver emprestada (com um proxy no lugar, não seria admitido).",
    other: "{deck} tem {count} cartas emprestadas durante o torneio: não pode ser jogado em campeonato nacional, Grand Prix ou campeonato continental enquanto elas estiverem emprestadas (com proxies no lugar, não seria admitido).",
  },
  proxyDeck: {
    one: "{deck} joga {count} carta proxy durante o torneio: proxies não são admitidos em campeonato nacional, Grand Prix ou campeonato continental (VEKN 4.5). Uma carta pega emprestada só conta como real se estiver no deck do primeiro ao último dia do torneio.",
    other: "{deck} joga {count} cartas proxy durante o torneio: proxies não são admitidos em campeonato nacional, Grand Prix ou campeonato continental (VEKN 4.5). Uma carta pega emprestada só conta como real se estiver no deck do primeiro ao último dia do torneio.",
  },
  refusalQuantity: "\\d+ cartas? (?:emprestadas?|proxy)(?= durante o torneio)",
  tournamentIssue: "Torneio “{name}”: {issue}",

  // Loans refused locally
  dueBeforeLoan: "A data de devolução prevista é anterior ao dia do empréstimo.",
  returnBeforeLoan: "Uma devolução é anterior ao dia do empréstimo.",
  noLoanToMe: "Não se empresta para “Eu”: escolha outra pessoa da agenda.",
  lendingDeckMissing: "Este deck não está neste dispositivo: ele não pode emprestar cartas.",
  notEnoughInDeck: {
    one: "O deck tem apenas {count} cópia real possuída e não emprestada desta carta (uma carta pega emprestada não se empresta): {wanted} solicitadas.",
    other: "O deck tem apenas {count} cópias reais possuídas e não emprestadas desta carta (uma carta pega emprestada não se empresta): {wanted} solicitadas.",
  },
  storageMissing: "Este local de armazenamento não existe neste dispositivo.",
  notEnoughAvailable: {
    one: "Cópias disponíveis insuficientes: {wanted} para emprestar, {free} disponível neste local de armazenamento.",
    other: "Cópias disponíveis insuficientes: {wanted} para emprestar, {free} disponíveis neste local de armazenamento.",
  },
  borrowedHasNoStorage: "Um empréstimo recebido não vai para nenhum local de armazenamento: ele só pode servir a um deck.",
  borrowingDeckGone: "Este deck não está neste dispositivo (excluído?): ele não pode receber uma carta pega emprestada.",
  borrowingDeckArchived: "O deck {name} está arquivado: desarquive-o antes de colocar nele uma carta pega emprestada.",
  notEnoughProxies: {
    one: "O deck {name} tem apenas {count} proxy desta impressão para substituir: {wanted} cartas pegas emprestadas solicitadas.",
    other: "O deck {name} tem apenas {count} proxies desta impressão para substituir: {wanted} cartas pegas emprestadas solicitadas.",
  },
  loanMissing: "Este empréstimo não está neste dispositivo.",
  lineNotInLoan: "Esta linha não faz parte do empréstimo.",
  returnExceeds: {
    one: "{count} cópia devolvida para {outstanding} ainda em empréstimo.",
    other: "{count} cópias devolvidas para {outstanding} ainda em empréstimo.",
  },

  // Borrowed cards and concurrent loan changes
  staleLoan: {
    one: "Este empréstimo mudou desde que esta alteração foi preparada, por exemplo por uma devolução registrada em outro dispositivo. Linha que mudou: {lines}. Nada é gravado: reabra o empréstimo em “Meus empréstimos” e refaça a alteração.",
    other: "Este empréstimo mudou desde que esta alteração foi preparada, por exemplo por uma devolução registrada em outro dispositivo. Linhas que mudaram: {lines}. Nada é gravado: reabra o empréstimo em “Meus empréstimos” e refaça a alteração.",
  },
  sourceNotFound: "origem não encontrada",
  sourceDeck: "deck {name}",
  sourceNoDeck: "sem deck",
  sourceStorage: "local de armazenamento {name}",
  unsortedStorage: "Sem local",
  borrowMissing: "Este empréstimo recebido não está neste dispositivo.",
  borrowCountInvalid: "O número de cartas pegas emprestadas é um inteiro, 1 ou mais.",
  notEnoughUnserved: {
    one: "Este empréstimo recebido tem apenas {count} cópia desta impressão sem deck: {asked} solicitadas.",
    other: "Este empréstimo recebido tem apenas {count} cópias desta impressão sem deck: {asked} solicitadas.",
  },
  borrowingDeckMissing: "Este deck não está neste dispositivo: ele não pode receber uma carta pega emprestada.",
  unknownCard: "carta {id}",
  unknownSet: "expansão {id}",

  // Changing the printing of a deck line
  transferFromDeckStorage: "As cópias do local de armazenamento do deck não são transferidas.",
  transferCountInvalid: "Uma transferência leva um número inteiro de cópias, pelo menos uma.",
  storageNotEnough: "Este local de armazenamento não tem cópias disponíveis suficientes desta impressão.",
  deckMissing: "Este deck não está neste dispositivo.",
  unarchiveToReprint: "Desarquive o deck para trocar a impressão de uma carta.",
  printingNotInDeck: "Esta carta não está no deck com esta impressão.",
  samePrinting: "A nova impressão é a que a linha já tem.",
  reprintTooMany: {
    one: "Não é possível trocar {count} cópia: a linha tem {held} desta parte.",
    other: "Não é possível trocar {count} cópias: a linha tem {held} desta parte.",
  },
  proxyNeedsNoTransfer: "Uma parte em proxy não exige nenhuma transferência.",
  printingNotEnough: "Não há cópias disponíveis suficientes desta impressão.",

  // Deck and game writes
  gameTableUnknown: "A mesa desta partida não é conhecida neste dispositivo: ela não pode ser alterada.",
  acquiredNotInteger: "O número de cópias adquiridas é um inteiro positivo ou zero.",
  acquiredTooMany: {
    one: "A aquisição de {count} cópia excede as {added} realmente adicionadas à linha.",
    other: "A aquisição de {count} cópias excede as {added} realmente adicionadas à linha.",
  },
  unarchiveToUpdate: "Desarquive o deck para atualizá-lo.",
  cardNotInDeck: "Esta carta não está no deck.",
  convertTooMany: {
    one: "Não é possível converter {count} proxy: a linha tem {held}.",
    other: "Não é possível converter {count} proxies: a linha tem {held}.",
  },
  storageNumbered: "Local de armazenamento nº {id}",
  storageUnnamed: "Local de armazenamento",

  // Refresh and sync failures
  noNetwork: "offline",
  refreshStepError: "{step}: {error}",
  settledDuringRead: "uma sincronização concluiu operações durante a leitura",
  refreshTimeout: "atualização sem resposta após {ms} ms",
  catalogTimeout: "catálogo sem resposta após {ms} ms",
  readAuthRequired: "{request}: é necessário entrar",
  readHttpError: "{request}: HTTP {status}",
  stockNotFiled: "GET /stock: o servidor não organiza a coleção (locais de armazenamento ausentes)",
  operationRefused: "Operação recusada pelo servidor.",
  incompleteResponse: {
    one: "Resposta incompleta: {count} operação sem resultado.",
    other: "Resposta incompleta: {count} operações sem resultado.",
  },
  fieldError: "{field}: {error}",
  listSeparator: "; ",
  batchRefused: "Lote recusado (422).",
  authRequired: "É necessário entrar.",
  unexpectedResponse: "Resposta inesperada do servidor.",
  networkUnavailable: "Rede indisponível.",

  // Tutorial titles
  tutorialDiscover: "Conhecer o aplicativo",
  tutorialAddCard: "Adicionar uma carta à sua coleção",
  tutorialScan: "Escanear cartas",
} satisfies Translation<typeof en>;
