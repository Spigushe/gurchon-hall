# Roadmap v3 — Ouverture à la communauté et internationalisation

> Statut : pilotage, en préparation ; premiers arbitrages le 2026-12-17 (V23), reprise des Lots 15 et 19 en parallèle le 2026-12-19 (V24), livraison en v2.6.0 décidée le 2026-12-28 (V25) et en production le 2026-12-30, Lot 15b confirmé en v3 le même jour (V26), le reste du périmètre à arbitrer
> Lot : v3 — Lots 15, 15b et 19, commentaires, Archon conditionnel ; reprend les points 20, 21, 23, 26 et 28 de la v2
> Voir aussi : [feuille de route](roadmap.md), [roadmap-v2.md](roadmap-v2.md), [vision architecturale de l'écosystème](reference/vision-architecturale-ecosysteme.md), [proposition de découpage modulaire](reference/proposition-decoupage-modulaire-et-microservices.md), [plan du Lot 19 — aide utilisateur](lots/19-aide-utilisateur/plan.md), [première réflexion sur l'aide](lots/a-venir/aide-plan.md), [brief Archon](lots/a-venir/brief-archon.md)

## Synthèse de pilotage

La v3 est envisagée comme une version d'ouverture à un public plus large dans la
communauté VTES. Cette roadmap regroupe les axes de travail proposés ; elle ne
constitue pas encore une liste de lots engagés. Le périmètre, les priorités, les
langues, le calendrier et les critères de diffusion restent à arbitrer.

Axes de la v3 :

- **Internationalisation (i18n)** : l'interface est aujourd'hui en français ;
  seuls les noms et textes de cartes, venus du catalogue krcg, sont en anglais. Préparer les fondations i18n et traduire les parcours prioritaires.
  Les langues à livrer restent à choisir ; l'anglais est un candidat à confirmer.
  L'i18n couvre l'interface, les formats régionaux, l'aide, les tutoriels et la
  documentation, tout en préservant l'offline-first.
- **Expérience utilisateur** : améliorer la prise en main, la navigation,
  l'accessibilité, les états vides et les parcours principaux à partir de tests
  avec des joueurs qui ne connaissent pas encore l'application.
- **Accueil et suggestions** : le Lot 15, refonte de l'accueil, est passé en v3
  (V23), puis repris le 2026-12-19 avec le Lot 19, pour l'accueil et
  l'onboarding (V24), et livré avec l'aide et les tutoriels en v2.6.0 le
  2026-12-30 (V25). Le
  Lot 15b, suggestions de decklists et inventaire d'un deck (issue #49), passe
  aussi en v3, après la migration PostgreSQL.
- **Fiabilité des données** : migration du backend de SQLite vers PostgreSQL,
  pour lever les contraintes de SQLite décrites au §5, accompagnée de tests de
  migration, sauvegardes, restauration, supervision et validation de la
  concurrence et de la synchronisation.
- **Domaine dédié** : `gurchon-hall.org` (V19), un sous-domaine par service
  (V23), et le changement d'origine de la PWA installée qu'il entraîne.
- **Documentation** : centre d'aide web autonome (Lot 19, V23), publication
  versionnée et optimisation/réduction obligatoire du format actuel. Prévoir
  l'organisation des contenus par langue et les règles d'accès aux documents
  privés.
- **Identité partagée, retardée (V23)** : le service Identity externe et le SSO
  sortent du chemin de la v3.0.0, qui garde l'authentification par cookie de
  session du Lot 6. Le cadrage du §6 reste pour le moment où ils reviendront.
- **Protection des données et RGPD** : cartographier les données personnelles
  conservées, les champs libres susceptibles de recevoir des données sensibles,
  les données de tiers dans les comptes-rendus publics, les finalités, bases
  légales, durées de conservation, droits et règles de sécurité.
- **Commentaires sur les liens partagés** : commentaires d'abord sur les
  comptes-rendus, puis sur les decklists ; permissions, identité affichée,
  rattachement aux versions, modération, suppression, notifications et cycle
  de vie à détailler. Une version de compte-rendu verrouille les commentaires
  qui la précèdent.
- **Archon** : intégration conditionnelle. L'accès développeur requis pour l'API
  reste à confirmer ; les cas d'usage et la faisabilité doivent être validés
  avant de l'inclure dans le périmètre engagé.

L'ordre proposé, détaillé au §11, est : cadrage et audit, refonte de
l'accueil (Lot 15), modularisation logique, PostgreSQL, suggestions de
decklists et inventaire d'un deck (Lot 15b), domaine dédié et
sous-domaines, fondations i18n, cadrage RGPD et confidentialité des partages,
traduction et amélioration d'usage, centre d'aide (Lot 19), commentaires, puis
Archon si ses prérequis sont remplis ; Identity et SSO viennent après, à une
date non fixée. Des travaux peuvent être menés en parallèle après clarification
de leurs dépendances.

La v3 ne doit pas imposer trois applications ni trois microservices métier :
la trajectoire privilégiée reste un monolithe modulaire. Le fonctionnement
offline-first est un acquis à préserver.

## Décisions de la v3

Les décisions de la v3 suivent la numérotation de celles de la v2
([roadmap-v2.md](roadmap-v2.md), V1 à V21).

### Décision du 2026-12-17

**V23. Premiers arbitrages de la v3**, sur décision de l'utilisateur, après une
relecture de cette feuille de route :

1. **Les Lots 15 et 15b passent en v3**, le Lot 15b après la migration
   PostgreSQL (étape 3 du §11), pour que ses révisions Alembic soient écrites
   directement pour PostgreSQL. Ils reviennent sur les
   points 1 et 2 de V21 : la v2 se termine avec, dans l'ordre, le Lot 14b et le
   Lot 16. La branche `feat/accueil-guide` reste en l'état jusqu'à la reprise
   du Lot 15. Le Lot 15b garde son contenu (V17, V18) et ferme toujours
   l'issue #49 ; jusqu'à lui, tout deck puise dans « Non rangé » (V18).
