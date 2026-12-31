# Suivi de `POST /sync`

> Statut : référence, tenu à jour à chaque release qui touche `/sync`
> Lot : 3 (création), puis chaque lot ou version qui le modifie
> Voir aussi : [routes.md](routes.md), [../lots/03-sync/brief.md](../lots/03-sync/brief.md) (brief du Lot 3), `frontend/src/offline/README.md`, `contracts/openapi.json`

Ce fichier suit le contrat de la file hors ligne d'une version à l'autre. Il
reprend, le 2026-11-28, le texte que `docs/lots/03-sync/brief.md` avait accumulé
du Lot 3 au Lot 9, puis le complète jusqu'à la v2.0.0. Le brief du Lot 3, lui,
est revenu à son état de la fin de son lot. La description formelle reste dans
`contracts/openapi.json` (`SyncRequest`, `SyncResult`) et dans
`backend/app/schemas/sync.py` ; le service est `app.services.sync`.

**Tenue du fichier.** Toute release qui change une forme d'opération, un type,
un code d'erreur ou un effet de bord d'une opération ajoute une ligne au
journal ci-dessous et, si besoin, une section en fin de fichier. Une release qui
ne touche pas `/sync` n'ajoute rien.

## État en v2.7.0

- 30 types d'opérations depuis la v2.6.0 (29 en v2.5.0 et v2.5.1, 25 en v2.4.0, 24 en v2.0.0, 20 en
  v1.2.2), un par écriture de la collection, des rangements, des decks, des
  prêts, de la pratique et des tutoriels, sur 11 genres de ressource : tableau du Lot 3
  ci-dessous pour les huit premiers, tableau de la section « Lot 7 » pour les
  douze suivants, section « Lot 14 » pour les quatre suivants, section
  « Lot 18 » pour `deck_card.reprint`, section « Lot 14b » pour les quatre
  `loan.*`, section « Lot 19 » pour `tutorial.record`.
- 3 issues (`applied`, `replayed`, `rejected`) et **5 codes de refus**
  (`not_found`, `conflict`, `invalid`, `unresolved_client_ref`,
  `mismatched_replay`), un verdict par opération dans une réponse 200.
- Hors verdict : 401 (pas de session), 422 (lot mal formé), 503 +
  `Retry-After` (verrou non obtenu) ; dans les trois cas rien n'a été appliqué.
- Lot plafonné à 200 opérations, appliqué dans l'ordre reçu sous un verrou
  d'écriture, avec un point de sauvegarde par opération et un seul `COMMIT`.
- Idempotence et références client par compte depuis le Lot 6.
- Hors file : `POST /langues`, les liens partagés (Lot 13), le lien et les
  réglages en ligne du compte-rendu, `PATCH /moi` (v1.2.2) et toutes les
  lectures.

**Since v2.7.0, not released yet (R24):** a thirty-first type, `account.set_locale`,
a twelfth kind, `account`, and optional details on a refusal (`reason`, `params`,
`causes`). See the last two sections.

## Journal des évolutions

| Version | Lot | Changement de `/sync` | Section |
| --- | --- | --- | --- |
| avant v1.0.0 | Lot 3 | route créée : huit types, journal `sync_operation`, verrou par lot | corps du document |
| avant v1.0.0 | Lot 4 | `proxy_allowed` porté par le deck ; `card_set_id` obligatoire partout où figure `language_code`, sans compatibilité | « Lot 4, passe B » |
| avant v1.0.0 | Lot 4b | `acquired_quantity` sur `deck_card.upsert` | « Lot 4b » |
| avant v1.0.0 | Lot 6 | session obligatoire, journal, clés et références par compte | « Lot 6 » |
| avant v1.0.0 | Lot 7 | douze types de plus (joueurs, lieux, tournois, parties), vingt en tout | « Lot 7 » |
| avant v1.0.0 | Lot 8 | champs facultatifs de deck adverse et `refreeze_decklists` ; archétype fermé à six codes | « Lot 8 » |
| v1.0.0 | Lot 9 | `vdb_deck_id` facultatif dans `deck.create` | « Lot 9 » |
| v1.1.0 | Lot 12 | aucune forme changée ; renouvellement de session hors du verrou ; ligne de journal `sync.batch` | « Lot 12 » |
| v1.2.0 | Lot 13 | `deck.delete` retire les liens vivants du deck | « Lot 13 » |
| v1.2.1 | Compte-rendu | champ `report` de `tournament.update` ; `tournament.delete` refusé tant qu'un compte-rendu existe | « Compte-rendu » |
| v1.2.2 | Retours d'usage | case `include_my_notes` dans `report` | « v1.2.2 » |
| v2.0.0 | Lot 14 | quatre types de plus (rangements et transfert), vingt-quatre en tout ; rangement facultatif sur `stock.*` et `bundle.deposit` | « Lot 14 » |
| v2.2.0 | Import VDB | aucune forme changée ; ordre d'écriture en six étapes de l'import, de la mise à jour depuis VDB et de « Prendre au stock » | « Lot Import VDB » |
| v2.3.0 | Lot 17 | aucune forme changée ; `status` de `deck.create` et `deck.update` déprécié, accepté et sans effet (statut calculé à la lecture) ; plus aucun refus pour illégalité | « Lot 17 » |
| v2.4.0 | Lot 18 | un type de plus, `deck_card.reprint` (changer l'impression d'une part d'une ligne, d'un bloc), vingt-cinq en tout ; aucune forme existante changée ; CHECK du journal élargi par R21 | « Lot 18 » |
| v2.5.0 | Lot 14b | quatre types de plus (`loan.create`, `loan.update`, `loan.return`, `loan.delete`), vingt-neuf en tout, genre `loan` et colonne `loan_id` au journal (R22) ; aucune forme existante changée ; D12 et D20 ajoutent un motif de `conflict` à `game.*` et `tournament.update` ; une ligne d'emprunt peut nommer un deck (D19) ; le « − » d'une ligne qui tient des cartes empruntées y écrit un proxy, l'autorisation devant, sans forme nouvelle (D23) | « Lot 14b » |
| v2.5.1, en production depuis le 2026-12-29 | suites des prêts | aucun type changé ; un champ facultatif, `base_lines`, ajouté à `loan.update` : le serveur ne réécrit que les lignes que le geste a changées, et rend `conflict` sans rien écrire si l'une d'elles a changé ailleurs depuis (D37) ; une carte empruntée entre dans un deck par une ligne en proxy puis un `loan.update`, en dernier dans la transaction (D24) ; les motifs d'un refus se séparent par un saut de ligne, et D12 et D20 disent leur nombre de cartes (D25) | « v2.5.1 » |
| v2.6.0, en production depuis le 2026-12-30 | Lot 19 | un type de plus, `tutorial.record` (issue d'un tutoriel, par compte), trente en tout, et un genre, `tutorial` ; aucune forme existante changée ; CHECK du journal élargis par R23 | « Lot 19 » |
| v2.7.0, en préparation | Lot 20 | aucun type changé ; un champ facultatif, `played_decklist`, dans `game.create` : la liste jouée avec le deck de ma ligne | « Lot 20 » |
| not released yet | Interface languages | one more type, `account.set_locale`, thirty-one in all, and one kind, `account`; a refusal gains `reason`, `params` and `causes`, all optional and stored in the journal (R24); no existing form changed | "Account language", "Details of a refusal" |

Les lots 3 à 8 ont été livrés avant la première release (v1.0.0, 2026-11-17).

## Ce que `/sync` fait, et ce qu'il ne fait pas

Une saisie faite au club sans réseau part dans une file IndexedDB. Au retour de
la connexion, le client envoie cette file à `/sync` sous forme d'un lot
ordonné, et reçoit un verdict par opération. C'est tout. Rien ne redescend
d'autre que des verdicts : après une synchronisation, le client rafraîchit ce
qui l'intéresse par les `GET` existants, puisqu'il est en ligne par
construction. Un delta descendant du genre « qu'est-ce qui a changé depuis ? »
n'aurait pas de sens ici, où le serveur ne bouge que sous l'action de ce seul
client.

Le périmètre se limite aux ressources qui existent déjà : la collection, les
decks, leur composition, le versement d'un produit. Huit types d'opérations :

| `type` | Équivalent en ligne |
| --- | --- |
| `stock.upsert` | `POST` ou `PATCH /stock` |
| `stock.delete` | `DELETE /stock/{card_id}/{language_code}/{card_set_id}` |
| `deck.create` | `POST /decks` |
| `deck.update` | `PATCH /decks/{id}` (archivage compris) |
| `deck.delete` | `DELETE /decks/{id}` |
| `deck_card.upsert` | `POST` ou `PATCH /decks/{id}/cartes` |
| `deck_card.delete` | `DELETE /decks/{id}/cartes/{card_id}/{language_code}/{card_set_id}` |
| `bundle.deposit` | `POST /bundles/{id}/stock` |

Le catalogue n'y est pas : il ne bouge que par l'import krcg. Les langues non
plus, `POST /langues` restant une écriture en ligne (voir les points ouverts).
Les parties et les tournois attendaient le Lot 7 : les inscrire ici avant qu'ils
aient une route aurait promis une synchronisation sans destination. Ils sont
arrivés avec leurs routes, et douze types de plus portent `/sync` à vingt (voir
la section « Lot 7 » en fin de document).

Deux écarts de vocabulaire par rapport à REST. D'abord, `upsert` : une file
rejouée ne sait pas ce que le serveur possède déjà, donc l'opération crée ou
remplace, et la charge utile porte l'état complet voulu. Ensuite, pas
d'opération d'archivage : archiver, c'est `deck.update` avec `archived`,
exactement comme en ligne.

Pour le reste, la charge utile est celle de la route correspondante, réutilisée
telle quelle (`CardCopyCreate`, `DeckCreate`, `DeckUpdate`, `DeckCardCreate`,
`BundleDeposit`). Le front n'a donc qu'une forme à écrire, à stocker et à
tester, en ligne comme hors ligne.

Depuis le Lot 4 (passe A), l'autorisation de proxy appartient au deck et non
plus à l'entrée de collection. `deck.create` et `deck.update` la transportent
dans `data.proxy_allowed` (`DeckCreate` : facultatif, `false` par défaut ;
`DeckUpdate` : facultatif, non nullable). `stock.upsert` ne la porte plus :
`CardCopyCreate` a perdu le champ, sans période de compatibilité (décision D4,
`docs/lots/04-inventaire/plan.md`). Une ancienne opération `stock.upsert` qui le
contiendrait encore serait refusée en 422 (champ inconnu), et la bissection du
client l'isolerait.

Depuis le Lot 4 (passe B), une entrée de collection se désigne par carte ×
langue × extension. `card_set_id` est **obligatoire** partout où figure
`language_code` : dans `data` de `stock.upsert` (`CardCopyCreate`) et de
`deck_card.upsert` (`DeckCardCreate`), et à plat dans `stock.delete` et
`deck_card.delete`. Même règle que pour le proxy, sans période de
compatibilité (D4) : une opération en file sans `card_set_id` est refusée en
422 et isolée par la bissection. `bundle.deposit` ne change pas, l'extension
venant du produit. Le détail est dans la dernière section de ce document.

## Clés d'idempotence

Chaque opération porte un `operation_id`, un UUID que le client tire **au
moment de la saisie**, pas au moment de l'envoi. C'est le point le plus
important du lot : c'est lui, et lui seul, qui distingue « l'utilisateur a
versé deux fois le même produit » de « le réseau a coupé et le client a rejoué
le même versement ».

Le serveur journalise chaque verdict dans `sync_operation`
(`backend/app/models/sync.py`), indexé sur cette clé. Une clé déjà tranchée
n'est pas réappliquée : le serveur rend le verdict mémorisé, et l'issue devient
`replayed`. C'est ce qui rend `bundle.deposit` sûr au rejeu, là où
`POST /bundles/{id}/stock` additionne à chaque appel. La limite connue n° 2 du
Lot 2 (`docs/lots/00-02-socle/decisions.md`) se solde ainsi, pour les écritures qui
passent par la file.

Le journal mémorise aussi une empreinte du corps reçu (sha256 de la
représentation JSON des champs fournis, clés triées ; recette figée dans
`fingerprint()`). Une clé déjà vue qui revient avec un corps différent n'est pas
un rejeu mais une collision, et rendre le verdict d'une autre requête serait
plus grave que de refuser : c'est le motif `mismatched_replay`. Corollaire pour
le client : ne jamais modifier une opération déjà en file sans lui donner une
nouvelle clé.

Un lot ne peut pas contenir deux fois la même clé, ni deux créations partageant
la même référence client. Le cas est traité en 422, avant toute écriture : un
lot qui se contredit lui-même signale un bug côté client, et deviner laquelle
des deux entrées compte serait pire que refuser.

## Désigner un deck créé hors ligne

Un deck créé sans réseau n'a pas d'identifiant serveur, et ne peut pas en
avoir : son discriminant est tiré par le serveur, donc son identité n'existe
qu'après coup. Le client lui donne alors une référence à lui, `client_ref` (un
UUID, jamais réutilisé), que `deck.create` porte et que les opérations
suivantes réemploient par `DeckRef` (`{"deck_id": 12}` ou
`{"client_ref": "…"}`, l'un ou l'autre, jamais les deux).

La correspondance référence → identifiant est mémorisée au journal, pas
seulement le temps d'une requête. Ajouter des cartes au deck tout juste créé
fonctionne donc aussi bien dans le même lot qu'un mois plus tard, et même si le
client a perdu la réponse qui lui donnait l'identifiant.

