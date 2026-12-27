# Décisions : Lot 15, refonte de l'accueil (numéro de livraison à fixer, V23)

> Statut : ouvert le 2026-12-15 ; D1 à D6 décidés par l'utilisateur ce jour-là, avant tout code
> Lot : 15 (numéro de livraison à fixer, V23), point 20 de la feuille de route, redéfini par V17 le 2026-12-14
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
[../a-venir/aide-plan.md](../a-venir/aide-plan.md). *Reprise le 2026-12-19 (V23) :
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