2. **Le Lot 19 appartient à la v3.** Son plan
   ([lots/19-aide-utilisateur/plan.md](lots/19-aide-utilisateur/plan.md))
   reprend le point 28 de la v2 (centre d'aide et domaine dédié, V19).
3. **Le SSO est retardé.** Le service Identity séparé et le SSO sortent du
   chemin de la v3.0.0 ; l'authentification par cookie de session du Lot 6
   reste en place. Leur place sera fixée plus tard.
4. **Le RGPD et les commentaires entrent dans la séquence** du §11, le cadrage
   RGPD avant toute diffusion élargie.
5. **PostgreSQL est retenu** pour lever les contraintes de SQLite (§5).
6. **Un sous-domaine par service**, ce qui généralise les sous-domaines de V19
   (§8).
7. **La fiabilisation de la file hors ligne** devient un critère de la v3 : une
   file en attente se rejoue sans perte à travers le changement de domaine, la
   migration PostgreSQL et tout changement du mécanisme de session (§12).

### Décision du 2026-12-19

**V24. Reprise du Lot 15 et du Lot 19 en parallèle**, sur décision de
l'utilisateur, pour améliorer l'accueil et l'onboarding :

1. **Le Lot 15 est repris** sur sa branche `feat/accueil-guide` (accueil
   guidé, plan et décisions D1 à D6), qui sort de la pause de V23.
2. **Le Lot 19 est repris en même temps** ([plan](lots/19-aide-utilisateur/plan.md)).
   Son périmètre ne change pas ; cette livraison n'en aborde que les éléments
   dont l'aide et les tutoriels ont besoin. Les deux lots visent la même
   chose : la prise en main de l'application par quelqu'un qui ne la connaît
   pas encore.
3. **Le numéro de la livraison n'est pas fixé.** La production est en v2.4.0.
   Le « v2.5 » du Lot 15 est abandonné ; la livraison sera numérotée selon ce
   qu'elle embarque, quand son contenu sera connu.
4. **Les éléments du Lot 19 dont l'aide et les tutoriels n'ont pas besoin**
   ne sont pas abordés dans cette livraison et gardent leur place (V19, V23).
   Le tri se fait au plan du lot, à l'ouverture du travail. Ce que devient la
   v3.0.0 de V19 et V23, qui portait le centre d'aide, est à revoir une fois la
   livraison numérotée. Le Lot 15b reste après la migration PostgreSQL (V23),
   et le Lot 14b et le Lot 16 gardent leur place en v2 (V21) ; leurs numéros
   (v2.6 pour le Lot 14b) sont à revoir de même.

### Décision du 2026-12-28

**V25. La branche `feat/accueil-guide` sort en v2.6.0**, sur décision de
l'utilisateur, à la fusion du Lot 14b (v2.5.0) dans la branche. Le Lot 15 et les
éléments du Lot 19 repris par V24 sont livrés sous ce numéro. Les décisions
prises sur la branche sont renumérotées, la V22 publiée sur `main` gardant le
sien : les anciennes V22 et V23 de la branche sont V23 et V24. V22
([roadmap-v2.md](roadmap-v2.md)) place le Lot 15b en v2.6 et V23 en v3 : ce
point reste à confirmer. La révision des tutoriels devient R23
(`e5c9a1f37b24`) et la base IndexedDB passe en version 12.

### Décision du 2026-12-30

**V26. Le Lot 15b est livré en v3**, après la migration PostgreSQL, sur
décision de l'utilisateur. Elle confirme V23 et tranche le point que V25
laissait ouvert ; V22, qui le plaçait en v2.6, ne vaut plus pour ce lot. Son
contenu ne change pas (V17, V18) et il ferme toujours l'issue #49. Il ne reste
que le Lot 16 à livrer avant la coupure vers la v3 (V21).

**V27. Le Lot 20 passe avant le Lot 16, en v2.7.0**, sur décision de
l'utilisateur le même jour (D3 du lot) : le lien avec Master of the Night, point
29 de [roadmap-v2.md](roadmap-v2.md). Le Lot 16 est retardé et reste à livrer avant
la coupure vers la v3 (V21).

## 1. Intention

La v3 est envisagée comme une étape de changement d'échelle : faire évoluer Gurchon Hall d'un outil aujourd'hui principalement francophone vers un produit plus abouti, plus robuste et partageable avec un public plus large dans la communauté VTES.

L'interface actuelle est entièrement en français ; seuls les noms et textes de cartes, issus du catalogue krcg, sont en anglais. La v3 est le bon moment pour introduire l'internationalisation (i18n) dans les fondations de l'application, plutôt que d'ajouter des traductions tardivement au fil des écrans.

Cette ouverture ne se résume pas à traduire les libellés. Elle suppose de rendre l'expérience plus facile à découvrir et à utiliser, de fiabiliser l'infrastructure et les données, et d'étudier les intégrations communautaires pertinentes.

**Cette proposition constitue un cadre de préparation, pas un engagement à livrer tous les sujets dans une seule version.** Le périmètre final de la v3, les langues, le contenu exact des améliorations d'usage et l'intégration Archon restent à arbitrer.

## 2. Objectifs de la v3

1. **Ouvrir l'application à davantage de joueurs** : réduire les obstacles à la découverte, à la prise en main et à l'utilisation régulière.
2. **Internationaliser le produit** : permettre plusieurs langues sans dupliquer l'application ni disperser les textes dans le code.
3. **Renforcer la fiabilité** : remplacer SQLite par PostgreSQL pour le backend partagé, avec migrations, sauvegardes, restauration et exploitation maîtrisées.
4. **Préparer un écosystème cohérent** : séparer les responsabilités de Gurchon Hall et de ses services, chacun sur son sous-domaine ; le service d'identité partagé est retardé (V23).
5. **Améliorer l'accompagnement** : fournir une documentation web claire, accessible et à jour, ainsi que des parcours d'aide dans l'application.
6. **Évaluer l'intégration à Archon** : étudier puis, si les prérequis sont obtenus et le cas d'usage validé, connecter Gurchon Hall à l'API Archon.
7. **Préserver les acquis** : maintenir les parcours existants et le fonctionnement PWA offline-first.

## 3. Internationalisation (i18n) — axe structurant

### 3.1 Périmètre

L'i18n doit couvrir l'ensemble de l'expérience utilisateur, et pas uniquement les textes visibles dans les composants :

- libellés, titres, menus, boutons, formulaires, aides contextuelles et messages de confirmation ;
- états vides, chargement, erreurs, validation et notifications ;
- pluriels, nombres, dates, heures et formats régionaux ;
- navigation, accessibilité et contenus des tutoriels ;
- documentation utilisateur publiée sur le web ;
- messages d'erreur API présentés à l'utilisateur, sans rendre les contrats techniques dépendants d'une langue.

Les textes de règles et les données du catalogue VTES doivent être traités séparément des libellés de l'interface. Les noms propres, noms de cartes, disciplines, clans, titres et textes officiels ne doivent pas être traduits automatiquement ni confondus avec les ressources de traduction de l'interface.

### 3.2 Langues

- Le français reste une langue prise en charge et ne doit pas être dégradé par l'introduction de l'i18n.
- La ou les langues supplémentaires à livrer en v3 restent à décider.
- L'anglais est un candidat naturel pour toucher un public VTES international, mais son adoption comme première langue supplémentaire doit être confirmée.
- Le mécanisme doit permettre d'ajouter d'autres langues sans refonte de l'architecture.

La sélection de langue pourra s'appuyer sur une préférence explicite du compte ou de l'appareil, avec une règle de repli déterministe. Le comportement exact entre préférence utilisateur, langue du navigateur et langue par défaut reste à définir.

### 3.3 Principes techniques

- Centraliser les ressources de traduction dans des fichiers ou catalogues dédiés, versionnés.
- Utiliser des clés stables et explicites ; ne pas construire des phrases en concaténant des fragments traduits.
- Gérer correctement les pluriels, variables, formats de date, nombres et paramètres régionaux.
- Éviter les textes visibles codés en dur dans les composants et les messages d'erreur.
- Distinguer les identifiants techniques stables des libellés localisés.
- Prévoir une détection des clés manquantes et une vérification automatisée des ressources.
- Définir une langue de repli et rendre visibles les traductions manquantes en environnement de développement.
- Prévoir l'évolution des textes sans casser les données déjà enregistrées.

Le choix de la bibliothèque i18n, du format de ressources et de l'organisation des namespaces sera effectué après un audit du frontend et des dépendances existantes.

### 3.4 API et données

Les API doivent transporter des identifiants, valeurs et codes d'erreur stables, pas des phrases françaises destinées à l'interface.

- Les erreurs techniques exposent un code stable et, si nécessaire, des paramètres structurés.
- Le frontend transforme ces codes en messages dans la langue active.
- Les données métier ne sont localisées que lorsqu'il existe un besoin métier réel et une source de traduction fiable.
- Les dates sont stockées dans un format non localisé et affichées selon la locale active.
- Les imports et exports existants doivent conserver leur compatibilité et ne pas dépendre de la langue de l'interface.

### 3.5 PWA et mode offline

L'internationalisation doit rester compatible avec l'offline-first :

- les ressources de traduction nécessaires au démarrage et aux parcours essentiels doivent être disponibles hors ligne ;
- le service worker doit mettre en cache les ressources de langue selon une stratégie explicite ;
- le changement de langue ne doit pas nécessiter de connexion si les ressources correspondantes sont déjà disponibles ;
- les opérations /sync restent indépendantes de la langue d'affichage ;
- les données métier et les messages synchronisés ne doivent pas être stockés sous forme de phrases localisées lorsque des codes ou valeurs structurés suffisent.

Il faudra arbitrer entre embarquer toutes les langues et télécharger/cache à la demande les langues supplémentaires. La taille du cache et la disponibilité hors ligne des langues doivent être testées.

### 3.6 Documentation et tutoriels

La documentation web et les tutoriels doivent suivre la même stratégie de langue :

- sources versionnées par langue ;
- navigation permettant d'identifier clairement la langue et les traductions disponibles ;
- absence de traduction supposée : un article non traduit doit être signalé et renvoyer proprement vers une langue disponible ;
- cohérence entre les versions de l'interface et les captures ou instructions documentées.

Le format et le poids des documents actuels doivent être audités et réduits avant publication web, comme prévu dans le cadrage du lot 19.

## 4. Expérience utilisateur et ouverture à un public plus large

La v3 doit profiter de l'ouverture internationale pour améliorer la qualité générale de l'expérience, sans présumer d'une refonte complète.

Axes à examiner lors d'un audit d'usage :

- prise en main d'un nouveau compte et compréhension de la proposition de valeur ;
- clarté de la navigation et des termes métier ;
- découverte des fonctions Collection, Deck building et Results ;
- parcours de première utilisation et états vides ;
- cohérence mobile et bureau ;
- accessibilité clavier, contraste, focus et lecteurs d'écran ;
- retours après action, erreurs compréhensibles et récupération ;
- performance perçue, chargement du catalogue et comportement en réseau dégradé ;
- documentation, tutoriels et aide contextuelle ;
- partage public des ressources et gestion des liens sans compte.

Les priorités devront être établies à partir de retours de joueurs qui ne connaissent pas le projet, et pas uniquement de l'habitude de son auteur. Prévoir une phase de test avec un petit groupe de joueurs francophones et non francophones avant la diffusion plus large.

Les améliorations de l'expérience doivent rester compatibles avec la vision de Gurchon Hall comme cœur technique et les trois domaines métier Collection, Deck building et Results. Elles ne nécessitent pas de créer trois applications séparées pour la v3.

## 5. Fiabilisation de la base de données : SQLite vers PostgreSQL

Le remplacement de SQLite par PostgreSQL est retenu (V23) pour lever les contraintes de SQLite et accompagner l'ouverture à davantage d'utilisateurs.

### 5.1 Contraintes de SQLite à lever

Relevées dans le dépôt le 2026-12-17 :

- **Un seul écrivain pour toute la base.** Un lot `/sync` est traité sous transaction exclusive, prise avant toute lecture (`app.db.locking`). Si une autre écriture tient la base au-delà de 5 s, délai par défaut du pilote, la route rend un 503 avec `Retry-After` ([reference/sync.md](reference/sync.md)). Le verrou couvre la base entière, donc tous les comptes à la fois : plus il y a d'utilisateurs, plus les lots de comptes différents s'attendent les uns les autres.
- **Pas de verrou par compte.** La réserve d'idées ([roadmap.md](roadmap.md), « Socle hors ligne ») note qu'un verrou `/sync` par compte se poserait sous PostgreSQL par `pg_advisory_xact_lock(user_id)` ; SQLite ne l'offre pas.
- **Une base par fichier, sur la machine de l'API.** Les bases séparées logiquement sur un même serveur, voulues pour les services (§6, §8), supposent un serveur de bases joignable par plusieurs processus, ce que SQLite n'est pas.

La taille n'est pas une contrainte à ce jour. Avec des pages de 64 Kio, la taille maximale d'une base SQLite est d'environ 281 To (relevé le 2026-12-17 sur SQLite 3.53.1 : `PRAGMA max_page_count` rend 4 294 967 294 pages). La limite d'environ 1 Go (`SQLITE_MAX_LENGTH`, compilé à 1 000 000 000 octets) porte sur une seule chaîne ou un seul BLOB, pas sur la base.

### 5.2 Travaux

Le changement de moteur ne garantit pas à lui seul une meilleure fiabilité : il doit s'accompagner d'une stratégie de sauvegarde, de restauration, de supervision et de tests de migration.

Travaux à prévoir :

1. Auditer les usages SQLite actuels, transactions, verrous, contraintes, types et requêtes.
2. Vérifier la compatibilité des modèles SQLAlchemy et migrations Alembic.
3. Définir le schéma PostgreSQL, les rôles, les permissions et la configuration.
4. Tester une migration représentative des données existantes.
5. Vérifier les invariants et comparer les données avant/après migration.
6. Tester les opérations concurrentes, notamment les écritures et le traitement de /sync.
7. Mettre en place des sauvegardes automatisées, une rétention documentée et des tests de restauration.
8. Définir la supervision, les alertes et les procédures en cas d'incident.
9. Prévoir un plan de retour arrière avant la bascule de production.

La base applicative Gurchon Hall et la base du service Identity doivent rester séparées logiquement, même si elles sont hébergées sur le même serveur PostgreSQL. Aucun accès direct du backend métier aux tables Identity ne doit être introduit.

Le dimensionnement et le niveau de haute disponibilité devront correspondre à l'usage attendu ; il ne faut pas présumer qu'un cluster complexe est nécessaire pour le lancement communautaire.

## 6. Identité partagée et écosystème (retardée, V23)

**Le SSO est retardé (V23).** La v3.0.0 garde l'authentification par cookie de session du Lot 6 ([reference/contrat-api.md](reference/contrat-api.md)). Ce qui suit est le cadrage à reprendre quand le service Identity reviendra ; sa place dans la feuille de route n'est pas fixée. D'ici là, le Lot 19 ne crée pas de service Identity, et la synchronisation Archon, que V20 rattachait au futur support des comptes, doit trouver sa place sans lui (§13).

Le service Identity, quand il reviendra, sera un service autonome, extérieur au backend métier de Gurchon Hall, afin de permettre à plusieurs produits de partager l'authentification.

Orientation déjà envisagée :

- service Identity séparé du backend Gurchon Hall ;
- base de données Identity dédiée, distincte de la base métier ;
- hébergement possible sur le même serveur PostgreSQL, avec séparation logique et comptes techniques distincts ;
- SSO pour Gurchon Hall et les éventuels produits futurs ;
- gestion centralisée de l'authentification et des sessions ;
- contrôle des autorisations métier conservé par chaque produit ;
- intégration possible avec les accès à la documentation et, si validé, avec Archon ;
- son propre sous-domaine (`account.gurchon-hall.org`, envisagé par V19).

Le protocole (OIDC/OAuth 2.0 ou autre standard adapté), le modèle des clients, les scopes, les durées de session et la stratégie de révocation doivent être définis dans un lot d'architecture dédié.

**Contrainte offline :** Identity est nécessaire pour les opérations en ligne et les échanges serveur, mais ne doit pas empêcher le démarrage de la PWA ni l'accès aux données locales déjà disponibles hors connexion. Une révocation ne peut pas être appliquée instantanément à un appareil déconnecté ; cette limite doit être explicitée.

**Rejeu des files :** passer du cookie de session actuel à un autre mécanisme invalide les sessions ouvertes. Une file d'opérations en attente sur un appareil doit alors se rejouer sans perte après la reconnexion, comme l'exige le §3 de CLAUDE.md ; c'est un critère de passage (§12).

## 7. Intégration Archon — conditionnelle

L'intégration Archon est un objectif à étudier, pas un engagement de livraison de la v3.

La piste actuellement décrite dans [brief-archon.md](lots/a-venir/brief-archon.md) concerne la synchronisation d'un tournoi depuis Archon. Elle dépend notamment de l'accès développeur requis pour l'API, dont l'obtention reste à confirmer.

Avant de planifier une réalisation :

- confirmer l'obtention du rôle ou des accès développeur nécessaires ;
- vérifier l'état actuel de l'API, son périmètre, ses conditions d'utilisation et ses limites ;
- confirmer les cas d'usage prioritaires ;
- définir les données qu'il est autorisé et utile d'importer ;
- documenter l'authentification OAuth2, les scopes et la conservation des secrets ;
- gérer les indisponibilités, erreurs, quotas et évolutions de l'API ;
- prévoir un déclenchement explicite par l'utilisateur et un comportement indisponible hors ligne ;
- vérifier les correspondances entre identifiants Archon, joueurs, tournois et données locales.

L'identité partagée peut fournir un emplacement d'intégration ou une gestion de clients, mais elle ne doit pas devenir un proxy fourre-tout. Le connecteur Archon doit avoir un périmètre et des permissions dédiés.

Si les accès ou les cas d'usage ne sont pas validés, le lot Archon reste hors du chemin critique de la v3.

### 7.1 Piste : les decklists des finalistes pour le Lot 15b

*Piste consignée le 2026-12-17 à la demande de l'utilisateur, non décidée.* Le corpus des suggestions du Lot 15b part de la TWDA de krcg, qui ne contient que des decks gagnants. Archon pourrait y ajouter les decks des finalistes. Le détail, établi d'après le relevé de l'API du 2026-11-02 et non revérifié depuis, est dans le [brief Archon](lots/a-venir/brief-archon.md), section « Piste : les decklists des finalistes ».

En résumé :

- `/v1/decks?tournament=…` ne sert les decks d'un tournoi qu'une fois celui-ci terminé, selon son `decklists_mode` (vainqueur seul, finalistes ou tous), et jamais un deck rendu privé ;
- un jeton d'application (`client_credentials`, portée `api:read`) suffit, appelé depuis le back : cette piste ne dépend pas du service Identity retardé (V23), seulement du rôle DEV ;
- les decks seraient gardés comme une donnée commune, sans identifiant de joueur ;
- ordre proposé : le Lot 15b sur la TWDA d'abord, Archon ensuite comme seconde source, une fois le rôle DEV obtenu et un essai fait.

## 8. Documentation web et domaine dédié

### 8.1 Un sous-domaine par service (V23)

L'outil quitte `spigushe.com` pour un domaine propre, `gurchon-hall.org` (V19). Chaque service y a son sous-domaine (V23). V19 envisageait :

| Service | Sous-domaine | Statut |
| --- | --- | --- |
| Application | `gurchon-hall.org` | V19 |
| Centre d'aide | `wiki.gurchon-hall.org` | V19, Lot 19 |
| Pages publiques (listes partagées, comptes-rendus) | `share.gurchon-hall.org` | « peut-être » dans V19, à confirmer |
| Comptes | `account.gurchon-hall.org` | V19 ; retardé avec le SSO (V23) |
| API | à choisir | servie aujourd'hui sous `api-gurchon.spigushe.com` |

Points à traiter avec le changement de domaine :

- une PWA installée reste liée à son origine : les appareils installés sous `gurchon.spigushe.com` devront rejouer leur file d'attente, puis réinstaller l'application ([lots/a-venir/aide-plan.md](lots/a-venir/aide-plan.md)) ; prévoir la redirection et la communication aux utilisateurs ;
- le cookie de session, le CORS (`BACKEND_CORS_ORIGINS`) et `API_ROUTE_PREFIXES` dépendent des origines ; à revoir pour chaque sous-domaine ;
- staging suit le même découpage.

### 8.2 Documentation web

La v3 doit rendre l'aide consultable indépendamment de l'application :

- site documentaire autonome, responsive et accessible par URL ;
- sources versionnées dans Git et publication reproductible ;
- navigation, catégories, recherche et liens profonds ;
- articles alignés sur les fonctionnalités réellement livrées ;
- liens contextuels depuis l'application ;
- contenus organisés par langue ;
- gestion des contenus publics et privés selon les permissions.

La réduction et l'optimisation du format documentaire actuel est obligatoire avant publication. Le format cible, le générateur, le nom de domaine, l'hébergement et les règles d'accès restent à décider dans le lot 19.

Les pages publiques peuvent être indexables et partageables. Les documents privés ou administratifs ne doivent pas être exposés par le seul fait qu'ils sont publiés sur le même site : leur contrôle d'accès doit être réel, y compris pour les fichiers et pièces jointes.

## 9. Protection des données personnelles et RGPD

L'ouverture communautaire et l'ajout d'interactions entre comptes rendent nécessaire un audit formel des traitements de données personnelles avant la diffusion de la v3. La présente section est un cadrage produit et technique ; elle ne constitue ni une qualification juridique définitive ni une attestation de conformité.

### 9.1 Données actuellement conservées — inventaire fonctionnel

L'examen du README, du contrat d'API et des modèles actuels fait ressortir les catégories suivantes :

| Catégorie | Données identifiées dans le produit | Points d'attention |
| --- | --- | --- |
| Compte | Adresse e-mail, nom d'utilisateur, nom d'affichage, rôle, date de création, empreinte du mot de passe | L'adresse e-mail est une donnée personnelle ; le nom d'utilisateur et le nom affiché peuvent identifier publiquement le titulaire. Le mot de passe en clair n'est pas conservé : seul son hachage Argon2id l'est. |
| Sessions et appareils | Empreinte SHA-256 du jeton de session, dates de création, dernière utilisation et expiration, User-Agent | Le jeton brut n'est pas stocké en base ; aucune adresse IP n'est conservée dans `auth_session`. Le User-Agent peut contribuer à distinguer un appareil. |
| Identité des joueurs | Nom du compte-joueur « Moi », noms saisis pour les adversaires | Les noms d'adversaires sont des données personnelles de tiers, même si ces personnes n'ont pas de compte Gurchon Hall. |
| Activité de jeu | Dates et heures, lieux et villes, tournois, rondes, sièges, résultats personnels, decks joués, classements et notes | L'historique peut révéler des habitudes, des déplacements, des fréquentations et des préférences. L'agrégation de dates, lieux et résultats peut rendre une personne identifiable. |
| Lieux | Nom, ville et notes libres | Les notes peuvent contenir des informations personnelles non prévues par le modèle. |
| Collection et decks | Cartes détenues par langue et extension, rangements, noms et descriptions de decks, compositions, notes, versions et historique | Ces données décrivent des intérêts et pratiques de loisir. Elles sont personnelles lorsqu'elles sont rattachées à un compte, sans être automatiquement des catégories particulières de données. |
| Partages publics | Jetons de partage, paramètres de visibilité, decklists vivantes ou figées, auteur, contenu des listes et comptes-rendus | Le jeton donne accès à une ressource publique sans authentification. Une version figée et un compte-rendu peuvent continuer à exposer des données historiques jusqu'à révocation ou suppression. |
| Données techniques | Journaux applicatifs, journaux du serveur web, erreurs et limites de débit par IP | Le README indique que les journaux applicatifs ne contiennent ni corps de requête ni IP, mais que les journaux nginx conservent le chemin complet. Il faut vérifier si les jetons de partage apparaissent dans ces chemins, ainsi que les durées de conservation et les accès aux journaux. |
| Données locales | Miroir IndexedDB par compte, opérations hors ligne en attente, caches PWA et ressources consultées | Les données restent présentes sur l'appareil selon le cycle de vie du navigateur et de l'application. La déconnexion et la révocation d'une session ne peuvent pas effacer à distance un appareil déconnecté. |

L'export de compte JSON couvre notamment le compte (sans identifiant interne ni secret), la collection, les decks, joueurs, lieux, tournois, parties et tables, partages et comptes-rendus. Il exclut explicitement les sessions et le journal technique de synchronisation. Il faudra vérifier que cet export est cohérent avec le périmètre des droits d'accès et de portabilité, sans y inclure les données personnelles de tiers au-delà de ce qui est justifié.

### 9.2 Données sensibles : risque des champs libres

Aucun champ structuré examiné n'a pour finalité de collecter des données de santé, opinions politiques, convictions religieuses ou philosophiques, appartenance syndicale, données génétiques ou biométriques, vie sexuelle ou orientation sexuelle. Les résultats VTES, la collection et les préférences de jeu ne sont pas, par nature, des catégories particulières de données au sens de l'article 9 du RGPD.

En revanche, plusieurs champs `notes` sont du texte libre : notes de tournoi, de partie, de participation, de lieu, descriptions ou notes de deck. Les futurs commentaires le seront probablement aussi. Un utilisateur pourrait y inscrire, volontairement ou non, une information relevant de l'article 9 sur lui-même ou sur un tiers.

Garde-fous à étudier :
- rappeler dans les champs libres de ne pas saisir de données sensibles ni d'informations privées concernant d'autres personnes ;
- limiter les usages des champs libres à leur finalité métier ; ne pas les réutiliser pour établir des profils ou des statistiques non annoncés ;
- prévoir une possibilité de rectification et de suppression adaptée à chaque emplacement ;
- appliquer des règles de visibilité distinctes aux notes privées et aux contenus inclus dans un partage ;
- examiner si certaines notes peuvent être remplacées par des champs structurés moins intrusifs ;
- définir une procédure de traitement lorsqu'une donnée sensible ou manifestement excessive est signalée.

Si un traitement de catégories particulières devait être envisagé, il faudrait identifier une exception valable de l'article 9 en plus d'une base légale de l'article 6, et documenter sa nécessité. Il ne faut pas considérer qu'une simple case d'acceptation générale des conditions d'utilisation suffit.

### 9.3 Partages publics : vigilance renforcée

Les liens de decklists et de comptes-rendus sont consultables sans compte. Le compte-rendu peut actuellement exposer l'auteur, les noms des adversaires, les decks, le tournoi, les dates, le lieu et la ville. Les notes de l'auteur et les notes sur les adversaires disposent de réglages d'inclusion distincts ; les décisions et valeurs par défaut actuelles doivent être réexaminées avant l'ouverture communautaire.

Point d'attention prioritaire : **le propriétaire d'un compte ne peut pas, par le seul fait de publier son compte-rendu, être réputé autorisé à rendre publiques toutes les données personnelles des autres joueurs mentionnés.** Il faut distinguer les données du titulaire, celles des adversaires identifiés et celles de personnes qui n'ont aucun compte sur le service.

Avant diffusion :
- revoir le caractère public par défaut des noms d'adversaires et des notes les concernant ;
- envisager la pseudonymisation ou le masquage des tiers par défaut, avec un choix explicite et documenté pour toute exposition nominative ;
- expliquer clairement, avant création du lien, quelles données seront visibles par toute personne disposant de l'adresse ;
- permettre à l'auteur de prévisualiser exactement le contenu public ;
- documenter les conséquences d'une version figée : elle conserve un état historique et ne suit pas les corrections ultérieures ;
- vérifier qu'une révocation invalide bien les accès publics et définir le comportement des caches, sauvegardes et copies déjà téléchargées ;
- vérifier les journaux nginx : les jetons présents dans les chemins d'URL sont des secrets d'accès à traiter comme tels, même s'ils ne sont pas des mots de passe.

Le paramètre `noindex` n'est pas un contrôle d'accès : il demande aux moteurs de ne pas indexer, mais ne rend pas le lien privé. La protection repose sur le caractère difficile à deviner du jeton et sur sa révocation, avec les limites inhérentes à tout lien transmissible.

### 9.4 Exigences de cadrage avant ouverture

La v3 devra au minimum produire :
1. une cartographie des traitements, des finalités, des catégories de personnes, des données, des destinataires, des sous-traitants et des flux ;
2. une détermination documentée du responsable de traitement et, le cas échéant, des rôles des prestataires ;
3. une base légale par finalité, distincte de l'exception éventuellement nécessaire pour l'article 9 ;
4. une notice d'information accessible lors de l'inscription et au moment des collectes pertinentes, avec finalités, base légale, destinataires, durées ou critères de conservation, droits et point de contact ;
5. des durées de conservation définies par catégorie, y compris pour les comptes inactifs, les journaux, les sessions expirées, les partages révoqués, les commentaires, les sauvegardes et les données locales ;
6. des parcours effectifs d'accès, rectification, export, opposition lorsque applicable, limitation et effacement, y compris pour les snapshots publics et les commentaires ;
7. une politique de sécurité et de gestion des incidents proportionnée aux risques, incluant contrôle d'accès, sauvegardes, restauration, journalisation et traitement des jetons ;
8. une analyse de la nécessité d'une AIPD (analyse d'impact relative à la protection des données) au regard des traitements et des risques réels.

