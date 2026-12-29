# Lot 19 — Centre d'aide, identité partagée et évolution de l'infrastructure

> Statut : cadrage proposé, à valider avant implémentation.
>
> Le 2026-12-17 (V23 de [la feuille de route de la v3](../../roadmap-v3.md)), le Lot 19 est placé en v3 et reprend le point 28 de la v2. Le service identity et le SSO (objectif 4, §1.2) sont retardés et sortent du lot ; chaque service a son propre sous-domaine.
>
> Le 2026-12-19 (V24), le Lot 19 est repris en parallèle du Lot 15 pour améliorer l'accueil et l'onboarding, sans changer son périmètre : cette livraison n'aborde que les éléments dont l'aide et les tutoriels ont besoin, et le tri se fait ici, à l'ouverture du travail. Les autres gardent leur place (V19, V23). Livrée en v2.6.0 (V25), en production le 2026-12-30 : centre d'aide et deux tutoriels. Le reste du plan est à venir.
>
> Ce lot dépasse désormais la seule création d'un wiki et de tutoriels. Il inclut une évolution de l'infrastructure et prépare l'intégration de Gurchon Hall dans un écosystème d'applications.

## Objectifs

1. Accompagner les utilisateurs avec une documentation claire et des tutoriels interactifs.
2. Rendre la documentation consultable directement sur le web, indépendamment de l'application.
3. Faire évoluer la persistance de SQLite vers PostgreSQL.
4. Déployer un service autonome **identity**, hors du backend Gurchon Hall, chargé de l'identité, du SSO et du contrôle d'accès aux ressources documentaires.
5. Préparer l'intégration avec l'API d'**Archon**, notamment au travers du service identity.
6. Disposer d'un nom de domaine dédié pour le service de documentation.

## 1. Infrastructure et architecture cible

### 1.1 Migration SQLite vers PostgreSQL

PostgreSQL devient le moteur de base de données cible à la place de SQLite.

Travaux à prévoir :

- inventorier le schéma SQLite, les requêtes, index, contraintes et migrations existantes ;
- définir le schéma PostgreSQL et la stratégie de migration ;
- adapter la couche d'accès aux données et la configuration de l'application ;
- prévoir la migration des données existantes, avec contrôles de cohérence et possibilité de retour arrière ;
- définir les sauvegardes, la restauration, la gestion des secrets et les paramètres de connexion ;
- adapter les tests et l'environnement de développement/CI ;
- vérifier les comportements concurrents et les transactions dans le contexte de déploiement réel.

La migration ne doit pas entraîner de régression fonctionnelle ni de perte de données. Le choix de l'hébergement PostgreSQL et les modalités d'exploitation restent à préciser.

### 1.2 Service identity : identité, SSO et contrôle d'accès

Créer un service autonome nommé **identity**, distinct du backend de Gurchon Hall et déployé comme un service partagé de l'écosystème.

Il disposera de sa **propre base de données dédiée**, hébergée sur le même serveur PostgreSQL que les autres bases de l'écosystème, mais isolée logiquement. Cette séparation doit être visible dans les rôles, les droits et les paramètres de connexion : le backend Gurchon Hall ne doit pas accéder directement aux tables internes d'identity.

Responsabilités du service identity :
- gérer les identités et les mécanismes d'authentification ;
- fournir le SSO aux applications clientes ;
- après authentification, retourner à Gurchon Hall une réponse SSO contenant les informations d'identité et les éléments nécessaires à l'établissement/validation de sa session (claims et jeton ou mécanisme standard équivalent) ;
- gérer les sessions, leur expiration et leur révocation ;
- centraliser les règles d'accès aux ressources documentaires ;
- fournir une interface sécurisée pour les intégrations de services, dont l'accès à l'API d'Archon.

Le SSO ne doit pas transmettre le mot de passe de l'utilisateur aux applications clientes. Le protocole et les flux exacts (par exemple OpenID Connect/OAuth 2.0), la gestion des clients autorisés, les scopes, les audiences et la rotation des clés doivent être définis à la conception. Privilégier un standard éprouvé plutôt qu'un protocole propriétaire.

**Frontière de responsabilité :** identity est un service indépendant du backend Gurchon Hall. Celui-ci consomme son interface SSO et conserve les données et règles métier propres à Gurchon Hall. Les autres applications pourront devenir des clients identity selon le même contrat.

