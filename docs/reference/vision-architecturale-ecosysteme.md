# Vision architecturale — Écosystème Gurchon Hall

> Statut : proposition de référence, à valider progressivement.
> Lot : transverse
> Voir aussi : [index de la documentation](../README.md), [plan du lot 19](../lots/19-aide-utilisateur/plan.md), [architecture offline](../../frontend/src/offline/README.md)

## 1. Objet et portée

Ce document formalise une orientation à long terme : **Gurchon Hall désigne le cœur du projet et de son implémentation technique**, tandis que les fonctionnalités métier pourront être organisées en plusieurs produits interconnectés, nommés séparément.

Il s'agit d'une vision cible et d'un cadre pour les décisions futures, pas d'une spécification de réalisation immédiate. Les noms des futurs produits, les frontières exactes des services et le calendrier de séparation restent ouverts.

Cette vision doit permettre de faire évoluer le projet sans imposer une réécriture de l'application existante ni une distribution prématurée de son architecture.

## 2. Vocabulaire

| Terme | Sens dans ce document |
| --- | --- |
| **Gurchon Hall** | Le cœur du projet : fondations techniques, conventions, architecture et services communs de l'écosystème. |
| **Écosystème** | L'ensemble formé par Gurchon Hall, les produits métier et les services externes intégrés. |
| **Produit métier** | Une application ou une expérience utilisateur centrée sur un domaine fonctionnel cohérent. |
| **Domaine métier** | Un périmètre de responsabilité, de règles et de données dont la maîtrise est attribuée à un produit ou module. |
| **Service partagé** | Une capacité transversale consommée par plusieurs produits, par exemple l'identité ou le catalogue de cartes. |

Les termes « Collection », « Deck building » et « Results » sont des noms de travail pour les trois domaines actuels. Ils ne préjugent pas des noms commerciaux ou visibles qui seront retenus.

## 3. Vision d'ensemble

L'écosystème s'organise autour d'un cœur commun et de produits métier autonomes dans leurs responsabilités.

```mermaid
flowchart TB
    GH["Gurchon Hall\nCœur technique et architectural"]

    subgraph Shared["Fondations et services partagés"]
      ID["Identité et accès"]
      CAT["Catalogue de référence VTES"]
      API["Contrats et API communes"]
      SYNC["Synchronisation et capacités offline"]
      OPS["Infrastructure, observabilité et documentation"]
    end

    subgraph Products["Produits métier — noms à définir"]
      COL["Collection\nPossessions et rangements"]
      DECK["Deck building\nDecklists et versions"]
      RES["Results\nParties et résultats individuels"]
    end

    GH --> Shared
    GH --> Products
    COL <--> DECK
    DECK --> RES
    COL -. "pas de dépendance directe nécessaire" .-> RES
    Shared --- Products
```

Le schéma représente des responsabilités logiques, pas nécessairement des processus, serveurs ou bases de données distincts. Les flèches indiquent des relations fonctionnelles à encadrer par des contrats explicites.

## 4. Responsabilités de Gurchon Hall

Gurchon Hall porte les éléments nécessaires à la cohérence de l'écosystème.

### 4.1 Gouvernance technique et architecture

- Définir les conventions de développement, de qualité, de sécurité et de documentation.
- Définir les frontières entre domaines et les règles de dépendance.
- Maintenir les contrats d'échange et leur stratégie de versionnement.
- Fournir les outils et composants techniques communs lorsque leur mutualisation est justifiée.
- Préserver une trajectoire d'évolution progressive et réversible.

### 4.2 Services transverses

Les capacités suivantes sont candidates à une responsabilité commune. Leur centralisation physique ou leur extraction en services autonomes devra être décidée séparément.

| Capacité | Responsabilité envisagée | Point de vigilance |
| --- | --- | --- |
| Identité | Comptes, authentification, SSO et cycle de vie des sessions | Les autorisations métier restent contrôlées par chaque produit. |
| Catalogue VTES | Référentiel partagé des cartes et de leurs caractéristiques | Définir la source de vérité et le rythme de mise à jour. |
| Contrats/API | Interfaces documentées entre clients, produits et services | Éviter les dépendances directes aux tables d'un autre domaine. |
| Synchronisation | Mécanismes communs de fonctionnement hors ligne et de reprise | Les règles de conflit et d'idempotence doivent être explicites. |
| Infrastructure | Déploiement, configuration, sauvegardes, supervision et sécurité opérationnelle | Mutualiser sans créer un point de défaillance incontrôlé. |
| Documentation | Documentation technique commune et conventions documentaires | Distinguer documentation technique et aide propre à chaque produit. |

La présence d'une capacité dans ce tableau ne signifie pas qu'un service séparé existe déjà ou doit être créé immédiatement.

## 5. Responsabilités des produits métier

Chaque produit est responsable de ses règles métier, de ses opérations et de la cohérence de ses données.

### 5.1 Collection

Périmètre fonctionnel :

- cartes possédées par l'utilisateur ;
- quantités, langues et éditions ;
- rangement physique : classeurs, boîtes, tiroirs et autres emplacements ;
- inventaires, manques, acquisition et disponibilité du stock ;
- opérations de prêt ou de réservation si elles sont ajoutées ultérieurement.

