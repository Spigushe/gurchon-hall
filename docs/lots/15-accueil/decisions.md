# Décisions : Lot 15, refonte de l'accueil (v2.6.0)

> Statut : ouvert le 2026-12-15 ; D1 à D6 décidés par l'utilisateur ce jour-là, avant tout code ; livré en v2.6.0, en production le 2026-12-30 (PR #97)
> Lot : 15 (v2.6.0, V25), point 20 de la feuille de route, redéfini par V17 le 2026-12-14
> Voir aussi : [plan.md](plan.md), [../../roadmap.md](../../roadmap.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Le plan, qui fait foi pour le détail, est dans [plan.md](plan.md). Le lot part
du commit `7b19a34` de la branche `feat/accueil-guide`, refait par
l'utilisateur le 2026-12-15 sous `5585026`, au contenu identique.

## Tranché le 2026-12-15

**D1.** Les étapes de mise en route restent dans l'accueil, au-dessus du
tableau de bord, et ne le remplacent pas. Au bureau, un tableau (une ligne par
étape) ; au téléphone, une liste.

**D2.** Une jumelle TypeScript de la légalité d'un deck, sur une table de cas
commune avec `deck_issues`, pour juger les decks hors ligne et au téléphone.
« À faire » regroupe les decks illégaux, les decks en préparation légaux qui
attendent des cartes et la synchronisation (saisies en attente ou refusées).

**D3.** Pas de lien « Voir le classement provisoire » : l'outil n'en a pas.

**D4.** « Decks joués » montre la date de la dernière partie et le badge de
légalité aux deux largeurs, le badge tiré de la jumelle de D2.

**D5.** « Dernières parties » aux deux largeurs, avec le lien « Bilan → ».

**Portée (V18 de la feuille de route).** Le choix de l'inventaire d'un deck,
ancien contenu du Lot 15 que V17 ne reprenait pas, revient sur décision de
l'utilisateur, mais au Lot 15b, avec son développement côté serveur. Le Lot 15
reste sans changement de données.

**Aide (V19 de la feuille de route).** Une aide par pas à pas, étudiée pour
accompagner la mise en route, n'entre pas dans le lot : elle était reportée à la
v3.0.0, avec un centre d'aide et un domaine dédié. Première réflexion :
[../a-venir/aide-plan.md](../a-venir/aide-plan.md). *Reprise le 2026-12-19 (V24) :
le centre d'aide et les tutoriels sont portés par le Lot 19, en parallèle de ce
lot, décisions dans [../19-aide-utilisateur/decisions.md](../19-aide-utilisateur/decisions.md).
Le Lot 15 ne contient toujours aucune aide : il garde des blocs de l'accueil
repérables (`home-onboarding`, `home-todo`…) pour que le Lot 19 s'y accroche.*

**D6.** Le tableau « Joués » du bureau passe lui aussi à la jumelle, au lieu
du verdict lu en ligne : l'accueil ne fait plus aucun appel serveur. La page
d'un deck garde le verdict du serveur.

## Tranché le 2026-12-19

**D7.** Les trois étapes de mise en route sont concurrentes : le séquençage
disparaît. Plus d'étape « courante » ni d'état « à venir » : une étape est
« Faite » ou « À faire », et chaque étape non faite montre son bouton en même
temps que les autres, au bureau comme au téléphone. Elles se cochent d'elles-mêmes
sur les comptes du miroir local, comme avant. D7 remplace ce que D1 disait de
« l'étape courante » et des trois états (faite, à faire maintenant, à venir).

## Tranché le 2026-12-27

**D8.** Les compteurs de l'accueil (« cartes en collection », « decks complets »,
« en préparation », « N GW sur M parties ») n'existent que non nuls : une case
dont le chiffre est zéro disparaît, et la rangée entière disparaît tant qu'il
n'y a rien à compter. Un compte neuf n'en montre donc aucune, l'onboarding disant
déjà où l'on en est, et chaque case apparaît d'elle-même à la première carte, au
premier deck ou à la première partie. Les `data-testid` (`home-stock`,
`home-decks`, `home-drafts`, `home-games`) sont inchangés, la rangée porte
`home-stats`. Un test qui cherche une case sur un compte vide doit d'abord créer
la donnée correspondante. Cette décision précise D1 : les étapes de mise en route
ne sont plus doublées d'une rangée de zéros.