### 1.3 Gating et droits d'accès à la documentation

Le site documentaire sera protégé par identity : l'accès aux pages et ressources documentaires devra être autorisé à partir de l'identité et des droits retournés par le service.

Politique initiale envisagée :
- **accès administrateur par défaut** pour la documentation ;
- possibilité de définir des catégories, audiences ou scopes distincts lorsque certains contenus doivent être accessibles à d'autres profils ;
- documentation liée au **machine learning** isolable derrière un droit/groupe spécifique si nécessaire ;
- refus d'accès par défaut en l'absence d'une authentification valide ou d'un droit explicite.

Le contrôle d'accès doit être appliqué au niveau de la publication et des ressources elles-mêmes : masquer un lien dans la navigation ne suffit pas à protéger un document ou un fichier statique. Le mécanisme de publication/hébergement devra donc permettre de protéger les contenus privés, y compris les pièces jointes et les fichiers téléchargeables.

Les pages réellement publiques, si certaines sont souhaitées, devront être identifiées explicitement comme telles plutôt que rendues publiques par défaut.

### 1.4 Connexion à l'API d'Archon

Le service identity servira également de point d'intégration sécurisé avec l'API d'**Archon**.

À préciser pendant la conception :
- les opérations et données qu'il sera autorisé à consulter ;
- le mécanisme d'authentification attendu par l'API d'Archon et le stockage des secrets ;
- si les appels sont effectués au nom de l'utilisateur (délégation) ou au nom du service ;
- les droits/scopes, la journalisation et les limites d'utilisation ;
- les contrats d'échange, la gestion des erreurs et des indisponibilités.

L'accès à Archon devra être limité aux opérations explicitement autorisées. Le fait qu'identity fournisse le point de connexion ne signifie pas que toutes les applications ou tous les utilisateurs obtiennent automatiquement un accès à l'API.

L'intégration fonctionnelle complète à Archon reste hors du périmètre initial tant que les cas d'usage et les droits ne sont pas définis.
## 2. Documentation web et domaine dédié

### 2.1 Documentation publiée sur le web

La documentation doit être servie directement sur le web, sans nécessiter l'ouverture de Gurchon Hall.

Cela implique :

- un site de documentation autonome, accessible par URL ;
- un rendu responsive, utilisable sur mobile et bureau ;
- des pages indexables et partageables ;
- une navigation par catégories, un sommaire et des liens entre articles ;
- une recherche dans les titres et contenus ;
- des liens profonds vers les articles depuis l'application ;
- une publication versionnée et reproductible depuis le dépôt.

**Contrainte obligatoire : réduire le format actuel de la documentation.** Le format et les ressources actuels devront être audités, puis simplifiés/optimisés pour permettre une diffusion web légère : limiter le poids des contenus et dépendances, éviter les formats ou structures inutilement lourds, et produire des pages adaptées à la consultation directe. Le format cible exact reste à choisir après inspection des fichiers existants.

Les sources de documentation restent versionnées dans Git. Le site publié est un artefact généré ; il ne doit pas devenir une seconde source éditoriale divergente.

### 2.2 Nom de domaine dédié

Réserver et configurer un nom de domaine dédié à la documentation.

À définir :

- nom de domaine et titulaire ;
- DNS et éventuels sous-domaines ;
- HTTPS et renouvellement des certificats ;
- hébergement et pipeline de publication ;
- redirections, URLs stables et stratégie de versionnement des pages.

Le nom exact n'est pas encore arrêté. Il ne faut pas présumer qu'un sous-domaine ou domaine particulier est disponible.

### 2.3 Centre d'aide dans Gurchon Hall

L'application doit offrir une entrée « Aide » qui renvoie vers le site documentaire, avec des liens contextuels vers les articles pertinents.

Une consultation hors ligne peut être conservée pour les contenus essentiels si elle est compatible avec l'architecture PWA et le mode de publication retenu. Le site web et le cache embarqué ne doivent pas maintenir deux copies éditoriales indépendantes.

## 3. Centre d'aide et contenus

### Fonctionnalités

- Page d'accueil organisée par thèmes.
- Articles rédigés dans un format source léger, versionné dans Git.
- Navigation par catégories, sommaire et liens entre articles.
- Recherche simple dans les titres et contenus.
- Liens contextuels depuis les fonctionnalités.
- Affichage lisible sur mobile et bureau.
- Pages partageables par URL et indexables par les moteurs de recherche.

