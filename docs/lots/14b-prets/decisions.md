# Décisions : Lot 14b, prêts de cartes (v2.5)

> Statut : ouvert le 2026-12-17 ; D1 à D14 décidés par l'utilisateur ce jour-là, avant tout code ; étape A1 (contrat, modèle, R22) faite le même jour, C1 à C18 dans le plan
> Lot : 14b (v2.5), point 22 de la feuille de route de la v2
> Voir aussi : [plan.md](plan.md), [../../roadmap-v2.md](../../roadmap-v2.md), [../14-inventaires/decisions.md](../14-inventaires/decisions.md)

Le plan, qui fait foi pour le détail, est dans [plan.md](plan.md). Le lot passe
avant les Lots 15 et 15b sur décision de l'utilisateur du 2026-12-17.

## Tranché le 2026-12-17

**D1.** Le Lot 14b est la v2.5 ; les Lots 15 et 15b passent en v2.6.

**D2.** Une carte prêtée sort temporairement de la collection. Prêtée depuis un
deck, elle reste sur la ligne du deck, qui porte une icône « prêtée ».

**D3.** La personne d'un prêt vient du carnet, avec création à la volée.

**D4.** Une carte prêtée vient de n'importe où : un rangement ou un deck.

**D5.** Une carte empruntée entre dans la collection, dans le pseudo-rangement
« Mes prêts ». Elle ne sert aucun deck (D13), ce qui corrige une première
rédaction où elle en servait un, sous une icône « empruntée ».

**D6.** Le retour peut être partiel. Sa date vaut le jour même par défaut et
se change à la saisie comme à la modification.

**D7.** Tout se fait hors ligne : types `/sync` nouveaux, journal recréé.

**D8.** « Mes prêts » est un rangement fictif de la Collection, calculé à
partir des prêts en cours, sans `inventory_id`.

**D9.** Un prêt en retard (date de retour prévue passée) est signalé sur
l'accueil.

**D10.** Les prêts entrent dans l'export du compte, en forme 5.

**D11.** Un prêt peut se supprimer.

Puis, en réponse aux questions Q1 à Q3 du plan :

**D12.** Une carte prêtée depuis un deck reste dans le deck, comptée comme
possédée, pendant tout le prêt. Le deck porte la mention « avec au moins une
carte prêtée » et, tant qu'un de ses prêts court, la saisie refuse de le jouer
en championnat national, en Grand Prix ou en championnat continental, comme
elle y refuse le multi-deck (VEKN 3.1.5). La règle se rapproche de VEKN 4.5,
qui n'autorise pas les proxies à ces niveaux.

**D13.** Une carte en prêt ne se prend pas au stock : une carte prêtée n'est
plus libre, une carte empruntée n'est proposée à aucun deck (picker, `+`,
« Prendre au stock », import VDB).

**D14.** Une ligne de deck peut baisser sous le nombre de ses exemplaires
prêtés ; ceux qui en sortent restent prêtés et prennent « Non rangé » pour
source.

Puis, en réponse aux questions Q1 et Q2 de l'étape A1 :

**D15.** D12 se juge sur toute la durée du tournoi : un prêt qui court un seul
jour d'un tournoi de plusieurs jours fait refuser le deck pour tout le tournoi.

**D16.** D12 ne contrôle que le deck de ma ligne : un de mes decks joué par un
adversaire n'est ni contrôlé ni annoté, comme pour le mono-deck.

## Conception de l'étape A1 (2026-12-17)

Les décisions C1 à C18 de l'architecte sont dans [plan.md](plan.md),
« Décisions de conception (A1) », avec la table de cas. En bref : trois tables
(`loan`, `loan_line`, `loan_return`), un historique des retours plutôt qu'une
date de dernier retour (C4), un prêt depuis un rangement qui y prélève comme un
deck (C5), un prêt depuis un deck compté dans le deck (C6), le surplus de D14
déplacé sur une ligne tirée de « Non rangé » (C7), D12 jugée sur la période du
tournoi (C9) et contrôlée à toute écriture qui peut la rompre, y compris un
prêt saisi après la partie, en 409 (C10), quatre types `/sync` et six routes
sous `/prets` (C11), l'export en forme 5 (C14), la révision R22 `d4b7e2a9c615`
(C15). Q1 et Q2 sont tranchées par D15 et D16.

## Étape C1, hors ligne (2026-12-20)

Choix de l'agent pwa-offline, là où le plan laissait la main :

- La zone « Mes prêts » d'une ligne de collection réunit les exemplaires
  prêtés depuis un deck et les emprunts en cours. La somme des zones d'une ligne
  vaut donc possédés plus empruntés ; une carte seulement empruntée a une ligne
  à zéro possédé.
- Le déplacement de D14 se rejoue dans la projection après chaque opération
  sur une ligne de deck, et seulement pour les decks présents dans le miroir,
  pour ne pas déplacer à tort pendant un rafraîchissement partiel.
- Une modification de prêt qui ne touche ni les lignes ni la date du prêt
  (notes, personne, date prévue) n'est pas bloquée hors ligne par un libre que
  la file n'a pas encore tranché.
- Hors ligne, une date prévue ou un retour antérieur au prêt est refusé avant
  d'entrer dans la file, comme le serveur le refuserait (`invalid`).