La Collection est propriétaire de la notion de possession et de localisation physique d'un exemplaire.

### 5.2 Deck building

Périmètre fonctionnel :

- création et modification des decks ;
- contenu des decklists et versions ;
- validation des règles de construction et de légalité ;
- import/export et partage des decks ;
- comparaison entre besoins d'un deck et collection disponible ;
- préparation ou assemblage d'un deck à partir du stock, si cette fonction est retenue.

Le Deck building est propriétaire des listes et de leurs versions. Un deck peut exister même si l'utilisateur ne possède pas toutes les cartes nécessaires.

### 5.3 Results

Périmètre fonctionnel :

- enregistrement des parties et des résultats individuels ;
- joueurs, sièges, VP, GW et classement ;
- association d'une partie à un deck et à sa version ;
- historique et statistiques personnelles ;
- bilans par deck, période, lieu ou adversaire.

Results est propriétaire des enregistrements de parties et des résultats individuels. L'organisation complète d'événements ou de tournois pourrait constituer un domaine distinct ultérieurement ; elle ne doit pas être implicitement incluse dans ce périmètre.

## 6. Frontières métier et invariants

Les produits peuvent se consulter et échanger des informations, mais ne doivent pas devenir mutuellement propriétaires de leurs données.

Principes à préserver :

1. **Un propriétaire par donnée métier.** Chaque domaine est seul responsable de la création, de la modification et de la suppression de ses données.
2. **Pas d'accès direct aux bases d'un autre domaine.** Les échanges passent par des interfaces explicites, même si les données résident initialement dans une même base physique.
3. **Autonomie fonctionnelle.** Un deck n'exige pas que toutes ses cartes soient en stock ; une collection reste utilisable sans deck ; le suivi des résultats reste possible sans gestion de collection.
4. **Historique stable.** Une partie conserve la version exacte du deck utilisée. Une modification ultérieure du deck ne doit pas réécrire l'historique.
5. **Pas de suppression en cascade entre produits.** Supprimer ou modifier une possession ne supprime pas une carte d'un deck ni une référence historique dans Results.
6. **Références maîtrisées.** Les identifiants échangés entre domaines doivent être stables et leur comportement défini en cas d'archivage, de suppression ou d'indisponibilité.
7. **Règles métier au bon endroit.** Une règle appartient au domaine qui en est responsable ; elle ne doit pas être dupliquée dans plusieurs interfaces.

### 6.1 Relations entre produits

| Relation | Échange fonctionnel | Couplage à éviter |
| --- | --- | --- |
| Collection ↔ Deck building | Disponibilité, manques, exemplaires mobilisables, retour au stock | Faire dépendre l'existence ou la validité d'un deck de la collection courante. |
| Deck building → Results | Sélection d'un deck et référence à une version figée pour une partie | Faire dépendre l'historique de la version actuelle du deck. |
| Collection → Results | Relation indirecte possible au travers d'un deck | Une dépendance directe obligatoire entre inventaire et résultats. |

L'échange Collection / Deck building pourra commencer par une consultation de disponibilité. La réservation d'exemplaires ou la gestion d'un stock affecté nécessiteront un contrat métier plus précis.

## 7. Principes d'implémentation

### 7.1 Séparation logique avant séparation physique

La cible initiale recommandée est un **monolithe modulaire** :

- un déploiement backend tant que les contraintes ne justifient pas de le séparer ;
- des modules métier clairement délimités ;
- des interfaces internes explicites ;
- une propriété des données définie par domaine ;
- des contrats API stables pour les échanges externes.

Cette organisation permet d'obtenir les bénéfices de frontières métier nettes sans introduire immédiatement les coûts des microservices : réseau interne, observabilité distribuée, déploiements multiples, gestion des pannes partielles et cohérence inter-services.

Une extraction vers un service ou un déploiement autonome pourra être envisagée lorsque des besoins mesurables le justifieront : cycle de livraison indépendant, charge, exigences de sécurité, disponibilité, réutilisation par plusieurs clients ou contraintes d'exploitation.

### 7.2 Interfaces et clients

La séparation des produits ne signifie pas nécessairement trois applications dès le départ. Plusieurs présentations sont possibles :

- une application unique avec trois espaces métier ;
- plusieurs applications partageant l'identité et les services communs ;
- une approche hybride, avec une expérience unifiée initiale et des interfaces séparables ensuite.

Le choix d'interface doit être indépendant de la séparation des domaines côté code et données. Il pourra évoluer sans imposer une refonte des règles métier.

### 7.3 Bases de données

La séparation logique des données est prioritaire sur la séparation physique.

À court terme, plusieurs domaines peuvent partager un même moteur PostgreSQL, sous réserve de schémas, rôles, droits et responsabilités clairement isolés. Aucun domaine ne doit modifier directement les tables d'un autre.

Une base ou instance distincte par service ne sera retenue que si les besoins de sécurité, d'exploitation, de montée en charge ou d'autonomie le justifient.