### Premiers articles à prévoir

| Article | Contenu |
| --- | --- |
| Premiers pas | Présentation, navigation et prise en main |
| Ma collection | Rechercher une carte, ajouter des exemplaires, langue et extension |
| Mes rangements | Classeurs, boîtes, tiroirs et cartes non rangées |
| Mes decks | Créer un deck, ajouter des cartes, proxies et légalité |
| Importer depuis VDB | Méthodes d'import disponibles |
| Enregistrer une partie | Joueurs, VP, GW et résultat |
| Tournois et bilans | Suivi des parties et consultation des bilans |
| Synchronisation et hors ligne | Disponibilité hors réseau et reprise de synchronisation |
| Compte et connexion | Connexion, SSO, session et accès aux applications |

Les contenus devront être vérifiés par rapport à l'interface réellement livrée. Une fonctionnalité seulement prévue dans la roadmap ne doit pas être présentée comme disponible.

## 4. Tutoriels interactifs

### Comportement

- Étapes courtes avec titre et explication.
- Mise en évidence de l'élément d'interface concerné.
- Commandes Précédent, Suivant et Quitter.
- Indicateur de progression.
- Possibilité de relancer un tutoriel depuis l'application ou l'article d'aide correspondant.
- Comportement explicite lorsqu'une cible est absente ou masquée.
- Ancrages stables (par exemple des attributs dédiés `data-tour`), sans dépendre des classes CSS.

Les tutoriels expliquent l'interface : ils ne réalisent pas les opérations à la place de l'utilisateur et ne modifient aucune donnée métier.

### Premiers parcours

Limiter la première version à deux parcours :

1. **Découvrir l'application** : repérer les principales rubriques et savoir où retrouver l'aide.
2. **Ajouter une carte à sa collection** : retrouver une carte, choisir ses caractéristiques et enregistrer un exemplaire.

Les parcours de création de deck et d'enregistrement de partie pourront venir dans une itération ultérieure.

## 5. Principes techniques transverses

- Ne pas dupliquer les règles métier entre frontend, backend et documentation.
- Garder des contrats d'API explicites et versionnés.
- Séparer clairement le service identity, les autorisations métier propres à chaque application et les données fonctionnelles.
- Préférer des standards ouverts et des dépendances limitées.
- Accessibilité : clavier, gestion du focus, contraste, annonces de changement d'étape et alternative à la seule mise en évidence visuelle.
- Responsive : gérer les menus, zones défilantes et cibles proches des bords de l'écran.
- Sécurité : secrets hors du dépôt, HTTPS, validation des entrées, gestion rigoureuse des sessions et des permissions.
- Prévoir tests automatisés et observabilité pour les nouveaux services et intégrations.

Organisation indicative, à adapter aux conventions réelles du dépôt :

- documentation source et configuration du générateur : à déterminer après audit du format existant ;
- frontend Gurchon Hall : entrée d'aide, liens contextuels et tutoriels ;
- backend Gurchon Hall : adaptation PostgreSQL et consommation du SSO fourni par identity ;
- service identity : service autonome, avec base dédiée sur le serveur PostgreSQL partagé ;

## 6. Découpage proposé

L'ordre ci-dessous matérialise les dépendances. Les travaux d'infrastructure et de documentation web doivent être cadrés avant de figer les estimations de réalisation.

| Phase | Résultat attendu |
| --- | --- |
| 0 — Audit et architecture | Audit SQLite, documentation existante, applications à fédérer, contraintes d'hébergement et interfaces d'Archon |
| 1 — Socle de données | PostgreSQL opérationnel, migrations, reprise des données et stratégie de sauvegarde |
| 2 — Identité partagée | Déploiement du service identity et de sa base dédiée, SSO de Gurchon Hall et contrat d'intégration pour les autres applications |
| 3 — Documentation web | Format source allégé, génération du site, publication HTTPS et domaine dédié |
| 4 — Centre d'aide intégré | Entrée Aide, liens contextuels et éventuel cache offline des contenus essentiels |
| 5 — Tutoriels | Moteur de parcours et deux premiers tutoriels |
| 6 — Intégration Archon | Connexion sécurisée depuis identity à l'API d'Archon, après validation des cas d'usage et des droits |

