# Proposition — Découpage modulaire et trajectoire éventuelle vers des microservices

> Statut : proposition, non décidée.
> Lot : transverse
> Voir aussi : [vision architecturale de l'écosystème](vision-architecturale-ecosysteme.md), [modèle de données](modele-donnees.md), [contrat API](contrat-api.md), [synchronisation](sync.md), [couche offline](../../frontend/src/offline/README.md)

## 1. Objet

Ce document propose un ordre raisonnable pour structurer Gurchon Hall autour de modules métier autonomes, tout en restant dans un **monolithe modulaire**. Il décrit également une trajectoire possible d'extraction vers des microservices si des besoins futurs le justifient.

La recommandation est de **ne pas viser les microservices comme objectif immédiat**. Le premier objectif est de rendre les frontières de domaines réelles dans le code, les contrats et la propriété des données. Une architecture modulaire bien conçue permet de rester durablement en monolithe ; elle rend aussi une extraction ultérieure moins risquée si elle devient nécessaire.

Ce document est une proposition de travail. Il ne décrit pas l'état actuel exact du code et ne vaut pas décision de migration ou de création de nouveaux services.

## 2. Décision d'orientation proposée

### Trajectoire recommandée

1. Conserver un seul backend déployable et une seule application PWA au départ.
2. Organiser le backend en modules métier isolés, avec des interfaces explicites.
3. Organiser le frontend par domaines fonctionnels, sans faire porter les règles métier par les composants d'interface.
4. Clarifier la propriété des données et les dépendances entre modules.
5. Extraire un service seulement lorsqu'un besoin indépendant est démontré.

Le monolithe modulaire n'est pas une étape provisoire obligatoirement destinée à devenir des microservices. Il peut rester l'architecture cible à long terme.

### Pourquoi ne pas distribuer immédiatement ?

Chaque service supplémentaire introduit des responsabilités opérationnelles : déploiement, configuration, secrets, supervision, alertes, sauvegardes, sécurité réseau, compatibilité de versions, gestion des pannes partielles et contrats inter-services. Les transactions locales deviennent des échanges distribués, avec des stratégies de reprise et de cohérence à concevoir.

Pour une application dont les domaines Collection et Deck building échangent fréquemment des informations de disponibilité et d'assemblage, cette complexité pourrait dépasser les bénéfices d'une séparation physique précoce.

## 3. Cible logique du monolithe modulaire

Les domaines doivent être séparés logiquement même s'ils sont compilés et déployés ensemble.

```mermaid
flowchart TB
  subgraph App["Application / PWA"]
    UI["Shell et navigation"]
    F1["Fonctionnalités Collection"]
    F2["Fonctionnalités Deck building"]
    F3["Fonctionnalités Results"]
    UI --> F1
    UI --> F2
    UI --> F3
  end

  subgraph Backend["Backend modulaire — un déploiement"]
    API["API / contrôleurs"]
    C["Module Collection"]
    D["Module Deck building"]
    R["Module Results"]
    K["Module Catalogue / références"]
    I["Module Identity adapter"]
    S["Infrastructure de synchronisation"]
    API --> C
    API --> D
    API --> R
    C --> K
    D --> K
    R --> K
    D --> C
    R --> D
    API --> I
    API --> S
  end

  F1 --> API
  F2 --> API
  F3 --> API
```

Le diagramme illustre des dépendances possibles, pas une prescription d'appels synchrones directs. Les modules devraient communiquer par des interfaces de cas d'usage et des contrats documentés. Les relations inter-domaines doivent rester limitées et orientées vers le propriétaire de la donnée.

## 4. Découpage des modules

### 4.1 Modules métier

| Module | Données dont il est propriétaire | Responsabilités principales |
| --- | --- | --- |
| Catalogue / références VTES | Référentiel des cartes et métadonnées importées | Import, normalisation, recherche et publication des références communes |
| Collection | Possessions, exemplaires, langues, éditions, rangements, inventaires et opérations de stock | Inventaire personnel, localisation physique, disponibilité et mouvements |
| Deck building | Decklists, versions, lignes de deck, préférences et métadonnées propres aux decks | Création, validation, import/export, partage et historique des versions |
| Results | Parties, résultats, sièges, scores et instantanés des decks joués | Saisie des parties, calculs et statistiques individuelles |

Le découpage est fonctionnel. Il faudra confirmer les tables et entités exactes en examinant le modèle de données et les usages du code avant toute extraction de fichiers ou migration de schéma.

### 4.2 Modules de plateforme

| Module / composant | Rôle | Limite de responsabilité |
| --- | --- | --- |
| Identité (client/adaptateur au départ) | Valider une identité ou une session fournie par le service identity | Ne pas déplacer les règles métier ni les autorisations propres aux produits dans l'identité |
| Synchronisation | Réceptionner les opérations clientes, gérer idempotence, rejeu et orchestration | Les validations métier et décisions de conflit restent dans le domaine propriétaire |
| Persistance | Transactions, accès DB, migrations et configuration | Les modules métier gardent la propriété de leurs requêtes et entités |
| API / transport | Authentification technique, validation de transport, sérialisation et exposition des cas d'usage | Les contrôleurs ne deviennent pas un second endroit où résideraient les règles métier |
| Observabilité | Logs structurés, métriques, traces et corrélation | Pas de dépendance fonctionnelle des domaines à l'outil d'observabilité |

Le catalogue est un domaine de référence partagé, mais il doit avoir un propriétaire clair. Si les données proviennent d'une source externe, il faut distinguer la source de vérité externe, le processus d'import et la représentation locale utilisée par l'application.

### 4.3 Structure indicative du code

Les noms et chemins sont indicatifs. Ils devront être adaptés à la structure réelle du dépôt et aux conventions déjà établies.

Backend :

```text
backend/
  app/
    api/                 # routes, schémas de transport, dépendances HTTP
    platform/
      persistence/       # moteur DB, sessions, transactions
      identity/          # adaptateur vers le service d'identité
      sync/               # orchestration du protocole de synchronisation
      observability/
    modules/
      catalog/
        domain/
        application/
        infrastructure/
        api/
      collection/
        domain/
        application/
        infrastructure/
        api/
      decks/
        domain/
        application/
        infrastructure/
        api/
      results/
        domain/
        application/
        infrastructure/
        api/
```

Frontend :

```text
frontend/src/
  app/                    # shell, navigation, initialisation
  platform/
    api/
    identity/
    offline/
    shared-ui/
  features/
    catalog/
    collection/
    decks/
    results/
```

Cette proposition ne demande pas de déplacer immédiatement tous les fichiers. Le premier travail est d'identifier les frontières et les dépendances actuelles ; la réorganisation doit être incrémentale, testée et sans changement fonctionnel non nécessaire.

## 5. Règles de dépendance entre modules

### 5.1 Règles générales

- Un module possède ses entités, ses règles et ses opérations d'écriture.
- Un module ne lit ni ne modifie directement les tables privées d'un autre module.
- Les interfaces publiques d'un module sont limitées à des cas d'usage utiles aux autres domaines.
- Les objets internes ne sont pas partagés comme modèles communs par commodité.
- Les dépendances doivent être orientées ; les cycles entre modules sont interdits.
- Les échanges passent par des identifiants stables et des contrats versionnés.
- Les contrôleurs API et composants frontend orchestrent l'expérience, mais ne réimplémentent pas les règles métier.

### 5.2 Dépendances autorisées proposées

| Consommateur | Peut demander à | Exemples |
| --- | --- | --- |
| Collection | Catalogue | Résoudre une référence de carte, rechercher dans le catalogue |
| Deck building | Catalogue | Valider une référence et afficher les informations d'une carte |
| Deck building | Collection | Obtenir un état de disponibilité ou demander une opération de réservation si ce cas est conçu |
| Results | Deck building | Obtenir ou enregistrer un instantané de deck/version |
| Results | Catalogue | Résoudre des libellés historiques si l'instantané ne contient pas toutes les informations nécessaires |

Collection ne doit pas dépendre de Results. Results ne doit pas recalculer le passé à partir de la collection courante ou du deck courant.

### 5.3 Données historiques et snapshots

Lorsqu'une partie est enregistrée, Results doit conserver un snapshot suffisant pour restituer le deck réellement joué, même si le deck est modifié, archivé ou supprimé ensuite.

La référence vers le deck d'origine peut être conservée pour la navigation et l'analyse, mais elle ne doit pas être l'unique moyen de reconstruire l'historique.

## 6. Ordre recommandé de modularisation

L'ordre ci-dessous vise à réduire le risque et les dépendances. Il ne s'agit pas de l'ordre des fonctionnalités à livrer aux utilisateurs.

### Phase 0 — Cartographier l'existant

- Inventorier routes API, services, modèles, tables et migrations.
- Relier chaque fonctionnalité à son domaine propriétaire.
- Repérer les imports croisés, requêtes multi-domaines et transactions transverses.
- Cartographier le chemin de synchronisation offline : types d'opérations, validation, idempotence, conflits et persistance.
- Identifier les modèles historiques déjà figés, notamment les decks joués.
- Établir des tests de caractérisation des comportements existants.

**Sortie attendue :** carte des domaines, des données, des dépendances et des risques, validée avant refactorisation.

### Phase 1 — Poser les conventions et les garde-fous

- Définir la structure d'un module : domaine, cas d'usage, infrastructure et interface publique.
- Établir les règles de dépendance et interdire les cycles.
- Introduire des tests d'architecture ou contrôles statiques adaptés au dépôt.
- Définir comment les transactions et migrations sont organisées par propriétaire de données.
- Définir la convention d'identifiants et d'erreurs inter-modules.

**Sortie attendue :** un squelette de module reproductible et des règles vérifiées automatiquement.

### Phase 2 — Isoler le Catalogue

- Clarifier la propriété des données de référence VTES.
- Isoler l'import KRCG et les mécanismes de normalisation.
- Exposer des opérations de recherche et de résolution stables.
- Éviter que Collection, Deck building et Results dépendent des détails internes de stockage du catalogue.

**Pourquoi en premier ?** Le catalogue est transversal, relativement stable et majoritairement consulté. Une interface claire réduit les dépendances de plusieurs domaines à la fois.

**Sortie attendue :** les autres modules utilisent une interface Catalogue, sans accès direct à ses détails de persistance.

### Phase 3 — Isoler Collection

- Rassembler les cas d'usage d'inventaire, possession, rangement et mouvement de stock.
- Définir les invariants de quantité, d'emplacement et de disponibilité.
- Exposer une interface de consultation du stock aux autres modules.
- Encadrer les opérations de réservation ou d'affectation si elles sont nécessaires.
- Maintenir les opérations offline et leur idempotence.

**Pourquoi avant Deck building ?** Les fonctions de stock et de disponibilité sont une responsabilité de Collection. Deck building doit les consommer sans devenir propriétaire des possessions.

**Sortie attendue :** aucune autre partie du backend ne modifie directement les possessions ou rangements.

### Phase 4 — Isoler Deck building

- Rassembler les opérations de création, modification, validation, import/export et partage.
- Définir la gestion des versions et des decks archivés.
- Consommer Catalogue pour les références de cartes.
- Consommer Collection pour les informations de disponibilité, sans coupler la validité intrinsèque d'un deck à la possession.
- Exposer une lecture de version ou un snapshot utilisable par Results.

**Sortie attendue :** les règles de deck et leurs données sont maîtrisées dans un seul module.

### Phase 5 — Isoler Results

- Rassembler parties, scores, sièges, calculs et agrégations.
- Définir le contrat de sélection d'un deck joué.
- Persister le snapshot historique nécessaire à la restitution d'une partie.
- Découpler les statistiques de l'état courant des decks et de la collection.

**Pourquoi après Deck building ?** Results doit pouvoir consommer une version de deck figée et stable. Il peut être préparé plus tôt, mais son contrat historique doit être défini avec le propriétaire des decks.

**Sortie attendue :** Results possède son historique et ne dépend pas de requêtes directes aux tables de Deck building ou Collection.

### Phase 6 — Clarifier les composants de plateforme

- Séparer l'adaptateur d'identité des règles d'autorisation métier.
- Isoler l'orchestration de synchronisation de la logique métier des opérations.
- Vérifier que les modules peuvent être testés sans démarrer l'ensemble de l'application.
- Documenter les responsabilités de persistance, migrations et observabilité.

**Sortie attendue :** les capacités transverses ont des interfaces propres sans devenir des fourre-tout.

### Phase 7 — Consolider

- Éliminer les accès inter-modules résiduels.
- Vérifier les règles de dépendance en CI.
- Mesurer la complexité, les performances et les points de contention.
- Mettre à jour le modèle de données, les contrats API et la documentation.
- Décider explicitement si le monolithe modulaire répond toujours aux besoins.

**Sortie attendue :** architecture modulaire stable. À ce stade, il est parfaitement acceptable de s'arrêter et de rester en monolithe.

## 7. Offline-first : règles de découpage

La couche offline existante est une capacité structurante. Il ne faut pas la transformer en un microservice réseau dont dépendrait le fonctionnement local.

- Le frontend conserve une couche offline générique, indépendante des domaines.
- Chaque domaine fournit ou consomme des adaptateurs et types d'opérations propres à son périmètre.
- Les opérations locales sont validées autant que possible avec les règles disponibles sur l'appareil, puis revalidées côté serveur.
- Le serveur de synchronisation route les opérations vers le module propriétaire ; il ne possède pas les règles métier de tous les domaines.
- Les conflits sont résolus par le domaine propriétaire, avec des réponses de synchronisation explicites.
- Une opération créée hors ligne ne doit pas supposer qu'un autre produit ou service est joignable.
- Les contrats d'opération et leur compatibilité doivent être versionnés.

La séparation des domaines ne doit pas multiplier inutilement les files locales ni rendre les données d'un domaine dépendantes de la disponibilité réseau d'un autre.

## 8. Si une extraction en microservices devient nécessaire

Une extraction n'est pertinente que si elle répond à un besoin mesurable. Les critères possibles sont :

- plusieurs produits ou clients ont besoin du même service avec des cycles de livraison différents ;
- le domaine nécessite un déploiement, une capacité ou une disponibilité indépendante ;
- les exigences de sécurité imposent une isolation réelle ;
- le volume ou les profils de charge justifient une mise à l'échelle indépendante ;
- l'équipe peut assumer l'exploitation distribuée et ses coûts.

Ne pas extraire un module simplement parce qu'il possède son propre dossier, sa propre table ou une API interne.

### 8.1 Ordre indicatif d'extraction

Cet ordre est une hypothèse de travail, à réévaluer selon les besoins et les dépendances réelles. Il ne signifie pas que tous ces services doivent exister.

| Rang indicatif | Candidat | Pourquoi potentiellement extractible | Conditions préalables |
| --- | --- | --- | --- |
| 1 | Identity | Service transversal consommé par plusieurs applications, avec cycle de vie et exigences de sécurité propres | Contrat SSO standard, gestion des clients et sessions, stratégie de disponibilité et de récupération |
| 2 | Catalogue VTES | Référentiel partagé, lectures nombreuses, mises à jour/imports pouvant être indépendants | Source de vérité, versionnement des données, cache local et comportement offline définis |
| 3 | Results | Domaine relativement autonome si les snapshots de decks sont complets | Contrat de snapshot stable, historique autonome, absence de jointures directes vers les tables Decks/Collection |
| 4 | Collection | Peut être partagé entre plusieurs expériences ou clients, mais porte des opérations de stock et de synchronisation sensibles | API d'inventaire stable, cohérence des quantités, idempotence, règles de conflit et reprise distribuée |
| 5 | Deck building | Domaine central, fortement relié au Catalogue, à Collection et à Results | Contrats stables avec Catalogue et Collection ; snapshots/versions consommables sans accès DB direct |

Ce classement n'est pas absolu. Si plusieurs applications nécessitent rapidement l'identité, Identity peut être extrait plus tôt. Si le catalogue doit rester embarqué et mis en cache dans les clients offline, son extraction réseau n'est pas forcément souhaitable. Si Results reste peu sollicité indépendamment, il peut rester un module interne.

**Collection et Deck building sont à ne pas séparer trop tôt** : leurs cas d'usage de disponibilité, manques, assemblage et affectation du stock créent une interaction métier importante. Une API interne de module peut suffire durablement.

### 8.2 Ce qui ne devrait pas devenir un microservice par défaut

- **La synchronisation offline** : conserver un moteur client générique et une orchestration serveur ; les traitements métier restent dans leurs domaines.
- **La persistance** : ce n'est pas un domaine métier à exposer comme service de données générique.
- **L'API gateway** : elle peut être une couche de transport ou de routage, mais ne doit pas absorber les règles métier.
- **Les statistiques** : commencer comme lectures/projections du domaine Results ; un service analytique distinct n'est justifié que par des besoins de volume ou de calcul.
- **Les composants UI partagés** : les mutualiser dans des bibliothèques ou packages ne nécessite pas de microservice.

## 9. Méthode d'extraction d'un module vers un service

Pour chaque extraction, suivre une séquence contrôlée :

1. **Désigner le propriétaire** : le module devient l'unique autorité pour ses données et règles.
2. **Stabiliser le contrat** : définir les opérations, identifiants, erreurs, pagination, versionnement et garanties de compatibilité.
3. **Supprimer les accès directs** : aucune lecture/écriture des tables du domaine depuis les autres modules.
4. **Rendre les appels résilients** : délais d'attente, limites, retries prudents, idempotence et comportement en cas d'indisponibilité.
5. **Traiter la cohérence** : remplacer les transactions locales transverses par des opérations métier, événements ou processus de compensation si nécessaire.
6. **Préparer l'observabilité** : corrélation des requêtes, métriques, journaux et alertes.
7. **Migrer progressivement** : double lecture ou comparaison contrôlée si utile, bascule des écritures, vérification des données et plan de retour arrière.
8. **Tester les modes dégradés** : panne du service, réseau lent, doublons, reprise, données obsolètes et synchronisation offline.
9. **Déployer et exploiter** : pipeline, secrets, sauvegardes, restauration, capacité et astreinte adaptés.
10. **Retirer l'ancienne implémentation** seulement après preuve de cohérence et de stabilité.

Éviter la double écriture non coordonnée dans deux bases. Si une migration nécessite une période de transition, la source d'autorité, la réconciliation et les conditions de fin doivent être documentées.

## 10. Conséquences spécifiques à l'identité et au SSO

Le service Identity peut devenir un service partagé, mais il ne doit pas être confondu avec l'autorisation métier.

- Identity authentifie l'utilisateur et fournit une identité vérifiable.
- Chaque produit détermine ce que cet utilisateur peut faire dans son propre domaine.
- Les permissions documentaires ou d'administration de plateforme peuvent relever d'un service commun si leur périmètre est clairement défini.
- Les produits doivent conserver un mode de démarrage offline compatible avec leur politique locale ; ils ne doivent pas exiger une connexion Identity à chaque ouverture.
- Les sessions, jetons, révocations et caches doivent être conçus en tenant compte des clients PWA et des appareils déconnectés.

L'extraction d'Identity ne doit pas être le prétexte à déplacer dans ce service les règles de Collection, Deck building ou Results.

## 11. Risques et garde-fous

| Risque | Garde-fou proposé |
| --- | --- |
| Modules qui ne sont que des dossiers, avec dépendances circulaires | Tests d'architecture et interfaces publiques limitées |
| Couche « shared » qui accumule toute la logique | Exiger un propriétaire métier pour chaque règle |
| Base commune utilisée comme API implicite | Interdire les accès directs aux tables privées d'un autre module |
| Sur-découpage en microservices | Justifier chaque extraction par un besoin mesurable et un coût d'exploitation accepté |
| Synchronisation cassée par les frontières | Garder les règles de conflit dans le domaine propriétaire et tester les reprises |
| Historique modifié par des changements futurs | Snapshots immuables des versions de decks joués |
| Pannes en cascade | Délais, limites, modes dégradés et dépendances optionnelles |
| Migration irréversible | Sauvegarde, vérification, bascule progressive et retour arrière documenté |

## 12. Critères d'acceptation d'une modularisation

Une étape de modularisation peut être considérée comme aboutie lorsque :

- les responsabilités et données du module sont documentées ;
- les cas d'usage passent par son interface publique ;
- aucun autre module ne modifie directement ses tables ou objets internes ;
- les dépendances sont orientées et sans cycle ;
- les tests unitaires du domaine ne nécessitent pas le démarrage de tous les autres domaines ;
- les tests d'intégration vérifient les contrats entre modules ;
- les parcours PWA offline et de synchronisation concernés continuent de fonctionner ;
- les historiques et snapshots restent cohérents ;
- les contrats et références documentaires sont mis à jour.

Une extraction en microservice exige en plus des critères d'exploitation, de sécurité, de résilience, de migration et de restauration.

## 13. Décisions restant ouvertes

1. Confirmer le monolithe modulaire comme cible privilégiée à moyen terme.
2. Valider le découpage Catalogue, Collection, Deck building et Results après audit du code et du modèle de données.
3. Déterminer si Identity doit être conçu dès maintenant comme un service séparé ou simplement comme un futur client d'un service partagé.
4. Définir les contrats exacts entre Deck building et Collection pour disponibilité, manques et affectation de stock.
5. Définir le format et la profondeur des snapshots de decks utilisés par Results.
6. Déterminer les contrôles d'architecture automatisables dans la CI.
7. Réévaluer les candidats à l'extraction uniquement lorsque plusieurs produits ou des besoins d'exploitation indépendants existent.

---

**Recommandation finale :** construire d'abord un monolithe modulaire avec des frontières métier strictes. Le bon ordre de travail est Catalogue → Collection → Deck building → Results, après une phase de cartographie et de mise en place des garde-fous. Identity et la synchronisation sont des capacités de plateforme à traiter transversalement. Ne lancer une extraction en microservice qu'en réponse à un besoin concret ; l'ordre indicatif proposé est Identity, Catalogue, Results, Collection, puis Deck building, sous réserve des conditions détaillées ci-dessus.