Une référence n'est réservée que par une création **appliquée**. Une création
refusée laisse sa trace au journal sans condamner la référence : le client
corrige sa saisie et rejoue, avec une nouvelle clé d'idempotence et la même
référence.

## Ordre d'application

Les opérations d'un lot sont appliquées dans l'ordre reçu, et cet ordre est
significatif : une carte ne s'ajoute qu'à un deck déjà créé. Le client envoie
donc sa file dans l'ordre de saisie, sans la réordonner ni la compacter.
Un lot est plafonné à 200 opérations ; une file plus longue se découpe, ce qui
ne coûte rien puisque les clés et les références survivent d'un lot à l'autre.

Ce qui n'ordonne rien, en revanche, c'est `recorded_at`. Ce champ existe (fuseau
obligatoire, normalisé en UTC), il est journalisé, et il documente quand
l'utilisateur a agi. Aucune règle ne s'y adosse : l'horloge d'un téléphone
dérive, se remet à l'heure d'un coup et voyage avec son propriétaire. Un
`recorded_at` dans le futur est accepté sans broncher : perdre une saisie parce
que le téléphone avance de deux minutes serait absurde.

## Politique de conflit

Décidée au Lot 3, en une phrase : **la file fait foi, les invariants font
loi**.

La file fait foi. Les charges utiles d'upsert portent l'état complet voulu, et
le serveur les écrit sans se demander ce qu'il contenait auparavant. Dernière
écriture gagnante, donc, l'ordre étant celui de la file. C'est le comportement
attendu d'une saisie faite pour de vrai au club, que le réseau n'a fait que
retarder. Aucune comparaison de version, aucune comparaison d'horloge.

Les invariants font loi. Une opération n'est refusée que si le serveur l'aurait
refusée en ligne, et pour les mêmes raisons : exemplaires insuffisants, proxy
non autorisé par le deck, interdiction du proxy sur un deck qui en joue, deck
archivé ou supprimé, entrée de stock encore allouée, extension où la carte n'a
pas été imprimée (jusqu'à la v2.2, aussi l'activation d'un deck illégal ; voir
le journal v2.3.0). `/sync` n'assouplit ni ne durcit les règles des services ;
il les traverse.

Un refus n'arrête rien. Le lot continue, chaque opération reçoit son verdict, et
le client garde la main pour corriger. La seule conséquence en chaîne est
voulue : une création refusée rend irrésolvables les opérations qui la
désignaient, refusées à leur tour avec le motif `unresolved_client_ref`.

Ce qui n'est pas fait : aucune garde optimiste du genre « n'applique que si la
ressource est encore dans l'état X ». Le jour où deux appareils écriraient la
même base, il faudrait ajouter une condition par opération. Le contrat
l'accueillerait sans rupture, ce serait un champ facultatif de plus.

## Ce que le serveur répond

Un résultat par opération, dans le même ordre que la requête, plus trois
compteurs et un `batch_id` que le serveur tire pour relier une trace client à ce
qui a été journalisé. La réponse d'un lot traité est toujours un 200 : un lot ne
bascule jamais en bloc, et ni 404 ni 409 ne sortent de cette route.

Chaque résultat porte une issue (`outcome`) et, le cas échéant, un motif
(`error`). Trois issues seulement : `applied` (écrit maintenant), `replayed`
(la clé était connue, le verdict d'alors est rendu tel quel, rien n'a été
refait) et `rejected`. Le conflit n'est pas une quatrième issue mais un code
d'erreur, parce que deux axes valent mieux qu'un : l'issue dit si l'écriture a
eu lieu, le code dit pourquoi elle n'a pas eu lieu.

Les cinq motifs : `not_found` (la ressource n'existe pas, y compris une
impression : une carte rangée dans une extension où elle n'a pas été imprimée), `conflict` (une règle
métier s'y oppose), `invalid` (charge utile invalide, typiquement après fusion
avec la ligne existante), `unresolved_client_ref` (la ressource désignée par
une référence client, un deck jusqu'au Lot 7, n'a jamais été créée, ou sa
création a échoué) et `mismatched_replay` (même clé, autre
corps). Le champ `message` reprend le texte du service, celui-là même que la
route en ligne aurait mis dans son 404 ou son 409 : il est fait pour être
affiché.

Une opération `replayed` peut très bien porter une erreur. C'est le refus
mémorisé, rendu à l'identique.

La ressource touchée revient en identifiants seulement (`resource`), pas en
objets. Un versement de produit touche des centaines d'entrées de collection, et
le client rafraîchit par les `GET`. Ce dont il a réellement besoin ici, c'est du
`deck_id` attribué à un deck créé hors ligne. Depuis le Lot 4, `resource`
porte aussi `card_set_id` pour les opérations `stock.*` et `deck_card.*` (nul
pour un deck, un versement, ou une opération journalisée avant le Lot 4).

## Les deux réponses qui ne tranchent rien

Deux codes sortent de `/sync` sans porter de verdict sur une seule opération.
Ils se ressemblent par là, et il ne faut les confondre ni l'un avec l'autre, ni
avec un refus.

**422 : le lot est mal formé.** Clé d'idempotence répétée, deck désigné à la
fois par son identifiant et par sa référence, borne dépassée, champ inconnu :
Pydantic refuse avant que le service ne soit appelé. Rien n'a été écrit, et
renvoyer le même lot ne servirait à rien, c'est la file qu'il faut corriger.

**503 : le verrou d'écriture n'a pas été obtenu.** Un lot est traité sous
transaction exclusive (`app.db.locking`), prise avant toute lecture ; si une
autre écriture tient la base au-delà du délai d'attente du pilote SQLite (5 s
par défaut), la route rend un 503 au format `ErrorResponse`
(`{"detail": "…"}`), assorti d'un en-tête `Retry-After` en secondes (une
seconde, le verrou ne couvrant que le temps d'un lot). Ce n'est pas un refus,
c'est une indisponibilité passagère : le verrou est pris *avant* la première
lecture, donc le lot n'a pas commencé, et **rien n'a été appliqué**.

Le client réessaie après ce délai et renvoie **le même lot, clés comprises**. Le
renvoi est sûr même dans le cas limite où le verrou aurait bien été pris et la
réponse perdue en route : les clés d'idempotence sont là pour ça, les
opérations déjà tranchées reviendraient simplement en `replayed`. Ce qu'il ne
faut surtout pas faire, c'est traiter le 503 comme un verdict : vider la file,
marquer les opérations comme refusées, ou leur tirer de nouvelles clés (ce
dernier geste transformerait un rejeu sûr en double écriture).

## Ce que le client doit stocker

Dans IndexedDB, pour chaque opération en file :

- la charge utile complète, sous la forme exacte du contrat (c'est elle qui
  sera envoyée, et c'est sur elle que porte l'empreinte) ;
- son `operation_id`, tiré à la saisie et **jamais régénéré**, y compris après
  un échec réseau, un rechargement de l'application ou une mise à jour du
  service worker ;
- son `recorded_at`, avec le fuseau local du moment ;
- son rang dans la file, l'ordre étant significatif ;
- son état local : en attente, envoyée, tranchée.

Et, hors de la file, une table de correspondance `client_ref` → `deck_id`,
alimentée par les résultats. Elle est ce qui permet à l'application d'afficher
un deck saisi hors ligne avant même qu'il existe côté serveur, puis de le
raccorder à son identité réelle. Une référence est tirée une fois pour un objet
et jamais réutilisée, même entre deux installations.

Au retour d'un `replayed`, il n'y a rien à faire de plus qu'au retour d'un
`applied` : dans les deux cas, l'opération est tranchée et sort de la file.
Un `rejected` ne doit pas être rejoué tel quel : la même clé rendrait
éternellement le même refus. C'est une saisie à corriger, donc une nouvelle
opération avec une nouvelle clé.

## Limites connues du verrou (et deux voisines)

**Le verrou ferme une course, pas toutes.** Un lot est sérialisé vis-à-vis d'un
autre lot : deux `/sync` concurrents se font la queue, et la comptabilité du
stock (« vérifier puis écrire », limite connue n° 1 du Lot 2)
devient sûre entre eux. Elle ne l'est pas vis-à-vis des routes en ligne :
`POST /decks/{id}/cartes`, `PATCH /stock/{card_id}/{language_code}/{card_set_id}` et leurs
voisines écrivent sur une session ordinaire, sans passer par
`serialized_writes`. Une saisie faite dans l'interface pendant qu'un lot se
synchronise peut donc encore sur-allouer une entrée. Sans effet en usage
mono-utilisateur séquentiel, qui est le nôtre.

**Le verrou est propre à SQLite.** `serialized_writes` s'appuie sur
`BEGIN IMMEDIATE` et lève `NotImplementedError` sur tout autre dialecte, plutôt
que d'ouvrir un bloc qui ne protégerait rien. Une migration vers Postgres (§2 de
CLAUDE.md) demanderait l'équivalent : un verrou consultatif
(`pg_advisory_xact_lock`) ou un `SELECT … FOR UPDATE` sur les lignes de
`card_copy` en jeu.

**`invalid` est atteignable par `/sync`.** Il l'était déjà depuis le Lot 4b
(`acquired_quantity` au-delà de ce que le remplacement ajoute) ; depuis le Lot 7,
il est le motif courant des règles de table, de ronde, de score, de niveau, de
dates et de classement, que les services de la pratique de jeu rendent en 422. Le
client doit savoir le lire et proposer de corriger la saisie.

**Une langue inconnue n'est pas repliée côté serveur.** Une opération qui
désigne un code de langue absent de la table est refusée `not_found`, comme
`POST /stock` la refuserait en ligne. Le repli sur `XX` (« autre ») décrit
ci-dessous est à la charge de la file cliente, au moment de la saisie : le
serveur ne devine pas ce que l'utilisateur voulait dire.

## Points ouverts, à trancher plus tard

Une langue inconnue du serveur ne peut pas naître hors ligne, `POST /langues`
n'ayant pas d'équivalent dans la file. Une saisie dans une langue absente doit
se rabattre sur `XX` (« autre »), quitte à la corriger en ligne. La liste des
langues reste ouverte côté base, donc rien n'interdit d'ajouter
`language.create` plus tard si l'usage le réclame.

Faire passer les écritures en ligne par le même verrou reste à trancher. Cela
fermerait la dernière course décrite plus haut, au prix d'une sérialisation de
toutes les écritures de l'application, cher payé tant qu'un seul utilisateur
écrit, à reconsidérer si ce n'est plus le cas.

Enfin, un retour arrière sur la migration `8cc70f4bbbcc` supprime le journal.
Une file déjà synchronisée et rejouée ensuite serait réappliquée, versements de
produits compris. Vider la file côté client avant tout `downgrade`.

## Lot 4, passe B : l'extension dans l'identité du stock

Décisions de schéma prises à l'étape B1 (architecte-contrat), à l'usage du
backend (B2) et du front (C, D, E). Le cadre est dans
`docs/lots/04-inventaire/plan.md` (D1 à D6) ; ce qui suit en est la traduction
dans le modèle et le contrat.

**Révision `b7e41d0c9a52`**, à la suite de `6c9a178b7a1d`. Même garde que la
passe A : elle exige `card_copy`, `deck_card` et `deleted_deck_card` vides, à
la montée comme à la descente, et s'arrête sur un message explicite sinon
(D3). Les trois tables sont supprimées puis recréées (elles sont vides), dans
l'ordre imposé par leurs références ; la descente rend exactement le schéma de
`6c9a178b7a1d`. Elle ne se rejoue pas hors ligne (`--sql`), la garde lisant la
base.

**Modèle.**

- `card_copy` : clé (`card_id`, `language_code`, `card_set_id`). Clé
  étrangère composite (`card_id`, `card_set_id`) vers `card_printing`, qui
  porte depuis la révision initiale l'unicité
  `uq_card_printing_card_id_card_set_id` : la base refuse une entrée dans une
  extension où la carte n'a pas été imprimée. Les clés étrangères vers `card`
  et `language` restent. Pas d'`ondelete` : une impression utilisée par le
  stock ne se supprime pas, ce qui protège la seule suppression que l'import
  s'autorise (l'impression tampon, D2c).
- `deck_card` : clé (`deck_id`, `card_id`, `language_code`, `card_set_id`),
  clé étrangère à trois colonnes vers `card_copy`. L'index de réconciliation
  s'appelle désormais `ix_deck_card_card_id_language_code_card_set_id`.
- `deleted_deck_card` : `card_set_id` dans la clé, clé étrangère vers
  `card_set` (pas vers `card_printing` ni `card_copy`).
- `card_set.is_placeholder` : booléen NOT NULL, `false` par défaut (aussi
  côté base), marqueur de l'extension tampon (D2b).
- `sync_operation.card_set_id` : entier nullable, pour que le verdict rejoué
  d'une opération `stock.*` ou `deck_card.*` rende la même `SyncResourceRef`
  que le verdict d'origine. Ajout qui n'était pas dans le plan : sans cette
  colonne, `resource.card_set_id` d'un `replayed` serait toujours nul.

**Contrat** (24 opérations, 16 chemins).

- `card_set_id` obligatoire, entier de 1 à 2³¹ − 1 : `CardCopyCreate`,
  `DeckCardCreate`, `StockDeleteOperation`, `DeckCardDeleteOperation`, et en
  lecture `CardCopyRead`, `DeckCardRead`. `SyncResourceRef.card_set_id` est
  nullable. `BundleDeposit` et `CardCopyUpdate` ne changent pas.
- Chemins : `/stock/{card_id}/{language_code}/{card_set_id}` et
  `/decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}`. Les
  `operationId` ne changent pas.