### Estimation

L'estimation précédente de **6,5 à 10 jours** concernait uniquement le centre d'aide et les tutoriels, avec une documentation distribuée dans l'application. Elle ne couvre pas la migration PostgreSQL, le service identity et le SSO, le site documentaire autonome, le domaine dédié ni la l'intégration à l'API d'Archon.

Une estimation globale fiable serait prématurée sans audit du schéma SQLite, du format documentaire actuel, de l'infrastructure de déploiement et des applications à connecter. Ces éléments constituent la phase 0 ; un chiffrage par phase devra être produit à son issue.

## 7. Critères d'acceptation

### Données, identité et accès

- Les données fonctionnelles de Gurchon Hall sont migrées vers PostgreSQL et leur cohérence est vérifiée.
- identity fonctionne comme service indépendant du backend Gurchon Hall.
- identity utilise une base dédiée sur le même serveur PostgreSQL, avec des rôles et droits isolés.
- Gurchon Hall établit sa session à partir d'une réponse SSO validée ; aucun mot de passe utilisateur n'est transmis à l'application.
- Les sessions peuvent expirer et être révoquées.
- Les accès documentaires sont refusés par défaut et accordés selon les droits ; le profil administrateur dispose de l'accès initial prévu.
- Les documents machine learning peuvent être soumis à un droit/groupe distinct.
- Les autorisations métier propres à Gurchon Hall restent contrôlées par Gurchon Hall.

### Documentation

- Le site est accessible publiquement à l'adresse du domaine retenu, en HTTPS.
- La documentation est consultable sans ouvrir Gurchon Hall.
- Le format et le poids des ressources ont été réduits par rapport à l'existant ; la comparaison est documentée.
- Les pages sont responsive, partageables, indexables et navigables.
- Les sources sont versionnées et la publication reproductible.
- Les liens depuis Gurchon Hall ouvrent les articles correspondants.

### Tutoriels

- Un parcours peut être lancé, parcouru, interrompu et relancé.
- Les étapes utilisent des ancrages stables.
- Une cible indisponible ne bloque pas l'interface.
- Les commandes sont utilisables au clavier et au tactile.
- Quitter un parcours ne modifie aucune donnée métier.

### Qualité

- Tests de migration et de cohérence PostgreSQL.
- Tests d'authentification, de session, d'expiration et de révocation.
- Tests du site documentaire et des liens internes.
- Tests unitaires et composants pour les nouveaux comportements.
- Tests Playwright des principaux parcours.
- Exécution des contrôles habituels du dépôt : lint, typecheck, tests et build.
- Vérification du cache PWA si une consultation hors ligne est conservée.

## 8. Hors périmètre initial

- Administration des articles dans l'application ou CMS.
- FAQ communautaire, commentaires ou votes.
- Assistant conversationnel.
- Tutoriels couvrant immédiatement toutes les fonctionnalités.
- Analytique détaillée de progression.
- Interrogation fonctionnelle complète d'Archon tant que ses cas d'usage et interfaces ne sont pas spécifiés.

## 9. Décisions à prendre

1. Où le service identity est-il déployé, et quelles applications seront ses premiers clients ?
2. Quel standard SSO, quels formats de jetons/claims et quel modèle de gestion des comptes retenir ?
3. Quel hébergement PostgreSQL, quelles exigences de sauvegarde et quelle stratégie de migration ?
4. Quel est le format exact de la documentation actuelle, quel niveau de réduction est attendu et quel format source cible retenir ?
5. Quel nom de domaine dédié réserver et où héberger le site documentaire ?
6. Quelles pages seront explicitement publiques, et quelles catégories seront réservées aux administrateurs ou à des groupes spécifiques (dont machine learning) ?
7. Quels cas d'usage justifieront l'interrogation d'Archon, et quelles interfaces Archon expose-t-il ?
8. Le centre d'aide s'ouvre-t-il dans une page dédiée, un panneau latéral ou un nouvel onglet ?
9. Les tutoriels se lancent-ils automatiquement à la première visite ou seulement à la demande ?
10. La progression des tutoriels est-elle mémorisée localement ?

Ces décisions doivent être prises avant de figer l'architecture détaillée et le chiffrage. Ce document constitue un cadrage évolutif, pas une décision technique définitive.
