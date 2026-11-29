# Décisions : Lot 6, Comptes et multi-utilisateur

> Statut : clos, texte recopié le 2026-11-28 de la section « Décisions » de CLAUDE.md (version complète : commit `5376a8c`), ponctuation retouchée le 2026-11-29
> Lot : Lot 6, Comptes et multi-utilisateur
> Voir aussi : [../../README.md](../../README.md), [../../reference/regles-vtes.md](../../reference/regles-vtes.md)

Ce texte est figé sur le fond : seule sa ponctuation (tirets cadratins, gras des
puces) a été retouchée le 2026-11-29. Une décision remplacée depuis y reste, avec son « *Amendé* » ou
son « *Soldé* » d'époque. Ce qui vaut aujourd'hui est dans `docs/reference/`. Les
renvois « §5 », « §6 » et « §7 » visent CLAUDE.md tel qu'il
était au commit `5376a8c`.

Tranchées pendant le Lot 6 (décisions prises le 2026-10-01 ; plan, justifications et
points d'interprétation dans `docs/lots/06-comptes/plan.md`, qui fait foi pour le détail) :

- Ordre des lots (D0). Le Lot 6 a démarré juste après le Lot 5c, **avant** le lot
  Chercher, qui reste reporté. Écart assumé à l'ordre proposé à l'ouverture du Lot 5bis
  (5c, Chercher, Lot 6), noté comme un fait. Venu après le breakpoint bureau, le Lot 6 a
  livré ses écrans dans les deux dispositions et ne laisse rien à un lot de symétrie.
- Une session serveur unique, pas de JWT (D1, P3). Un jeton opaque de 32 octets dans
  un cookie `HttpOnly`, `Secure`, `SameSite=Lax`, dont seule l'empreinte SHA-256 est en
  base (`auth_session`) : une copie de `vtes.db` ne donne aucune session utilisable.
  Durée **14 jours fixes** à compter de la connexion, jamais repoussée ; une requête
  authentifiée n'écrit donc rien et n'attend pas le verrou d'écriture. Révoquer, c'est
  supprimer la ligne, avec effet immédiat. Pas de paire access/refresh : un JWT aurait
  porté la validité dans le jeton et demandé une liste noire pour révoquer, sans rien
  gagner sur une application à une seule API. *Amendé au Lot 12 (P10, A10)* : la
  session glisse, 14 jours sans usage et 90 jours au plus, et une requête
  authentifiée écrit au plus une fois par jour et par session, hors du verrou de
  `/sync` ; le jeton ne change toujours pas.
- Hachage et protection de la connexion, alignés sur barrins-project (P1). Argon2id
  par `argon2-cffi`, coûts de Barrin surchargeables (`ARGON2_MEMORY_COST_KIB`,
  `ARGON2_TIME_COST`, `ARGON2_PARALLELISM`), `needs_rehash` à chaque connexion réussie.
  Une vérification factice (`dummy_verify`) égalise le temps de réponse d'une adresse
  inconnue, et un seul message 401 couvre les deux cas. Limitation de débit `slowapi`
  par IP sur `POST /connexion` et `POST /inscription` (`LOGIN_RATE_LIMIT`,
  `SIGNUP_RATE_LIMIT`, 5 par minute par défaut). En CI, les coûts Argon2 sont abaissés
  pour la vitesse de la suite pytest, presque tous les tests passant désormais par un
  hachage.
- Périmètre du compte (P2). L'adresse e-mail est l'identifiant de connexion, un nom
  d'utilisateur séparé sert de handle public. *Amendé le 2026-11-21* : le nom
  d'utilisateur permet aussi de se connecter (`docs/lots/06-comptes/decisions.md`, correction hors lot). Inscription ouverte, sans invitation ni
  vérification d'e-mail : le compte est actif et la session ouverte dès la réponse. Le
  serveur pose le rôle `user` lui-même. Oracle accepté : un 409 « adresse déjà
  utilisée » révèle qu'un compte existe, ce qui est inhérent à une inscription ouverte.
  Pas de changement de mot de passe par l'API, pas de suppression de compte :
  réinitialisation, rôles et sessions passent par `backend/scripts/manage_accounts.py`
  (`set-password` révoque toutes les sessions du compte).
- Rôle à deux niveaux, `user` et `admin` (P4). `StrEnum` avec une propriété
  `.level` et une dépendance fabriquée `require_role(min_role)`, comme chez Barrin, pour
  qu'un niveau intermédiaire puisse s'insérer plus tard. Il ne sert qu'à réserver
  `POST /langues`, la table `language` étant partagée. Aucune route ne modifie un rôle :
  un second administrateur se crée par `set-role`.
- Partagé ou privé (P5). Le catalogue, les extensions, les produits et les langues
  restent partagés et lisibles sans session. Collection, decks, journal de sync, et
  `venue`, sont privés à chaque compte : un lieu est une saisie de l'utilisateur, pas une
  référence publique.
- **Discriminant de deck unique par compte (D2)**, et non plus sur toute la base :
  reformulation de la règle du Lot 2 passe 2 ci-dessus, détail au §6. Avec une unicité
  globale, les decks d'un compte auraient pu épuiser les 9999 discriminants d'un nom
  chez un autre, et le 409 serait devenu un oracle.
- **Comptabilité du stock par compte** : nouvelle formulation au §6. Une somme restée
  globale aurait laissé les decks de B empêcher A de baisser sa quantité, et le message
  du 409 aurait révélé à A ce que B joue.
- Les données existantes sont converties, pas refusées (D5). Le Lot 4 refusait de
  migrer des tables non vides parce qu'il n'y avait rien à convertir et qu'un
  rattachement à une extension aurait exigé une heuristique ; ici la base contient la
  vraie collection et chaque ligne n'a qu'un seul propriétaire possible, si bien que la
  conversion se réduit à un `UPDATE` à valeur constante. C'est aussi le modèle que
  Barrin suivra pour son propre passage au multi-utilisateur sur une base en service.
  Le journal `sync_operation` est converti comme le reste, sans quoi une opération déjà
  tranchée qui attend encore dans une file (réponse perdue) serait réappliquée.
- **Un compte historique reçoit ces données (D6)** : `id = 1`, rôle `admin`, adresse
  `compte-historique@gurchon-hall.invalid` (domaine réservé), mot de passe inutilisable.
  Il se réclame par `manage_accounts.py claim-legacy`, jamais par la première
  inscription, qui aurait sinon hérité de la collection. La migration ne connaît aucun
  secret et se rejoue à l'identique partout.
- **Propriétaire posé dès maintenant sur les tables du Lot 7 (D7)** : `player`,
  `tournament`, `game`, `participation` et `venue`, encore vides, ont leur `user_id`.
  Le Lot 7 n'aura aucune migration de propriété à écrire et ses routes naîtront scopées.
- **Côté client, une base IndexedDB par compte** (`gurchon-hall-offline-u<id>`, par
  l'option `dbName` du runtime). Si la session de A expire et que B se connecte sur le
  même navigateur, la file de A dort dans la base de A et n'est jamais envoyée sous la
  session de B. La base d'avant le Lot 6 n'est adoptée par aucun compte d'office : à la
  première connexion, l'application propose de rattacher ses opérations en file, qui
  sont recopiées sans modification (mêmes clés, mêmes empreintes, un rejeu reste un
  rejeu). Le client garde une copie non secrète du dernier `GET /moi` pour savoir, hors
  ligne, qui est connecté.
- 401 = pause du moteur de sync. Le transport gagne un état `unauthenticated`,
  générique et donc réutilisable par Barrin. Le moteur se met en pause (statut
  `auth_required`) : pas de backoff, **jamais de bissection**, **jamais de refus
  local**, aucune opération ne sort de la file ; le rejeu reprend après une connexion
  réussie. Les rafraîchissements de miroir qui reçoivent un 401 gardent les miroirs
  tels quels. Hors ligne, la session ne compte pas : l'application lit et saisit comme
  avant. Un 401 constaté avec une file non vide laisse l'application ouverte avec un
  bandeau de reconnexion ; avec une file vide, il affiche l'écran de connexion sans
  purger la base locale.
- Déconnexion : avertir, puis purger sur confirmation (D3). Si la file contient des
  opérations non tranchées, en attente ou refusées, la déconnexion en donne le nombre et
  prévient qu'elles seront perdues. Sur confirmation, `POST /deconnexion` part d'abord,
  puis la base IndexedDB du compte est supprimée en entier (miroirs, file, `settled`,
  correspondances `client_ref`) ; sans confirmation, rien ne bouge. La déconnexion est
  **refusée hors ligne** : le cookie étant `HttpOnly`, le client ne peut ni l'effacer ni
  faire supprimer la session, et purger la base en le laissant en place renverrait au
  retour du réseau des requêtes sous le compte précédent. Le precache du service worker
  ne contient que la coquille et n'est pas purgé. C'est la seule purge de la file que le
  projet s'autorise, et elle est demandée explicitement par l'utilisateur ; elle ne
  contredit pas la décision du 2026-10-01 de ne pas purger la file à la suppression
  d'un deck.
- **Ordre de mise en service** : migrer, puis réclamer le compte historique, **avant**
  d'ouvrir l'application. Migration et réclamation faites le 2026-10-02 sur
  `backend/vtes.db` (en-tête de ce fichier).

Limites connues à la clôture du Lot 6 :

- **Le verrou d'écriture de `/sync` reste global à la base SQLite**, limite acceptée :
  le lot d'un compte fait attendre celui d'un autre, au pire jusqu'au 503 +
  `Retry-After` après 5 s (environ une seconde pour un lot plein de 200). Les invariants
  étant tous par compte, un portage Postgres pourrait prendre un verrou consultatif par
  compte (`pg_advisory_xact_lock(user_id)`). La course entre un lot et une écriture en
  ligne (`docs/lots/03-sync/decisions.md`, `xfail` de `test_sync_online_race.py`) reste ouverte, sans
  s'élargir entre comptes puisque deux comptes ne partagent aucune ligne écrite.
- **Flakiness vitest résiduelle, même nature qu'au Lot 5c, pas une régression du
  Lot 6** : deux exécutions de la suite complète sur quatre ont vu échouer un test,
  chaque fois différent et sans rapport avec l'authentification, sans reproduction en
  isolation. Toujours à attribuer s'il revient.
- **Cookie `Secure` sur `http://localhost`** : Chrome et Firefox sont documentés comme
  l'acceptant ; *vérifié à la main le 2026-10-28* sur le navigateur en usage (connexion
  puis application utilisable, sans 401 sur `GET /moi`). Un autre navigateur ou une
  autre version pourrait se comporter autrement. Symptôme d'un refus : connexion
  réussie puis 401 immédiat sur `GET /moi`. Repli :
  `SESSION_COOKIE_SECURE=false` en développement local (`backend/.env.example`). Mélanger
  `localhost` et `127.0.0.1` casse aussi la session sans message (deux sites distincts).
- **Limitation de débit en mémoire du processus** : compteurs remis à zéro au
  redémarrage et non partagés entre processus, acceptable pour un uvicorn à un seul
  processus ; derrière le proxy de Barrin, l'IP viendra de `X-Forwarded-For`, à
  configurer au Lot 11.
- **Identifiants séquentiels sur toute la base** : un compte peut estimer le nombre total
  de decks créés en regardant croître les siens. Rien d'autre n'en découle, tout
  identifiant étranger rendant 404.
- **Les descentes de R8 et R9 sont bloquées dès qu'un second compte existe** (§6). Les
  formes de migration écrites à la main (renommage puis copie) et les FK composites
  sont propres à SQLite et seraient à réécrire pour Postgres.
- **Tests de référence** : la matrice d'autorisation complète, route par route, est dans
  `backend/tests/test_lot6_authorization_matrix.py` (401 sans session, 404 pour un autre
  compte, 403 de rôle sur `POST /langues`, isolation de `/sync`) ; les tests d'isolation
  ciblés de l'étape A3 restent dans `backend/tests/test_lot6_isolation.py`, de portée
  plus réduite ; les trois scénarios de bout en bout sont dans
  `frontend/tests/e2e-real/lot6-comptes.spec.ts`.