- `GET /stock` accepte un filtre `card_set_id`.
- Nouvelle opération `GET /extensions` (`listCardSets`) : liste de
  `CardSetRead`, qui gagne `is_placeholder`. Tri par date de sortie, les
  extensions sans date en dernier, puis par abréviation.
- `GET /cartes` rend désormais des `CardListItem` (et non plus des
  `CardSummary`) : `CardSummary` plus `card_set_ids` (extensions
  d'impression, triées par identifiant) et `latest_card_set_id` (D2a). La
  fiche `CardRead` hérite des deux champs. `CardSummary` lui-même ne change
  pas : c'est la vue courte embarquée dans le stock, les decks et les
  produits, où ces champs n'auraient pas d'usage et coûteraient une requête.
- Refus « hors impression » : 404 en ligne (`POST /stock`,
  `POST /decks/{id}/cartes`), `not_found` par `/sync`, comme pour une carte ou
  une langue inconnue. Pour une ligne de deck, le contrôle d'impression passe
  avant celui de la présence en collection : une entrée qui ne peut pas
  exister est un 404, une entrée qui pourrait exister mais manque reste un
  409.

**Laissé à B2** (marqué `TODO B2` dans le code) :

- le contrôle d'impression avant écriture dans `stock.create_copy` et
  `decks.add_card` ; en attendant, la clé étrangère refuse et le refus sort
  en 409 par `commit_or_conflict` (création de stock) ou en 409 « pas en
  collection » (ligne de deck), pas en 404 ;
- `catalog.latest_card_set_id` : calcul provisoire sur la seule
  `release_date` de l'extension ; la règle complète de D2a (dates des
  occurrences, extension datée avant non datée, abréviation, tampon en
  dernier recours) et son calcul par page de résultats restent à écrire ;
- l'import : identifiants d'extension et d'impression stables au rejeu,
  extension tampon, rapport enrichi, `--json` (D2b, D2c) ;
- la légalité : agrégation des lignes d'une même carte sur ses impressions,
  dédoublonnage de `banned_cards` et `not_yet_legal_cards`.

La clé a déjà été propagée mécaniquement dans les services (recherches,
écritures, comptabilité par carte × langue × extension, versement sous
`bundle.card_set_id`, recopie dans `deleted_deck_card`, journal de `/sync`),
pour que les routes restent cohérentes avec leurs signatures.

**Pour le front.** Les miroirs locaux se clefent sur les mêmes triplets
(`[cardId+languageCode+cardSetId]`), `cardSets` se remplit par
`GET /extensions`, et `CardRow` stocke `card_set_ids` et
`latest_card_set_id` tels que le serveur les rend : l'impression par défaut
d'une carte jouée en proxy ne se recalcule pas côté client.

## Lot 4b : acquisition depuis un deck

`deck_card.upsert` accepte `data.acquired_quantity` (facultatif, 0 par
défaut) : des exemplaires physiques qui entrent en collection avec la ligne,
sous le même point de sauvegarde. Pas de type d'opération nouveau (il aurait
fallu migrer le CHECK de `operation_type`). Le champ est un delta, borné par ce
que l'upsert ajoute d'exemplaires réels à la ligne (`invalid` au-delà) ; le
journal empêche de le rejouer, la borne empêche de compter deux fois une saisie
mise en file sous deux clés. Détail et cas de test :
`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`.

## Lot 6 : un journal par compte

Le Lot 6 met un propriétaire sur chaque donnée privée
(`docs/lots/06-comptes/plan.md`). Pour `/sync`, les huit types d'opérations et
leurs charges utiles ne changent pas, et aucun corps ne porte de `user_id` :
le compte vient de la session, jamais du client. Un `user_id` glissé dans une
opération est un champ inconnu, donc un 422 comme les autres.

**Session.** La route exige une session (cookie, schéma de sécurité
`sessionCookie` du contrat). Elle est vérifiée **une fois**, avant de prendre
le verrou d'écriture ; une session qui expire pendant le lot ne l'interrompt
pas. Un 401 a le sens d'un 503 : **rien n'a été appliqué ni journalisé**, et le
lot se renvoie à l'identique après reconnexion, mêmes clés et mêmes corps. Le
client ne doit ni bissecter sur un 401 (il ne dit rien d'une opération en
particulier), ni marquer d'opération refusée, ni purger : c'est une pause.
S'y ajoute le 403 du contrôle d'`Origin` des écritures, commun à toutes les
méthodes d'écriture du contrat ; lui non plus ne tranche rien.

**Idempotence par compte.** La clé d'idempotence devient (`user_id`,
`operation_id`) : contrainte `uq_sync_operation_user_id_operation_id`, et la
recherche des clés déjà tranchées filtre sur le compte de la session. Une
`operation_id` déjà employée par un autre compte est **neuve** pour celui-ci :

- pas de `replayed`, qui rendrait le verdict d'un autre compte ;
- pas de `mismatched_replay`, qui révélerait que la clé existe ailleurs.

`mismatched_replay` ne se produit donc qu'à l'intérieur d'un même compte. Une
clé tirée en UUID v4 ne devrait jamais se retrouver dans deux comptes ; la
règle ferme la fuite pour le cas où un client la réutiliserait quand même.

**Références client par compte.** La résolution `client_ref` → `deck_id` et
l'unicité des créations appliquées filtrent sur le compte (index partiel
`ux_sync_operation_client_ref` sur (`user_id`, `client_ref`), même condition
`client_ref IS NOT NULL AND status = 'applied'`). Une `client_ref` prise par un
autre compte se comporte **exactement** comme une référence inconnue : même
code (`unresolved_client_ref`, le refus du Lot 3 pour une référence absente du
journal), même message. Le compte courant peut créer un deck sous cette même
référence, sans conflit.

**Decks d'un autre compte.** Toute opération qui désigne un deck par
`deck_id` (`deck.update`, `deck.delete`, `deck_card.upsert`,
`deck_card.delete`) rend `not_found` pour un deck d'un autre compte, avec le
message d'un deck inexistant. Rien ne distingue « n'existe pas » de
« appartient à un autre ».

**Invariants, reformulés par compte.** La politique de conflit ne change pas
(« la file fait foi, les invariants font loi »), mais les invariants sont
désormais ceux du compte :

- la comptabilité du stock compare les exemplaires réels alloués par les decks
  vivants **du compte** à `quantity_owned` de son entrée ; les decks d'un autre
  compte n'entrent jamais dans la somme ni dans le message d'un `conflict` ;
- une ligne de deck qui consomme un exemplaire réel exige une entrée de
  collection **du même compte** ;
- le discriminant d'un deck est unique parmi les decks du compte (D2) : deux
  comptes peuvent avoir chacun leur « Banu Princes#1234 », et l'épuisement des
  9999 discriminants d'un nom ne compte que les decks du compte ;
- `bundle.deposit` verse le produit (partagé) dans la collection du compte.

**Journal converti, pas vidé.** La révision `89695b77ef45` rattache les lignes
existantes de `sync_operation` au compte historique (`1`). Une opération déjà
tranchée qui attend encore dans une file reste un rejeu après la migration, à
condition que la file soit renvoyée sous ce compte : c'est pourquoi le client
n'envoie jamais la file d'un compte sous la session d'un autre (une base
IndexedDB par compte, adoption explicite de la base d'avant le Lot 6 ; cf.
étape C du brief). Le journal garde sa règle « aucune clé étrangère » :
`user_id` y est un identifiant, pas une relation.

**Verrou.** `serialized_writes` reste global à la base : le lot d'un compte fait
attendre celui d'un autre, au pire jusqu'au 503 + `Retry-After`. Limite
acceptée pour le pilote ; un portage Postgres pourrait verrouiller par compte
(`pg_advisory_xact_lock(user_id)`), les invariants étant désormais tous par
compte.

## Lot 7 : joueurs, lieux, tournois, parties

Le Lot 7 (`docs/lots/07-parties/plan.md`) ajoute douze types d'opérations, ce qui
porte `/sync` à vingt. Le principe du Lot 3 ne bouge pas : chaque opération
reprend telle quelle la charge utile de la route en ligne, et
`app.services.sync` appelle le service de cette route, avec
`allow_client_ref=True` là où il existe. Aucune règle métier n'est écrite dans
le module de synchronisation. Le contrat garde ses 49 opérations ; seul le
corps de `POST /sync` s'élargit. Aucune migration à cette étape : la révision
R10 avait déjà élargi les CHECK de `operation_type` et de `resource_kind`.

| `type` | Désignation | Charge utile | Équivalent en ligne |
| --- | --- | --- | --- |
| `player.create` | `client_ref` | `PlayerCreate` | `POST /joueurs`, en upsert par nom |
| `player.update` | `player` (`PlayerRef`) | `PlayerUpdate` | `PATCH /joueurs/{id}` |
| `player.delete` | `player` (`PlayerRef`) | — | `DELETE /joueurs/{id}` |
| `venue.create` | `client_ref` | `VenueCreate` | `POST /lieux`, en upsert par nom |
| `venue.update` | `venue` (`VenueRef`) | `VenueUpdate` | `PATCH /lieux/{id}` |
| `venue.delete` | `venue` (`VenueRef`) | — | `DELETE /lieux/{id}` |
| `tournament.create` | `client_ref` | `TournamentCreate` | `POST /tournois` |
| `tournament.update` | `tournament` (`TournamentRef`) | `TournamentUpdate` | `PATCH /tournois/{id}` |
| `tournament.delete` | `tournament` (`TournamentRef`) | — | `DELETE /tournois/{id}` |
| `game.create` | `client_ref` | `GameCreate`, table comprise | `POST /parties` |
| `game.update` | `game` (`GameRef`) | `data` (`GameUpdate`) et `table` (`GameTableReplace`), tous deux facultatifs | `PATCH /parties/{id}` et `PUT /parties/{id}/participations`, en une fois |
| `game.delete` | `game` (`GameRef`) | — | `DELETE /parties/{id}` |

**Désigner.** Les quatre références nouvelles suivent le patron de `DeckRef` :
`{"player_id": 12}` ou `{"client_ref": "…"}`, exactement l'un des deux (de
même avec `venue_id`, `tournament_id`, `game_id`). Les créations portent une
`client_ref` obligatoire, à plat dans l'opération ; une modification ou une
suppression n'en porte jamais à plat, elle désigne. Les charges utiles
désignent à leur tour par référence : `venue` dans un tournoi et dans une
partie, `tournament` dans une partie, et sur chaque ligne de table `player`
(`ParticipantRef`, qui accepte aussi `{"me": true}` pour le « Moi ») et `deck`
(`DeckRef`). Une `client_ref` n'est admise que par `/sync` : la même charge
utile envoyée à une route en ligne avec une référence client rend un 422.

**Ce que le verdict rend.** `SyncResourceKind` gagne `player`, `venue`,
`tournament` et `game`, et `SyncResourceRef` les quatre identifiants
correspondants. Pour une opération du Lot 7, un seul des quatre est rempli,
celui de son genre, et toutes les autres colonnes restent nulles : un
`tournament.create` qui désigne un lieu ne rend pas de `venue_id`. Les
modifications et suppressions rendent elles aussi l'identifiant de leur genre,
comme `deck.update` rend son `deck_id`, mais seules les créations renvoient une
`client_ref`, dans le résultat comme au journal. Un `replayed` relit ces
colonnes au journal et rend donc les mêmes identifiants, le même verdict et le
même `processed_at` qu'à l'origine.

**Résoudre une référence.** Une `client_ref` se résout au journal du compte,
parmi les créations appliquées **du genre attendu** (`resource_kind`) : celle
d'un lieu passée là où l'on attend un tournoi ne désigne rien. Une référence
d'un autre genre, d'un autre compte, jamais créée ou dont la création a été
refusée est rejetée en `unresolved_client_ref`, avec un message du type
« Aucun tournoi n'a été créé sous la référence client 'x' (création absente du
journal, ou refusée). ». La résolution ignore l'état actuel de la ressource :
la référence d'un joueur supprimé depuis se résout encore vers son
identifiant, et c'est le service qui répond ensuite `not_found` (« Joueur 12
introuvable. »). Un identifiant d'un autre compte rend `not_found` avec le
message d'un identifiant inconnu, qu'il désigne la ressource de l'opération ou
une ressource imbriquée (le lieu d'une partie, le joueur ou le deck d'une ligne
de table).

**Une référence déjà prise.** L'unicité des références vaut pour tous les
genres à la fois : l'index `ux_sync_operation_client_ref` porte sur
(`user_id`, `client_ref`) sans regarder le genre. Avant d'écrire, chacune des
cinq créations (`deck.create` compris) vérifie donc que sa référence n'a été
donnée à aucune création appliquée du compte, quel qu'en soit le genre. Si
c'est le cas, le refus est un `conflict`, jamais une erreur d'intégrité qui
ferait échouer le lot : « La référence client 'x' désigne déjà le lieu 4 : une
référence n'est jamais réutilisée, en tirer une nouvelle. » Le message de
`deck.create` n'a pas changé. Une création refusée ne réserve rien : on peut la
corriger et la renvoyer sous la même référence, avec une nouvelle clé
d'idempotence. Dans un même lot, deux créations qui partagent une
`client_ref`, de genres identiques ou non, rendent un 422 pour le lot entier,
avant toute écriture.

**Upsert par nom (P5).** `player.create` et `venue.create` cherchent d'abord une
ressource du compte de même nom, après rognage et repli par `fold_text`, comme
la recherche (« Éloïse » et « eloise » sont le même joueur). S'il en existe une,
l'opération est `applied` sans rien écrire, et la référence est liée à
l'identifiant existant. Trois conséquences :

- un `applied` ne veut pas dire « créé » ; deux références peuvent désigner le
  même joueur ou le même lieu, et un renommage passé par l'une se voit par
  l'autre ;
