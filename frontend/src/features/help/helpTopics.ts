import { t } from "../../i18n";

/**
 * Les articles que les écrans désignent par un lien « Aide » (Lot 19, I1). Ce
 * fichier ne porte que l'identifiant et l'intitulé de chaque article, pas son
 * texte : les écrans qui l'importent n'embarquent donc pas les articles, qui
 * restent dans le chunk de la page d'aide. Un test vérifie que chaque entrée
 * existe, avec le même titre, dans `articles/<locale>/`.
 */
export const HELP_TOPICS = {
  start: { article: "premiers-pas", title: t("help.topicStart") },
  collection: { article: "ma-collection", title: t("help.topicCollection") },
  loans: { article: "prets-et-emprunts", title: t("help.topicLoans") },
  scan: { article: "scanner-des-cartes", title: t("help.topicScan") },
  decks: { article: "mes-decks", title: t("help.topicDecks") },
  sync: { article: "synchronisation-et-hors-ligne", title: t("help.topicSync") },
} as const;

export type HelpTopic = keyof typeof HELP_TOPICS;
