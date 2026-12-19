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
accompagner la mise en route, n'entre pas dans le lot : elle est reportée à la
v3.0.0, avec un centre d'aide et un domaine dédié. Première réflexion :
[../a-venir/aide-plan.md](../a-venir/aide-plan.md).

**D6.** Le tableau « Joués » du bureau passe lui aussi à la jumelle, au lieu
du verdict lu en ligne : l'accueil ne fait plus aucun appel serveur. La page
d'un deck garde le verdict du serveur.