- un `venue.create` dont le nom existe déjà n'applique ni sa ville ni ses
  notes : le lieu reste tel qu'il était, et c'est un `venue.update` qui le
  modifie ;
- une table qui désigne deux fois le même joueur par deux références ainsi
  liées est refusée en `invalid` (« La table désigne plusieurs fois le même
  joueur. »).

Le « Moi » est exclu de l'upsert. Un `player.create` dont le nom replié est
celui du « Moi » est un `conflict`, « Ce nom est déjà porté par votre joueur
Moi. », au lieu de lier une référence d'adversaire à ma propre ligne. Les
routes `POST /joueurs` et `POST /lieux` gardent leur 409 sur un doublon, et le
renommage (`player.update`, `venue.update`) les règles de la route : un nom
déjà pris est un `conflict` (« Un joueur nommé 'Marc' existe déjà. »).
L'upsert ne se décide qu'à la première application : un rejeu rend le verdict
du journal sans rien recalculer, même si le joueur a été renommé ou supprimé
depuis.

**`game.update`.** `data` (`GameUpdate`) vaut un objet vide par défaut et suit
la sémantique du `PATCH` : champs omis inchangés, `venue`, `tournament`,
`round_number` et `notes` envoyés à `null` remis à zéro. `table`, s'il est
fourni, est le corps de `PUT /parties/{id}/participations`, la table complète
voulue (A3) ; omis, la table ne change pas. Quand les deux sont là, ils
s'appliquent ensemble par un seul appel au service, sous un contrôle unique de
l'état final et un seul `commit` (un seul point de sauvegarde). Passer une
partie de 5 à 3 joueurs en ramenant les sièges dans la nouvelle table tient
donc en une opération, là où le `PATCH` seul serait refusé à cause des sièges
existants. Un refus ne laisse rien : ni les champs ni la table n'ont bougé.

**Classement des refus.** Mêmes codes et mêmes messages qu'en ligne : un 422 du
service devient `invalid`, un 409 `conflict`, un 404 `not_found`. Un refus
n'interrompt jamais le lot.

- `invalid` : la forme d'une partie (type et numéro de ronde contre le tournoi
  et son nombre de rondes ; table sans ma ligne ou avec deux fois elle, joueur
  ou siège répété, plus de lignes que de joueurs, siège au-delà de la table ;
  VP au-delà de ce que la table distribue ; GW contredit par mes VP, ou déclaré
  sans VP ; VP ou GW sur une ligne d'adversaire) et, sur `tournament.*`, l'état
  fusionné du tournoi : dates, multi-deck à un niveau qui l'interdit, règle de
  deck en finale contre la politique de deck, classement contre le nombre de
  joueurs et ma finale. Passer un tournoi de `multi` à `mono` sans envoyer
  `final_deck_rule: null` dans le même `data` est un `invalid` : le serveur
  n'efface pas la règle de lui-même.
- `conflict` : ce qui contredit des données existantes. Ronde ou finale déjà
  saisie (« La ronde 2 est déjà saisie pour ce tournoi (sur un autre
  appareil ?). », « La finale est déjà saisie pour ce tournoi. ») ; deck
  supprimé sur une ligne nouvelle ou dont le deck change ; écriture de partie
  qui contredit le tournoi (mono-deck, deck de finale selon la règle annoncée,
  classement) ; retrait d'une préliminaire, par `game.delete` ou par un
  `game.update` qui la sort du tournoi, qui changerait le deck attendu en
  finale (message préfixé « Retirer cette ronde changerait le deck attendu en
  finale : ») ; `tournament.update` dont le nombre de rondes passe sous une
  ronde déjà jouée, ou dont `deck_policy` ou `final_deck_rule` contredit les
  parties saisies ; suppression d'un tournoi qui contient des parties, d'un
  lieu qui sert encore, d'un joueur présent à une table ; suppression du
  « Moi » ; nom déjà pris ; référence client déjà prise.
- `not_found` : ressource désignée absente ou d'un autre compte, à quelque
  niveau qu'elle soit désignée.
- `unresolved_client_ref` : référence inconnue, d'un autre genre ou d'un autre
  compte, ou dont la création a été refusée.

Le classement contredit change donc de code selon l'écriture : `invalid` sur
`tournament.*`, comme le 422 de `PATCH /tournois/{id}`, et `conflict` sur
`game.*`, comme le 409 des routes de partie (une finale avec GW ajoutée à un
tournoi où je me suis classé deuxième). Restent au schéma, comme au Lot 3, les
bornes de champ (table de 1 à 6 lignes, VP par pas de 0,5 et au plus 6, siège
au plus 6, `player_count` d'une partie de 2 à 6, longueur des noms) : les
dépasser rend un 422 du lot entier, que la bissection du client isole.

**Idempotence.** Rien de neuf par rapport à la section « Lot 6 » : clés
d'idempotence et références client sont propres au compte, une `client_ref`
d'un autre compte se comporte comme une référence inconnue, et
`mismatched_replay` ne se produit qu'à l'intérieur d'un compte.

**Ce que le client doit faire.**

- Tirer une `client_ref` neuve pour chaque objet créé, de quelque genre qu'il
  soit, et ne jamais la réemployer pour un autre objet ; une création refusée
  puis corrigée garde la sienne.
- Lier la référence à l'identifiant du genre rendu (`resource.player_id` pour
  `player.create`, et de même `venue_id`, `tournament_id`, `game_id`,
  `deck_id`), dans une correspondance qui distingue les genres : un joueur 12
  et un deck 12 ne sont pas le même objet.
- Ne pas supposer qu'un joueur ou un lieu `applied` est neuf : la ligne saisie
  hors ligne peut se fondre dans une ligne existante, et un lieu peut garder
  une autre ville que celle saisie.
- Traiter les refus en cascade : une création refusée rend
  `unresolved_client_ref` toutes les opérations qui la désignaient, dans ce lot
  et les suivants. Une fois la création corrigée et appliquée, ces opérations
  sont à renvoyer sous de nouvelles clés, puisqu'un refus rejoué reste un refus.
- Envoyer `game.update` avec la table complète, jamais une partie de table, et
  ne proposer l'édition que d'une table connue ; envoyer `final_deck_rule: null`
  avec le passage en mono-deck.

**Identifiants jamais réattribués (révision R11, `e2a7819dd4a2`).** Jusqu'à
R10, les tables `player`, `venue`, `tournament` et `game` n'avaient pas
`AUTOINCREMENT` : quand la ligne d'identifiant le plus haut était supprimée,
SQLite redonnait cet identifiant à la création suivante. Le journal gardant la
correspondance référence → identifiant, la référence de la ressource supprimée
désignait alors la nouvelle, et une opération encore en file qui la visait, ou
qui visait l'ancien identifiant, s'y appliquait sans refus : un `player.update`
par la référence de Marc, supprimé, renommait Julie, créée juste après. Le cas
ne se posait pas avant le Lot 7, un deck n'étant supprimé que logiquement et
une entrée de collection se désignant par sa clé naturelle.

Décision du 2026-10-29 : une onzième révision, plutôt qu'un amendement de R10
déjà publiée, passe les quatre tables en `AUTOINCREMENT`. SQLite retient dans
`sqlite_sequence` le plus grand identifiant jamais attribué, si bien qu'une
référence ou un identifiant périmé ne désigne plus rien : la résolution trouve
toujours l'identifiant au journal, et le service répond `not_found`
(« Joueur 12 introuvable. »), comme pour toute ressource supprimée. Rien ne
change au contrat ni au client. À la montée, la séquence de chaque table part
du plus grand identifiant connu, celui des lignes recopiées comme celui que le
journal cite encore pour une ressource disparue (colonnes `player_id`,
`venue_id`, `tournament_id`, `game_id`) ; un identifiant attribué puis
supprimé hors de `/sync` avant R11, que rien n'a retenu, ne se reconstitue
pas. `participation` reste sans `AUTOINCREMENT` : elle se supprime aussi
physiquement, mais aucune opération, référence ni colonne du journal ne la
désigne par son identifiant. Tests de non-régression dans
`backend/tests/test_sync_lot7.py` (section « Identifiants jamais
réattribués ») et `backend/tests/test_migrations.py` (section R11).

## Lot 8 : versions jouées, deck adverse, archétype fermé

Le Lot 8 (`docs/lots/08-analyse/plan.md`, A4 et A5) n'ajoute **aucun type
d'opération** : `/sync` en garde vingt. Les charges utiles de partie gagnent des
champs, tous facultatifs, et celles de deck ferment leur archétype. Rédigé à
l'étape A2, appliqué par le service à B1 ; les tests de la file sont dans
`backend/tests/test_sync_lot8.py` (B2).

**Champs nouveaux**, repris tels quels des routes en ligne :

| Charge utile | Champ | Rôle |
| --- | --- | --- |
| ligne de table (`ParticipationCreate`), dans `game.create` et dans `table` de `game.update` | `player` devient facultatif | omis, la ligne est un adversaire non nommé (P6) |
| idem | `opponent_deck_name` (120 caractères), `opponent_deck_archetype` (les six codes), `opponent_clan_id` | deck d'un adversaire (P5) |
| `data` de `game.update` (`GameUpdate`) | `refreeze_decklists`, faux par défaut | « Figer sur la liste actuelle » (P3) |

**Aucune version n'est envoyée par le client** (depuis le Lot 20, une partie peut
apporter la liste jouée, jamais un numéro). La version d'un deck se fige
côté serveur, quand il applique l'écriture d'une partie : création, remplacement
de la table, modification qui change le deck d'une ligne, ou drapeau
`refreeze_decklists`. Une ligne qui porte `deck_version_id` est refusée par le
schéma (`extra="forbid"`), donc par un 422 du lot entier. L'ordre de la file
fait l'ordre du gel : une partie saisie hors ligne au club, puis le deck
retouché dans le train, arrivent dans cet ordre, et la partie prend la liste
d'avant la retouche. Limite acceptée : sur deux appareils, c'est l'ordre
d'arrivée au serveur qui décide, et le drapeau de regel est le remède. Dans un
tournoi, un deck n'a qu'une version, figée à sa première partie arrivée ; le
regel d'une partie de tournoi refige toutes les parties du tournoi jouées avec
ce deck (P3, A9).

**Empreinte et rejeu.** L'empreinte suit `exclude_unset` (section « Clés
d'idempotence ») : une opération de partie écrite avant le lot, sans les champs
nouveaux, garde son empreinte et se rejoue telle quelle, en `replayed`. Un rejeu
rend le verdict mémorisé et **ne refige rien**, même si la liste du deck a
changé depuis : la version reste celle de la première application.

**Rupture voulue : l'archétype des decks.** `deck.create` et `deck.update`
n'acceptent plus qu'un des six codes, `bleed`, `vote`, `wall`, `toolbox`,
`rush`, `combo`, ou `null`. Une opération en file avec un archétype en texte
libre (« Vote », « stealth bleed ») fait refuser **le lot entier** en 422, comme
toute borne de schéma, et la bissection du client l'isole. Pas de période de
transition : aucune file n'existe hors des postes de recette, dont la base est
écrasée (F0). Pour une base en service, comme celle de Barrin, la marche à
suivre reste celle de `frontend/src/offline/README.md` : tolérer d'abord
l'ancienne forme, le temps de vider les files.

**Classement des refus (B1).** Mêmes codes qu'en ligne, un refus n'interrompant
jamais le lot :

- `invalid` : une ligne sans joueur qui ne porte ni siège, ni deck prêté, ni
  champ adverse (des notes seules ne suffisent pas) ; un champ
  adverse sur ma ligne, ou sur une ligne qui joue un de mes decks prêtés ;
- `not_found` : un `opponent_clan_id` qui ne désigne aucun clan du catalogue ;
- les règles de table du Lot 7 restent, la règle « exactement une ligne du
  Moi » se lisant sur les lignes qui ont un joueur.

**Garde provisoire retirée à B1.** Entre A2 et B1, une ligne sans joueur, un champ adverse ou `refreeze_decklists: true` étaient refusés en `invalid`. Le service de B1 les enregistre : seuls les refus du classement ci-dessus subsistent.

**Lectures.** `ParticipationRead` et `ParticipationSummary` rendent
`deck_version_id` et `deck_version_number` ; `ParticipationRead`, les trois
champs adverses et un `player_id` nul pour un adversaire non nommé ;
`TournamentDetailRead.deck_versions`, la version de chaque deck joué dans le
tournoi et la partie qui l'a figée. La liste d'une version se lit par
`GET /decks/{id}/versions`, route ajoutée à B1, hors `/sync` comme toute
lecture.

**Ce que le client doit faire.**

- N'envoyer que les six codes d'archétype, jamais le libellé affiché.
- Ne jamais envoyer de version ; afficher « liste figée à la synchronisation »
  pour une partie encore en file, puis relire la version rendue.
- N'envoyer `refreeze_decklists: true` que sur une action explicite, après une
  confirmation qui dit, pour une partie de tournoi, que tout le tournoi est
  refigé pour ce deck.
- Ne pas mettre de champ adverse sur ma ligne ni sur une ligne qui joue un de
  mes decks.

## Lot 9 : un deck importé de VDB

Le Lot 9 (`docs/lots/09-import-vdb/plan.md`, A4 et A6) n'ajoute **aucun type
d'opération** : `/sync` en garde vingt. Un import et une mise à jour depuis VDB
s'écrivent avec les opérations de deck existantes, rangées par le client en
une seule transaction de la file (`Outbox.enqueueAll`, étape C1). Rédigé à
l'étape A1 ; les tests du contrat sont dans `backend/tests/test_lot9_contract.py`.

