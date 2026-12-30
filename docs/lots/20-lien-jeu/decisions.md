# Décisions : Lot 20, lien avec Master of the Night

> Statut : ouvert le 2026-12-30, livraison visée en v2.7.0 (D3)
> Lot : 20
> Voir aussi : [plan.md](plan.md), [../08-analyse/decisions.md](../08-analyse/decisions.md), [../../reference/sync.md](../../reference/sync.md)

D1 à D6 sont dans le [plan](plan.md). L'utilisateur a validé P1 à P12 le 2026-12-30,
avec les précisions ci-dessous, qui priment sur le texte du plan.

**P2, précisée.** `launch_handler: navigate-existing` est gardé. Chrome 139 et suivants
capte par défaut les liens vers une PWA installée sur Windows, macOS et Linux, sauf
réglage contraire du joueur. Seules les navigations qui créent un contexte sans
`opener` sont captées
([documentation de Chrome](https://developer.chrome.com/docs/capabilities/pwa-navigation-management)) :
le jeu doit ouvrir le lien avec `target="_blank" rel="noopener"`. L'absence de
rechargement quand seul le `#` change découle des règles de navigation du HTML, sans
que Chrome la documente pour ce cas : à vérifier à la recette.

**P3, remplacée : une file d'attente.** Un lien reçu pendant une saisie ne démonte rien
et ne remplace rien. D'abord réservée à la saisie d'une partie, l'attente vaut depuis le
même jour pour toute feuille ouverte (deck, tournoi, collection, prêt…), la note d'un
compte-rendu et les noms du Carnet, à la demande de l'utilisateur. L'adresse
précédente est rétablie, la feuille annonce la partie en attente, et celle-ci s'ouvre
quand la saisie en cours est enregistrée ou fermée. Plusieurs liens se suivent dans
l'ordre de réception ; un lien identique à un lien déjà en attente n'est pas ajouté. La
file est copiée dans `sessionStorage` : elle survit à un rechargement, pas à la fermeture
de l'onglet. Les corrections déjà faites sur une partie reçue, elles, ne survivent pas au
rechargement : elle se rouvre telle que le lien la décrit.

La recette du 2026-12-30 a montré que les saisies sur place, hors feuille, étaient
perdues. Six d'entre elles font maintenant attendre le lien et l'annoncent
(`InlineEditorHold`) : l'ajout d'une carte dans le volet bureau d'un deck, une fois la
carte choisie, le retour d'un emprunt et le changement d'impression dans une ligne de
deck, le classement d'un tournoi, le nom affiché du compte et la correction d'une
opération refusée sur bureau. Une simple recherche dans le volet d'un deck, sans carte
choisie, ne retient pas le lien. Au passage, la correction sur bureau repart des valeurs
de l'opération choisie : elle gardait celles de l'opération affichée avant.

**P4, seuils arrêtés à 10 et 10.** Mesurés sur la sauvegarde du 2026-12-29 : 13 decks,
dont les deux plus proches d'un même compte sont à 137 l'un de l'autre.

**P6, modifiée : un lieu par défaut.** Une partie reçue propose le lieu « Master of the
Night » au lieu de n'en proposer aucun. S'il n'existe pas dans le carnet, il est créé à
l'enregistrement, jamais à l'ouverture du formulaire. Le deck garde la règle du plan.

**Tests, réduits.** Cas A à D et refus côté serveur, lecture du lien, rapprochement,
doublons, file d'attente, et un seul test de bout en bout. La suite complète tourne dans
la CI de la PR ; en local, seuls les fichiers touchés sont joués.

## Ouverture du lien par le jeu (réponse du partenaire, 2026-12-30)

- **Version web** : `window.open(url, "_blank", "noopener")`, en place.
- **Versions Windows et Android** : le jeu passe l'adresse au système, qui l'ouvre dans
  le navigateur par défaut ; `noopener` n'y a pas de sens. Rien ne garantit alors que la
  PWA installée capte le lien. Si le navigateur par défaut n'est pas celui où le joueur
  utilise Gurchon Hall, il y trouve un stockage séparé, et peut-être aucune session :
  « Coller un lien » reste le secours.

À ajouter à la recette sur appareils du plan :

- [ ] Jeu Windows, Chrome par défaut, PWA installée, fermée puis ouverte
- [ ] Jeu Windows, un autre navigateur par défaut
- [ ] Jeu Android, PWA installée depuis Chrome, fermée puis ouverte
- [ ] Jeu web, PWA installée sur ordinateur

## Page d'une partie (2026-12-30)

« Voir la partie » mène à la page de détail, refaite pour toutes les parties
(`GamePageView`) : les VP en grand, « Game Win » en étiquette, la date et le lieu dessous,
puis mon deck et la table. Sans adversaire saisi, ce qui est le cas d'une partie reçue,
les sièges se lisent en une rangée, avec ma place, ma proie et mon prédateur, et « Modifier
la table » devient « Nommer les adversaires ». Le panneau étroit à droite de la liste, au
bureau, garde sa mise en page.

## Limite connue

Un partage désigne une version par son numéro. Un écran resté ouvert pendant un décalage
(cas D de P11) peut donc partager l'autre liste.
