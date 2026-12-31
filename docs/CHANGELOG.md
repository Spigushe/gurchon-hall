# Journal des versions

> Statut : pilotage, une entrée par mise en production (checklist de [deploiement.md](reference/deploiement.md))
> Lot : tous, depuis la v1.0.0
> Voir aussi : [roadmap.md](roadmap.md), [README.md](README.md), releases GitHub (`Spigushe/gurchon-hall`)

Une version par entrée, la plus récente en tête. La date est celle de la mise en
production ; la release GitHub porte sa propre date de publication, parfois le
lendemain (v1.2.0 publiée le 2026-11-23, v1.2.1 le 2026-11-27). Le détail de chaque
version est dans les notes de sa release et dans le `decisions.md` du lot.

## v2.7.1, 2026-12-31

Corrections et retours d'usage après la v2.7.0, sur la branche `fix/v2.7.1`, une PR par
sujet (#111, #113, #114 et #115), réunies par la PR #117 fusionnée en `8e14d01`. Front seul : aucune révision, aucune route, aucun champ
du contrat, aucun type `/sync` ni version Dexie nouveaux. La base reste à `e5c9a1f37b24`
et le contrat à 86 opérations sur 54 chemins.

- Symbole du clan Hecata, absent de la police des clans : il s'affiche partout où les
  autres clans ont le leur, impression comprise (#111).
- Barre haute du bureau : elle tient sur une ligne quand la synchronisation échoue ou hors
  ligne, et le menu du compte ne sort plus de l'écran. Sous 1200 px de large, les
  raccourcis `G A`, `G C`, `G D` et `G P` marchent toujours mais ne s'affichent plus (#113).
- « Mettre à jour depuis VDB » propose aussi les notes quand la description de VDB
  diffère : les deux textes se lisent avant de choisir. Les notes déjà écrites dans
  l'application sont gardées par défaut, et une description vide n'efface rien (#114).
- Aide : un onzième article, « Jouer sur Master of the Night », avec les premières images
  du centre d'aide, lisibles hors ligne (#115).
- Accueil : « Coller un lien VDB » passe en capsule et n'apparaît que là où le navigateur
  ne propose pas de lui-même le lien copié.
- Une file écrite par la v2.7.0 se rejoue telle quelle.

Décisions : [hors-lot](lots/hors-lot/decisions.md) (Hecata, barre haute),
[Lot 9](lots/09-import-vdb/decisions.md) (notes),
[Lot 19](lots/19-aide-utilisateur/decisions.md) (article) et
[Lot 20](lots/20-lien-jeu/decisions.md) (bouton de l'accueil).

## v2.7.0, 2026-12-31

Lot 20, lien avec Master of the Night, placé avant le Lot 16 (V27 de
[roadmap-v3.md](roadmap-v3.md)), sur la branche `feat/lien-jeu` (PR #110 fusionnée en `29bc222`). Aucune
révision, aucune route, aucun type `/sync` ni version Dexie nouveaux : la base reste à
`e5c9a1f37b24` et le contrat à 86 opérations sur 54 chemins. Deux champs s'ajoutent au
contrat : `played_decklist`, facultatif, dans `GameCreate` et `game.create`, et
`snapshot` dans `VdbDeckRead`.

- Lien avec le jeu. « Copier pour Master of the Night » donne au jeu un deck et sa
  liste ; à la fin d'une partie, « Envoyer à Gurchon » ouvre une saisie déjà remplie,
  enregistrée seulement après validation. Le deck est retrouvé par sa référence, par VDB ou
  par sa liste, et la partie garde la liste réellement jouée. Un lien reçu pendant une
  saisie attend qu'elle soit finie. « Coller un lien » reste le secours quand la PWA
  ne capte pas le lien. Format : [reference/lien-jeu.md](reference/lien-jeu.md).
- Lien VDB copié. L'application propose d'importer le deck dont l'adresse vient d'être
  copiée sur VDB, ou de le mettre à jour s'il est déjà lié, sur toute page. Un deck vivant
  reste lié à VDB, un snapshot ou une liste portée par l'adresse non.
- Parties, Tournois, Bilan et compte-rendu dans le même style : le résultat en grand,
  « Game Win » en étiquette, des cartes au téléphone, une liste et un panneau au bureau.
  Le Bilan montre un axe à la fois. L'impression d'un compte-rendu ne change pas.
- Tournoi en cours : une pastille les compte dans l'onglet « Tournois », et « Saisir le
  classement » mène, en haut de page, à l'étape qui termine le tournoi.
- Finale gagnée au classement : le Game Win d'une finale s'enregistre dès 0,5 VP, une
  égalité de VP se départageant par le classement des rondes (VEKN 3.7.5). Les autres
  parties gardent le seuil de 2 VP.
- Actions d'un deck regroupées en trois menus, Éditer, Collection et Partager, en haut
  de l'éditeur au téléphone.
- Synchronisation : la correction d'une opération refusée, au bureau, repart des valeurs
  de l'opération choisie, et non de celle affichée avant.
- Staging : nom et icône propres à la PWA du staging.
- Une file écrite par la v2.6.0 se rejoue telle quelle. Une partie avec
  `played_decklist`, envoyée à un serveur v2.6, y est refusée : back et front se
  déploient ensemble, et avant la sortie publique du bouton dans le jeu.

Décisions : [lots/20-lien-jeu/decisions.md](lots/20-lien-jeu/decisions.md).

## v2.6.0, 2026-12-30

Lots 15 et 19 repris en parallèle le 2026-12-19 (V24 de
[roadmap-v3.md](roadmap-v3.md)), pour l'accueil et l'onboarding, sur la branche
`feat/accueil-guide` (V25, PR #97 fusionnée en `93e74bb`, release publiée le
2026-12-29). Une
révision, R23 (`e5c9a1f37b24`), après celle des prêts : une table nouvelle,
`tutorial_progress` (37 tables), et le
journal `sync_operation` recréé pour élargir ses deux CHECK. Un type `/sync`
nouveau, `tutorial.record` (30 types, 11 genres de ressource), et deux routes,
`GET /moi/tutoriels` et `PUT /moi/tutoriels/{tutorial_key}` : 86 opérations
sur 54 chemins. Version 12 du miroir Dexie (magasin `tutorialProgress`).

- Accueil (Lot 15, aucun changement de données). La mise en route se fait dans
  l'accueil, en tableau au bureau et en liste au téléphone ; ses étapes
  sont concurrentes, « Faite » ou « À faire », avec un bouton sur chaque étape
  non faite (D1, D7), et « Masquer » retire le bloc pour le compte, sans retour
  (D12). Deux listes de cinq decks au plus, « Derniers modifiés » et
  « Derniers joués », montrent quand et un badge de légalité (D9) ; le bloc « À
  faire » est retiré, l'alerte de synchronisation reste seule. Les dernières
  parties ont un lien vers le bilan (D5). L'accueil ne fait plus aucun
  appel serveur : la légalité d'un deck a une jumelle TypeScript, sur une table
  de cas commune avec le serveur (D2, D6). Le chiffre de la collection compte
  les exemplaires possédés, et non les lignes. Les compteurs ne s'affichent que
  non nuls, case par case, la rangée disparaît sur un compte vide (D8), et la
  case « GW » ne compte que les trois derniers mois (D9). Au téléphone, les
  compteurs tiennent en carré, sur deux colonnes égales.
- Centre d'aide (Lot 19). La page `#/aide`, avec des liens profonds
  `#/aide/<article>`, porte dix articles en Markdown embarqués dans la PWA, donc
  lisibles hors ligne, classés en cinq catégories et recherchables. Une icône
  « ? » dans la barre du haut et du téléphone y mène, avec des liens
  contextuels depuis la Collection, les Decks et la Synchronisation, et une entrée
  « Aide » dans le menu du compte, au bureau.
- Tutoriels (Lot 19). Deux parcours, « Découvrir l'application » et « Ajouter une
  carte à sa collection », qui mettent un élément en évidence et se pilotent au
  clavier ; ils n'enregistrent aucune donnée métier. L'accueil propose le tour au
  premier lancement, jamais automatiquement. L'issue d'un tutoriel, terminé ou
  quitté, est mémorisée par compte : le statut le plus avancé l'emporte, dans
  la limite de 100 lignes par compte. Pas de remise à zéro (D5), et la
  progression reste hors de l'export du compte (D6).
- Prêts dans la prise en main : une quatrième étape de mise en route, le bouton
  des prêts en action secondaire sur l'accueil, un article d'aide « Prêts et
  emprunts » et une huitième étape au tour guidé.
- Checklist d'assemblage : les cases d'une carte qui ne tiennent pas sur une
  ligne passent sur une ligne supplémentaire, à l'écran et à l'impression.
- « Cartes nouvellement acquises » : le stepper passe à gauche de la ligne.
- Déploiement : nginx compresse les fichiers statiques du front (rôle
  `react_frontend`), 856 Ko à télécharger pour l'application complète au lieu de
  2 270 Ko.
- Documentation : feuille de route découpée par version (`roadmap-v1`,
  `roadmap-v2`, `roadmap-v3`), vision d'architecture de l'écosystème et
  proposition de découpage modulaire.
- Dépendances : mise à jour des groupes Dependabot du front (9 paquets, dont
  `vite` 8.4.3 et `@playwright/test` 1.66.0) et du back (`fastapi` 0.168.1,
  `ruff` 0.17.7).
- Une file écrite par la v2.5.1 se rejoue telle quelle après la montée du miroir.
  Une file qui porte un `tutorial.record`, envoyée à un serveur v2.5, y est
  refusée : back et front se déploient ensemble. Le `downgrade` de R23 est
  refusé dès qu'une progression ou une opération `tutorial.record` existe. La
  révision a été essayée sur une copie de la base servie avant la mise en service.

Décisions : [lots/15-accueil/decisions.md](lots/15-accueil/decisions.md),
[lots/19-aide-utilisateur/decisions.md](lots/19-aide-utilisateur/decisions.md).

## v2.5.1, 2026-12-29

Suites du Lot 14b et corrections, issues #100 à #106, PR #107 fusionnée en
`98bc2d2`, tag sur le commit de clôture, qui ne change que la documentation. Aucune révision ni version Dexie. Le contrat garde ses
84 opérations : `LoanUpdate` gagne un champ facultatif, `base_lines` (D37), et
deux descriptions d'erreur changent.

- Une carte empruntée qui ne sert aucun deck entre dans un deck en un geste,
  par tous les chemins : picker, détail d'une carte, « Prendre au stock »,
  import et mise à jour depuis VDB, ajout depuis Chercher. Les libres passent
  d'abord, et le `+` d'une ligne ne prend jamais une carte empruntée d'office
  (D24, D31, D34). « + Une carte empruntée », dans le détail d'une ligne,
  remplace d'abord un proxy de la carte, même d'une autre impression (D33).
  Un deck « Complet » en reçoit une : l'autorisation de proxy s'ouvre le temps
  du geste (D30). Le résumé compte les cartes par prêteur (D35).
- D12 compte les cartes prêtées pendant le tournoi, des deux côtés de la
  jumelle. Les refus de championnat s'écrivent une phrase par ligne, avec les
  nombres en gras, par un seul composant (#101) ; un tournoi qui passe en
  championnat rend D12 et D20 dans le même 409.
- Sur la fiche d'une carte, « Prêter » d'abord, puis « Emprunter », en 44 px
  (D26) ; au téléphone, les boutons du Carnet restent sur la ligne du nom
  (D27) ; les compteurs des prêts prennent le format de `CountStepper` (D32,
  D36).
- La popup de mise à jour montre les notes de toutes les versions parues
  depuis celle de l'appareil (D29). Le « Journal des versions »
  (`#/compte/versions`) les garde toutes et se lit hors ligne ; il s'ouvre
  depuis l'écran Compte et, au bureau, depuis le menu du compte (D39).
  `release-notes.json` porte une liste `releases`, lue sans jeton au
  déploiement.
- Un `loan.update` rejoué n'efface plus un retour saisi sur un autre appareil :
  le serveur fusionne ligne à ligne contre `base_lines` et refuse en
  `conflict`, sans rien écrire, une ligne touchée qui a changé (D37, recette
  T10). Une ligne rendue qui nomme un deck supprimé n'empêche plus de modifier
  le prêt.
- Les noms longs ne débordent plus, à 390, 320 et 1440 px (D38, recette T21).
  Sous 440 px, « Prêté à … » passe sur sa ligne dans « Mes prêts » et le
  journal, et le nom d'une carte prend sa rangée dans la composition d'un deck,
  où il disparaissait à 320 px.
- La CI gagne un quatrième job, « Style et débordement » : Stylelint, Prettier
  sur le CSS, un contrôle e2e de débordement et de chevauchement, et sur une
  PR une comparaison d'images du CSS de la base et de la tête, qui signale
  sans bloquer (D38). Sept vulnérabilités npm des outils de build sont
  corrigées.
- Technique : la fuite de `CatalogProvider` qui rendait la CI rouge par
  intermittence est corrigée (#104) ; les avertissements de pytest sont traités
  à la cause, avec Starlette 1.11.2 (#105).

Décisions : [lots/14d-suites-prets/decisions.md](lots/14d-suites-prets/decisions.md),
recette : [lots/14d-suites-prets/recette.md](lots/14d-suites-prets/recette.md).

## v2.5.0, 2026-12-28

Lot 14b, prêts de cartes, PR #99, tag sur `ed713c1`. Une révision, R22
(`d4b7e2a9c615`), qui crée `loan`, `loan_line` et `loan_return` (36 tables) et
recrée le journal `sync_operation` avec une colonne `loan_id` ; aucune
conversion de données. Quatre types `/sync` nouveaux (`loan.create`,
`loan.update`, `loan.return`, `loan.delete`, vingt-neuf en tout) et six routes
sous `/prets` : 84 opérations sur 52 chemins. Base IndexedDB en version 11
(110 dans le panneau Application), avec un magasin `loans` ; export du compte
en forme 5.

- « Mes prêts », rangement fictif de la Collection sous « Non rangé », montre
  les prêts en cours dans les deux sens ; son « Journal des prêts » garde les
  prêts clos. Les deux se trient par échéance, retards d'abord, par date,
  carte, quantité, personne, sens ou notes.
- On prête depuis un rangement ou depuis un deck, à une personne du Carnet ou
  créée à la volée, avec une date de retour prévue si on veut. Une carte
  prêtée n'est plus libre ; prêtée depuis un deck, elle reste dans sa ligne
  avec l'icône « prêtée ». Un prêt se rend en une ou plusieurs fois, se
  modifie et se supprime.
- Une carte empruntée entre dans « Mes prêts ». Elle peut servir un deck, où
  elle prend la place d'un proxy de la même impression, par « Pour un deck » à
  la saisie de l'emprunt ou par « Remplacer par une carte empruntée » dans le
  détail de la ligne. Rendue, ou retirée de la ligne par le « − », elle laisse
  de nouveau un proxy (D23). Un deck que l'emprunt rend complet perd son
  autorisation de proxy et la retrouve au retour. Une carte empruntée qui ne
  sert aucun deck n'est proposée nulle part.
- En championnat national, en Grand Prix et en championnat continental, la
  saisie d'une partie refuse un deck qui a une carte prêtée pendant le tournoi
  (D12) ou qui joue un proxy (D20, règlement VEKN 4.5). Une carte empruntée y
  compte comme réelle si elle est dans le deck du premier au dernier jour. Les
  parties d'un tournoi déjà terminé ne sont pas contrôlées (D22).
- « Emprunter » et « Prêter » sur la fiche d'une carte de la Collection ; sur
  l'accueil, « Prêter une carte », qui devient « Suivre mes prêts » dès qu'un
  prêt court, et les retards signalés.
- Le Carnet ajoute directement une personne ou un lieu, par le champ en tête
  de chaque liste ; une personne qui a un prêt ne se supprime pas.
- Tout marche hors ligne, prêts et retours compris. Une file écrite par la
  v2.4 se rejoue telle quelle ; une opération `loan.*` envoyée à un serveur
  v2.4 y serait refusée en 422 : back et front se déploient ensemble.

Décisions : [lots/14b-prets/decisions.md](lots/14b-prets/decisions.md),
recette : [lots/14b-prets/recette.md](lots/14b-prets/recette.md).

## v2.4.0, 2026-12-14

Lot 18, changer l'impression d'une ligne de deck, PR #94, tag sur `d7f6ab7`.
Une révision, R21 (`c18e5a7d3f20`), qui élargit le CHECK de type du journal
`sync_operation` ; aucune table ni colonne nouvelle, aucune version Dexie. Un
type `/sync` nouveau, `deck_card.reprint`, et sa route : 78 opérations sur
49 chemins.

- Changer l'impression d'une ligne de deck. Dans le détail d'une carte, le
  bouton « Impression » au bout d'une ligne déplie un contrôle sous elle. Les
  proxies passent vers n'importe quelle extension et n'importe quelle langue,
  en totalité ou en partie : on peut ne changer que la langue. Les exemplaires
  possédés passent vers une impression qui a des exemplaires libres ; si « Non
  rangé » n'en a pas assez, on choisit les rangements d'où prendre le reste,
  transféré vers « Non rangé ». Une ligne qui existe déjà dans l'impression
  choisie absorbe le changement, possédés et proxies comptés à part. Les
  exemplaires libérés retournent dans « Non rangé ». Le changement passe en
  entier ou il est refusé, la ligne d'origine intacte.
- « Remplacer des proxies » se replie derrière une pilule
  « Remplacer des proxies · N ». Dépliée, elle propose d'abord les cartes
  libres de la collection, s'il y en a, puis « Cartes nouvellement acquises » :
  un compteur par ligne en proxy et un seul « Confirmer · N » pour toutes les
  lignes, envoyées dans une seule transaction de la file.
- « + Un proxy » rejoint les boutons d'ajout depuis le stock, sur la même rangée.
- La mention Dark Pack se tient en bas de l'écran, sur toutes les pages, y
  compris une liste partagée et un compte-rendu public, qui partagent désormais
  la même marque en tête. Elle ne s'imprime pas avec le compte-rendu.
- Un deck archivé n'a plus ni « Impression » ni « Checklist d'assemblage » (D17,
  constaté pendant la recette).
- La branche porte aussi la relecture de la refonte d'apparence (V16) : filtres
  de la Collection en pilules, suppression groupée en trois temps, détail d'une
  carte en proxy. La CI tient désormais des planchers de couverture : 98 % des
  lignes au back ; au front, 97 % des instructions, 98 % des lignes, 97 % des
  fonctions et 90 % des branches.
- Une file écrite par la v2.3 se rejoue telle quelle. Une file qui porte un
  `deck_card.reprint`, envoyée à un serveur v2.3, y est refusée : back et front
  se déploient ensemble.

Décisions : [lots/18-impression-proxy/decisions.md](lots/18-impression-proxy/decisions.md),
recette : [lots/18-impression-proxy/recette.md](lots/18-impression-proxy/recette.md).

## v2.3.0, 2026-12-12

Lot 17, manques et assemblage, PR #93, tag sur `a362a1a`. Aucune révision,
contrat inchangé dans sa forme,
aucun type `/sync` nouveau.

- Le statut d'un deck ne se règle plus à la main, il se calcule. Un deck est
  « Complet » quand sa liste est légale ce jour-là et qu'il ne joue aucun proxy :
  il est prêt à jouer avec vos propres cartes. Tout autre deck est « En
  préparation ». Le bouton « Marquer monté » disparaît, l'onglet « Montés »
  s'appelle « Complets », et l'accueil compte les « decks complets ». Un deck
  peut aussi changer de statut le jour où une carte est bannie ou une extension
  devient légale.
- À la mise à jour, les decks jusqu'ici « Montés » qui jouent des proxies passent
  « En préparation ». Sur la production, huit decks sont dans ce cas. Ils
  redeviennent « Complets » une fois leurs proxies remplacés par de vraies
  cartes, par exemple avec « Prendre au stock ».
- La checklist d'assemblage, depuis la page d'un deck qui joue des proxies : une
  ligne par carte et une case par exemplaire, grise pour une carte déjà dans le
  deck, colorée pour un proxy qu'une carte libre de votre collection peut
  remplacer, vide pour une carte à vous procurer. Une case colorée dit, au survol
  ou au toucher, dans quels rangements sont les cartes libres. « POD » signale
  les cartes disponibles en impression à la demande. Les notes du deck sont en
  tête, une légende en bas. Elle s'imprime sur une page A4 et s'ouvre hors ligne.
- Quand une modification rend un deck complet, l'autorisation de proxy est
  retirée d'elle-même, et la mention « proxies autorisés » disparaît d'un deck
  complet. Un deck encore illégal garde la sienne. La case reste dans
  « Modifier » pour la remettre.
- Un vampire advanced porte l'icône ADV dans les tableaux de deck.
- Hors ligne, le statut et l'autorisation de proxy restent ceux que le serveur a
  donnés en dernier, jusqu'à la synchronisation.

Décisions : [lots/17-manques-assemblage/decisions.md](lots/17-manques-assemblage/decisions.md),
recette : [lots/17-manques-assemblage/recette.md](lots/17-manques-assemblage/recette.md).

## v2.2.0, 2026-12-10

Lot Import VDB, PR #89, tag sur `a71a86e`. Aucune révision, contrat inchangé,
aucun type `/sync` nouveau : seul l'ordre des écritures d'un deck change.

- À l'import d'un deck VDB, un formulaire propose carte par carte les exemplaires
  libres de la collection, rangement par rangement, dans toute langue et toute
  extension ; rien n'est choisi d'avance. Ce qui n'est pas pris entre en proxy,
  comme avant. Une carte prise dans un autre rangement passe dans « Non rangé »
  (tant que le Lot 15 n'est pas fait).
- « Mettre à jour depuis VDB » propose les mêmes exemplaires pour les cartes
  ajoutées et les hausses, et sa liste des changements dit ce qui vient de la
  collection.
- « Prendre au stock » remplace les proxies d'un deck par les exemplaires libres,
  pour le deck entier ou, depuis son détail, pour une carte seule ; l'autorisation
  de proxy part quand il n'en reste plus.
- Dans le détail d'une carte, un exemplaire du stock remplace un proxy au lieu
  d'ajouter une carte, « Ajouter à ma collection » remplace « Plus un proxy », et
  une ligne qui mêle cartes possédées et proxies s'affiche sur deux rangées.
- Hors ligne, une carte prise à la collection s'écrit en deux temps : la ligne en
  proxy, puis la prise. Si un autre appareil a pris les exemplaires entre-temps,
  seule la prise est refusée et la ligne reste en proxy. Cela vaut aussi pour un
  simple ajout au deck dans un deck qui autorise les proxies (P11, issu de la
  recette sur le staging).

Décisions : [lots/14c-import-vdb/decisions.md](lots/14c-import-vdb/decisions.md),
recette : [lots/14c-import-vdb/recette.md](lots/14c-import-vdb/recette.md).

## v2.1.0, 2026-12-09

Hors lot, PR #88 et le correctif `bae18e4`, tag sur `bae18e4`. Aucune révision,
contrat inchangé, aucun type `/sync` nouveau.

- Suppression groupée dans la Collection, sur un retour d'usage : un précon versé
  dans la mauvaise langue ne se retirait que ligne par ligne. « Sélectionner »
  met une case devant chaque ligne (mobile et bureau), et une ligne cochée
  montre « − 1/3 + à supprimer ». « Supprimer les N lignes affichées » prend ce
  que montrent une recherche, un filtre ou un rangement, et n'est proposé que
  sous l'un d'eux. Une feuille récapitule les lignes, puis confirme.
- Seuls les exemplaires libres partent : une entrée en partie jouée par un deck
  descend jusqu'au nombre joué, une ligne toute jouée reste, et la feuille dit
  dans quel deck. Corrigé à la recette sur le staging, avant la production : le
  tag, d'abord posé sur `8b1cb5b`, a été déplacé sur le correctif.
- Les écritures partent en file en une seule transaction
  (`actions.writeStockEntries`) : la suppression marche hors ligne.
- Feuille de route : la v2.1 étant prise, les lots prévus reculent d'une
  mineure (V12) ; le lot Import VDB passe en v2.2.

## v2.0.1, 2026-12-09

Hors lot, PR #84, #85 et #87, tag sur `1ec0318`. Aucune révision, contrat
inchangé.

- Une popup annonce une nouvelle version avec les notes de sa release GitHub,
  lues au déploiement de production dans `release-notes.json`, et ne propose
  « Mettre à jour » qu'une fois la file de saisies vide ; elle remplace le
  bandeau. Les notes ne paraissent qu'à partir de la version suivante : une
  coquille v2.0.0 ne sait pas les lire et montre encore le bandeau.
- L'application s'appelle « Gurchon Hall: VTES collection, decks and results »
  (manifeste et titre de la page), et l'écran « Atelier » devient « Accueil ».
- Un test vitest instable stabilisé (#84).
- Déploiement : les fragments JS des builds précédents restent servis 90 jours,
  et un fichier absent de `/assets/` rend une 404. Sans cela, une page restée
  sur l'ancienne version pendant la mise à jour recevait la page d'accueil à la
  place d'un fragment et restait blanche jusqu'au rechargement (vu sur le
  staging en passant de 2.0.0 à 2.0.1, corrigé avant la production, commit
  `36e9a85`).

Décisions : [lots/hors-lot/decisions.md](lots/hors-lot/decisions.md), et
[reference/deploiement.md](reference/deploiement.md) pour les notes de release
et les fragments gardés.

## v2.0.0, 2026-12-08

Lot 14, inventaires et classeurs, PR #82, tag sur `fad8743`. Révision R20, la
première qui convertit des données de production.

- Rangements (classeur, boîte, tiroir, autre) avec pictogramme et couleur, et
  « Non rangé », réservé, où R20 place toute la collection d'avant ; gestion dans
  une feuille « Rangements », hors ligne compris.
- Collection en vue « Tout » : une ligne par carte, langue et extension, avec le
  total et un symbole par rangement et par deck ; filtres par rangement (dans
  l'adresse) et par type de carte de bibliothèque.
- Feuille d'une ligne par rangement, « Ranger… » (`stock.transfer`), « Ajouter dans
  un autre rangement » ; champ « Rangement » à la création, au versement et dans
  Chercher. Supprimer un rangement plein verse son contenu dans « Non rangé ».
- Le deck devient une zone calculée et puise toujours dans « Non rangé » ; le choix
  du rangement d'un deck vient au Lot 15.
- Contrat à 77 opérations sur 48 chemins, quatre types `/sync` de plus (24), Dexie 10,
  export du compte en `format_version` 4.
- La coquille sonde la version du serveur et propose une nouvelle version en
  quelques minutes (recette T10) ; chunk d'entrée ramené de 633 à 140 kB.
- Mises à jour Dependabot #80 et #81.

Décisions : [lots/14-inventaires/decisions.md](lots/14-inventaires/decisions.md),
recette et relevés de mise en service dans
[lots/14-inventaires/recette.md](lots/14-inventaires/recette.md).

## v1.2.2, 2026-11-28

Retours d'usage, PR #78, tag sur `e68a3a7`. Révisions R18 et R19.

- La légalité d'un deck se relit d'elle-même, sans clic ni touche `R` (issue #72) ;
  une seule pastille « Légal » / « Illégal », motifs au survol ou au toucher.
- « Verser un produit » choisit dans une liste groupée par extension (issue #73).
- Une note par ligne de la table d'une partie, la mienne comprise, et la case
  « Inclure mes notes de table » du compte-rendu, cochée par défaut.
- Écran du compte-rendu refait (panneau au bureau, feuille Réglages au téléphone).
- Nom à afficher dans les comptes-rendus, réglé dans l'écran Compte (`PATCH /moi`),
  repris dans l'export du compte sans changer `format_version`.
- Mises à jour Dependabot #75, #76 et #77.

Décisions : [lots/13c-retours-usage/decisions.md](lots/13c-retours-usage/decisions.md). Les issues
#72 et #73 ont été fermées à la mise en production.

## v1.2.1, 2026-11-26

Compte-rendu de tournoi et issue #71, PR #74, tag sur `a9573ea`. Révision R17.

- Compte-rendu d'un tournoi (issue #68, sans ses commentaires) : trame fixe nourrie
  par les notes, aperçu hors ligne, versions coupées par le serveur, lien public
  toujours vivant, PDF par l'impression de la page.
- Image d'une carte au survol ou au toucher d'une ligne sur une liste partagée
  (issue #71).
- Toutes les decklists suivent l'ordre des types de bibliothèque de VDB.
- Export du compte en `format_version` 3.

Décisions : [lots/13b-compte-rendu/decisions.md](lots/13b-compte-rendu/decisions.md).

## v1.2.0, 2026-11-22

Lot 13, partage, tag sur `2b26ab1`. Révision R16.

- Lien public vers une decklist, vivant ou figé, lu sans compte sur `#/liste/<jeton>`,
  révoqué seulement par une purge.
- Depuis la page publique : export, « Réviser », « Dupliquer » et « Comparer ».
- Export aux formats `TWD`, `JOL` et `LACKEY` de VDB ; art de l'extension dans la
  Collection.
- Correctif de la purge d'une sélection trouvé sur le staging (PR #70).

Décisions : [lots/13-partage/decisions.md](lots/13-partage/decisions.md).

## v1.1.1, 2026-11-21

Correction hors lot, tag sur `c954d51`, sans révision.

- Connexion par l'adresse ou le nom d'utilisateur, dans un seul champ.
- Bouton « Afficher le mot de passe » et règles du mot de passe cochées à
  l'inscription.

Les numéros de version n'avaient pas été montés : `/health` et l'écran Compte
affichaient encore 1.1.0 jusqu'à la v1.2.0. Décisions :
[lots/hors-lot/decisions.md](lots/hors-lot/decisions.md).

## v1.1.0, 2026-11-20

Lot 12, consolidation, tag sur `ddb2cf3`. Révision R15, la première appliquée à la
base de production.

- Écran Compte : mot de passe, sessions ouvertes et fermeture, export du compte.
- Sessions glissantes, 14 jours sans usage et 90 jours au plus.
- Service worker en mode `prompt`, avec un bandeau qui attend la file.
- Journaux JSON de l'API, `scripts/sync_report.py`, `ops/fetch_backups.sh`.
- Tris repliés, légende des raccourcis `?`, onglets de la liste des decks.
- Correctif du champ « Ex. » de la Collection avec jsdom 31 (PR #66).

Décisions : [lots/12-consolidation/decisions.md](lots/12-consolidation/decisions.md).

## v1.0.0, 2026-11-17

Première mise en ligne (Lot 11), sur `gurchon.spigushe.com`. Elle contient les
Lots 0 à 9, Chercher et Affichage des decks. Publiée d'abord en pré-release, elle a
été passée en release complète parce que le rôle de déploiement ne lit que
`/releases/latest`. Le tag avait été coupé avant la correction du domaine dans
`ops/`, réalignée par la v1.1.0.

Décisions : [lots/11-deploiement/decisions.md](lots/11-deploiement/decisions.md) et
les dossiers des lots précédents.