**Un champ nouveau, à la création seulement.**

| Charge utile | Champ | Rôle |
| --- | --- | --- |
| `data` de `deck.create` (`DeckCreate`) | `vdb_deck_id`, facultatif, nul par défaut | identifiant du deck VDB dont le deck est importé par son adresse (P7) |

Le champ suit le motif fermé `^[A-Za-z0-9:_-]{1,64}$` (identifiants relevés :
`4fc0ee5e9` pour un deck d'utilisateur, `12761` pour la TWDA, `SV5:PCaine`
pour un précon). Un identifiant hors motif fait refuser **le lot entier** en
422, comme toute borne de schéma, et la bissection du client isole
l'opération. Le client reprend l'identifiant tel que `GET /vdb/decks/{id}` l'a
rendu (`VdbDeckRead.vdb_deck_id`), sans le retaper.

`deck.update` ne l'accepte pas (`extra="forbid"`, donc 422) : dans ce lot, on
ne lie pas après coup un deck créé autrement, et on ne délie pas un deck
importé. Le lien se lit dans `DeckRead.vdb_deck_id`, toujours présent, nul pour
un deck non lié. Deux decks peuvent porter le même lien (deux appareils hors
ligne) : le serveur ne l'interdit pas, et l'écran d'import propose le plus
récent.

**Empreinte et rejeu.** L'empreinte suit `exclude_unset` : une `deck.create`
écrite avant le lot, sans le champ, garde son empreinte et se rejoue en
`replayed`, son deck restant non lié.

**Ce que le client doit faire.**