L'expiration des sessions (14 jours d'inactivité, 90 jours maximum) ne constitue pas une durée de conservation générale du compte. De même, la révocation d'un lien n'efface pas automatiquement les données source, les copies téléchargées ou les éventuelles sauvegardes. Ces cycles doivent être décrits séparément.

### 9.5 Références officielles à utiliser pour le cadrage

- CNIL, **RGPD — Chapitre II, principes** (articles 5 à 11), notamment les principes de l'article 5 (minimisation, exactitude, limitation de conservation, intégrité et confidentialité) et l'article 9 (catégories particulières de données), tous deux sur la même page : https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2
- CNIL, **Les durées de conservation des données** : https://www.cnil.fr/fr/passer-laction/les-durees-de-conservation-des-donnees (date de mise à jour non vérifiée : cnil.fr n'était pas joignable le 2026-12-17 depuis l'environnement de relecture)
- CNIL, **Conformité RGPD : informer les personnes et assurer la transparence** : https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence
- CNIL, **Vérifier la pertinence des données**, dont la définition des données sensibles et les questions de minimisation : https://www.cnil.fr/fr/verifier-la-pertinence-des-donnees

Ces références servent de point de départ. La qualification des traitements, leur base légale et les obligations applicables doivent être vérifiées au regard de l'organisation réelle qui exploitera le service et de ses usages effectifs.

