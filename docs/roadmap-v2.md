# Feuille de route de la v2

> Statut : en cours, fait foi pour la portée et l'ordre des lots ; v2.0.0 en production le 2026-12-08, v2.5.0 le 2026-12-28, v2.5.1 le 2026-12-29, v2.6.0 le 2026-12-30, v2.7.0 et v2.7.1 le 2026-12-31 ; à terminer avant la coupure vers la v3 (V21)
> Lot : livrés, Lots 14, 14b, 15 (avec l'aide et les tutoriels du Lot 19, v2.6.0, V25 de [roadmap-v3.md](roadmap-v3.md)), 17, 18 et 20 (v2.7.0, V27 de [roadmap-v3.md](roadmap-v3.md)) et lot Import VDB ; à livrer : Lot 16 ; Lot 15b passé en v3 (V26 de [roadmap-v3.md](roadmap-v3.md))
> Voir aussi : [roadmap.md](roadmap.md), [roadmap-v1.md](roadmap-v1.md), [CHANGELOG.md](CHANGELOG.md), [lots/a-venir/inventaires-plan.md](lots/a-venir/inventaires-plan.md)

Découpée de `docs/roadmap.md` le 2026-12-16 (V21), en vue de la coupure vers la v3, sans
changer le texte des lots ni des décisions. Les points gardent la numérotation de
la liste commune d'avant le découpage (17 à 28) ; les points 1 à 16 sont dans
[roadmap-v1.md](roadmap-v1.md). Les décisions V1 à V22, plus bas, ont été prises
à partir de la mise en production de la v1.0.0 : elles couvrent aussi les v1.1
et v1.2. Les points 23 (commentaires), 26 (synchronisation Archon) et 28 (centre
d'aide et domaine dédié) sont en v3 et seront repris par sa feuille de route. Le 2026-12-17, la v3 a aussi pris les
points 20 (Lot 15) et 21 (Lot 15b) ; le point 28 devient le Lot 19 (V23 de
[roadmap-v3.md](roadmap-v3.md)).

**Feuille de route de la v2**, arrêtée par l'utilisateur le 2026-11-17 et
complétée le 2026-11-21 par le compte-rendu de tournoi (décisions V1 à V7, O1 et
O2 dans la section « Décisions de la v2 », plus bas, qui fait foi pour le détail ; les Lots 12, 13 et Compte-rendu, en v1.x, sont décrits dans [roadmap-v1.md](roadmap-v1.md)).
Versions : v1.1 à la fin du Lot 12, v1.2 à la fin du Lot 13, v1.2.1 pour
l'issue #71, l'ordre des types de VDB et le lot Compte-rendu ensemble (décision du
2026-11-23, qui remplace la v1.3 prévue), v1.2.2 pour les issues #72 et #73
et la note sur un adversaire (décision du 2026-11-26), v2.0.0 avec le Lot 14, l'identité d'une entrée de collection y
changeant ; les lots suivants donnent des v2.x.

## Lots

17. **Lot 14 : Inventaires et classeurs (v2.0.0)**, *livré, en production depuis
    le 2026-12-08* (issue #48 fermée). Branche
    `lot14-inventaires`, fusionnée par la PR #82 ; tag `v2.0.0` sur `fad8743`.
    R20 (`af86e280b054`) a converti les données de production : 7 comptes,
    189 entrées, toutes dans « Non rangé », rapprochement ligne à ligne à 0 avant
    et après le déploiement. 33 tables, vingt révisions ; contrat à 77 opérations
    sur 48 chemins, 24 types `/sync`, Dexie 10. 3470 tests backend (2 `xfail`) ;
    2300 tests vitest sur 136 fichiers ; 122 tests Playwright (9 `chromium`, 62
    `real-backend`, 4 `desktop`, 47 `desktop-real-backend`) ; 1051 `data-testid`,
    aucun disparu. Recette allégée à treize tests, en local, sur une copie de la
    production et sur le staging, retour arrière compris
    (`docs/lots/14-inventaires/recette.md`, décisions et « Appliqué le
    2026-12-08 » dans `docs/lots/14-inventaires/decisions.md`). Ferme l'issue #48. Le lot
    Inventaires, proposé le 2026-11-03 et reporté après la mise en ligne le
    2026-11-13, est **découpé** en quatre lots et une suite (V3, classeurs avant
    suggestions) ; `docs/lots/a-venir/inventaires-plan.md` reste la référence de conception
    (P1 à P9, A1 à A11, à trancher à l'ouverture). Ce lot-ci : ressource
    inventaire privée au compte, un principal toujours présent (patron du « Moi »),
    genres `collection`, `binder`, `box`, `other` ; l'inventaire dans la clé de
    `card_copy` et `deck.inventory_id` posé par la même révision, fixé au principal
    pour tous les decks ; comptabilité du stock par inventaire ; Collection avec
    sélecteur et vue « Tout », masqué tant qu'il n'y a qu'un inventaire ; gestion
    des inventaires et transfert d'exemplaires hors ligne. Première révision à
    **convertir des données de production** : essai sur une copie de la base
    servie, sauvegarde datée, comparaison par `scripts/compare_db.py`, références
    d'inventaire facultatives dans `/sync` pour les files en attente.
    *Précisé à l'ouverture, le 2026-11-29* (P1 à P9 tranchés,
    `docs/lots/14-inventaires/plan.md`) : à l'écran, des **rangements** (genres
    `binder`, `box`, `drawer`, `other`, chacun avec un pictogramme et une
    couleur choisis) et un rangement réservé « Non rangé » qui remplace le
    principal ; plus de sélecteur, la Collection s'ouvre sur « Tout », chaque
    ligne portant les symboles des rangements et des decks où sont ses
    exemplaires, avec des filtres par rangement et par type de carte ; un deck
    s'y affiche comme une zone calculée, sans rien déplacer en base ; supprimer
    un rangement verse son contenu dans « Non rangé », après double
    confirmation.

    **v2.0.1, hors lot**, *en production depuis le 2026-12-09* (tag sur
    `1ec0318`) : popup « nouvelle version » avec les notes de la release (#87),
    nom complet de l'application et « Atelier » renommé « Accueil » (#85), un
    test instable stabilisé (#84) ; au déploiement, les fragments JS des builds
    précédents restent servis (`docs/lots/hors-lot/decisions.md`).

    **v2.1.0, hors lot**, *décidée le 2026-12-09 (V12), en production depuis le
    même jour* (PR #88, tag sur `bae18e4`) : suppression groupée dans
    la Collection, sur un retour d'usage (un précon versé dans la mauvaise
    langue ne se retirait que ligne par ligne). Mode « Sélectionner » avec un
    pas « − 1/3 + à supprimer » par ligne, et « Supprimer les N lignes affichées »
    sous un filtre, une recherche ou un rangement ; hors ligne, sans type
    `/sync` nouveau (`docs/lots/hors-lot/decisions.md`).

18. **Lot Import VDB (v2.2.0)**, *décidé le 2026-12-09 (V11), décalé en v2.2
    (V12), livré, en production depuis le 2026-12-10*. Branche
    `lot-import-vdb`, fusionnée par la PR #89 ; tag `v2.2.0` sur `a71a86e`. Nommé
    et non numéroté, comme Chercher, pour que le Lot 15 garde l'issue #49. Il
    reprend la partie « import » de l'ancien Lot 15. À l'import d'un deck VDB, un
    formulaire propose, carte par carte, les exemplaires libres de la collection
    avant de mettre le reste en proxy (piste du Lot 9 « Import VDB : stock, achat
    ou carte laissée »). À « Mettre à jour depuis VDB », un formulaire montre les
    changements de la liste (cartes ajoutées, retirées, quantités modifiées) et
    laisse choisir comment servir les ajouts. « Prendre au stock » sur un deck,
    ajouté le 2026-11-23 (`docs/lots/a-venir/prendre-au-stock-plan.md`), remplace
    en une action ses proxies par les exemplaires libres ; le lot prend toute
    impression (P1, à la place de la même impression seulement) et tranche le
    libellé du détail d'une carte (P6, « Ajouter à ma collection »). Tant que le
    Lot 15 n'est pas fait, tout deck puise dans « Non rangé » ; les formulaires
    proposent aussi les exemplaires libres des autres rangements, et en choisir
    un demande leur transfert vers « Non rangé » (décidé le 2026-12-09). Ajoutés
    en cours de lot le 2026-12-10 : « Prendre au stock » pour une seule carte et
    le remplacement d'un proxy depuis le détail d'une carte (P10, point 24
    ci-dessous), puis l'écriture en deux temps, la ligne en proxy d'abord, pour
    tout ajout de cartes possédées pris au stock dans un deck qui autorise les
    proxies (P11, issu de la recette sur le staging). Plan, recette et
    décisions : `docs/lots/14c-import-vdb/`.
19. **Lot 17 : Manques et assemblage (v2.3.0, V12)**, *livré le 2026-12-12,
    recette passée sur le staging et mise en production le même jour (PR #93,
    tag `v2.3.0` sur `a362a1a`).* Branche `lot-17-manques`.
    Livré : la checklist d'assemblage d'un deck qui joue des proxies
    (`#/decks/<clé>/checklist`), une case par exemplaire, grise pour un
    exemplaire réel, colorée pour un proxy qu'un exemplaire libre pourrait
    remplacer (bulle des rangements au survol), vide pour un proxy à obtenir,
    avec « POD », légende, notes du deck et impression sur une page A4 ; l'icône
    ADV dans les tableaux de deck ; un statut de deck calculé par le serveur à
    la lecture, « Complet » (légal ce jour et sans proxy) ou « En préparation »,
    qui remplace le passage manuel (P11) ; l'autorisation de proxy retirée par le
    serveur quand une écriture de cartes rend un deck complet (P12). La liste
    des manques et ses exports, écrits puis retirés en cours de lot, ne sont pas
    livrés : les cases vides de la checklist en tiennent lieu. Plan, recette et
    décisions : `docs/lots/17-manques-assemblage/`. Le texte qui suit est celui
    d'avant le lot ; le libellé « Monté » qu'il annonce est devenu « Complet »
    pendant le lot (P11).

    Liste des manques (ce que mes decks jouent
    en proxy, moins ce qui dort dans mes inventaires), exportable pour une commande
    en impression à la demande ; checklist d'assemblage imprimable, une case par
    exemplaire, qui dit dans quel inventaire prendre chaque carte. Lectures
    dérivées, sans table prévue ; elles remplacent deux skills Claude que
    l'utilisateur emploie aujourd'hui hors de l'application. Placé avant le
    Lot 15 le 2026-12-09 (V11) : chaque deck puise alors dans « Non rangé », et la
    checklist dit dans quel rangement prendre les cartes à y transférer. Renommage des
    statuts de deck reporté ici le 2026-11-20 (décision de l'utilisateur) :
    `active` devient « Monté » (« Montés » pour l'onglet), un deck prêt à
    jouer en physique, `draft` « En préparation » ; libellés seuls,
    codes inchangés. À trancher alors : la légalité qui bloque le passage à
    `active`, le retour en brouillon de « Mettre à jour depuis VDB », et un
    deck en préparation qui réserve quand même ses exemplaires réels (règles
    gardées telles quelles en attendant).
20. **Lot 15 : Refonte de l'accueil (v2.6, V22)**, *à livrer avant la coupure
    vers la v3 (V21), après le Lot 14b (V22) ; ouvert le 2026-12-15, en pause
    du 2026-12-16 au 2026-12-19, repris avec le Lot 19 (V24), livré en v2.6.0
    le 2026-12-30 (V25, PR #97 fusionnée en `93e74bb`).* Sa branche,
    `feat/accueil-guide`, partait de l'accueil guidé repris de `7b19a34` et rebasé sur la v2.4.0 (`6b4f25b`),
    puis du plan et des décisions D1 à D6 du lot (`9eb7276`) ; *redéfini le
    2026-12-14 (V17), contenu à raffiner à l'ouverture.* Aucun changement de
    données. L'accueil suit le canevas « Gurchon Hall — Refonte de l'accueil »
    (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD, design system
    Nocturne) : accueil au bureau et au téléphone, premier lancement au bureau
    et au téléphone. Un deck reste dans « Non rangé » : ses cartes y sont
    prises, et la Collection les montre dans une zone à part, « Dans un deck »,
    qui n'est pas un rangement (aucun `inventory_id`) et porte le nom du deck à
    la place du rangement, comme depuis le Lot 14. Le lot ne ferme plus #49,
    qui revient au point 21. Le choix de l'inventaire d'un deck, son ancien
    contenu, passe au Lot 15b (V18, 2026-12-15).
21. **Lot 15b : Suggestions de decklists et inventaire d'un deck (v3,
    V26)**, *passé en v3, après la migration
    PostgreSQL (V23, confirmé par V26 de [roadmap-v3.md](roadmap-v3.md)) ; V22 disait : à livrer avant la coupure vers la v3 (V21), après le Lot 15 ;
    contenu à raffiner (V11), nommé Lot 15b le 2026-12-14 (V17),
    augmenté du choix de l'inventaire d'un deck le 2026-12-15 (V18).* Choisir
    l'inventaire d'un deck et le changer (A5, `carry_copies`) ; picker, `+`
    des tableaux et disponibilités lus dans l'inventaire du deck. Le Lot 14 a
    posé `deck.inventory_id` ; le changement passera par `deck.update`, sans
    type `/sync` nouveau. L'import VDB et « Prendre au stock » (v2.2) liront
    alors les libres dans l'inventaire du deck et non plus dans « Non rangé ».
    Ferme aussi l'issue #49,
    « utiliser un inventaire spécifique pour builder un deck » : chercher les
    decks qu'on peut monter avec les cartes d'un inventaire. Import rejouable de la TWDA de krcg
    (`static.krcg.org/data/v5/twda.json`, 4708 decks au 2026-11-03), suggestions
    classées par cartes manquantes pour un ou plusieurs inventaires, à partir de la
    TWDA et des decks du compte, handoff de l'écran, construction d'un deck depuis
    une suggestion (P6, P8, P9, A11 du plan Inventaires). C'est la finalité donnée
    au lot Inventaires par l'utilisateur le 2026-11-03.
22. **Lot 14b : Prêts (v2.5, V22)**, *premier des lots à livrer avant la
    coupure vers la v3 (V21, V22) ; ajouté le 2026-11-29 (P2 du Lot 14), placé
    en v2.4 le 2026-12-09 (V11), puis en v2.5 (V12), en v2.6 (V15), de nouveau
    en v2.5 le 2026-12-17 (V22) ; ouvert ce jour-là, plan, décisions D1 à D22
    et recette dans `docs/lots/14b-prets/` ; développé le 2026-12-23 (étapes A1
    à E1, branche `lot-14b-prets`) ; livré le 2026-12-28, recette passée sur le
    staging et mise en production le même jour (PR #99, tag `v2.5.0` sur
    `ed713c1`).* Livré : « Mes prêts » et son journal dans la Collection,
    prêter depuis un rangement ou un deck, rendre en partie, emprunter, avec
    une carte empruntée qui tient la place d'un proxy de la même impression
    dans un deck (D19, D23) ; refus d'un deck à carte prêtée (D12) ou à proxy
    (D20, VEKN 4.5) en championnat national, Grand Prix et championnat
    continental, sauf tournoi terminé (D22) ; « Emprunter » et « Prêter » sur
    la fiche d'une carte, bouton et retards sur l'accueil, ajout direct au
    Carnet ; R22 et quatre types `loan.*`. Suites aux issues #100 à #106,
    livrées en v2.5.1 le 2026-12-29 (PR #107 fusionnée en `98bc2d2`, tag sur le commit de clôture,
    `docs/lots/14d-suites-prets/`). Le texte qui suit est celui d'avant le lot. Suivre ce qu'on
    prête et ce qu'on nous prête : à qui ou de
    qui, date du prêt, détail, date de retour effective, commentaires, en
    version simple (un texte) ou détaillée (des cartes). Proposé sur le patron
    des decks du Lot 14 : un prêt sortant est une zone calculée à symbole propre
    dans la Collection, dont les exemplaires ne sont plus libres. Remplace la
    piste « Prêt de cartes à un ami » de la réserve d'idées.
23. **Commentaires**, *v3 ou après (V14, 2026-12-10), hors de la v2 comme le centre d'aide et la synchronisation Archon (V20), numéro et place attribués à l'ouverture.*
    Reportés du lot Compte-rendu le 2026-11-21 (V7). Discuter d'un compte-rendu
    partagé, puis d'une liste partagée du Lot 13 (dernier point de l'issue #68).
    Une version du compte-rendu verrouille aussi les commentaires qui la
    précèdent. Ce sera la première interaction entre comptes de l'outil. À
    trancher à l'ouverture : qui peut commenter (comptes seulement ou visiteurs),
    modération, suppression, avis à l'auteur.
24. **Servir une ligne en proxy depuis la collection**, *ajouté le 2026-12-09
    (V13), entré dans le lot Import VDB (v2.2) le 2026-12-10 comme P10.* Dans la composition
    d'un deck, prendre des exemplaires libres de la collection pour une ligne
    qui joue des proxies, en remplacement de tout ou partie de ces proxies, sans
    supprimer la ligne pour la recréer. « Prendre au stock » (lot Import VDB)
    le fait pour tout le deck en une action ; ici, la prise se fait ligne par
    ligne. Elle reprend l'écriture en deux temps du lot Import VDB (ligne en
    proxy, puis `proxy_quantity` baissé sur la même clé), sans type `/sync`
    nouveau. Tranché dans le lot : un bouton « Prendre au stock » dans le détail
    de la carte, qui propose toutes les impressions comme le formulaire du lot,
    et des boutons d'exemplaires du stock qui remplacent un proxy au lieu
    d'ajouter une carte quand la carte en joue.
25. **Lot 16 : Import d'une collection VDB**, *reporté le 2026-12-09 (V11) ;
    à livrer avant la coupure vers la v3 (V21), seul lot restant de
    la v2 (V26), version attribuée à l'ouverture.* VDB n'exporte une collection que par nom de carte, sans extension
    ni langue, alors que l'outil compte le stock par impression et par langue :
    chaque entrée importée resterait à compléter à la main. Le reste tient
    toujours : un vrai export versé dans les fixtures avant toute ligne de code,
    appariement côté client comme au Lot 9 ou jumeau Python sur la même table de
    cas, export de la collection en complément. Ne dépend que du Lot 14 ; rouvert
    sur décision de l'utilisateur.
26. **Synchronisation Archon**, *conditionnelle, en v3 avec le futur support des comptes (V20), numéro attribué à l'ouverture.*
    Renvoyée le 2026-11-12 après la mise en production de la v1 ; souhait du
    2026-11-02, d'abord rangé au Lot 9. **Synchroniser un tournoi depuis Archon**
    (archon.vekn.net) : le numéro VEKN du compte se saisit dans l'Accueil ou
    ailleurs, la fiche d'un tournoi reçoit son lien Archon, et un bouton, grisé
    hors connexion, lance l'import. L'API publique d'Archon est en lecture seule et
    ne publie aucun nom, seulement des identifiants. Elle exige un client OAuth2,
    donc le rôle DEV accordé par un IC, dont la demande reste à confirmer par
    l'utilisateur (V6). Faisabilité à évaluer à l'ouverture ; l'import d'un deck
    joué réutilisera l'appariement des cartes du Lot 9. Relevé de l'API, limites
    et points à trancher dans `docs/lots/a-venir/brief-archon.md`.
27. **Lot 18 : Changer l'impression d'une ligne de deck (v2.4.0)**, *ajouté le
    2026-12-09 (V13) en v3, avancé en v2.4 le 2026-12-10 (V15), ouvert comme
    Lot 18 le 2026-12-12 ; livré le 2026-12-14, recette passée sur le staging et
    mise en production le même jour (PR #94, tag `v2.4.0` sur `d7f6ab7`).*
    Branche `lot-v24`, qui porte aussi la relecture de la refonte d'apparence
    (V16). Livré : un bouton « Impression » sur chaque ligne d'un deck, qui
    change l'impression d'une part de la ligne d'un bloc, par un type `/sync`
    nouveau, `deck_card.reprint` (R21 élargit le journal) ; les proxies
    librement, les possédés vers une impression qui a des libres, pris dans
    « Non rangé » ou dans les rangements que l'utilisateur choisit (D10) ;
    fusion avec une ligne existante ; « Remplacer des proxies » replié en une
    pilule, avec un seul « Confirmer » pour toutes les lignes (D15) ; plus
    d'« Impression » ni de « Checklist d'assemblage » sur un deck archivé (D17).
    Plan, recette et décisions : `docs/lots/18-impression-proxy/`. Le texte qui
    suit est celui d'avant le lot.

    Précédé de la relecture de la branche de refonte d'apparence (V16), qui
    touche aussi l'affichage des lignes en proxy d'un deck. Dans un deck, changer l'extension et
    la langue d'une carte jouée en proxy, sans retirer la ligne. L'idée est liée
    au point 24 : on passe la ligne sous une impression que l'on
    possède, puis ses proxies deviennent des cartes physiques. L'extension et la
    langue font partie de la clé de `deck_card` : le changement s'écrit comme
    une nouvelle ligne et le retrait de l'ancienne, dans une même transaction de
    la file.
    Précisé le 2026-12-12 par l'utilisateur, à la relecture V16 :
    - les proxies changent librement d'extension et de langue, en totalité ou en
      partie (un stepper de 1 au nombre de proxies de la ligne, comme pour la
      conversion) ; les exemplaires possédés de la ligne aussi, mais seulement
      vers une autre impression présente dans la collection ;
    - si l'impression choisie a déjà une ligne dans le deck, on fusionne en
      gardant la séparation entre possédés et proxies ;
    - le choix propose en tête les impressions présentes en collection ;
    - la checklist d'assemblage ne montre pas l'impression choisie.
    Les exemplaires possédés libérés par un changement retournent dans « Non
    rangé », comme toute carte retirée d'un deck : pas de bloc à part dans le
    détail d'une carte, le changement d'impression reste un seul contrôle.
28. **Centre d'aide et nom de domaine dédié (v3.0.0)**, *ajouté le 2026-12-15
    (V19), devenu le Lot 19 le 2026-12-17 (V23 de [roadmap-v3.md](roadmap-v3.md),
    plan dans [lots/19-aide-utilisateur/plan.md](lots/19-aide-utilisateur/plan.md)).* Mis en production avec la v3.0.0 :
    un centre d'aide, des pas à pas détaillés par module, et un domaine propre
    à l'outil, `gurchon-hall.org`, avec des sous-domaines
    `account.gurchon-hall.org` (sur le modèle de l'identity de barrins-project),
    `wiki.gurchon-hall.org` et peut-être `share.gurchon-hall.org`. Première
    réflexion, écrite pour le Lot 15 avant le report :
    `docs/lots/a-venir/aide-plan.md`.
29. **Lot 20 : Lien avec Master of the Night (v2.7, V27 de
    [roadmap-v3.md](roadmap-v3.md))**, *ouvert le 2026-12-30, avant le Lot 16 ;
    livré, en production depuis le 2026-12-31 (PR #110, tag `v2.7.0` sur `29bc222`).* Le
    jeu ouvre une partie déjà remplie dans l'outil, avec le bon deck et la liste
    réellement jouée ; un deck se copie vers le jeu, et l'adresse d'un deck copiée
    sur VDB propose son import. Plan et décisions dans
    [lots/20-lien-jeu/](lots/20-lien-jeu/plan.md), format dans
    [reference/lien-jeu.md](reference/lien-jeu.md).

    **v2.7.1, hors lot**, *en production depuis le 2026-12-31* (PR #117, tag sur
    `8e14d01`) : symbole du clan Hecata (#111), barre haute du bureau (#113), notes
    proposées à la mise à jour depuis VDB (#114), article d'aide sur Master of the Night
    (#115). Front seul ([CHANGELOG.md](CHANGELOG.md)).

## Décisions de la v2

Proposition rédigée le 2026-11-17, le jour où la v1.0.0 est passée en
production sur `gurchon.spigushe.com` (Lot 11), puis tranchée par
l'utilisateur le même jour (sections « Décisions du 2026-11-17 » et « Points
ouverts, puis tranchés »), puis **intégrée au dépôt le même jour** (section
« Report dans le dépôt »). Seule la demande du rôle DEV sur Archon reste en
attente (V6), sans rien bloquer. Close le 2026-11-17 : la liste des lots, plus
haut, porte la feuille de route et fait foi ; cette section garde l'analyse et
les décisions qui la justifient.

Sources relues : la réserve d'idées ([roadmap.md](roadmap.md)), `docs/lots/a-venir/inventaires-plan.md`,
`docs/lots/a-venir/brief-archon.md`, les limites connues de `docs/lots/11-deploiement/decisions.md` après la
première mise en ligne, et les deux issues ouvertes (#48 « Multiples
inventaires », #49 « utiliser un inventaire spécifique pour builder un deck »).

### Décisions du 2026-11-17

**V1. Barrin est décorrélé de ce produit.** La décision va plus loin que la
recommandation, qui gardait Barrin en second objectif. gurchon-hall n'est plus
le pilote d'un autre projet : l'outil VtES devient son seul objectif, et le
critère d'arbitrage du §1 (« privilégier ce qui rend le transfert vers Barrin
plus fiable ») disparaît. Les conséquences sont listées plus bas.

**V2. Le Lot 10 est retiré totalement**, de la v2 comme de la feuille de route.
Le mode `prompt` du service worker, qui y était rangé, passe au Lot 12 pour
une raison propre à gurchon.

**V3. Inventaires est découpé en autant de lots que nécessaire, les classeurs
avant les suggestions.** Les suggestions de decklists (TWDA) pourront venir en
fin de v2 ou en v3. Découpage proposé ci-dessous, en quatre lots plus les
suggestions.

**V4. Partage avant Inventaires.** Accepté.

**V5. Une période de retours d'usage** après le Lot 12, avant d'ouvrir les
inventaires. Acceptée.

**V6. Le rôle DEV sur Archon** : à confirmer plus tard. Le lot Archon reste
conditionnel et sans numéro.

### Décision du 2026-11-21

**V7. Le compte-rendu de tournoi (issue #68) entre dans la v2, juste après le
Lot 13.** Il devient le lot Compte-rendu de tournoi (v1.3). D'abord prise en
entier, l'issue a été précisée le même jour par cinq réponses de l'utilisateur :

1. Hors ligne et versionné. La page du compte-rendu marche hors ligne.
   Chaque changement donne une nouvelle version. Tout visiteur du lien peut lire
   les versions antérieures (`…/compte-rendu?v=1`) si le propriétaire l'autorise
   dans les paramètres du compte-rendu. *Amendé le 2026-11-23 (V9)* : aucune
   adresse ne porte `?v=<n>`, la version se choisit dans la page.
2. **PDF côté serveur**, pour une mise en page propre, à demander à Claude
   Design. *Remplacé le 2026-11-23 (V9)* : le PDF est l'impression de la page
   de l'application, sur une feuille de styles d'impression dédiée.
3. Noms et decks publics. Les noms des adversaires et les decks joués
   figurent dans un compte-rendu partagé.
4. **Commentaires reportés en v2.x**, avec leur extension aux listes partagées
   du Lot 13.
5. **Une version verrouille** les notes saisies, et plus tard les commentaires.
   Le lien de partage est toujours vivant et montre la dernière version.

Cinq précisions ont suivi, le même jour :

6. **La coupure d'une version est une action manuelle**, « Mettre à jour le
   compte-rendu », qui intègre les changements de notes. Ce n'est pas un
   enregistrement automatique (précise le point 1).
7. **Un changement est une différence dans n'importe quel élément nécessaire à
   la génération** du compte-rendu : notes du tournoi et des parties, parties,
   classement, listes jouées. Sans différence, la mise à jour ne coupe pas de
   version.
8. **Tout peut être modifié lors de la régénération** : rien du texte d'une
   version n'est figé pour les suivantes.
9. **La bibliothèque PDF côté serveur** se choisit pendant le lot. *Sans
   objet depuis le 2026-11-23 (V9).*
10. Il faut régénérer le compte-rendu pour afficher une nouvelle liste.
    Une version du compte-rendu désigne les versions de decklist du Lot 8
    qu'elle montre, et celles-ci ne se modifient jamais. Un « Figer sur la
    liste actuelle » fait après coup sur le tournoi crée une version de liste
    nouvelle, que le compte-rendu ne montre qu'après « Mettre à jour le
    compte-rendu ». Une version déjà publiée garde la liste qu'elle montrait.

Il passe avant les inventaires pour la même raison que le partage (V4) : il
n'en dépend pas, et il reprend le lien public du Lot 13 tant que celui-ci est
frais. Il ne convertit aucune donnée existante, si bien qu'il peut se faire
pendant la période de retours d'usage (V5). Il est nommé et non numéroté, comme
Chercher, pour que les Lots 14 à 17 et les issues #48 et #49 gardent leur
numéro.

### Décision du 2026-11-23

**V8. L'issue #71 sort en version corrective v1.2.1, et le lot Compte-rendu
s'ouvre.** L'issue (« shared decklist > card image on hover », ouverte le
2026-11-23, sans description) demande l'image de la carte au survol sur la
page publique d'une liste partagée. C'est une correction du front seul, le
contrat rendant déjà `image_url` : elle passe en v1.2.1, avant la v1.3, sans
attendre le lot Compte-rendu ni en dépendre. Le lot Compte-rendu est ouvert
le même jour, plan dans `docs/lots/13b-compte-rendu/plan.md`.

**V9. A0 du lot Compte-rendu amende V7**, le même jour (P1 à P12 du plan).
Le PDF n'est plus rendu par le serveur : c'est l'impression de la page de
l'application, sur une feuille de styles d'impression dédiée, dont Claude
Design fait la mise en page pour le papier blanc (remplace les points 2 et 9).
Aucune adresse ne porte plus `?v=<n>` : une version antérieure, quand le
propriétaire l'autorise, se choisit dans la page (amende le point 1). Le
compte-rendu est généré dans une trame type de l'application et se modifie
par les notes ; les notes sur les adversaires ne sont publiques que si
l'utilisateur les inclut dans les options du compte-rendu (précise le
point 3).

**V10. La v1.2.1 reprend toute la branche `issue71-compte-rendu`**, le même
jour : l'issue #71, l'ordre des types de bibliothèque repris de VDB et le lot
Compte-rendu sortent ensemble en v1.2.1. La v1.3 prévue par V7 disparaît ; V8,
qui faisait de #71 une corrective à part, est remplacée sur ce point.

### Décision du 2026-12-09

**V11. La suite de la v2 est réordonnée**, au lendemain de la v2.0.0 :

1. **v2.1 : lot Import VDB.** Un formulaire pour prendre des cartes de la
   collection au moment de l'import d'un deck, un formulaire des changements à la
   mise à jour d'une decklist depuis VDB, et « Prendre au stock ». C'est la
   partie « import » du Lot 15, qui en sort.
2. **v2.2 : Lot 17**, manques et assemblage, avec le renommage des statuts de
   deck.
3. **v2.3 : issue #49 (Lot 15, decks par inventaire) et suggestions de
   decklists**, à raffiner.
4. **v2.4 : Lot 14b**, prêts, prévu en v2.1 depuis le 2026-11-29. La v2.4
   pourrait être la dernière version de la v2, sauf si d'autres livraisons liées
   à l'amélioration de la collection s'ajoutent.

Le **Lot 16** est reporté sans date : VDB n'exporte une collection que par nom
de carte, sans extension ni langue.

Précisé le même jour : les formulaires du lot Import VDB proposent aussi les
exemplaires libres des autres rangements que « Non rangé », et en choisir un
demande leur transfert vers « Non rangé ».

Le lot Import VDB est nommé et non numéroté, comme Chercher (V7), pour que le
Lot 15 garde l'issue #49 et les renvois qui l'annoncent (`docs/reference/sync.md`,
`docs/reference/contrat-api.md`). Le Lot 17 passe avant le Lot 15 : tant que
celui-ci n'est pas fait, chaque deck puise dans « Non rangé ».

**V12. La v2.1.0 est la suppression groupée dans la Collection**, le même jour,
sur un retour d'usage : un précon versé dans la mauvaise langue ne se retirait
que ligne par ligne. Livrée hors lot, elle prend la v2.1 et repousse d'une
version mineure tout ce que V11 avait placé :

1. **v2.1 : suppression groupée** (mode « Sélectionner », retrait partiel par
   ligne, « Supprimer les N lignes affichées » sous un filtre) ;
2. **v2.2 : lot Import VDB** ;
3. **v2.3 : Lot 17**, manques et assemblage, avec le renommage des statuts ;
4. **v2.4 : Lot 15 (#49) et suggestions de decklists** ;
5. **v2.5 : Lot 14b**, prêts, qui pourrait clore la v2.

L'ordre et le contenu des lots ne changent pas.

**V13. Deux idées sur les lignes en proxy d'un deck**, ajoutées le même jour par
l'utilisateur :

- en **v2**, prendre des cartes de la collection pour une ligne en proxy, en
  remplacement de ses proxies, sans supprimer la ligne (point 24 de la liste des
  lots, place attribuée à l'ouverture ; entré dans le lot Import VDB comme P10
  le 2026-12-10) ;
- en **v3** (avancé en v2.4 par V15), changer l'extension et la langue d'une carte jouée en proxy dans
  un deck (point 27), idée liée à la précédente : la ligne passe sous
  l'impression possédée, puis ses proxies deviennent des cartes physiques.

### Décision du 2026-12-10

**V14. Les commentaires passent en v3 ou après**, sur décision de l'utilisateur.
Ils étaient en v2.x depuis V7 ; leur contenu ne change pas (point 23 de la
liste des lots). L'issue #68, d'où ils viennent, est déjà fermée sur GitHub.

**V15. Le changement d'extension et de langue d'une ligne en proxy passe en
v2.4**, le même jour, sur décision de l'utilisateur (point 27, en v3 depuis V13).
Il prend la v2.4 et repousse d'une mineure ce qui y était placé :

1. **v2.2 : lot Import VDB**, P10 compris ;
2. **v2.3 : Lot 17**, manques et assemblage ;
3. **v2.4 : changer l'extension et la langue d'une ligne en proxy** ;
4. **v2.5 : Lot 15 (#49) et suggestions de decklists** ;
5. **v2.6 : Lot 14b**, prêts, qui pourrait clore la v2.

**V16. Relecture de la branche de refonte d'apparence entre la v2.3 et la
v2.4**, le même jour, sur décision de l'utilisateur. La branche refond
l'apparence de l'application, y compris l'affichage des lignes en proxy d'un
deck : la relire avant de travailler de nouveau sur les proxies (v2.4) évite de
refaire deux fois le même écran. Le numéro de version de ce qu'elle livrera se
fixe à la relecture. *Faite sur la branche `lot-v24` et livrée avec le Lot 18
dans la v2.4.0, le 2026-12-14.*

### Décision du 2026-12-14

**V17. Le Lot 15 devient la refonte de l'accueil, et l'issue #49 revient aux
suggestions de decklists**, sur décision de l'utilisateur, le jour de la mise
en production de la v2.4.0. Le « Lot 15 : decks par inventaire » (choisir et
changer l'inventaire d'un deck, A5, `carry_copies`) venait d'une mauvaise
lecture de l'issue, « utiliser un inventaire spécifique pour builder un
deck » : l'utilisateur veut que l'outil dise quels decks il peut monter avec
les cartes d'un inventaire, ce que décrivaient déjà le plan Inventaires
(« l'idée de prendre un inventaire ou un binder serait de permettre à l'outil
de suggérer des decklists viables ») et le point 21. Donc :

1. le Lot 15 (point 20) reste le prochain lot, en v2.5, sans changement de
   données. Il ne choisit pas l'inventaire d'un deck : un deck fait partie de
   « Non rangé », ses cartes y sont prises, et la Collection les montre dans
   une zone à part, « Dans un deck », qui n'est pas un rangement (aucun
   `inventory_id`) et porte le nom du deck à la place du rangement. C'est le
   cas depuis le Lot 14, sans évolution. `deck.inventory_id` reste en base,
   toujours « Non rangé », fixé par le serveur. Le lot intègre la refonte de
   l'accueil du canevas « Gurchon Hall — Refonte de l'accueil »
   (https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD) ;
2. les suggestions de decklists (point 21) deviennent le **Lot 15b**, en
   v2.5, et ferment #49 ;
3. les documents clos qui annoncent l'ancien contenu du Lot 15 (« jusqu'au
   Lot 15 », `DeckUpdate.inventory`) restent tels quels ; les références de
   `docs/reference/` sont corrigées.

### Décision du 2026-12-15

**V18. Le choix de l'inventaire d'un deck revient, dans le Lot 15b**, sur
décision de l'utilisateur, à l'ouverture du Lot 15. Il revient sur le point 1
de V17, qui ne reprenait pas ce choix : choisir l'inventaire d'un deck et le
changer (A5, `carry_copies`), avec le picker, le `+` des tableaux et les
disponibilités lus dans cet inventaire. Il rejoint le Lot 15b, qui demande déjà
beaucoup de développement côté serveur, et non le Lot 15, qui reste une
refonte de l'accueil sans changement de données. Jusqu'au Lot 15b, tout deck
puise dans « Non rangé », comme depuis le Lot 14.

**V19. Une aide dans l'outil, reportée à la v3.0.0 avec un domaine dédié**, le
même jour, sur décision de l'utilisateur. Pendant la préparation de la mise en
route du Lot 15, une aide par pas à pas a été étudiée pour ce lot
(`docs/lots/a-venir/aide-plan.md`). Elle n'y entre pas : elle sortira avec la
v3.0.0, sous forme d'un centre d'aide avec des pas à pas détaillés, en même
temps que le passage à un nom de domaine propre, `gurchon-hall.org`. Les
sous-domaines envisagés : `account.gurchon-hall.org`, sur le modèle de
l'identity de barrins-project ; `wiki.gurchon-hall.org` pour l'aide ; peut-être
`share.gurchon-hall.org`. L'outil est servi aujourd'hui sous `spigushe.com`
(`docs/reference/deploiement.md`). Le contenu de la v3 se cadre à son
ouverture (point 28).

**V20. Tout projet en cours se fait en v2.x, sauf les commentaires et la
synchronisation Archon**, le même jour, sur décision de l'utilisateur. La
v3.0.0 porte le centre d'aide et le domaine dédié (V19) ; les commentaires
restent en v3 ou après (V14). La synchronisation Archon passe en v3 elle
aussi : elle lie un compte de l'outil à un numéro VEKN et passe par un client
OAuth2, ce qui la rattache au futur support des comptes
(`account.gurchon-hall.org`). Tout le reste se livre en v2.x : le Lot 15 et le
Lot 15b (v2.5), le Lot 14b (v2.6), qui ne clôt donc plus la v2, et le Lot 16
s'il est rouvert. La v2 dure jusqu'à la v3.0.0.

### Décision du 2026-12-16

**V21. La v2 se termine avant la coupure vers la v3**, sur décision de
l'utilisateur. Tous les lots de la liste et tous ceux à venir qui ne sont pas
explicitement en v3 sont livrés en v2.x avant de passer à la v3, dans l'ordre
déjà prévu :

1. le Lot 15, refonte de l'accueil (point 20, v2.5). Ouvert le 2026-12-15, il
   est en pause depuis le 2026-12-16 ; sa branche `feat/accueil-guide` reste
   en l'état, non fusionnée (accueil guidé rebasé sur la v2.4.0, `6b4f25b` ;
   plan et décisions D1 à D6, `9eb7276`) ;
2. le Lot 15b, suggestions de decklists et inventaire d'un deck (point 21,
   v2.5), qui ferme l'issue #49 ;
3. le Lot 14b, prêts (point 22, v2.6) ;
4. le Lot 16, import d'une collection VDB (point 25), reporté jusque-là parce
   que VDB n'exporte une collection que par nom de carte, sans extension ni
   langue ; la façon de lever cette limite se tranche à son ouverture.

Restent hors de la v2, en v3 : les commentaires (point 23, V14), la
synchronisation Archon (point 26, V20), le centre d'aide et le domaine dédié
(point 28, V19). Une feuille de route de la v3 sera importée plus tard ; elle
fera foi pour leur portée et leur ordre. *Les points 1 et 2 sont revenus le
2026-12-17 : les Lots 15 et 15b passent en v3 (V23 de [roadmap-v3.md](roadmap-v3.md)).* La feuille de route est découpée par
version majeure le même jour (`roadmap-v1.md`, `roadmap-v2.md`, sommaire dans
`roadmap.md`).

### Décision du 2026-12-17

**V22. Le Lot 14b passe en premier, en v2.5**, sur décision de l'utilisateur,
qui l'ouvre ce jour-là. Les Lots 15 et 15b passent en v2.6, sans autre
changement ; le Lot 15 reste en pause sur sa branche. L'ordre de V21 devient :

1. le Lot 14b, prêts (point 22, v2.5), plan et décisions D1 à D16 dans
   `docs/lots/14b-prets/` ;
2. le Lot 15, refonte de l'accueil (point 20, v2.6) ;
3. le Lot 15b, suggestions de decklists et inventaire d'un deck (point 21,
   v2.6), qui ferme l'issue #49 ;
4. le Lot 16, import d'une collection VDB (point 25).

Le marqueur des prêts en retard sur l'accueil (D9 du Lot 14b) est donc posé
sur l'accueil actuel ; la refonte du Lot 15 le reprendra.

### Ce que V1 change

Le §1 de CLAUDE.md est à réécrire : un seul objectif, suivre sa pratique de
VtES (collection, decks, parties, tournois), avec l'offline-first comme
exigence de l'outil (saisir au club sans réseau) et non plus comme objet
d'expérience. Le §3 (« ce qui doit être dérisqué ») devient un acquis de la
v1, à garder comme critères de non-régression : coquille en cache, saisie hors
ligne, synchronisation, installabilité.

Ailleurs dans le dépôt, Barrin apparaît comme destinataire d'un portage :

- `frontend/src/offline/README.md` et la séparation `core/` / `react/` /
  `vtes/` de la couche offline, « packagée pour Barrin ». Proposition : garder
  la séparation, qui reste une bonne organisation du code, sans plus la
  défendre au prix d'un détour. Une évolution n'a plus à se demander si
  `core/` reste générique ;
- la description de l'agent `devops-deploiement` et la skill
  `ci-cd-deploiement` (« préparation du portage vers barrins-project »),
  l'agent `pwa-offline` (« cœur du pilote réutilisable ») ;
- la section « Socle hors ligne (valeur pour Barrin) » de
  la réserve d'idées, dont les pistes restent mais se jugent désormais
  sur ce qu'elles apportent à gurchon ;
- les nombreuses mentions historiques des `decisions.md` de `docs/lots/` (« choix de pilote, à ne pas
  reproduire sur Barrin », « patron proposé à Barrin »), qui décrivent le
  passé et peuvent rester telles quelles.

Reste un lien qui n'est pas du produit mais de l'infrastructure : le
déploiement (point ouvert O1).

### Ce que la relecture avait fait ressortir

#### Des pistes promises « avant le Lot 11 » ne sont pas faites

Quatre lignes de la réserve d'idées (section « Comptes et mise en
service ») étaient rangées avant la mise en ligne : changement de mot de passe
dans l'application, liste des sessions et révocation par l'utilisateur, export
complet du compte, observabilité minimale. Aucune n'a été livrée, et
l'inscription est ouverte en production. Concrètement, quelqu'un qui perd son
téléphone ne peut aujourd'hui fermer sa session que si l'administrateur lance
`manage_accounts.py revoke-sessions` sur le VPS.

S'y ajoutent les limites relevées après la mise en ligne (`docs/lots/11-deploiement/decisions.md`, « Limites
connues après la première mise en ligne ») : la release v1.0.0 ne reflète pas
l'état du dépôt (coupée avant la correction du domaine), la copie par le
presse-papiers et la réponse de `persist()` restent à relever en HTTPS, et les
sauvegardes ne vivent que quatorze jours, sur le VPS seulement.

#### Trois pistes changent de statut avec la mise en ligne

Le **lien public vers une decklist** attendait HTTPS et une application
joignable depuis Internet. C'est fait : la piste devient réalisable.

Le **mode `prompt` du service worker** était rangé au Lot 10, « si Barrin en a
besoin ». C'est gurchon qui en a besoin maintenant. Les inventaires apporteront
la première montée de version Dexie et le premier changement de forme des
opérations `/sync` en production, avec peut-être des files en attente sur des
téléphones. En `autoUpdate`, la nouvelle version s'installe quand elle veut ;
en `prompt`, l'utilisateur la prend quand sa file est vide, et on peut le lui
dire.

Le **verrou `/sync` par compte** était daté « si la migration Postgres a lieu
(Lot 11 ou après) ». Le Lot 11 est resté sur SQLite : la piste reste en
réserve, sans date.

#### Le lot Inventaires était trop gros pour un seul lot

Son plan compte treize étapes (A0 à F), deux révisions de base, l'import de la
TWDA (environ 30 Mo, 4708 decks au 2026-11-03), un écran neuf qui demande un
handoff, et la conversion de la collection réelle, qui portera désormais sur
des données de production.

#### Deux besoins sont déjà couverts hors de l'application

L'utilisateur se sert aujourd'hui de deux skills Claude, l'une pour produire
une checklist d'assemblage d'un deck en PDF, l'autre pour lire une checklist
cochée et en tirer la liste des cartes manquantes à commander en impression à
la demande. Ce sont les pistes « liste des manques » et « checklist
d'assemblage » de la réserve d'idées. Elles ne dépendent pas des
suggestions, seulement des inventaires : elles restent dans la v2.

### Feuille de route proposée

La numérotation continue à partir du Lot 11 ; le numéro 10 n'est pas
réattribué.

#### Lot 12 : consolidation (v1.1)

Ce qui manque à une application en production, sans fonctionnalité métier
nouvelle.

- Mise en service : réaligner tag et release (v1.0.1), relever en HTTPS la
  copie par le presse-papiers (Lot 9) et `persist()` (lot Chercher), recopier
  les sauvegardes hors du VPS, documenter `--tags backend` / `--tags frontend`
  à la place de `--tags deploy` dans `docs/reference/deploiement.md`.
- Comptes : changement de mot de passe dans l'application (avec révocation des
  autres sessions, comme `set-password`), liste de ses sessions et révocation
  d'une session, export complet du compte en JSON lisible.
- Observabilité minimale : journaux structurés côté API, compte des refus
  `/sync` par motif.
- Service worker en mode `prompt`, avec un bandeau « nouvelle version » qui
  attend une file vide, ou le dit.
- Dettes : tris sur `fold_text` (cartes, collection et decks côté API, listes
  du miroir dans `reads.ts`), état « catalogue en cours de chargement » à la
  place des « 0 / 0 » de la première connexion, légende des raccourcis `?`
  (reliquat du Lot 5bis), attribution de la flakiness vitest si elle revient.

Les sessions et le mot de passe touchent le contrat (deux ou trois routes).
`auth_session` ne garde que la date de création et celle d'expiration : une
liste des sessions qui montre l'appareil ou la dernière utilisation demande
des colonnes de plus, donc une révision, à décider à l'ouverture.

#### Lot 13 : partage

- **Lien public vers une decklist**, vivant ou figé, sur la conception déjà
  écrite dans la réserve d'idées (cinq points à trancher, dont le
  rapport entre le lien figé et les versions du Lot 8). Première route publique
  sur une donnée privée : jeton opaque, même 404 pour tout jeton invalide,
  limitation de débit.
- **Export aux autres formats de VDB** : `TWD`, `JOL`, `LACKEY`, à côté du
  `TEXT` livré au Lot 9.
- **Art de l'extension dans la Collection**, front seul : brancher
  `ChosenCardImage` sur l'aperçu bureau, la feuille d'entrée et une image à
  toucher au mobile.

#### Période de retours d'usage (V5)

Après le Lot 12 et, si elle tombe ainsi, pendant le Lot 13. Son but : vivre
avec la v1.1 en production avant la première conversion de données réelles,
recueillir les premiers retours qu'attendent plusieurs pistes du Lot 9 (import
VDB qui prend au stock, lier un deck après coup), et tenir une collection
réelle dans l'outil avant de concevoir les classeurs. Elle se termine sur une
décision de l'utilisateur, pas sur une date. Les retours sont consignés dans
la réserve d'idées ou dans des issues.

#### Lot Compte-rendu de tournoi (v1.3)

Ajouté le 2026-11-21 (V7). Il répond à #68, sauf les commentaires, et part de
ce que l'outil sait déjà d'un tournoi :

- ses notes et celles de ses parties (`tournament.notes`, `game.notes`,
  `participation.notes`, depuis le Lot 7) ;
- mes rondes, ma finale et mon classement ;
- la liste jouée de chaque deck : une seule, ou plusieurs en multi-deck
  (versions du Lot 8, `tournament_deck_version`).

Le lot livre :

- **un compte-rendu au format texte** sur le tournoi, qui s'ouvre, se génère
  et se modifie hors ligne (`#/tournois/<clé>/compte-rendu`, en français comme
  les autres routes, là où l'issue écrit `/report`) ;
- **des versions**, coupées par une action manuelle, « Mettre à jour le
  compte-rendu » (point 6). Elle intègre tout ce qui a changé depuis la
  version précédente parmi les éléments de la génération (point 7), et peut
  modifier tout le texte (point 8). Chaque version verrouille ce qu'elle
  contient, notes saisies comprises ;
- **un lien public toujours vivant**, sur le patron des listes du Lot 13
  (jeton opaque, même 404 pour tout jeton invalide, limitation de débit, page
  hors `AuthGate`), mais sans lien figé. Il montre la dernière version ;
- **les versions antérieures**, lisibles par tout visiteur si le
  propriétaire l'autorise dans les paramètres du compte-rendu, choisies dans
  la page et jamais par l'adresse (V9) ;
- **un PDF obtenu en imprimant la page**, sur une feuille de styles
  d'impression mise en page par un handoff de Claude Design pour le papier
  blanc (V9). Il marche donc aussi hors ligne.

Les noms des adversaires et les decks joués sont publics dans un compte-rendu
partagé : l'outil publie pour la première fois des noms tirés du carnet.

Une version du compte-rendu désigne les versions de decklist du Lot 8 qu'elle
montre ; une nouvelle liste n'apparaît qu'à la régénération (point 10). Le
back ne gagne aucune dépendance de rendu (V9).

Les versions et les paramètres de partage demandent des tables neuves, donc une
révision, mais ne convertissent aucune donnée.

#### Commentaires (v3 ou après, V14)

Reportés du lot Compte-rendu le 2026-11-21 (V7, point 4). Ils ferment #68 :

- discuter d'un compte-rendu partagé, puis d'une liste partagée du Lot 13 ;
- une version du compte-rendu verrouille les commentaires qui la précèdent.

Ce sera la première interaction entre comptes de l'outil. À trancher à
l'ouverture : qui peut commenter (comptes seulement ou visiteurs), modération,
suppression, avis à l'auteur. Numéro et place attribués à l'ouverture.

#### Lot 14 : inventaires et classeurs

Le socle, qui ferme #48. Repris des étapes A1, B1, C1 et D1 du plan existant :

- la ressource inventaire, privée au compte, avec un inventaire principal
  toujours présent (sur le patron du « Moi » du Lot 7), et un genre
  (`collection`, `binder`, `box`, `other` ; P1, P2) ;
- l'inventaire dans la clé de `card_copy` (A2), et `deck.inventory_id` posé
  par la même révision, fixé à l'inventaire principal pour tous les decks : la
  comptabilité du stock se lit déjà par inventaire (A4), mais aucun deck ne
  change encore d'inventaire ;
- la Collection avec son sélecteur d'inventaire et sa vue « Tout » (P4),
  masqué tant qu'un compte n'a qu'un inventaire ;
- la gestion des inventaires (créer, renommer, supprimer) et le **transfert**
  d'exemplaires d'un inventaire à l'autre, hors ligne (A6) ;
- la migration de données de production : essai sur une copie de la base
  servie, sauvegarde datée, comparaison par `scripts/compare_db.py`, références
  d'inventaire facultatives dans `/sync` pour les files en attente (A8, A9).

Le transfert couvre déjà l'usage d'un classeur pour un deck : on déplace dans
la collection principale les cartes qu'on veut jouer.

#### Lot 15 : refonte de l'accueil (ancien « decks par inventaire »)

*Livré en v2.6.0 le 2026-12-30 (V25), avec l'aide et les tutoriels du Lot 19 ;
décisions dans `docs/lots/15-accueil/decisions.md`.*

*Redéfini le 2026-12-14 (V17)* : le Lot 15 intègre la refonte de l'accueil du
canevas « Gurchon Hall — Refonte de l'accueil »
(https://claude.ai/artifact/Gqussd36cECbwcaiE6aHpD), sans changement de
données ; un deck reste dans « Non rangé », montré dans la zone « Dans un
deck » de la Collection. Le contenu qui suit venait d'une mauvaise lecture de
#49, que ferment les suggestions de decklists (Lot 15b). *Le 2026-12-15
(V18)*, le choix de l'inventaire d'un deck et ce qui en dépend (les deux
premiers points ci-dessous) passent au Lot 15b.

Ce qui ferme #49. Repris de A3, A5 et D2 :

- choisir l'inventaire d'un deck à sa création, et le changer ensuite, refusé
  puis accepté avec `carry_copies` (A5) ;
- le picker, le `+` des tableaux (`plusDecision`) et les disponibilités
  (`useDeckStockAvailability`) lus dans l'inventaire du deck ;
- la piste du Lot 9 « Import VDB : stock, achat ou carte laissée » : l'import
  d'un deck prend d'abord les exemplaires libres de l'inventaire choisi au lieu
  de tout mettre en proxy. À confirmer par les retours d'usage (V5).

Sans nouvelle révision si le Lot 14 a bien posé `deck.inventory_id` ; le
changement d'inventaire demande en revanche un type d'opération `/sync`.

*Découpé le 2026-12-09 (V11)* : la piste de l'import VDB et « Prendre au
stock » forment le lot Import VDB (v2.1) ; le reste du Lot 15, qui ferme #49,
passe en v2.3 avec les suggestions. Le Lot 14 a posé `deck.inventory_id`, et le
changement d'inventaire passera par `deck.update`, sans type `/sync` nouveau.

*Décalé le 2026-12-09 (V12)* : lot Import VDB en v2.2, reste du Lot 15 en v2.4.
*Décalé en v2.5 le 2026-12-10 (V15), puis en v2.6 le 2026-12-17 (V22).*

#### Lot 16 : import d'une collection VDB

*À livrer avant la coupure vers la v3 (V21), seul lot restant de la v2 (V26).*

L'étape B3 du plan, moins la TWDA (A10, P7). Un lot à part parce qu'il est
bloqué par une donnée que seul l'utilisateur peut fournir : un vrai export de
collection tiré de VDB, à verser tel quel dans les fixtures avant toute ligne
de code. Les deux relevés du 2026-11-03 ne disent pas la même chose (CSV à
identifiant VEKN, ou Excel par nom). Il faudra aussi choisir où vit
l'appariement : côté client, comme au Lot 9, ou dans un jumeau Python sur la
même table de cas. L'export de la collection (vers VDB, ou en sauvegarde)
peut l'accompagner.

Il peut passer avant le Lot 15 si le fichier est disponible plus tôt : il ne
dépend que du Lot 14.

*Reporté le 2026-12-09 (V11)* : VDB n'exporte une collection que par nom de
carte, sans extension ni langue.

#### Lot 17 : manques et assemblage

Les deux besoins que les skills couvrent aujourd'hui, ramenés dans l'outil :

- la **liste des manques** : ce que mes decks jouent en proxy, moins ce qui
  dort dans mes inventaires, avec un export texte pour une commande en
  impression à la demande ;
- la **checklist d'assemblage** imprimable, une case par exemplaire, qui dit
  dans quel inventaire prendre chaque carte, rendue par la feuille de style
  d'impression du navigateur.

Lectures dérivées, sans table nouvelle prévue. Dépend du Lot 15 pour savoir
dans quel inventaire puise chaque deck.

*Amendé le 2026-12-09 (V11)* : v2.2, avant le Lot 15 ; chaque deck puise alors
dans « Non rangé ». *Décalé en v2.3 le même jour (V12).* *Livré le 2026-12-12
(v2.3.0)* : la checklist seule, sans la liste des manques ni la mention du
rangement à côté des cases (une bulle le dit au survol des cases colorées), avec
le statut de deck calculé (`docs/lots/17-manques-assemblage/decisions.md`).

#### Lot 15b : suggestions de decklists

*Passé en v3, après la migration PostgreSQL (V26 de [roadmap-v3.md](roadmap-v3.md)).*

L'étape B3 pour la TWDA, puis B4, D0 et D3 du plan existant : import rejouable
de la TWDA de krcg, suggestions classées par cartes manquantes (P8, P9, A11),
handoff de l'écran (P6), construction d'un deck depuis une suggestion. Le plan
Inventaires reste la référence pour sa
conception ; le Lot 17 lui aura préparé la lecture « ce qui manque à un deck
pour cet inventaire ».

*Amendé le 2026-12-09 (V11)* : v2.3, avec le Lot 15 (#49), contenu à raffiner.
*Décalé en v2.4 le même jour (V12), puis en v2.5 le 2026-12-10 (V15).* *Le
2026-12-14 (V17)* : nommé Lot 15b, c'est lui qui ferme #49, le Lot 15 devenant
la refonte de l'accueil. *Le 2026-12-15 (V18)* : il reprend aussi le choix de
l'inventaire d'un deck et son changement (A5, `carry_copies`), avec le picker,
le `+` des tableaux et les disponibilités lus dans cet inventaire (voir « Lot
15 : refonte de l'accueil » ci-dessus).

#### Lot Archon (conditionnel)

Sur `docs/lots/a-venir/brief-archon.md`, inchangé. Bloqué par le rôle DEV sur Archon,
accordé par un IC, dont la demande est à confirmer plus tard (V6). Numéro
attribué à l'ouverture, à la place que l'utilisateur choisira à ce moment-là.

#### Résumé

| Lot | Contenu | Dépend de | Ferme |
| --- | --- | --- | --- |
| 12 | consolidation v1.1 : comptes, observabilité, `prompt`, §1 réécrit, dettes | rien | |
| 13 | partage : lien public, exports, art de l'extension | rien | |
| | retours d'usage | Lot 12 | |
| v1.2.1 | image de la carte au survol sur la page d'une liste partagée | Lot 13 | #71 |
| Compte-rendu | compte-rendu de tournoi v1.2.1 : trame hors ligne, versions, lien vivant, PDF par l'impression | Lot 13 | #68 en partie |
| 14 | inventaires et classeurs, transfert, migration de production | Lot 12, retours | #48 |
| v2.1.0 | suppression groupée dans la Collection, hors lot (V12) | Lot 14 | |
| Import VDB | v2.2 : prise au stock à l'import, changements à la mise à jour, « Prendre au stock » ; proxy d'abord pour tout ajout pris au stock (V11, V12, P11 du lot) | Lot 14 | |
| 17 | v2.3 : checklist d'assemblage, statut de deck calculé (« Complet », « En préparation »), autorisation de proxy retirée au passage à « Complet » (V12, P11 et P12 du lot) ; liste des manques abandonnée en cours de lot | Lot Import VDB | |
| 14b | v2.5.0 : prêts, ajouté le 2026-11-29 (V11, V12, V15, V20) ; ouvert le 2026-12-17, livré en premier (V21, V22) le 2026-12-28 (`loan.*`, R22) | Lot 14 | |
| v2.5.1 | suites des prêts : carte empruntée dans un deck en un geste, refus de championnat lisibles, notes de toutes les versions, fusion ligne à ligne de `loan.update` (D37), débordements et job « Style et débordement » (D38) ; livré le 2026-12-29 | Lot 14b | #100 à #106 |
| 15 | v2.6 : refonte de l'accueil, sans changement de données ; un deck reste dans « Non rangé » (V11, V12, V15, V17) ; livré le 2026-12-30 en v2.6.0, avec l'aide et les tutoriels du Lot 19 (V24, V25) | Lot 14 | |
| 15b | v2.6 : suggestions de decklists (TWDA), choix et changement de l'inventaire d'un deck (V11, V12, V15, V17, V18) ; passé en v3, après PostgreSQL (V26) | Lot 17 | #49 |
| … | v3+ : commentaires sur un compte-rendu, puis sur une liste partagée (V14, V20) | lot Compte-rendu | suite de #68, fermée |
| … | v3.0.0 : centre d'aide, pas à pas détaillés, domaine `gurchon-hall.org` et sous-domaines (V19) | rien | |
| Import VDB | v2.2 : servir une ligne en proxy depuis la collection, sans la supprimer (V13, P10 du lot) | Lot 14 | |
| … | entre v2.3 et v2.4 : relecture de la branche de refonte d'apparence (V16), livrée avec le Lot 18 | Lot 17 | |
| 18 | v2.4 : changer l'impression d'une ligne de deck, proxies et possédés, d'un bloc (`deck_card.reprint`, R21) ; « Remplacer des proxies » replié (V13, V15, D15 du lot) | relecture de la refonte d'apparence (V16) | |
| 20 | v2.7 : lien avec Master of the Night, partie reçue et liste jouée (V27) ; livré le 2026-12-31 en v2.7.0 | Lots 7, 8 et 9 | |
| 16 | import d'une collection VDB, reporté (V11) ; à livrer en dernier, seul lot restant de la v2 (V21, V26) | Lot 14, un export avec extension et langue | |
| … | Archon, en v3 (V20) | rôle DEV (V6), support des comptes de la v3 (V19) | conditionnel |

### Points ouverts, puis tranchés

**O1. Le déploiement dépendait de barrins-project.** Le playbook
`ops/gurchon_hall.yml` prenait dans `../../barrins-project/ops/my-server` les
rôles, l'inventaire, le fichier de mot de passe du coffre et le jeton GitHub
(`docs/lots/11-deploiement/decisions.md`). Le produit étant décorrélé (V1), une modification des rôles de
Barrin pouvait casser un déploiement de gurchon sans que rien n'ait changé
dans ce dépôt.

*Tranché le 2026-11-17 : réintégrer les fichiers nécessaires, fait le même
jour, sans attendre le Lot 12.* Copiés tels quels dans `ops/` depuis le commit
`3c5b48cd` de barrins-project : les cinq rôles utilisés (`github_token`,
`register_ssl`, `fastapi_backend`, `backend_website`, `react_frontend`) et
l'inventaire (`hosts.ini`). Ajoutés : `requirements.yml` (la collection
`community.general`, appelée par `react_frontend`) et le modèle
`secrets/github/token.txt.example`, le jeton lui-même restant hors de git
(`.gitignore`). Le coffre n'est pas repris : aucun des rôles ne lit de
variable chiffrée. `ops/ansible.cfg` ne vise plus que ce dossier ; la syntaxe
du playbook et la configuration effective ont été vérifiées dans WSL
(`--syntax-check`, `ansible-config dump`), puis par un premier passage complet
sur le staging le même jour, sans échec (certificats émis, API et PWA servies,
catalogue importé, `/health` et `/cartes` à 200). La production a suivi le
même jour, elle aussi sans échec : sauvegarde de la base avant le
déploiement, migration, catalogue réimporté, v1.0.0 servie.
Guide à jour dans `docs/reference/deploiement.md`.

**O2. Quand couper la v2.0.0.** *Tranché le 2026-11-17, comme proposé* :
v1.1 à la fin du Lot 12, v1.2 à la fin du Lot 13, puis v2.0.0 quand les
inventaires sont en production (Lot 14), parce que l'identité d'une entrée de
collection change. Les lots suivants donnent des v2.x. Les suggestions sont
alors une v2.x ou la v3, selon leur ampleur.

### Ce qui reste en réserve

Ces pistes restent dans la réserve d'idées, hors v2, sans date :

- les filtres de VDB non repris par le lot Chercher (traits, regex, précon,
  options d'extension, alias) ;
- Background Sync, garde optimiste, verrou `/sync` par compte et la course
  entre `/sync` et une écriture en ligne (dernier `xfail` du Lot 3), jugés
  désormais sur leur valeur pour gurchon seul ;
- l'inventaire partagé entre comptes, à reconsidérer quand plusieurs vrais
  comptes existeront ; le prêt de cartes, le classeur d'échange, l'emplacement
  fin dans un classeur ;
- l'historique et la comparaison de versions, la légalité d'un deck vivant à
  une date choisie, les statistiques de deck ;
- lier ou délier un deck VDB après coup, la mise à jour depuis un texte ;
- l'`ETag` sur le catalogue, le cache des images et les images par impression
  dans le miroir, à rouvrir si l'image manque au club.

### Report dans le dépôt

Fait le 2026-11-17 :

- CLAUDE.md : en-tête, §1 (un seul objectif, l'outil VtES, avec un paragraphe
  d'historique sur le pilote), §3 (les quatre acquis de la v1 comme critères de
  non-régression), §4 et `docs/lots/11-deploiement/decisions.md` (playbook autonome, O1), §8 (périmètre de
  l'agent DevOps), la liste des lots (Lot 10 retiré, Lots 12 à 17, suggestions et Archon) ;
- la réserve d'idées : table des pistes entrées dans la v2, lignes
  retirées ou reclassées, sections « À regarder en premier » et « Comptes et
  mise en service » supprimées, « Socle hors ligne » sans Barrin ;
- `docs/lots/a-venir/inventaires-plan.md` : révision de P0 qui répartit ses étapes entre
  les Lots 14 à 17 et les suggestions ;
- agents `devops-deploiement` et `pwa-offline`, skills `ci-cd-deploiement` et
  `pwa-offline` : plus de portage vers Barrin ; note en tête de
  `frontend/src/offline/README.md` ;
- `ops/` et `docs/reference/deploiement.md` : rôles, inventaire et jeton réintégrés (O1).
