import type { Translation } from "../../types";
import type en from "../en/offline";

export default {
  // Deck legality (mirrors deck_issues)
  cryptGroupsIncompatible: "Groupes de crypt incompatibles : {groups}. Deux groupes adjacents au plus (G1+G2, G2+G3…), « Any » mis à part.",
  libraryTooSmall: {
    one: "Library trop petite : {count} carte(s), {limit} minimum.",
    other: "Library trop petite : {count} carte(s), {limit} minimum.",
  },
  libraryTooLarge: {
    one: "Library trop grande : {count} carte(s), {limit} maximum.",
    other: "Library trop grande : {count} carte(s), {limit} maximum.",
  },
  cryptTooSmall: {
    one: "Crypt trop petite : {count} carte(s), {limit} minimum.",
    other: "Crypt trop petite : {count} carte(s), {limit} minimum.",
  },
  bannedCards: {
    one: "Carte(s) bannie(s) : {cards}.",
    other: "Carte(s) bannie(s) : {cards}.",
  },
  notYetLegalCards: {
    one: "Carte(s) pas encore légale(s) : {cards}.",
    other: "Carte(s) pas encore légale(s) : {cards}.",
  },

  // Championship refusals (lent cards, proxies)
  thisDeck: "Ce deck",
  lentDeck: {
    one: "{deck} a {count} carte prêtée pendant le tournoi : il ne se joue pas en championnat national, en Grand Prix ni en championnat continental tant qu'elle est prêtée (avec un proxy à sa place, il ne serait pas admis).",
    other: "{deck} a {count} cartes prêtées pendant le tournoi : il ne se joue pas en championnat national, en Grand Prix ni en championnat continental tant qu'elles sont prêtées (avec des proxies à leur place, il ne serait pas admis).",
  },
  proxyDeck: {
    one: "{deck} joue {count} carte proxy pendant le tournoi : les proxies ne sont pas admis en championnat national, en Grand Prix ni en championnat continental (VEKN 4.5). Une carte empruntée ne compte comme réelle que si elle est dans le deck du premier au dernier jour du tournoi.",
    other: "{deck} joue {count} cartes proxy pendant le tournoi : les proxies ne sont pas admis en championnat national, en Grand Prix ni en championnat continental (VEKN 4.5). Une carte empruntée ne compte comme réelle que si elle est dans le deck du premier au dernier jour du tournoi.",
  },
  refusalQuantity: "\\d+ cartes? (?:prêtées?|proxy)(?= pendant le tournoi)",
  tournamentIssue: "Tournoi « {name} » : {issue}",

  // Loans refused locally
  dueBeforeLoan: "La date de retour prévue précède le jour du prêt.",
  returnBeforeLoan: "Un retour précède le jour du prêt.",
  noLoanToMe: "On ne prête pas à « Moi » : choisir une autre personne du carnet.",
  lendingDeckMissing: "Ce deck n'est pas sur cet appareil : il ne peut pas prêter de cartes.",
  notEnoughInDeck: {
    one: "Le deck n'a que {count} exemplaire(s) réel(s) possédé(s) non prêté(s) de cette carte (une carte empruntée ne se prête pas) : {wanted} demandé(s).",
    other: "Le deck n'a que {count} exemplaire(s) réel(s) possédé(s) non prêté(s) de cette carte (une carte empruntée ne se prête pas) : {wanted} demandé(s).",
  },
  storageMissing: "Ce rangement n'existe pas sur cet appareil.",
  notEnoughAvailable: "Exemplaires libres insuffisants : {wanted} à prêter, {free} libre(s) dans ce rangement.",
  borrowedHasNoStorage: "Un emprunt ne se range dans aucun rangement : il peut seulement servir un deck.",
  borrowingDeckGone: "Ce deck n'est pas sur cet appareil (supprimé ?) : il ne peut pas recevoir de carte empruntée.",
  borrowingDeckArchived: "Le deck {name} est archivé : le désarchiver avant d'y mettre une carte empruntée.",
  notEnoughProxies: {
    one: "Le deck {name} n'a que {count} proxy(s) de cette impression à remplacer : {wanted} carte(s) empruntée(s) demandée(s).",
    other: "Le deck {name} n'a que {count} proxy(s) de cette impression à remplacer : {wanted} carte(s) empruntée(s) demandée(s).",
  },
  loanMissing: "Ce prêt n'est pas sur cet appareil.",
  lineNotInLoan: "Cette ligne n'est pas dans le prêt.",
  returnExceeds: {
    one: "{count} exemplaire(s) rendu(s) pour {outstanding} encore prêté(s).",
    other: "{count} exemplaire(s) rendu(s) pour {outstanding} encore prêté(s).",
  },

  // Borrowed cards and concurrent loan changes
  staleLoan: {
    one: "Ce prêt a changé depuis que cette modification a été préparée, par exemple par un retour saisi sur un autre appareil. Ligne qui a changé : {lines}. Rien n'est écrit : relire le prêt dans « Mes prêts » et refaire la modification.",
    other: "Ce prêt a changé depuis que cette modification a été préparée, par exemple par un retour saisi sur un autre appareil. Lignes qui ont changé : {lines}. Rien n'est écrit : relire le prêt dans « Mes prêts » et refaire la modification.",
  },
  sourceNotFound: "source introuvable",
  sourceDeck: "deck {name}",
  sourceNoDeck: "sans deck",
  sourceStorage: "rangement {name}",
  unsortedStorage: "Non rangé",
  borrowMissing: "Cet emprunt n'est pas sur cet appareil.",
  borrowCountInvalid: "Le nombre de cartes empruntées est un entier, 1 ou plus.",
  notEnoughUnserved: {
    one: "Cet emprunt n'a que {count} exemplaire(s) de cette impression sans deck : {asked} demandé(s).",
    other: "Cet emprunt n'a que {count} exemplaire(s) de cette impression sans deck : {asked} demandé(s).",
  },
  borrowingDeckMissing: "Ce deck n'est pas sur cet appareil : il ne peut pas recevoir de carte empruntée.",
  unknownCard: "carte {id}",
  unknownSet: "extension {id}",

  // Changing the printing of a deck line
  transferFromDeckStorage: "Les exemplaires du rangement du deck ne se transfèrent pas.",
  transferCountInvalid: "Un transfert porte un nombre entier d'exemplaires, au moins un.",
  storageNotEnough: "Ce rangement n'a pas assez d'exemplaires libres de cette impression.",
  deckMissing: "Ce deck n'est pas sur cet appareil.",
  unarchiveToReprint: "Désarchivez le deck pour changer l'impression d'une carte.",
  printingNotInDeck: "Cette carte n'est pas dans le deck sous cette impression.",
  samePrinting: "La nouvelle impression est celle de la ligne.",
  reprintTooMany: {
    one: "Impossible de changer {count} exemplaire(s) : la ligne en compte {held} de cette part.",
    other: "Impossible de changer {count} exemplaire(s) : la ligne en compte {held} de cette part.",
  },
  proxyNeedsNoTransfer: "Une part en proxy ne demande aucun transfert.",
  printingNotEnough: "Pas assez d'exemplaires libres de cette impression.",

  // Deck and game writes
  gameTableUnknown: "La table de cette partie n'est pas connue sur cet appareil : elle ne peut pas être modifiée.",
  acquiredNotInteger: "Le nombre d'exemplaires acquis est un entier positif ou nul.",
  acquiredTooMany: {
    one: "Acquisition de {count} exemplaire(s) au-delà des {added} ajouté(s) réellement à la ligne.",
    other: "Acquisition de {count} exemplaire(s) au-delà des {added} ajouté(s) réellement à la ligne.",
  },
  unarchiveToUpdate: "Désarchivez le deck pour le mettre à jour.",
  cardNotInDeck: "Cette carte n'est pas dans le deck.",
  convertTooMany: {
    one: "Impossible de convertir {count} proxy(s) : la ligne en compte {held}.",
    other: "Impossible de convertir {count} proxy(s) : la ligne en compte {held}.",
  },
  storageNumbered: "Rangement n° {id}",
  storageUnnamed: "Rangement",

  // Refresh and sync failures
  noNetwork: "hors ligne",
  refreshStepError: "{step} : {error}",
  settledDuringRead: "un rejeu a tranché des opérations pendant la lecture",
  refreshTimeout: "rafraîchissement sans réponse après {ms} ms",
  catalogTimeout: "catalogue sans réponse après {ms} ms",
  readAuthRequired: "{request} : authentification requise",
  readHttpError: "{request} : HTTP {status}",
  stockNotFiled: "GET /stock : le serveur ne range pas la collection (rangements absents)",
  operationRefused: "Opération refusée par le serveur.",
  incompleteResponse: {
    one: "Réponse incomplète : {count} opération(s) sans verdict.",
    other: "Réponse incomplète : {count} opération(s) sans verdict.",
  },
  fieldError: "{field} : {error}",
  listSeparator: " ; ",
  batchRefused: "Lot refusé (422).",
  authRequired: "Authentification requise.",
  unexpectedResponse: "Réponse inattendue du serveur.",
  networkUnavailable: "Réseau indisponible.",

  // Tutorial titles
  tutorialDiscover: "Découvrir l'application",
  tutorialAddCard: "Ajouter une carte à sa collection",
  tutorialScan: "Scanner des cartes",
} satisfies Translation<typeof en>;