## 10. Commentaires sur les liens partagés

La roadmap reporte en v3 le système de commentaires initialement écarté du lot Compte-rendu. Le périmètre envisagé commence par les comptes-rendus partagés, puis s'étend aux decklists partagées. Il s'agit de la première interaction entre comptes Gurchon Hall ; ce chantier doit donc être conçu avec l'identité, les autorisations et la protection des données, et non comme un simple champ de texte ajouté aux pages publiques.

La règle déjà inscrite dans la roadmap est à conserver : **une nouvelle version du compte-rendu verrouille également les commentaires qui la précèdent.** Le modèle devra préciser à quel contenu/version chaque commentaire se rattache et distinguer l'historique figé de la conversation encore ouverte.

Décisions à prendre à l'ouverture du lot :
- **Qui peut commenter ?** Comptes authentifiés uniquement, ou visiteurs sans compte. Si les visiteurs sont admis, définir les moyens de limitation des abus et le niveau d'identification affiché.
- **Où commenter ?** D'abord un compte-rendu partagé, puis une decklist partagée ; préciser si les commentaires sont attachés à la ressource, à une version précise ou aux deux.
- **Identité affichée :** pseudonyme, nom d'affichage ou anonymat ; ne pas exposer l'adresse e-mail.
- **Modération :** signalement, masquage, traitement des abus, spam, propos illicites et données personnelles publiées par erreur ; désigner qui peut intervenir et selon quelle procédure.
- **Modification et suppression :** droits de l'auteur, du propriétaire de la ressource et des modérateurs ; effet d'une suppression sur les versions déjà verrouillées ; conservation minimale d'une trace de modération si nécessaire.
- **Avis à l'auteur :** notification dans l'application ou par e-mail, réglages et fréquence ; ne pas rendre l'adresse e-mail visible aux commentateurs.
- **Cycle de vie :** fermeture des commentaires, suppression ou révocation du lien, suppression du compte, conservation des snapshots et purge des commentaires.
- **Protection des personnes :** avertissement sur les données sensibles et les informations concernant des tiers ; mécanisme de signalement et de retrait rapide ; règles de visibilité explicites.