- Créer un deck importé par une `deck.create` (avec `proxy_allowed: true`, P5
  et P7 ; jusqu'à la v2.2 aussi `status: "draft"`, sans effet depuis le Lot 17)
  puis une `deck_card.upsert` par carte, reliées
  par la `client_ref` du deck, et ranger le tout d'un bloc. Jusqu'à la v2.0.1,
  toutes les lignes étaient entièrement en proxy : une ligne tout en proxy ne
  demande rien à la collection, et un import ne pouvait pas être refusé au
  rejeu pour exemplaires insuffisants. Depuis le lot Import VDB (v2.2), l'import
  prend les exemplaires choisis dans la collection, dans l'ordre décrit à la
  section « Lot Import VDB », qui garde cette garantie pour le nombre de cartes
  du deck.
- Ne mettre `vdb_deck_id` que sur un deck importé par l'adresse d'un deck VDB ;
  jamais pour une liste collée, un fichier ou une URL qui porte la liste.
- Mettre à jour un deck lié par les `deck_card.upsert` et `deck_card.delete`
  du plan de mise à jour, rangées d'un bloc, le plan recalculé sur le miroir au
  moment d'« Appliquer » (A3), précédées d'une `deck.update` quand il faut
  rendre l'autorisation de proxy. Jusqu'à la v2.2, cette `deck.update` portait
  aussi `status: "draft"` (retour en brouillon), sans effet depuis le Lot 17 :
  le statut se calcule à la lecture (section « Lot 17 »). Depuis le lot Import
  VDB (v2.2), ce qui entre peut aussi être servi par la collection, dans le même
  ordre que l'import.
- La lecture d'un deck VDB (`GET /vdb/decks/{vdb_deck_id}`) est une route en
  ligne, hors `/sync`, comme toute lecture : elle ne crée rien.

## Lot 12 : rien dans la forme, deux voisins

Le Lot 12 (`docs/lots/12-consolidation/plan.md`) ne change ni type ni forme
d'opération : une file écrite par la v1.0 se rejoue telle quelle. Deux choses
touchent la route sans toucher son contrat :

- Renouvellement de la session (P10, A10) : la dépendance de session
  prolonge une session au plus une fois par jour, dans une écriture courte à
  part, commitée avant le `BEGIN IMMEDIATE` du lot, sous un `busy_timeout`
  abaissé ; un verrou occupé fait sauter le renouvellement, jamais le lot
  (`renew_session`, `backend/app/services/auth.py`).
- Journal (A5) : une ligne `sync.batch` par lot, écrite après le `COMMIT`,
  avec les issues et les refus comptés par code et par type
  (`batch_summary_fields`, `backend/app/services/sync.py`), sans corps ni nom de
  deck. `scripts/sync_report.py` lit `sync_operation` en lecture seule.

## Lot 13 : la suppression d'un deck retire ses liens vivants

Le Lot 13 (`docs/lots/13-partage/plan.md`, P5) n'ajoute aucun type : les liens
publics se créent et se purgent en ligne, hors file. Un seul effet change :
`deck.delete`, comme `DELETE /decks/{id}`, supprime dans la même transaction les
liens **vivants** du deck ; ses liens figés restent
(`shares.revoke_live_shares`, appelé par `decks.delete_deck`, que
`app.services.sync` réutilise). Le verdict ne le dit pas ; la confirmation de
suppression de l'UI l'annonce avant la saisie.

## Compte-rendu (v1.2.1) : le champ `report` de `tournament.update`

Le lot Compte-rendu (`docs/lots/13b-compte-rendu/plan.md`, P5, P6, P10) n'ajoute aucun
type : un type nouveau aurait obligé à recréer `sync_operation` pour ses CHECK.
« Mettre à jour le compte-rendu » est un `tournament.update` dont `data` porte
`report` (`TournamentReportRequest`) :

| Champ | Valeurs | Effet |
| --- | --- | --- |
| `action` | `update` | crée le compte-rendu s'il n'existe pas, pose les réglages fournis, construit l'instantané depuis la base et coupe une version s'il diffère de la dernière |
| `action` | `delete` | supprime le compte-rendu et ses versions |
| `include_opponent_notes` | booléen, facultatif, avec `update` seulement | omis : le réglage ne change pas (faux à la création) |

Règles, lues dans `tournament_reports.apply_request` et
`tournaments.update_tournament` :

- `report` s'applique **après** les autres champs du tournoi de la même
  opération : l'instantané voit le tournoi modifié.
- L'instantané se construit au moment où le serveur applique l'opération, dans
  l'ordre de la file : une partie saisie avant la mise à jour y figure, une
  partie saisie après n'y est pas.
- Une version coupée, un compte-rendu créé ou supprimé, ou un réglage changé
  avancent `tournament.updated_at`, pour que le miroir relise le tournoi.
- `tournament.delete` est refusé en `conflict` tant que le tournoi a un
  compte-rendu (« Ce tournoi a un compte-rendu : supprimez-le d'abord (P10). »).
- Le jeton du lien et `show_previous_versions` ne passent pas par la file
  (`POST/DELETE /tournois/{id}/compte-rendu/lien`, `PATCH …/compte-rendu`).

**Empreinte et rejeu.** `report` est facultatif et l'empreinte suit
`exclude_unset` : un `tournament.update` écrit avant la v1.2.1 garde son
empreinte. Un rejeu rend le verdict mémorisé sans reconstruire l'instantané.

## v1.2.2 : la case « Inclure mes notes de table »

`TournamentReportRequest` gagne `include_my_notes`, booléen facultatif, avec
`update` seulement ; omis, le réglage ne change pas, et il vaut vrai à la
création (R18). Même règle d'empreinte que `include_opponent_notes`.

La note par ligne de la table ne change pas la forme de `game.create` ni de
`game.update` : `notes` existait sur chaque ligne (`ParticipationCreate`) depuis
le Lot 7, seul l'écran qui l'écrit est nouveau. Le nom à afficher se règle par
`PATCH /moi`, en ligne, hors file.


## Lot 14 : rangements et transfert

Le Lot 14 (`docs/lots/14-inventaires/plan.md`, A7) range la collection : une
entrée de stock appartient à un rangement (`inventory`), et « Non rangé » est le
rangement réservé de chaque compte, où R20 met toute la collection d'avant le
lot. Le contrat est posé à l'étape A1, appliqué par le serveur à l'étape B2
(`services/sync.py`) et produit par le client depuis l'étape C1.

**Quatre types de plus**, entrés dans le CHECK du journal par R20 (24 en tout),
pour ne recréer `sync_operation` qu'une fois :

| Type | Charge utile | Effet |
| --- | --- | --- |
| `inventory.create` | `client_ref` obligatoire, `data: InventoryCreate` | crée un rangement ; upsert par nom (casse et accents ignorés) comme `player.create` et `venue.create`, la référence étant liée au rangement existant ; un nom qui est celui de « Non rangé » est refusé en `conflict` plutôt que lié |
| `inventory.update` | `inventory: InventoryRef`, `data: InventoryUpdate` | comme `PATCH /inventaires/{id}` ; sur « Non rangé », seules les notes |
| `inventory.delete` | `inventory: InventoryRef` | verse le contenu dans « Non rangé » puis supprime, en une opération ; `conflict` pour « Non rangé » |
| `stock.transfer` | `data: StockTransfer` | un **delta**, comme `bundle.deposit` : la clé d'idempotence empêche de le compter deux fois ; `conflict` au-delà du disponible à la source |

Chaque type appelle le service de la route en ligne équivalente, tel quel
(`services/inventories.py`, `services/stock.py`), et se refuse pour les mêmes
raisons et avec le même message. `stock.transfer` n'écrit que par ce service :
source vidée supprimée, note rapprochée, destination créée au besoin. Tout
rangement désigné se résout, et se vérifie par compte, avant la première écriture
de l'opération.

**Le rangement facultatif des opérations de collection.** `stock.upsert` (par
`data.inventory`, puisque `data` est `CardCopyCreate`), `stock.delete`
(`inventory`) et `bundle.deposit` (`data.inventory`) gagnent une `InventoryRef`
**facultative** : omise, elle vaut « Non rangé ». C'est l'écart voulu avec le
Lot 4 (D4, « pas de compatibilité avec l'ancienne file ») : un téléphone peut
avoir une file en attente au moment de la mise en service, et une opération
saisie avant le lot se rejoue là où elle aurait porté. Son empreinte ne change
pas, `fingerprint` ne lisant que les champs fournis
(`test_an_operation_saved_before_the_lot_keeps_its_fingerprint`).

**Références client.** `InventoryRef` vaut `{"inventory_id": n}` ou
`{"client_ref": "…"}`, exactement l'un des deux. Le genre `inventory` entre
dans `SyncResourceKind` et dans la résolution par genre de `services/refs.py`
(colonne `sync_operation.inventory_id`), si bien qu'une référence de rangement
ne se résout jamais en deck. Une opération qui vise un rangement supprimé
entre-temps par un autre appareil rend `not_found` (identifiants jamais
réattribués, `AUTOINCREMENT`), et le rangement d'un autre compte rend le même
verdict, au même message. Une référence qui ne désigne aucune création appliquée
rend `unresolved_client_ref`.

**Les refus, type par type.**

| Cas | Verdict |
| --- | --- |
| rangement désigné supprimé, inconnu ou d'un autre compte | `not_found` |
| entrée source du transfert absente | `not_found` |
| `inventory.create` au nom de « Non rangé » (casse et accents ignorés) | `conflict` |
| `inventory.update` d'un autre champ que les notes sur « Non rangé » | `conflict` |
| `inventory.delete` de « Non rangé » | `conflict` |
| transfert au-delà du disponible à la source (le reste est joué dans des decks), ou du plafond de la destination | `conflict` |
| transfert dont source et destination désignent le même rangement après résolution (un identifiant et une référence, par exemple) | `invalid` |
| `client_ref` de création déjà employée par une création appliquée | `conflict` |

**`inventory.create` est un upsert par nom.** Un rangement de même nom replié
est repris, rien n'est écrit (genre, pictogramme et couleur de la requête sont
ignorés), et la `client_ref` lui est liée : une file rejouée depuis un second
appareil ne double pas le classeur. Le nom de « Non rangé » est refusé au lieu
d'être lié, pour qu'une référence de classeur ne désigne jamais le rangement
réservé. Une création refusée ne réserve pas sa référence.

**Ce que le verdict rend, et ce que le journal garde.** Le journal
(`sync_operation.inventory_id`) et `SyncResourceRef.inventory_id` portent : le rangement
lui-même pour `inventory.*` (genre `inventory`), celui de l'entrée pour
`stock.upsert`, `stock.delete` et `bundle.deposit`, la destination pour
`stock.transfer` (genre `card_copy`). Nul pour toute opération journalisée
avant R20, que la révision recopie à l'identique, `inventory_id` à NULL, et pour
un refus (un refus ne porte aucune ressource). Un rejeu rend le verdict mémorisé,
rangement compris, sans rien recalculer : un `stock.transfer` ou un `bundle.deposit`
rejoué ne s'ajoute pas deux fois.

**Une file d'avant le lot.** `stock.upsert`, `stock.delete` et `bundle.deposit`
saisis avant la mise en service n'ont pas de rangement : ils se rejouent sur
« Non rangé », là où ils auraient porté, avec la même empreinte. Les quatre types
n'ont jamais d'ancienne forme à rejouer. Il n'y a plus de garde en 501 :
l'étape A1 en avait posé une, retirée à l'étape B2.

**Pas encore de changement de rangement d'un deck.** Retiré du Lot 15 le
2026-12-14 (V17 de la feuille de route de la v2), il revient au Lot 15b le
2026-12-15 (V18) : d'ici là, tout deck puise dans « Non rangé ». Il passera par
`deck.update`, sans type nouveau dans le CHECK. Le Lot 14b (prêts) en ajoutera
s'il les met en file, au prix d'une nouvelle recréation du journal.

## Lot Import VDB (v2.2) : le proxy d'abord, la prise ensuite

Le lot Import VDB (`docs/lots/14c-import-vdb/plan.md`, « L'idée centrale »)
ne change ni type, ni forme d'opération, ni code de refus : une file écrite par
la v2.0 se rejoue telle quelle. Il change l'usage que le client fait des
opérations de deck. Depuis la v2.2, l'import d'un deck VDB, la mise à jour
depuis VDB et « Prendre au stock » servent des cartes par la collection : une
ligne peut recevoir des exemplaires réels pris dans « Non rangé », au besoin
après un transfert depuis un autre rangement. Les tests de l'étape A1 sont dans
`backend/tests/test_lot_import_vdb_sync.py`.

**L'ordre d'une transaction.** Le client range les écritures dans une seule
transaction de la file (`Outbox.enqueueAll`), dans cet ordre :

1. la `deck.create` de l'import (`proxy_allowed: true`), ou le patch de tête
   d'une mise à jour. Jusqu'à la v2.2, ce patch donnait aussi `proxy_allowed:
   true` (et `status: "draft"` pour une mise à jour depuis VDB d'un deck actif,
   sans effet depuis le Lot 17). Depuis le Lot 17 (P12), l'autorisation d'une
   mise à jour part au début de l'étape 3, par une `deck.update`
   `proxy_allowed: true` juste avant la première ligne en proxy : un retrait de
   l'étape 2 peut rendre le deck complet un instant, et si la file est coupée
   là, le serveur retire l'autorisation à la fin du premier lot ;
2. les `deck_card.delete` de la mise à jour, et ceux des lignes d'origine
   remplacées en entier par une autre impression ;
3. les lignes écrites avec en proxy tout ce qui entre : une ligne neuve est
   donc toute en proxy, et la ligne d'origine d'une carte prise sous une autre
   impression baisse ici, par ses proxies ;
4. les `stock.transfer` d'un autre rangement vers « Non rangé » ;
5. les prises : un second `deck_card.upsert` sur la clé de l'étape 3, avec
   `proxy_quantity` baissé du nombre d'exemplaires pris ;
6. jusqu'à la v2.2, une `deck.update` qui retirait `proxy_allowed`, s'il ne
   restait plus aucun proxy dans le deck. Depuis le Lot 17 (P12), le client ne
   l'envoie plus : le serveur retire l'autorisation à la fin du lot qui rend le
   deck complet (section « Lot 17 », « Le retrait de l'autorisation de proxy »).
   Une file écrite par la v2.2 la porte encore, et elle passe.

Aucune étape n'écrit le statut : depuis le Lot 17, il se calcule à la lecture,
sur la liste qui sort de la transaction (section « Lot 17 »). Une septième
étape, `deck.update` `{status: "active"}`, a existé sur la branche du Lot 17
avant d'être retirée le même jour ; elle n'est jamais sortie en production, et
le serveur l'appliquerait sans effet.

**La garantie.** Une écriture de l'étape 3 ne demande au stock rien de plus que
ce que la ligne tenait déjà en réel, et la comptabilité ne laisse jamais une
entrée descendre sous ce que les decks y jouent : elle n'est pas refusée faute
d'exemplaires. Si une prise est refusée au rejeu (exemplaires pris entre-temps
par une autre opération, du même lot ou d'un lot antérieur), la ligne reste
dans l'état de l'étape 3. Le deck garde le bon nombre de cartes, seule la prise
est perdue, et elle se refait par « Prendre au stock ». Un transfert refusé fait
refuser la prise qui en dépendait, faute d'exemplaires libres dans « Non
rangé » ; un transfert appliqué suivi d'une prise refusée n'a fait que changer
des cartes de rangement. Le retrait explicite de l'autorisation d'une file v2.2, en dernier, est
refusé en `conflict` tant qu'une ligne du deck joue un proxy, donc dès qu'une
prise l'a été ; depuis le Lot 17, le serveur n'a plus besoin de cette opération
(le deck garde alors son autorisation, puisqu'il reste un proxy). Un deck archivé ou supprimé entre-temps refuse chacune de ses écritures et
garde sa liste ; le transfert, qui ne vise pas le deck, passe.

La légalité ne se vérifie jamais à l'écriture d'une ligne. Un deck peut donc
compter un temps plus de cartes que sa liste finale (la nouvelle ligne de
l'étape 3 avant la baisse de la ligne d'origine) : le serveur l'accepte. Depuis
le Lot 17, le statut lu entre deux opérations suit cette liste intermédiaire ;
seul compte celui qu'on lit une fois la transaction appliquée.

**Ce que le client doit faire.**

- Envoyer l'autorisation dès que la transaction écrit un proxy, même si le
  miroir dit le deck déjà autorisé : un autre appareil, ou le serveur à la fin
  d'un lot (Lot 17, P12), a pu la retirer, et les lignes de l'étape 3 seraient
  alors refusées. Depuis le Lot 17, elle passe juste avant la première ligne en
  proxy, après les retraits de l'étape 2 (dans la `deck.create` pour un import).
- Ne pas écrire toute en proxy une ligne qui tient déjà des exemplaires réels :
  seule la part qui entre passe en proxy (`quantity + n`, `proxy_quantity + n`).
  Écrite toute en proxy, la ligne rendrait ses exemplaires réels à la
  collection, et une prise refusée la laisserait jouer en proxy des cartes que
  le deck tenait en vrai.
- Baisser la ligne d'origine par ses proxies (`quantity - n`,
  `proxy_quantity - n`), et non comme le `−` du deckbuilder (`lowerLine`, qui
  rend d'abord les exemplaires réels) : le deck finirait avec un exemplaire réel
  de moins et un proxy de trop.
- Retirer par `deck_card.delete` une ligne d'origine remplacée en entier :
  `quantity` vaut au moins 1, et une ligne à zéro fait refuser tout le lot en 422.
- Jusqu'à la v2.2 : n'envoyer l'étape 6 que si le plan ne laisse aucun proxy
  dans le deck, lignes non touchées comprises. Depuis le Lot 17, ne plus
  l'envoyer.

**Limite connue.** Une transaction de la file n'est pas un lot de `/sync` : le
moteur coupe la file à 200 opérations sans regarder les transactions
(`Outbox.nextPending`). Un gros import, une ligne et une prise par carte, peut
partir en deux lots, entre lesquels un autre appareil peut écrire. La garantie
tient : une prise devancée est refusée et la ligne reste en proxy.

## Lot 17 (v2.3) : le statut d'un deck ne s'écrit plus

Le Lot 17 (`docs/lots/17-manques-assemblage/plan.md`, P11) ne change ni type,
ni forme d'opération, ni code de refus : une file écrite par la v2.2 se rejoue
telle quelle. Le statut d'un deck se calcule désormais à la lecture (légal au
jour du serveur et sans proxy : `active`, sinon `draft` ; `regles-vtes.md`,
« Statut d'un deck »).

**`status` accepté, sans effet.** `DeckCreate.status` et `DeckUpdate.status`
restent dans les schémas, marqués `deprecated` dans le contrat. Le service les
retire des changements avant tout autre contrôle. Le champ n'est ni retiré
(un 422, avec `extra="forbid"`) ni refusé (`conflict`), pour deux raisons :

- des appareils peuvent avoir en file une `deck.update` qui le porte à côté
  d'autres champs, la plus exposée étant le patch de tête d'une mise à jour
  depuis VDB de la v2.2, `{proxy_allowed: true, status: "draft"}`. Refusée, elle
  emporterait l'autorisation de proxy, et les lignes en proxy qui suivent
  seraient refusées après les retraits : un deck amputé ;
- l'empreinte d'une opération suit `exclude_unset` : le champ restant dans le
  schéma, une opération appliquée avant la mise en service et rejouée après
  (réponse perdue) revient en `replayed`, jamais en `mismatched_replay`.

Le client cesse de l'envoyer dans les opérations neuves.

**Ce qui change dans les verdicts.**

| Opération | Jusqu'à la v2.2 | Depuis la v2.3 |
| --- | --- | --- |
| `deck.create` avec `status: "active"` (deck vide, donc illégal) | `conflict` | `applied` ; le deck est `draft` |
| `deck.update` `{status: "active"}` sur un deck illégal | `conflict`, avec les motifs | `applied`, sans effet |
| `deck.update` qui ne porte que `status`, sur un deck archivé | `conflict` (deck archivé) | `applied`, sans rien écrire |
| `deck.update` qui porte `status` et un autre champ, sur un deck archivé, sans `archived: false` | `conflict` | `conflict`, inchangé |
| `deck.update` `{status: "draft"}` sur un deck légal sans proxy | `applied`, le deck passe en brouillon | `applied`, le deck reste `active` |

Le message « Un deck illégal ne devrait pas être monté » n'existe plus.
L'écran Synchronisation n'a donc plus de refus d'activation à montrer ; un refus
de ce genre reçu avant la mise à jour reste dans l'historique de l'appareil
jusqu'à ce que l'utilisateur le traite.

**Ce que le client lit.** Le statut arrive dans `DeckRead.status` (liste et
détail), au rafraîchissement du miroir qui suit chaque synchronisation. La
projection hors ligne ne le recalcule pas et n'applique plus `data.status` d'une
opération en attente : entre une saisie hors ligne et ce rafraîchissement,
l'appareil affiche le dernier statut rendu par le serveur (limite connue).

**Le retrait de l'autorisation de proxy (P12, 2026-12-12).** Le client ne décide
plus du retrait : il demande la légalité, que seul le serveur calcule. Le serveur
retire `deck.proxy_allowed` si le deck autorisait encore les proxies à la fin du
lot, était « En préparation » avant et est « Complet » après (légal au jour du
serveur, aucun proxy ; `regles-vtes.md`, « Autorisation de proxy et statut »).

- *Grain : une fois par deck, à la fin du lot.* `apply_batch` ouvre une veille
  (`decks.begin_proxy_watch`) ; la première écriture de ligne qui touche un deck
  (`add_card`, `update_card`, `remove_card`) y note son statut, lu avant
  l'écriture ; après la dernière opération, `decks.settle_proxy_watch` compare ce
  « avant » au statut du résultat. Une décision par opération serait fausse : la
  mise à jour VDB d'un deck légal qui remplace un proxy A par un proxy B retire A
  (étape 2, le deck est légal et sans proxy, donc complet un instant) avant
  d'écrire B (étape 3). Le retrait de l'autorisation entre les deux ferait refuser
  B, et la file, v2.2 comprise, perdrait la ligne. Seul le résultat du lot compte.
  Les routes de cartes en ligne gardent la décision par appel : chaque requête est
  un lot d'une opération.
- *Le « avant ».* Pris une fois par deck, à la première écriture de ligne qui le
  touche dans le lot, même si le deck n'autorise pas encore les proxies (une
  `deck.update` du même lot peut les autoriser ensuite). Une opération refusée annule
  ses écritures sans changer cet état : le « avant » reste juste. Un deck supprimé
  dans le lot n'est pas retiré.
- *Lot coupé.* Si la file est coupée à 200 opérations entre le retrait de A et la
  ligne B, le premier lot rend le deck complet et retire l'autorisation. Le client
  envoie donc une `deck.update` `proxy_allowed: true` juste avant la première
  ligne en proxy d'une transaction (après ses retraits de lignes), et avant
  toute ligne du deckbuilder qui ajoute des proxies : elle est acceptée, et le
  lot suivant la trouve avant sa ligne B.
- *Refus.* Une prise refusée laisse un proxy : le deck reste en préparation et
  garde son autorisation.
- *Pas de conflit parasite.* Le serveur ne garde ni version ni base de
  comparaison sur un deck : une `deck.update` ultérieure, du même lot ou d'un
  autre appareil, s'applique champ à champ sans contrôle de concurrence. Le
  retrait n'en crée donc aucun ; le miroir le lit au rafraîchissement suivant.
- *Compatibilité.* Une `deck.update` `proxy_allowed: false` d'un client v2.2 reste
  acceptée : sans proxy restant elle ne change rien, avec un proxy restant elle est
  refusée (`conflict`) comme avant, et aucune ligne n'est perdue.
- *Coût.* Un calcul de statut par deck touché avant (une somme de proxies, et la
  légalité seulement si aucun proxy ne joue), puis, à la fin du lot, une somme et,
  si le deck autorisait encore les proxies, était en préparation et n'a plus de
  proxy, une légalité. En ligne, un deck qui n'autorise pas les proxies ne coûte
  aucun calcul.

Tests : `backend/tests/test_lot17_refresh_status_sync.py` (mise à jour depuis
VDB, formes anciennes de la file, colonne ignorée, export),
`backend/tests/test_sync_vtes_rules.py` (les cinq règles par la file) et
`backend/tests/test_lot17_proxy_drop.py` (le retrait, par la file et par les
routes de cartes).

## Lot 18 (v2.4) : changer l'impression d'une ligne, d'un bloc

Le Lot 18 (`docs/lots/18-impression-proxy/plan.md`) ajoute un type, le
vingt-cinquième, entré dans le CHECK du journal par R21 (`c18e5a7d3f20`). Aucune
forme existante ne change : une file écrite par la v2.3 se rejoue telle quelle,
empreintes comprises. Une file v2.4 qui porte ce type, envoyée à un serveur
v2.3, reçoit un 422 du lot (type inconnu), que la bissection du client isole ;
back et front se déploient ensemble (D4).

| Type | Charge utile | Équivalent en ligne |
| --- | --- | --- |
| `deck_card.reprint` | `deck: DeckRef`, `card_id`, `language_code`, `card_set_id` (la ligne d'origine, à plat comme `deck_card.delete`), `data: DeckCardReprint` | `POST /decks/{deck_id}/cartes/{card_id}/{language_code}/{card_set_id}/impression` (`reprintDeckCard`) |

`DeckCardReprint` porte la nouvelle impression (`language_code`, `card_set_id`)
et ce qui y passe : `proxy_quantity` proxies et `real_quantity` exemplaires réels
de la ligne d'origine, de 0 à 2³¹ − 1 chacun, au moins un des deux non nul (sinon
422 du lot, avant toute écriture).

**Un delta, appliqué d'un bloc.** Sous le point de sauvegarde de l'opération, la
ligne d'origine passe de (`q`, `p`) à (`q − proxy − réel`, `p − proxy`) et
disparaît si elle tombe à zéro ; la ligne de la nouvelle impression est créée ou
fusionnée (`q' + proxy + réel`, `p' + proxy`), possédés et proxies gardés
séparés. Les réels de la nouvelle impression sont alloués dans le rangement d'où
le deck puise, ceux de l'ancienne y redeviennent libres, sans écriture dans la
collection. Le statut et `proxy_allowed` ne changent pas : la légalité se compte
par carte et le total des proxies ne bouge pas (la veille du Lot 17 note le deck,
sans jamais retirer l'autorisation). Comme `stock.transfer`, c'est la clé
d'idempotence qui empêche de l'appliquer deux fois.

**Ce que le verdict rend.** `resource.kind = "deck_card"`, avec `deck_id`,
`card_id`, et la langue et l'extension de la **nouvelle** impression : la ligne
qui existe après le changement. Aucune colonne nouvelle au journal.

**Les refus.** Rien n'est écrit, la ligne d'origine reste intacte.

| Cas | Verdict |
| --- | --- |
| deck d'un autre compte, ou identifiant inconnu (même message) | `not_found` |
| référence client du deck jamais créée | `unresolved_client_ref` |
| deck archivé ou supprimé | `conflict` |
| nouvelle impression identique à l'origine, après normalisation de la langue | `invalid` |
| ligne d'origine absente | `not_found` |
| carte jamais imprimée dans l'extension cible, ou langue cible inconnue | `not_found` |
| plus de proxies, ou de réels, que la ligne d'origine n'en tient | `conflict` |
| quantité de la ligne fusionnée au-delà de 2³¹ − 1 | `invalid` |
| réels de la nouvelle impression insuffisants dans le rangement du deck | `conflict` |
| proxies vers un deck qui ne les autorise pas (impossible tant que les invariants tiennent : une ligne qui joue un proxy implique l'autorisation) | `conflict` |

**L'ordre d'une transaction.** Le client range dans une seule transaction de la
file (`Outbox.enqueueAll`), pour une part possédée, d'abord un `stock.transfer`
par autre rangement vers « Non rangé » pour ce qui manque à « Non rangé », puis
le `deck_card.reprint` ; pour une part en proxy, le changement seul. Aucune
`deck.update` : une ligne qui joue un proxy implique l'autorisation, et déplacer
des proxies n'en ajoute aucun. Un transfert refusé fait refuser le changement,
faute de libres ; un transfert appliqué suivi d'un changement refusé n'a fait que
changer des cartes de rangement (accepté, comme au lot Import VDB). La coupe de la
file à 200 opérations peut séparer un transfert du changement, sans autre effet
qu'un délai.

**Pourquoi un type, cette fois.** Le lot Import VDB avait évité un type nouveau en
écrivant en deux temps (la ligne en proxy, puis la prise), au prix d'une ligne
qui peut rester en proxy si la prise est refusée. Ici, l'utilisateur veut que les
possédés changent d'impression aussi, et qu'un refus laisse la ligne d'origine
telle qu'elle était : seule une opération unique, appliquée sous son point de
sauvegarde, le garantit (D4).

Tests : `backend/tests/test_lot18_reprint.py` (contrat et table de cas, numérotée
comme le plan), `backend/tests/test_migrations.py` (R21).

## Lot 14b (v2.5.0) : prêts de cartes

Le Lot 14b (`docs/lots/14b-prets/plan.md`, C11) ajoute quatre types, du
vingt-sixième au vingt-neuvième, entrés dans le CHECK du journal par R22
(`d4b7e2a9c615`), avec le genre `loan` et la colonne `loan_id`. Contrat posé à
l'étape A1 ; le service est livré à l'étape B1 (`backend/app/services/loans.py`)
et la file du client est livrée à l'étape C1 (`frontend/src/offline/vtes/`, voir le README de la couche offline). Aucune forme
existante ne change : une file écrite par la v2.4 se rejoue telle quelle,
empreintes comprises. Une file v2.5 qui porte un de ces types, envoyée à un
serveur v2.4, reçoit un 422 du lot, que la bissection du client isole.

| Type | Charge utile | Équivalent en ligne |
| --- | --- | --- |
| `loan.create` | `client_ref`, `data: LoanCreate` | `POST /prets` (`createLoan`) |
| `loan.update` | `loan: LoanRef`, `data: LoanUpdate` | `PATCH /prets/{loan_id}` (`updateLoan`) |
| `loan.return` | `loan: LoanRef`, `data: LoanReturnCreate` | `POST /prets/{loan_id}/retours` (`returnLoan`) |
| `loan.delete` | `loan: LoanRef` | `DELETE /prets/{loan_id}` (`deleteLoan`) |

`LoanRef` vaut `{"loan_id": n}` ou `{"client_ref": "…"}`, cette dernière
résolue par la colonne `loan_id` du journal. Dans `LoanCreate`, la personne est
une `PlayerRef` (un `player.create` de la même file, D3), et la source d'une
ligne une `InventoryRef` ou une `DeckRef`, références client comprises ; un
`loan.create` n'a pas d'upsert, sa `client_ref` doit être libre.

**Un état, un delta.** `loan.update` avec `lines` remplace toutes les lignes du
prêt et leurs retours : c'est ainsi qu'on corrige un retour. `loan.return` est un
delta, « ces exemplaires reviennent ce jour-là » : chaque ligne désignée (par
son impression et sa source, une ligne créée hors ligne n'ayant pas
d'identifiant) reçoit un retour, ajouté à celui du même jour s'il existe. Deux
retours saisis sur deux appareils s'additionnent ; la clé d'idempotence empêche
d'en compter un deux fois.
Un état rejoué après un retour saisi ailleurs l'effaçait : depuis la v2.5.1
(D37), `loan.update` dit par `base_lines` l'état d'où `lines` est parti : le
serveur ne réécrit que les lignes changées par le geste, et le refuse si l'une
d'elles a changé ailleurs (section « v2.5.1 »).

**Ce que le verdict rend.** `resource.kind = "loan"`, avec `loan_id`, pour les
quatre types.

**Les refus.** Rien n'est écrit.

| Cas | Verdict |
| --- | --- |
| prêt, personne, rangement ou deck d'un autre compte, ou identifiant inconnu | `not_found` |
| référence client jamais créée (prêt, personne, rangement, deck) | `unresolved_client_ref` |
| `client_ref` d'un `loan.create` déjà prise | `conflict` |
| impression ou langue inconnue, ligne absente du prêt (`loan.return`) | `not_found` |
| prêt à « Moi », date prévue ou retour avant le jour du prêt | `invalid` |
| deck source supprimé, sur une ligne qui a encore des exemplaires dehors (une ligne entièrement rendue peut le garder ; v2.5.1) | `conflict` |
| libres du rangement source, ou réels non prêtés du deck source, insuffisants | `conflict` |
| retour au-delà de ce qui court encore | `conflict` |
| prêt depuis un deck qui couvrirait une partie de championnat déjà saisie (D12) | `conflict` |
| emprunt qui sert un deck archivé, supprimé, ou dont la ligne de la même impression n'a pas assez de proxies (D19, étape B2) | `conflict` |
| rangement sur une ligne d'emprunt, par `loan.update` (D19, étape B2) | `invalid` |
| `loan.update` dont une ligne changée par le geste (selon `base_lines` et `lines`) n'a plus au serveur la valeur de `base_lines`, ni déjà celle de `lines` (D37, v2.5.1) | `conflict` |

Forme refusée par le schéma, donc 422 du lot entier : deux sources sur une
ligne, un rangement sur une ligne d'emprunt (une ligne d'emprunt peut nommer un
deck depuis l'étape A2), deux lignes de même impression et de même source, deux
retours le même jour sur une ligne, plus de retours que la ligne n'a
d'exemplaires, aucune ligne ; depuis la v2.5.1, `base_lines` sans `lines` ou
nul.

**Une carte empruntée dans un deck (D19, étapes A2 et B2).** Sans type ni forme
nouvelle : une ligne d'emprunt de `loan.create` ou `loan.update` nomme le deck
qu'elle sert (`deck`), et `proxy_quantity` de la ligne du deck de même
impression baisse de ses exemplaires non rendus ; `loan.return` désigne la
ligne par ce deck (le « Rendre » de la ligne du deck), et un retour, un
`loan.delete` ou un `loan.update` qui fait sortir la carte du deck remonte
`proxy_quantity` d'autant, sans jamais être refusé pour cela, même sur un deck
archivé. Le verdict ne nomme que le prêt : le client relit les decks touchés (depuis l'étape C2,
les decks et les prêts d'un même rafraîchissement, dans une seule transaction du client, et la projection
hors ligne reproduit ces variations de `proxy_quantity` sans recalculer le statut du deck).
Pour le retrait de l'autorisation de proxy, la carte empruntée compte comme
**réelle** (D21, décidé le 2026-12-23, qui remplace C22) : ces opérations
passent par la veille du Lot 17 (`begin_proxy_watch`) comme une écriture de
ligne, et un deck « En préparation » en début de lot que l'entrée d'un emprunt
rend « Complet » perd `proxy_allowed` en fin de lot (`settle_proxy_watch`). Une
sortie (`loan.return`, `loan.delete`, `loan.update`) rend `proxy_allowed`
d'office. L'enchaînement dans un même lot ne se juge que sur le résultat : une
entrée suivie du retour de la même carte, ou un retour suivi d'une entrée sur un
deck déjà « Complet » (autorisation rendue par le retour), laissent le deck
comme le lot l'a trouvé, aucun passage de « En préparation » à « Complet » ne se
produisant sur le lot entier.
`deck_card.upsert`, `deck_card.delete`, `deck_card.reprint` et `deck.delete` qui
baissent une ligne sous ses empruntés les font passer sur une ligne du même
emprunt sans deck, avant le déplacement de D14 ; `deck.update` qui retire
`proxy_allowed` ne rend `conflict` que tant qu'une ligne joue un proxy, comme
avant : une carte empruntée n'en est pas un (D21).

**Le « − » d'une ligne qui tient des cartes empruntées (D23, étape A3,
2026-12-23).** Sans type, forme ni code de refus nouveau, et sans règle
nouvelle au serveur : depuis D23, une carte empruntée qui quitte une ligne
gardée dans le deck y laisse un proxy, et c'est le client qui l'écrit. Il
range, dans une seule transaction de la file, la `deck.update`
`proxy_allowed: true` qu'il envoie déjà devant toute ligne qui ajoute des
proxies (section « Lot Import VDB », « Ce que le client doit faire »), puis la
`deck_card.upsert` du geste augmentée d'un exemplaire et d'un proxy par carte
empruntée qui sort : un « − » sur une ligne (2, 0) toute empruntée envoie
(2, 1), et non (1, 0), et le « − » à 1 d'une ligne (1, 0) empruntée envoie
(1, 1), et non `deck_card.delete` (Q6). Le serveur applique la ligne telle quelle et fait sortir
la carte comme ci-dessus ; le lot finit avec un proxy, la veille du Lot 17 ne
retire donc pas l'autorisation, et le deck repasse « En préparation ». La ligne
seule, sans l'autorisation devant, sur un deck qui l'a perdue (D21), rend
`conflict`, comme tout proxy sur un deck sans autorisation. L'autorisation
appliquée sans la ligne (ligne refusée, file coupée à 200 opérations entre les
deux) laisse un deck autorisé sans proxy de plus. La même opération rejouée
rend `replayed`, et les mêmes valeurs sous une autre clé ne font sortir aucune
autre carte (état voulu). Le retrait explicite d'une ligne reste un
`deck_card.delete`, sans proxy ni autorisation (C23, Q7). Une file rangée avant D23 se rejoue telle quelle,
avec l'effet de C23. Cas N28 à N36 et R21 de
`backend/tests/test_lot14b_loans.py`, table commune
`backend/tests/fixtures/borrowed_swap_cases.json`.

**Effets sur les autres types (étape B1).** Le libre d'un rangement tient compte
des prêts qui en sortent : `stock.upsert`, `stock.delete`, `stock.transfer`,
`deck_card.upsert`, `bundle.deposit` et `deck_card.reprint` peuvent rendre
`conflict` à cause d'un prêt, comme à cause d'un deck. `deck_card.upsert`,
`deck_card.delete`, `deck_card.reprint` et `deck.delete` qui baissent une ligne
sous ses exemplaires prêtés déplacent le surplus sur une ligne du prêt tirée de
« Non rangé » (D14), sans refus. `game.create`, `game.update` et
`tournament.update` rendent `conflict` quand un deck à carte prêtée jouerait en
championnat national, en Grand Prix ou en championnat continental (D12). Depuis
l'étape B2 (D20, VEKN 4.5), ils rendent aussi `conflict` quand le deck de ma
ligne joue un proxy à ces niveaux, une carte empruntée présente tout le tournoi
comptant comme réelle, sauf pour un tournoi déjà terminé (D22 : dernier jour,
`end_date` à défaut `start_date`, strictement avant le jour UTC du serveur) : `game.create`, `game.update` qui fait entrer la partie
dans un tournoi, en change ou change le deck de ma ligne, et `tournament.update`
dont le niveau entre dans les trois championnats. Une `game.update` qui garde
la paire (notes, VP par la table avec le même deck) ne rejuge ni D20 ni, depuis
B2, D12 (C27). Une partie de championnat jouée avec un deck à proxies, saisie
hors ligne en v2.4 et encore en file à la mise à jour, serait refusée au rejeu
et resterait visible dans Synchronisation : cas improbable, accepté (C28).
`player.delete` rend `conflict` pour une personne qui a un prêt.
`inventory.delete` fait passer les lignes prêtées du rangement sur « Non
rangé ».

Tests : `backend/tests/test_lot14b_loans.py` (contrat et table de cas, numérotée
comme le plan, verte depuis l'étape B1, avec les routes en ligne, D14, la
suppression d'un rangement, D12 au rejeu et l'export ; cas N14 à N27 et R12 à
R20 de l'étape A2, verts depuis l'étape B2, N21 et R19 selon D21, plus les cas
de D22 et de C26 à C27),
`backend/tests/test_vtes_rules_proxies.py` (D20),
`backend/tests/test_migrations.py` (R22).

## v2.5.1 : une carte empruntée entre dans un deck, des refus lisibles

La v2.5.1 (`docs/lots/14d-suites-prets/plan.md`, « Conception de l'étape A »,
C37 à C53, puis D37 dans `docs/lots/14d-suites-prets/decisions.md`) n'ajoute ni
type ni code de refus. Elle ajoute un champ facultatif, `base_lines`, à
`loan.update` (D37, plus bas). Une file écrite par la v2.5.0 se rejoue telle
quelle, empreintes comprises.

**L'ordre d'une transaction qui met une carte empruntée dans un deck (D24).**
Le picker, le `+` d'un tableau, « Prendre au stock », l'import et la mise à
jour depuis VDB rangent, dans une seule transaction de la file, les écritures
de la section « Lot Import VDB » (autorisation devant la première ligne en
proxy, lignes où la carte empruntée est écrite en proxy, transferts, prises),
puis un `loan.update` par emprunt touché, qui affecte au deck la part choisie
de la ligne d'emprunt (ligne coupée, les retours restant sur la part sans
deck). Le `loan.update` vient en dernier sur sa ligne de deck : une prise
rangée après lui, à quantité de proxies absolue, ferait revenir le proxy et
rendre au stock un exemplaire possédé. Il désigne un deck importé par sa
référence client. Si le deck n'autorisait pas les proxies avant le geste et
que rien ne reste en proxy, une `deck.update` `proxy_allowed: false` ferme la
transaction (proposition de la question Q8 du lot).

**Ce que le serveur fait des refus.** Rien de nouveau. Un emprunt refusé
(`conflict` faute de proxies, deck archivé ou supprimé ; `not_found` pour un
emprunt supprimé ailleurs ; `unresolved_client_ref` pour le deck d'un import
refusé) laisse la ligne en proxy et l'emprunt sans deck ; la fermeture de
l'autorisation est alors refusée elle aussi, un proxy restant. Une transaction
coupée en deux lots (200 opérations, bissection d'un 422) garde son ordre et
son résultat : la veille du Lot 17 retire l'autorisation d'un deck que
l'emprunt rend « Complet » à la fin du lot qui porte l'emprunt (D21).
Depuis D37, un `loan.update` rejoué sur une ligne qui a changé ailleurs
depuis le geste est refusé lui aussi, par le même chemin.

**Un état qui dit d'où il part (D37, 2026-12-29).** `loan.update` peut porter
`base_lines`, de même forme que `lines` : les lignes du prêt et leurs retours
tels que le client les voyait quand il a calculé `lines`. Le serveur fusionne
alors ligne à ligne avec l'état du prêt au moment de l'appliquer, après les
opérations qui le précèdent dans le lot. Une ligne a pour clé son impression
(langue normalisée) et sa source résolue (références client admises, rangement
omis valant « Non rangé » sur un prêt sortant), pour valeur sa quantité et ses
retours par jour, sans tenir compte de l'ordre. Pour chaque clé de la base ou
de `lines` :

- même valeur dans la base et dans `lines` : la ligne n'est pas touchée, le
  serveur garde la sienne, retours compris ;
- valeurs différentes (ligne changée, ajoutée ou retirée) : la ligne prend la
  valeur de `lines`, à condition que le serveur ait encore celle de la base, ou
  déjà celle de `lines` ; sinon, conflit.

Une ligne que le serveur a seul, ajoutée ailleurs, est gardée. Une désignation
de la base qui ne mène à rien est un conflit. Un seul conflit refuse tout :
`conflict`, rien n'est écrit, avec un motif qui nomme les lignes :

> Ce prêt a changé depuis que cette modification a été préparée, par exemple
> par un retour saisi sur un autre appareil. Ligne qui a changé : Govern the
> Unaligned (EN · Third), sans deck. Rien n'est écrit : relire le prêt dans
> « Mes prêts » et refaire la modification.

(« Lignes qui ont changé : … ; … » au pluriel ; la source se dit « deck
{nom}#{discriminant} », « rangement {nom} », « Non rangé », « sans deck » ou
« source introuvable ».) Sinon, l'état écrit est la fusion, et c'est elle que
jugent les contrôles suivants : dates, prélèvement, proxies du deck servi, D12.

La résolution des lignes de `lines` passe avant la fusion (ses `not_found`,
`unresolved_client_ref`, `conflict` et `invalid` sont inchangés), la fusion
avant les autres contrôles, si bien qu'une ligne en conflit ne rend que le
motif de D37. Le client construit la base sur sa projection, file comprise :
un `loan.return` rangé plus haut par le même appareil est dans la base, comme
les déplacements de lignes que le serveur écrit (suppression d'un rangement,
D14, C23). Deux `loan.update` du même prêt à la suite se chaînent, la base du
second étant l'état écrit par le premier. La même opération sous la même clé
rend `replayed` ; ses valeurs sous une autre clé sont appliquées sans rien
changer. Sans `base_lines`, rien ne change : `lines` est l'état complet,
dernière écriture gagnante, comme en v2.5.0. Les autres champs du prêt ne sont
pas gardés ainsi. Une v2.5.0 refuse le champ (422 du lot, que la bissection
isole), ce qui ne se produit qu'après un retour arrière du serveur. La fusion
a une jumelle dans la projection du client, sur la table commune
`backend/tests/fixtures/loan_merge_cases.json` (à écrire). Cas M1 à M12, N44 à
N55 et R29 à R41 de `docs/lots/14d-suites-prets/decisions.md`.

**Le texte des refus (D25).** Les motifs d'un `conflict` (et du `detail` d'un
409 en ligne) se séparent par un saut de ligne (`\n`), un motif par ligne, D12
avant D20 : `game.create`, `game.update`, `tournament.update` et les `loan.*`
qui jugent D12 à rebours. `tournament.update` dont le niveau entre dans les
trois championnats rend D12 et D20 dans un même refus, là où il ne rendait que
D12. D12 dit « a N cartes prêtées pendant le tournoi », D20 « joue N cartes
proxy pendant le tournoi », au singulier pour une carte. Un refus enregistré
par une v2.5.0, joint par une espace, garde son texte. Descriptions de
`SyncOperationError.message` et `ErrorResponse.detail` mises à jour dans
`contracts/openapi.json`.

## Lot 19 : l'issue d'un tutoriel, par compte

Le Lot 19 (`docs/lots/19-aide-utilisateur/decisions.md`, D4 et A1 à A10) ajoute
un type, le trentième, et un genre, `tutorial`, entrés dans les CHECK du
journal par R23 (`e5c9a1f37b24`). Aucune forme existante ne change : une file
écrite par la v2.5 se rejoue telle quelle. Une file qui porte ce type, envoyée à
un serveur qui ne le connaît pas, reçoit un 422 du lot, que la bissection du
client isole ; back et front se déploient ensemble, comme au Lot 18.

| Type | Charge utile | Équivalent en ligne |
| --- | --- | --- |
| `tutorial.record` | `tutorial_key` (clé du tutoriel, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 64 caractères au plus), `data: TutorialProgressWrite` (`status` : `completed` ou `dismissed`) | `PUT /moi/tutoriels/{tutorial_key}` (`recordTutorialProgress`) |

**Un état monotone, pas un delta.** Le serveur garde le statut le plus avancé
(`completed` sur `dismissed`) : une opération qui n'apporte rien est appliquée
sans rien écrire. L'écriture est ainsi idempotente et indifférente à l'ordre, si
bien que deux appareils aboutissent au même état quel que soit l'ordre de leurs
synchronisations. C'est une exception assumée à « la dernière écriture de la file
gagne » : un « quitté » tardif ne défait pas un « terminé » (A4). Aucune horloge
n'est comparée.

**Ce que le verdict rend.** `resource.kind = "tutorial"`, tous les identifiants
nuls : le tutoriel se désigne par la clé que le client a envoyée, et le journal
n'a aucune colonne nouvelle. Le propriétaire vient de la session ; une clé ne
désigne que la ligne du compte, il n'y a pas de `not_found`.

**Les refus.**

| Cas | Verdict |
| --- | --- |
| clé mal formée, statut inconnu, champ en trop | 422 du lot, avant toute écriture |
| clé nouvelle alors que le compte a déjà 100 tutoriels | `conflict` |

**Côté client** (A9). L'issue s'écrit dans une transaction qui fusionne le
miroir Dexie (`tutorialProgress`, clé `tutorialKey`) avec la même règle et met
l'opération en file. Le miroir se remplit par `GET /moi/tutoriels` et se vide
avec la base locale à la déconnexion.

Tests : `backend/tests/test_lot19_tutorials.py` (contrat, service, route et
`/sync`), `backend/tests/test_migrations.py` (R23).

## Lot 20 : la liste jouée d'une partie reçue

Le Lot 20 (`docs/lots/20-lien-jeu/plan.md`, P11 et P12) n'ajoute aucun type.
`GameCreate`, donc `game.create` et `POST /parties`, gagne un champ facultatif :

| Champ | Forme | Omis ou `null` |
| --- | --- | --- |
| `played_decklist` | liste non vide de `{card_id, quantity}`, quantité d'au moins 1, chaque carte une seule fois | la liste actuelle du deck est figée, comme avant |

La liste vaut pour le deck de ma ligne. Le serveur la compare au moment où il
applique l'opération : une mise à jour du deck placée avant dans la file est donc
prise en compte. Il reprend ou crée une version selon les cas A à D de
[regles-vtes.md](regles-vtes.md). Dans un tournoi qui a déjà une version de ce deck,
celle-ci prime, la liste reçue est ignorée et aucune version n'est créée.

**Numéros décalés.** Au cas D, la dernière version avance d'un numéro. Le serveur
touche `updated_at` des parties et des tournois qui la portent, pour que le miroir
relise son numéro. Une version se garde par son identifiant, pas par son numéro.

**Les refus.**

| Cas | Verdict |
| --- | --- |
| liste vide, quantité nulle, carte répétée, champ en trop | 422 du lot, avant toute écriture |
| ma ligne n'a pas de deck | `invalid` |
| carte inconnue du catalogue | `not_found` |

**Compatibilité.** L'empreinte ne compte que les champs fournis : une `game.create`
en attente depuis la v2.6 se rejoue telle quelle. Un rejeu rend le verdict mémorisé
et ne touche à aucune version. Un serveur plus ancien refuse le champ en 422 : le
back se déploie avant le front, ou avec lui.

Tests : `backend/tests/test_lot20_played_decklist.py`.

## Account language

One type, the thirty-first, and one kind, `account`, added to the CHECKs of the
journal by R24 (`a7d3c1e94b60`).

| Type | Payload | Online equivalent |
| --- | --- | --- |
| `account.set_locale` | `data: LocaleWrite` (`locale`: `en`, `fr`, `es`, `de` or `pt-BR`) | `PUT /moi/langue` (`setAccountLocale`) |

**A state, and the last write wins.** The operation stores the language whatever the
server had, in the order received: with two devices, the last one to synchronise
decides, even if its choice was made earlier. No clock is compared. Storing the
current value writes nothing, and a replay returns the stored verdict without
undoing a later choice.

**The verdict.** `resource.kind = "account"`, all identifiers null: the account is
that of the session. The operation is never rejected. An unknown language, or null,
fails the whole batch (422) before any write.

**Deployment.** A server that does not know the type answers 422 to the batch, as for
`tutorial.record`: deploy the backend first, or both together.

Tests: `backend/tests/test_account_locale.py`.

## Details of a refusal

`error.code` keeps its five values and `error.message` its sentence, in English for
the services already converted. Three optional fields join them, so that the client
can translate the refusal:

| Field | Content |
| --- | --- |
| `reason` | stable code of the refusal (`venue_name_taken`), the `code` of the online route's `ErrorResponse`; the name `code` was taken |
| `params` | values of the sentence, a flat object |
| `causes` | the reasons of a refusal that has several (`reason` is then `several_reasons`), each with `code`, `params` and `message` |

They are stored in `sync_operation` (`error_reason`, `error_params`, `error_causes`):
a `replayed` operation returns them as they were. They are null for a refusal recorded
before R24, for a service that gives no code yet, and for `mismatched_replay` until it
has one. The client then displays `message`.

The fingerprint of an operation does not change: a queue written by v2.7 is replayed as
it is, and a v2.7 client ignores the three fields. Codes and params are listed in
`contracts/error-codes.json`; the rules are in [contrat-api.md](contrat-api.md),
"Codes and params".

Tests: `backend/tests/test_error_details.py`, `backend/tests/test_error_codes.py`,
`backend/tests/test_migrations.py` (R24).
