/**
 * Les articles que les écrans désignent par un lien « Aide » (Lot 19, I1). Ce
 * fichier ne porte que l'identifiant et l'intitulé de chaque article, pas son
 * texte : les écrans qui l'importent n'embarquent donc pas les articles, qui
 * restent dans le chunk de la page d'aide. Un test vérifie que chaque entrée
 * existe, avec le même titre, dans `articles/`.
 */
export const HELP_TOPICS = {
  start: { article: "premiers-pas", title: "Premiers pas" },
  collection: { article: "ma-collection", title: "Ma collection" },
  loans: { article: "prets-et-emprunts", title: "Prêts et emprunts" },
  decks: { article: "mes-decks", title: "Mes decks" },
  sync: { article: "synchronisation-et-hors-ligne", title: "Synchronisation et hors ligne" },
} as const;

export type HelpTopic = keyof typeof HELP_TOPICS;
