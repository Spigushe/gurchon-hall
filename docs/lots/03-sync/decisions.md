# Décisions : Lot 3, Offline-first

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 3, Offline-first
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 3 :

- **Contrat de `/sync`** : une saisie hors ligne part dans une file IndexedDB ; au retour
  du réseau, le client envoie cette file en un lot ordonné et reçoit un verdict par
  opération. Rien d'autre ne redescend : après une synchronisation, le client est en
  ligne par construction et rafraîchit ce qui l'intéresse par les `GET` existants. Chaque
  opération porte un `operation_id` tiré par le client **à la saisie**, jamais régénéré ;
  le serveur le journalise (`sync_operation`, §6) avec une empreinte du corps reçu. Une
  clé déjà tranchée n'est pas réappliquée : verdict mémorisé, issue `replayed`. Une clé
  déjà vue avec un corps différent est une collision, pas un rejeu (`mismatched_replay`).
  Brief complet, tenu à jour par l'architecte-contrat : `docs/reference/sync.md` (le brief du Lot 3 reste `docs/lots/03-sync/brief.md`).
- Politique de conflit : la file fait foi, les invariants font loi. Dernière écriture
  gagnante (les upserts portent l'état complet voulu, pas un delta), aucun arbitrage sur
  l'horloge ; les seuls refus sont ceux que le serveur aurait déjà opposés en ligne
  (proxy non autorisé, exemplaires insuffisants, deck archivé, discriminant en collision…).
  Un refus n'interrompt jamais le lot : les opérations suivantes s'appliquent. Trois
  issues (`applied` / `replayed` / `rejected`) ; un conflit est un **code d'erreur**, pas
  une quatrième issue : l'issue dit si l'écriture a eu lieu, le code dit pourquoi elle ne
  l'a pas eue. Pas de garde optimiste (comparaison d'une version connue par le client à
  la version serveur) : extension possible, non implémentée.
- **Désigner un deck créé hors ligne** : le client lui attribue une `client_ref` (UUID),
  que les opérations suivantes du même deck réemploient. La correspondance
  `client_ref` → `deck_id` est mémorisée au journal, pas seulement le temps d'une requête,
  et résolue en ignorant l'état courant du deck (renommé, archivé ou supprimé depuis) :
  le rejeu d'une création rend toujours la même identité qu'à l'origine. Une `client_ref`
  déjà prise par une création appliquée est refusée en conflit, sans écriture.
- **Verrou d'écriture par lot** (`backend/app/db/locking.py`, `serialized_writes`) :
  `BEGIN IMMEDIATE` tenu pour tout le lot, un point de sauvegarde par opération, un seul
  `COMMIT` final qui valide effets métier et journal ensemble : un versement de bundle
  n'est donc jamais appliqué sans être journalisé. Ferme la course entre deux lots
  concurrents (limite n°1 ci-dessus, *pour les lots*) ; mesuré à 4-5 ms par opération sur
  un lot de 200. Propre à SQLite : `NotImplementedError` sur un autre moteur (l'équivalent
  Postgres serait un verrou consultatif ou `SELECT … FOR UPDATE`). Si le verrou n'est pas
  obtenu sous 5 s, la route rend un 503 + `Retry-After` : rien n'a été appliqué, le lot se
  renvoie à l'identique sans risque (§7).
- **Limite non fermée, assumée** : la course entre un lot `/sync` et une écriture en
  ligne (`POST /decks/{id}/cartes`, `PATCH /stock/...`, qui n'utilisent pas le verrou)
  reste ouverte : la fermer sérialiserait toutes les écritures de l'application, jugé
  disproportionné pour ce lot. Documentée par un test `xfail(strict=True)`
  (`backend/tests/test_sync_online_race.py`), le second des deux `xfail` mentionnés au
  point 3 ci-dessus.
- **Couche offline** (`frontend/src/offline/`, packagée pour Barrin : cœur générique
  `core/`/`react/` sans dépendance au domaine VtES, adaptateur `vtes/`) : base Dexie,
  file d'attente (`Outbox`), moteur de rejeu par lots de 200 déclenché par le retour
  réseau, le premier plan, le démarrage ou une action manuelle, avec backoff (1 s à 60 s,
  jamais moins que le `Retry-After` reçu) et bissection sur un 422 pour n'isoler que
  l'opération fautive. Une table `settled` retient les opérations tranchées jusqu'à ce
  que le miroir local les reflète, pour éviter qu'un deck ou une quantité de stock ne
  disparaisse un instant après sa synchronisation. La recherche locale reproduit
  `fold_text` (`docs/lots/00-02-socle/decisions.md`) à l'identique, y compris ses deux écarts JS/Python
  (`casefold()` vs `toLowerCase()`, `\p{M}` vs `unicodedata.combining()`), comblés par des
  tables générées depuis le code Python (`frontend/src/offline/tools/`). Détail de l'API
  du paquet : `frontend/src/offline/README.md`.
- **Première UI métier** : collection et decks, sur un routeur à hash écrit à la main
  (`frontend/src/app/routes.ts`), aucune route cliente ne porte le nom d'une ressource
  de l'API (`/decks`, `/stock`…), sans quoi elle ne s'ouvrirait plus hors ligne au
  rechargement (denylist du service worker, `docs/lots/00-02-socle/decisions.md`). Toute écriture passe par
  `useVtesOffline().actions`, jamais par un appel bloquant. La légalité d'un deck reste
  une lecture en ligne (calculée à la demande, `docs/lots/00-02-socle/decisions.md`) : indisponible hors ligne,
  affichée avec un avertissement quand le deck a des modifications non synchronisées.
- **Repli sur `XX` pour une langue inconnue** : décidé côté client uniquement, dans la
  file offline. Le serveur, lui, continue de répondre `not_found` pour une langue absente
  de la table `language` (comme en ligne, `docs/lots/00-02-socle/decisions.md`) : aucune règle nouvelle côté API.
- **`bundle.deposit` non idempotent en appel direct, sûr par `/sync`** : le rejeu d'un
  versement à travers la file ne double-compte plus (verdict mémorisé au journal), mais
  `POST /bundles/{id}/stock` appelé hors file reste tel quel (additionne à chaque appel).