## 8. Principe structurant : préserver l'offline-first

Le fonctionnement hors ligne est une capacité centrale de l'application actuelle et doit rester un critère d'architecture de l'écosystème.

- Le démarrage de l'application et l'accès aux données locales déjà disponibles ne doivent pas dépendre d'un appel réseau à identity.
- Les opérations métier compatibles hors ligne sont enregistrées localement et synchronisées lorsque la connexion revient.
- Chaque produit doit définir quelles opérations sont disponibles hors ligne, leurs préconditions et leur stratégie de résolution des conflits.
- Les mécanismes communs de synchronisation peuvent être mutualisés, mais les règles métier de validation et de conflit appartiennent au domaine propriétaire.
- Une indisponibilité du catalogue, de l'identité ou d'un autre produit ne doit pas rendre inutilisables les fonctions locales qui n'en dépendent pas.
- Les autorisations et données sensibles mises en cache hors ligne nécessitent une politique explicite d'expiration, de purge et de limitation ; une révocation ne peut pas être appliquée instantanément à un appareil déconnecté.

L'identité partagée authentifie l'utilisateur et permet les échanges en ligne. Elle ne doit pas devenir un verrou réseau empêchant l'ouverture de l'application ou la saisie locale.

## 9. Évolution progressive

La vision ne prescrit pas une migration globale. L'évolution doit être menée par étapes, chacune apportant un résultat utile et vérifiable.

| Étape | Intention | Résultat attendu |
| --- | --- | --- |
| 1. Clarifier | Cartographier les fonctions, données et règles actuelles par domaine | Responsabilités et dépendances documentées |
| 2. Délimiter | Identifier les modules Collection, Deck building et Results dans l'implémentation existante | Frontières internes et contrats explicites |
| 3. Stabiliser le socle | Formaliser les capacités communes réellement nécessaires | Services transverses documentés et testés |
| 4. Découpler progressivement | Remplacer les accès croisés par des interfaces contrôlées | Modules évolutifs sans accès direct aux données voisines |
| 5. Ouvrir les choix produits | Évaluer l'intérêt d'interfaces ou déploiements séparés | Décision fondée sur des besoins concrets, pas sur une obligation théorique |
| 6. Étendre l'écosystème | Ajouter d'autres domaines si un besoin réel apparaît | Nouveaux produits intégrés aux mêmes conventions |

Les étapes peuvent se chevaucher. Aucun calendrier ni chiffrage n'est arrêté par ce document.

## 10. Domaines futurs possibles

D'autres domaines pourront être étudiés, sans les intégrer par anticipation au périmètre actuel :

- **Events / Tournament operations** : organisation d'événements, inscriptions, rondes, tables, arbitrage et publication des résultats officiels ;
- **Identity** : identité partagée, authentification et fédération des accès ;
- **Card catalog** : gestion et distribution du référentiel de cartes ;
- **Documentation / Knowledge** : documentation technique, centre d'aide et ressources communautaires.

Ces exemples sont des pistes, pas des produits décidés. Un domaine ne doit être ajouté que si son périmètre, ses utilisateurs et sa responsabilité métier sont suffisamment clairs.

## 11. Décisions acquises par ce cadrage et décisions ouvertes

### Orientation proposée

- Gurchon Hall est le nom du cœur du projet et de son implémentation.
- Collection, Deck building et Results sont les trois domaines métier actuels à distinguer.
- Les noms des futurs produits restent à définir.
- Les frontières métier doivent être établies avant toute séparation physique.
- L'offline-first demeure une exigence structurante.
- La trajectoire privilégiée est progressive, avec un monolithe modulaire comme point de départ.

### À valider ou à décider ultérieurement

- La nomenclature définitive des produits.
- Le choix entre application unifiée, applications séparées ou modèle hybride.
- La répartition exacte des données et des contrats entre domaines.
- Le périmètre des services partagés et leur éventuelle extraction.
- Le modèle d'identité, les protocoles SSO et les règles d'autorisation.
- La stratégie de bases de données et d'hébergement.
- Les besoins réels d'un éventuel domaine Events / Tournament operations.

## 12. Critères de cohérence des futurs lots

Tout nouveau lot structurant l'écosystème devrait répondre aux questions suivantes :

- À quel domaine métier appartient la fonctionnalité ?
- Quel produit est propriétaire des données et des règles concernées ?
- Quels autres domaines doivent être consultés, et par quel contrat ?
- Le fonctionnement hors ligne est-il requis ? Si oui, quelles opérations et quelles limites ?
- La fonctionnalité nécessite-t-elle réellement un nouveau service ou déploiement ?
- Les historiques restent-ils cohérents si les données sources évoluent ou sont supprimées ?
- Les tests vérifient-ils les frontières de responsabilité et l'absence de dépendance directe non prévue ?

Un lot qui ne répond pas à ces questions doit clarifier son périmètre avant d'introduire de nouvelles dépendances.

---

**Ce document exprime une direction architecturale.** Il ne décrit pas l'état déjà implémenté du dépôt et ne vaut pas décision de créer trois applications, trois backends ou trois bases de données.