Les commentaires constituent un traitement de données personnelles supplémentaire : texte publié, auteur, date, ressource et version visées, éventuelles modifications, signalements et actions de modération. Ils doivent être inclus dans la cartographie RGPD, l'export et les parcours de droits pertinents. L'ouverture aux visiteurs anonymes ne doit pas être décidée par défaut.

Le lot devra définir les permissions côté serveur ; masquer un bouton dans l'interface ne suffit pas. Le fonctionnement hors ligne sera limité à la lecture des contenus déjà disponibles, sauf conception spécifique ultérieure : publier, modérer et notifier nécessitent une connexion. Toute mise en file offline de commentaires devra gérer les doublons, les suppressions et les changements de droits avant rejeu.

## 11. Séquence de réalisation proposée

L'ordre exact dépendra des audits et des ressources disponibles. La séquence suivante vise à éviter de construire l'internationalisation ou l'intégration communautaire sur des fondations instables.

| Étape | Chantier | Résultat / condition de passage |
| --- | --- | --- |
| 0 | Cadrage v3 et audit | Périmètre, public cible, langues, usages, état technique et critères de réussite validés |
| 1 | Refonte de l'accueil (Lot 15, V23) | Livré en v2.6.0 le 2026-12-30 (V24, V25), avec le centre d'aide et deux tutoriels du Lot 19 |
| 2 | Architecture et modularisation | Frontières Collection / Deck building / Results, place des tournois et des comptes-rendus, contrats et responsabilités transverses clarifiés |
| 3 | Socle de données PostgreSQL (Lot 19) | Migration testée, sauvegarde/restauration éprouvées, concurrence et /sync validés, files en attente rejouées sans perte |
| 3b | Suggestions de decklists et inventaire d'un deck (Lot 15b, V23, V26) | Après PostgreSQL : import de la TWDA, suggestions, choix et changement de l'inventaire d'un deck ; issue #49 fermée |
| 4 | Domaine dédié et sous-domaines (Lot 19, V19, V23) | Un sous-domaine par service, redirections, cookie et CORS revus, réinstallation de la PWA après rejeu des files |
| 5 | Fondations i18n | Bibliothèque, ressources, gestion des locales, formats, pluriels, fallback et tests intégrés |
| 6 | Cadrage RGPD et confidentialité des partages | Cartographie et exigences du §9.4 produites ; valeurs par défaut des partages publics revues (§9.3) ; prérequis à toute diffusion élargie |
| 7 | Traduction et localisation de l'expérience | Parcours prioritaires traduits, terminologie relue, documentation et tutoriels alignés |
| 8 | Amélioration d'usage | Retours de nouveaux joueurs, corrections prioritaires, accessibilité et cohérence mobile/bureau |
| 9 | Centre d'aide (Lot 19) | Format allégé, publication sur son sous-domaine, langues et politique d'accès validés |
| 10 | Commentaires (point 23 de la v2) | Décisions du §10 prises, permissions côté serveur, intégration à la cartographie RGPD |
| 11 | Archon — si prérequis remplis | Faisabilité et accès confirmés, cas d'usage validé, connecteur sécurisé livré ou explicitement reporté |
| 12 | Préparation de diffusion | Tests multi-langues, migration de production, sauvegardes, monitoring, documentation et support de lancement |
| — | Identité partagée et SSO (retardés, V23) | Hors de la séquence ; place à fixer. Service externe, base dédiée, SSO et politique offline définis et testés |