**D9.** Trois changements de l'accueil, demandés le 2026-12-27 :

1. **« À faire » est retiré**, avec ses lignes sur les decks illégaux et sur les
   decks en préparation (D2). Seule l'alerte de synchronisation reste, sans
   titre, avec ses `data-testid` (`sync-alert`, `sync-alert-hint`, `sync-flush`) :
   c'est la seule alerte d'une saisie refusée ou en attente sur l'accueil, et
   elle ne doit pas disparaître avec le reste. Les decks en préparation restent
   comptés par la case « en préparation » (D8).
2. **La liste « Joués » est remplacée** par deux listes d'au plus cinq decks non
   archivés, sans titre commun : « Derniers modifiés » et « Derniers joués »,
   côte à côte au bureau et l'une sous l'autre au téléphone, la même ligne aux
   deux largeurs (nom, quand, badge Légal ou Illégal de la jumelle de D2). Une
   liste vide n'apparaît pas, et rien ne s'affiche sur un compte neuf. Le tableau
   du bureau, ses comptes crypte et bibliothèque, le discriminant et le statut
   sont retirés : ils sont dans la page du deck. Cela remplace D4 et D6 pour
   cette liste ; la jumelle de légalité reste, pour le badge. La date de
   modification est `updated_at` du serveur (carte ajoutée, retirée, changée ou
   réimprimée), avancée par les opérations de la file pour un deck modifié hors
   ligne ; aucun changement de contrat ni de données.
3. **La case « GW » compte les trois derniers mois**, « N GW sur M parties · 3
   mois », et n'existe pas sans partie dans la fenêtre. « Dernières parties »,
   le bilan et l'étape de mise en route (une partie, quelle que soit sa date)
   ne changent pas.

`data-testid` retirés : `home-deck-table`, `home-deck-row` et ses suffixes
(`-meta`, `-discriminator`, `-status`, `-counts`, `-played`, `-legality`),
`home-deck-counts`, `home-deck-played`, `home-deck-legality`, `home-todo`,
`home-todo-illegal`, `home-todo-drafts`. Ajoutés : `home-recent`,
`home-recent-modified`, `home-recent-played`, `home-recent-row`,
`home-recent-when`, `home-recent-legality`, `home-sync`.

Le recensement des `data-testid` a une nouvelle référence, `docs/qa-baselines/testids-lot-15-19.txt`
(1214 lignes), qui remplace `testids-lot-18.txt` pour `--check` : les identifiants retirés
ci-dessus le seraient sinon à tort.

## Après la fusion du Lot 14b (2026-12-28)

Décidé par l'utilisateur, sur maquettes, pour placer les prêts dans l'accueil refondu.

**D10.** La mise en route compte une quatrième étape, « Prêter ou emprunter une
carte », faite dès qu'un prêt ou un emprunt existe, en cours ou rendu. Elle est
obligatoire : le bloc réapparaît chez les joueurs déjà installés tant qu'ils
n'ont ni prêté ni emprunté. Elle complète D1 et D7.

**D11.** Le bouton des prêts est une action secondaire. Au téléphone, « Nouvelle
partie » est le bouton principal et les prêts tiennent à côté sous un libellé
court (« Prêter » ou « Prêts ») ; au bureau, il se range avec les ajouts, après
« Ajouter une carte ». Les prêts en retard passent au-dessus des chiffres.

**D12.** Un bouton « Masquer » retire le bloc de mise en route pour le compte,
sur tous ses appareils, hors ligne compris. Il réemploie la progression des
tutoriels (clé `mise-en-route`, statut `dismissed`) : ni table, ni migration, ni
type `/sync` nouveaux. Rien ne permet de le faire revenir.

**D13.** La case « GW » ne porte plus la mention « 3 mois ». La fenêtre de trois
mois de D9 reste appliquée au calcul.
