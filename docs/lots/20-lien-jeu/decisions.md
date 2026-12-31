# Décisions : Lot 20, lien avec Master of the Night

> Statut : livré en v2.7.0 (D3), en production depuis le 2026-12-31 ; reste la recette du lien sur appareils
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
la table » devient « Nommer les adversaires ». Le panneau à droite de la liste, au bureau,
l'a reprise ensuite (section suivante).

## Parties, Tournois et Bilan dans le même style (2026-12-30)

Demandé par l'utilisateur après la page d'une partie : les trois onglets reprennent sa
mise en page. Le résultat vient en grand, « Game Win » en étiquette, le reste en cartes.

- **Bureau.** La liste reste à gauche et le détail dans un panneau à droite. Les parties
  gardent leur tableau triable, les tournois passent en cartes. La largeur du panneau, et
  non celle de l'écran, décide de sa mise en page (`@container`).
- **Téléphone.** Des cartes partout, regroupées par jour pour les parties.
- **Tournoi.** Ma place en grand, ou « En cours » tant qu'elle n'est pas saisie : dans ce
  cas, « Ajouter la ronde » et « Saisir la finale » passent en haut. Une ronde se lit par
  les noms des adversaires, le deck dessous.
- **Bilan.** Un axe à la fois, au bureau comme au téléphone, dans l'ordre Decks, Position,
  Adversaires, Lieux, Mois. Les capsules passent à la ligne, sans défilement de côté. Au
  bureau, la première ligne est choisie d'office et le panneau montre ses huit dernières
  parties, puis toutes à la demande. Le tri, qui était dans l'en-tête des tableaux, devient
  une rangée « Trier par ». Toujours aucun pourcentage (P8 du Lot 8).

Les styles communs sont dans `playModule.css`, `tournamentPage.css` et `bilan.css`.
Le recensement des `data-testid` signale deux lignes, `static bilan-axis-deck` et
`dynamic bilan-axis-*` : l'identifiant est toujours posé, mais il est désormais écrit
en prop. La référence est refaite à la v2.7.0 (`docs/qa-baselines/testids-v2.7.0.txt`).

**Compte-rendu et onglets**, repris après la recette du staging. Le compte-rendu d'un
tournoi, à l'écran et sur sa page publique, suit le même style : place en grand, chiffres
en cases, une carte par ronde avec l'étiquette « Game Win », finale soulignée, « Modifier »
à côté de la note. L'impression ne change pas. L'onglet « Tournois » porte une pastille
avec le nombre de tournois en cours, ceux dont le classement n'est pas saisi, sur les trois
pages ; dans le Bilan, il ne montrait aucun nombre.

**« Saisir le classement »** s'ajoute aux actions en haut d'un tournoi en cours : seul après
la finale, à côté de « Saisir la finale » quand les rondes prévues sont jouées, pour qui n'est
pas finaliste. Il mène au champ de la place, en bas de page. Sans lui, rien ne disait
qu'un tournoi ne se termine qu'une fois son classement saisi.

## Lien VDB copié (2026-12-30)

Ajout au lot, demandé par l'utilisateur : copier l'adresse d'un deck sur VDB suffit pour
que l'application propose de l'importer. C'est, comme les liens du jeu, un lien venu
d'une autre application.

| Adresse | Lecture | Lien gardé avec VDB |
| --- | --- | --- |
| `vdb.im/decks/<id>`, deck vivant | par le serveur, en ligne | oui, le deck se met à jour |
| `vdb.im/decks/<id>`, snapshot | par le serveur, en ligne | non |
| `vdb.im/decks/deck?…#id=n;…` | sur l'appareil, hors ligne compris | non |

- **Reconnaître un snapshot.** Son adresse a la même forme que celle d'un deck vivant.
  VDB le signale dans sa réponse par `isNonEditable`, vrai aussi pour la TWDA et les
  précons, que la forme de leur identifiant écarte. `VdbDeckRead.snapshot` porte le
  résultat. Le champ de VDB n'est pas documenté : s'il disparaît, un snapshot sera traité
  comme un deck vivant.
- **Le plus tôt possible, sur toute page.** Le presse-papiers est lu à l'ouverture de
  l'application et à chaque retour dessus. Chrome et Edge demandent l'autorisation, au
  plus une fois par ouverture tant que le joueur n'a pas répondu, et jamais après un
  refus. Safari et Firefox exigent un geste : « Coller un lien VDB » sur l'accueil mobile,
  « Coller le lien copié » dans la feuille d'import, ou Ctrl+V hors d'un champ.
- **Un bandeau, jamais un import d'office.** « Importer » ouvre l'aperçu par-dessus la
  page en cours, et le deck n'est créé qu'à sa validation. Un deck déjà lié propose
  « Mettre à jour ». Le bandeau attend la fin de la saisie en cours, et un lien importé ou
  ignoré n'est plus proposé tant qu'un autre ne l'a pas remplacé.
- **Vie privée.** Tout contenu qui n'est pas un lien de deck VDB est ignoré, ni gardé ni
  envoyé. L'appareil ne retient du dernier lien que l'identifiant du deck, ou une empreinte
  de la liste.

Recette faite par l'utilisateur sur le staging le 2026-12-30 (`8d6be31`) : bandeau sur
Chrome, deck déjà lié, snapshot, liste lue hors ligne, attente pendant une saisie et
bouton de l'accueil sur iPhone, tout est conforme.

**Bouton de l'accueil, repris en v2.7.1**, à la demande de l'utilisateur : « Coller un lien
VDB » passe en capsule et n'apparaît que là où il sert, c'est-à-dire quand le navigateur ne
sait pas lire le presse-papiers sans geste (Safari, Firefox) ou quand le joueur a refusé
l'autorisation. Chrome sur Android, qui propose le lien de lui-même, ne le montre plus.

## Finale gagnée au classement (2026-12-30)

Signalé par l'utilisateur : une finale gagnée avec 1,5 VP, à égalité mais premier des
rondes, ne s'enregistrait pas avec son Game Win. Le règlement (3.7.5) donne bien la
victoire au mieux classé. Le formulaire et le serveur acceptent désormais ce Game Win dès
0,5 VP en finale, et l'aide sous l'interrupteur dit la règle
([regles-vtes.md](../../reference/regles-vtes.md), « GW en finale »). Les rondes et les
parties amicales gardent le seuil de 2 VP. Ni migration ni changement de contrat.

## Mise en production (2026-12-31)

v2.7.0, PR #110 fusionnée en `29bc222`. Aucune révision. La v2.7.1, le même jour, reprend
le bouton de l'accueil et ajoute un article d'aide
([Lot 19](../19-aide-utilisateur/decisions.md)).

Reste à faire : la recette du lien sur appareils, dont les cases sont ouvertes plus haut et
dans le [plan](plan.md).

## Limite connue

Un partage désigne une version par son numéro. Un écran resté ouvert pendant un décalage
(cas D de P11) peut donc partager l'autre liste.