Certaines étapes peuvent être préparées en parallèle. L'i18n peut être introduite sur les fondations frontend pendant les chantiers d'infrastructure, mais la traduction complète doit suivre une interface et une terminologie stabilisées.

La v3 ne doit pas être considérée comme prête à être diffusée si les migrations, restaurations, parcours offline, traductions prioritaires et parcours de première utilisation ne sont pas validés.

## 12. Critères de réussite proposés

### Internationalisation

- aucune chaîne d'interface ne reste codée en dur dans les parcours couverts, ce que vérifie un contrôle automatique en CI (règle de lint ou recensement, sur le modèle de `scripts/testid-census.mjs`) ;
- la langue peut être changée sans perte de données ni reconnexion injustifiée ;
- les pluriels et formats régionaux sont corrects ;
- les ressources nécessaires aux parcours essentiels sont disponibles hors ligne ;
- les traductions manquantes sont détectées et le fallback est cohérent ;
- les données et contrats métier restent indépendants de la langue d'affichage.

### Fiabilité

- migration SQLite → PostgreSQL répétée sur une copie représentative ;
- invariants métier et données vérifiés avant/après ;
- sauvegarde et restauration testées et documentées ;
- opérations concurrentes et synchronisation validées ;
- procédure de déploiement et de retour arrière connue ;
- une file d'opérations en attente sur un appareil se rejoue sans perte après la migration PostgreSQL, après le changement de domaine (rejeu sur l'ancienne origine, puis réinstallation) et après tout changement du mécanisme de session, vérifié par un e2e hors ligne contre un vrai back ;
- les quatre acquis offline du §3 de CLAUDE.md sont revérifiés sur téléphone en HTTPS sur le nouveau domaine.

### Ouverture communautaire

- un nouveau joueur peut comprendre la proposition de valeur et commencer sans accompagnement direct ;
- les parcours principaux sont testés par des personnes qui ne connaissent pas l'application ;
- aide et documentation sont accessibles et cohérentes avec la version diffusée ;
- les comportements hors ligne et les limites réseau sont compréhensibles ;
- un canal de retours et un processus de traitement des anomalies sont définis.

### Archon

- aucun critère de réussite obligatoire tant que l'accès développeur et le cas d'usage ne sont pas confirmés ;
- si le lot est retenu, les autorisations, erreurs, quotas, données importées et scénarios hors ligne sont testés.

## 13. Décisions à prendre avant de figer la v3

1. Confirmer que la v3 vise une diffusion communautaire plus large.
2. Définir le public cible et les scénarios d'utilisation prioritaires.
3. Choisir les langues à livrer, et confirmer ou non l'anglais comme première langue supplémentaire.
4. Définir le niveau de traduction attendu : interface entière, aide, tutoriels, documentation et contenus publics.
5. Auditer le frontend et choisir la solution technique i18n.
6. ~~Confirmer la migration PostgreSQL~~ : retenue (V23) ; reste son calendrier.
7. ~~Définir le service Identity et le SSO~~ : retardés (V23) ; leur place reste à fixer.
8. Confirmer les exigences de publication et de protection de la documentation.
9. Confirmer l'accès développeur Archon et les cas d'usage avant de l'inclure dans le périmètre engagé ; dire où vit son client OAuth2 tant qu'Identity est retardé (V20 le rattachait au futur support des comptes).
10. Définir les indicateurs de préparation à la diffusion : qualité, performance, accessibilité, retours utilisateurs et capacité de support.
11. Dire où se rangent les tournois et les comptes-rendus dans le découpage Collection / Deck building / Results : la vision ([reference/vision-architecturale-ecosysteme.md](reference/vision-architecturale-ecosysteme.md), §5.3) exclut l'organisation des tournois de Results, alors que l'outil les gère.
12. Choisir le sous-domaine de l'API et confirmer `share.gurchon-hall.org`.
13. ~~Placer le Lot 15b par rapport à la migration PostgreSQL~~ : après (V23, V26).
14. Décider si les decklists des finalistes d'Archon entrent dans le corpus du Lot 15b (§7.1), après lecture des conditions d'utilisation d'Archon et un essai avec le rôle DEV.
15. Fixer les numéros de version : V19 place le centre d'aide et le domaine dédié en v3.0.0 ; la place des autres étapes du §11 (v3.0.0 ou v3.x) reste à décider.

## 14. Hors périmètre par défaut

Sauf décision spécifique, cette proposition ne suppose pas :

- la création immédiate de trois applications ou de trois microservices métier ;
- une refonte complète de l'interface ;
- la traduction des textes officiels des cartes ou des règles VTES sans source autorisée ;
- la disponibilité hors ligne de tous les contenus documentaires privés ;
- une synchronisation bidirectionnelle avec Archon ;
- une haute disponibilité multi-région ou une infrastructure distribuée complexe ;
- une ouverture publique sans politique de modération, de confidentialité et de support ;
- une ouverture des commentaires aux visiteurs anonymes sans décision explicite et garde-fous dédiés.

---

**Synthèse :** la v3 doit être préparée comme une version d'ouverture communautaire. L'i18n est un chantier de fondation prioritaire, au même titre que la fiabilisation PostgreSQL et du rejeu hors ligne ; l'identité partagée est retardée (V23). L'amélioration de l'expérience et la documentation facilitent l'adoption. Archon reste une intégration conditionnelle, à confirmer avant de l'engager. L'offline-first demeure un acquis non négociable.
