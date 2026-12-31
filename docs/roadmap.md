# Feuille de route

> Statut : sommaire des feuilles de route par version et réserve d'idées ; la feuille de route de la version en cours fait foi pour la portée et l'ordre des lots
> Lot : tous
> Voir aussi : [roadmap-v1.md](roadmap-v1.md), [roadmap-v2.md](roadmap-v2.md), [CHANGELOG.md](CHANGELOG.md)

Découpé le 2026-12-16 (V21), en vue de la coupure vers la v3 : la liste des lots et les
décisions de la feuille de route sont rangées par version majeure, et ce fichier
ne garde que le sommaire et la réserve d'idées, commune à toutes les versions.
Les renvois écrits avant le découpage (« point 20 », « V17 de
`docs/roadmap.md` ») se lisent dans le fichier de la version concernée.

Historique du fichier, avant le découpage :

Recopiée de la section « Roadmap » de CLAUDE.md le 2026-11-28 (commit `5376a8c`), qui ne garde plus
qu'un résumé, puis retouchée le 2026-11-29 pour la ponctuation des titres de lot. Les renvois « §5 » à « §7 » visent CLAUDE.md tel qu'il
était à ce commit ; les décisions de chaque lot sont dans `docs/lots/`.

Ce fichier réunit depuis le 2026-11-29 trois textes : la liste des lots, les
décisions de la feuille de route de la v2 (section « Décisions de la v2 », qui
formait jusque-là `roadmap-v2-proposition.md`) et la réserve des idées non
décidées (section « Réserve d'idées », jusque-là `pistes-evolution.md`). Les deux
dernières sont recopiées telles quelles, à leurs renvois mutuels près.

## Feuilles de route

| Version | Fichier | Statut |
| --- | --- | --- |
| v1 (v1.0.0 à v1.2.2) | [roadmap-v1.md](roadmap-v1.md) | close, points 1 à 16 |
| v2 | [roadmap-v2.md](roadmap-v2.md) | en cours, fait foi : v2.0.0 à v2.6.0 livrées, puis Lot 16 à livrer avant la coupure vers la v3 (V21), le Lot 15b passant en v3 (V26) ; points 17 à 28 et décisions V1 à V22 |
| v3 | [roadmap-v3.md](roadmap-v3.md) | en préparation : Lot 19 (centre d'aide, domaine dédié, PostgreSQL), dont l'aide et les tutoriels sont livrés en v2.6.0 avec le Lot 15 (V24, V25), i18n, RGPD, commentaires, Archon conditionnel ; Identity et SSO retardés ; décisions à partir de V23 |

Hors feuille de route, une réserve d'idées non décidées (filtres de VDB restants,
inventaire partagé, historique des versions, statistiques de deck, saisie
d'une carte par photo, garde optimiste et verrou par compte de `/sync`, cache des images) est tenue dans
la section « Réserve d'idées », ci-dessous. Une piste n'entre dans la liste des lots
que par décision de l'utilisateur.

## Réserve d'idées

Réserve d'idées relevée le 2026-11-03, en même temps que le plan du lot
Inventaires (`docs/lots/a-venir/inventaires-plan.md`). Rien ici n'est décidé ni planifié :
une piste n'entre dans la liste des lots que par une décision
de l'utilisateur. Chaque piste dit d'où elle vient, ce qu'elle apporterait, et
où elle trouverait sa place.

Le tri suivait d'abord deux critères, dans l'ordre de l'ancien §1 de CLAUDE.md :
ce qui rend le socle hors ligne plus fiable pour Barrin, puis ce qui sert la
pratique de VtES. Depuis le 2026-11-17, gurchon-hall est décorrélé de
barrins-project : il ne reste que le second critère.

### Pistes entrées dans la feuille de route de la v2 (2026-11-17)

La feuille de route de la v2 (liste des lots et décisions de la v2, [roadmap-v2.md](roadmap-v2.md)) a
repris les pistes suivantes. Celles qui portaient une conception écrite la gardent
plus bas, marquée du lot qui la reprend ; les autres ont quitté ce fichier.

| Piste | Lot |
| --- | --- |
| Changement de mot de passe, liste des sessions et révocation, export complet du compte, observabilité minimale | Lot 12 |
| Mode `prompt` du service worker | Lot 12 |
| Tris sur `fold_text`, légende des raccourcis `?`, état « catalogue en cours de chargement », flakiness vitest | Lot 12 |
| Lien public vers une decklist, vivant ou figé | Lot 13 (conception plus bas) |
| Export d'un deck aux formats `TWD`, `JOL`, `LACKEY` | Lot 13 |
| L'art de l'extension dans la Collection | Lot 13 (conception plus bas) |
| Import VDB : prendre au stock avant de mettre en proxy | lot Import VDB, v2.2 (V11, V12) |
| Prendre au stock dans un deck (remplacer ses proxies par les exemplaires libres, décidé le 2026-11-23) | lot Import VDB, v2.2 (V11, V12 ; plan dans `docs/lots/a-venir/prendre-au-stock-plan.md`) |
| Export de la collection | Lot 16, avec l'import d'une collection VDB, reporté (V11) |
| La liste des manques, la checklist d'assemblage | Lot 17, v2.3 (V11, V12) : checklist livrée ; la liste des manques, retirée en cours de lot, se lit sur les cases vides de la checklist |
| Not in TWD (filtre de Chercher), suggestions à partir des decks des adversaires | avec les suggestions de decklists, v2.5 (V11, V12, V15) |

### Collection et decks

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| Inventaire partagé entre comptes | la boîte du club, utilisée par plusieurs membres (P5 du lot Inventaires) | après les Lots 14 et 15, quand plusieurs comptes réels existent ; priorité basse tant que les retours d'usage ne le demandent pas (P9 du Lot 14, 2026-11-29) |
| Classeur d'échange et liste de souhaits | marquer des exemplaires proposés à l'échange, noter des cartes voulues sans les posséder | après le Lot 14, si P2 ne les absorbe pas |
| Emplacement fin dans un classeur | page et pochette d'un exemplaire | seulement si le besoin apparaît à l'usage |
| Lier ou délier un deck VDB | lier après coup à un deck VDB un deck créé autrement, ou couper le lien ; le Lot 9 ne lie qu'à l'import par l'URL d'un deck (P7, P8) | quand le besoin apparaît |
| Mettre à jour un deck depuis une liste texte | appliquer les règles de mise à jour de P7 à un texte collé, pour un deck que VDB ne connaît pas par son identifiant ; le Lot 9 ne met à jour que par le lien gardé (P8) | quand le besoin apparaît, le plan de mise à jour (`planDeckRefresh`) prend déjà une liste quelconque |
| Statistiques de deck | répartition des disciplines de la bibliothèque et courbe des coûts ; le compte par type, les totaux de sang et de pool, les groupes et la capacité moyenne de la crypte sont livrés par le lot Affichage des decks | quand le besoin apparaît, le miroir a déjà tout |
| Historique des versions d'un deck | comparer deux versions quelconques, revenir à une version passée ; le Lot 8 livre les versions figées au jeu et les changements depuis la version précédente | quand le besoin apparaît, les versions sont au miroir |
| Légalité d'un deck vivant à une date choisie | `GET /decks/{id}/legalite` reste évalué au jour ; le Lot 8 n'a ouvert la date que pour une version jouée | si un verdict rétrospectif sur un deck non joué se demande |
| Saisir une carte par photo (OCR) | photographier une carte pour l'ajouter au stock : l'application reconnaît la carte sur le téléphone, sans service externe, propose son extension si elle le peut, puis on précise langue, quantité et rangement (conception plus bas) | une version majeure (décision de l'utilisateur du 2026-12-12), après l'étude menée dans `card-scan/` ([journal](lots/a-venir/card-scan-etude.md)) |

#### Lien public vers une decklist, vivant ou figé (livré au Lot 13)

*Livrée au Lot 13 (`docs/lots/13-partage/plan.md`, P1 à P8, qui fait foi) ; le texte
ci-dessous est la conception de départ, gardée pour mémoire.*

Demandée par l'utilisateur le 2026-11-08, entrée au Lot 13 le 2026-11-17 ; les
points à trancher ci-dessous se tranchent à l'ouverture du lot. Il s'agit de partager un deck avec
quelqu'un qui n'a pas de compte : un lien qu'on colle dans un message, qui
s'ouvre sans session et affiche la decklist en lecture seule. On choisit
l'option à la création du lien.

Le lien **vivant** suit le deck : chaque consultation montre la composition du
moment. C'est celui qu'on envoie pendant la construction, pour demander un
avis. Le lien **figé** (snapshot) montre la liste telle qu'elle était à sa
création, même si le deck change ensuite ; c'est celui qu'on donne à un
organisateur de tournoi, ou qu'on garde pour une liste publiée.

La page montrerait le nom du deck, son archétype et sa composition par carte,
dans les tableaux à icônes du lot Affichage des decks (`DeckTables` en lecture
seule). Rien de la collection : ni langue, ni extension, ni proxies, ni
disponibilités. Le handle du compte (`username`) seulement si l'utilisateur le
choisit.

Points à trancher, relevés en écrivant la piste :

1. Le figé et les versions du Lot 8. `deck_version` (A1 de
   `docs/lots/08-analyse/plan.md`) garde déjà carte × quantité, sans langue ni
   extension, soit exactement ce qu'un lien figé doit montrer. On peut couper
   une version au moment du partage, mais une version naîtrait alors sans
   partie et l'analyse par version en verrait une de plus. Ou bien une copie
   propre au lien, sur le patron de `deleted_deck_card`, qui laisse les
   versions du Lot 8 liées au seul jeu au prix d'une troisième table de liste
   figée.
2. Première route publique sur une donnée privée. Hors catalogue et
   authentification, toute route exige aujourd'hui une session (CLAUDE.md §7).
   Une route du genre `GET /listes/{jeton}` ferait exception : jeton opaque
   impossible à deviner (32 octets, comme la session ; jamais l'identifiant du
   deck, qui est séquentiel), même 404 pour un jeton inconnu, révoqué ou visant
   un deck supprimé, limitation de débit contre l'énumération, `Cache-Control`
   court pour le vivant et long pour le figé. Garder le jeton en clair permet
   de recopier le lien plus tard ; n'en garder que l'empreinte, comme
   `auth_session`, oblige à ne le montrer qu'une fois. Une decklist n'étant pas
   un secret, le clair se défend.
3. Révocation et cycle de vie. Plusieurs liens par deck, chacun
   révocable. Reste à dire ce que deviennent les liens d'un deck archivé, et
   d'un deck supprimé : le vivant tomberait en 404, le figé pourrait survivre
   puisqu'il ne dépend plus du deck.
4. Hors ligne. Créer un lien suppose de l'envoyer, donc du réseau : un
   geste en ligne, comme la légalité, plutôt qu'un type d'opération `/sync` de
   plus. Un jeton tiré par le client (UUID v4) permettrait de le créer hors
   ligne, mais le lien ne marcherait qu'après synchronisation.
5. Page publique côté client. Sans session, la coquille affiche l'écran de
   connexion. Une route à hash `#/liste/<jeton>` devrait s'afficher sans compte
   et sans ouvrir de base IndexedDB.

Le lien ne servait qu'une fois l'application joignable depuis Internet, ce qui
est le cas depuis le Lot 11 (HTTPS, 2026-11-17).

#### Saisir une carte par photo (OCR)

Proposée par l'utilisateur le 2026-12-12. Rien n'est décidé, sauf la place :
ce sera une version majeure, puisque la piste ajoute une façon nouvelle de
remplir la collection et donne une raison de plus d'utiliser l'application.

**Le scénario.** On photographie une carte. L'application reconnaît la carte et,
si elle le peut, son extension. On précise la langue et la quantité à enregistrer.
Pendant la séance de scan comme après, on indique le rangement de la carte.

**Ce qui existe déjà.** Les étapes 3 et 4 passent par des opérations `/sync`
existantes : `stock.upsert` porte la langue, l'extension (`card_set_id`,
obligatoire) et un rangement facultatif depuis le Lot 14, `inventory.create` et
`stock.transfer` couvrent le rangement après coup (`docs/reference/sync.md`). La
piste ne demande donc ni type d'opération, ni migration. Une séance de scan
garderait un rangement courant, appliqué à chaque carte validée. Chaque scan
ouvre le formulaire de saisie, comme une saisie à la main : scanner trois fois la
même carte donne trois formulaires (décision de l'utilisateur du 2026-12-12). Le
scan ne regroupe rien et n'invente aucune règle d'addition ; ce que le formulaire
fait d'une entrée qui existe déjà reste sa règle actuelle.

**Reconnaître la carte.** L'OCR lit tout le texte de la photo, chaque ligne est
rapprochée des noms du catalogue, et l'utilisateur choisit parmi les trois
meilleurs. On n'a pas besoin de repérer la zone du titre. Le champ `i18n` de
krcg porte aujourd'hui des traductions pour 1 873 cartes en français et 1 769 en
espagnol (relevé du 2026-12-12 ; le commentaire de `CardTranslation` parle de
428, chiffre de l'import d'origine), et il n'en a dans aucune autre langue. Une
carte imprimée dans une autre langue porte, sous son titre, le titre anglais
quand il diffère : c'est lui qui se rapproche du catalogue. Un titre anglais
distinct du titre principal dit aussi que la carte n'est pas en anglais, ce qui
oriente le choix de la langue. Pour un vampire, le groupe imprimé départage les
versions (index nom + groupe + advanced).

**Proposer l'extension.** Une carte qui n'a qu'une impression n'a pas d'extension
à choisir. Sinon, la ligne de copyright des impressions récentes
(« © 2022 Paradox Interactive AB ») donne une année, à croiser avec les dates
d'impression du catalogue (`card_printing_occurrence`). Sur la photo d'essai,
l'année désignait une seule impression pour les deux cartes : Conditioning,
imprimée 12 fois de 1994 à 2022, n'a que New Blood en 2022 ; Fiorenza Savona,
Promo en 2021 et Promo Pack 3 — Icons en 2025. Il faut prévoir une tolérance,
l'année du copyright pouvant précéder la sortie de l'extension, et les cartes
anciennes portent d'autres mentions, à étudier à part. Quand l'année ne tranche
pas, l'utilisateur choisit parmi les seules impressions de la carte.

**Tout en local.** La lecture se fait sur le téléphone, sans serveur ni service
de vision externe (décision de l'utilisateur du 2026-12-12) : aucune photo ne
quitte l'appareil, aucune route ne s'ajoute au contrat, et le scan marche de la
même façon en ligne et hors ligne. Seuls les modèles de langue de l'OCR se
téléchargent, à la première utilisation, dans un cache à part, hors du precache.

**L'essai du 2026-12-12.** Tesseract.js (anglais et français), sur une photo de
deux cartes françaises récentes : les trois titres sont lus exactement
(« Conditionnement », « Conditioning », « Fiorenza Savona »), en 0,5 à 1,5 s par
carte sur un PC ; les lignes de copyright sont illisibles, même recadrées et
agrandies. La reconnaissance de la carte tient donc en local. La proposition
d'extension par l'année reste à obtenir : l'étude dira si une photo plus nette,
un recadrage du bas de la carte ou un autre modèle local la rend lisible. Sinon,
l'utilisateur choisit l'extension parmi les impressions de la carte, ce que le
scénario permet déjà (« si possible »).

**Une étude sur le moyen terme.** La piste se mûrit dans une librairie à part,
[`card-scan/`](../card-scan/README.md) (paquet `gurchon-card-scan`), qui servira
de l'étude jusqu'à la mise en production : un cœur pur et testé (rapprochement,
copyright, impressions, langue), des moteurs d'OCR derrière un même contrat, et
un banc de mesure. Le banc passe un jeu de photos étiquetées (carte, extension,
langue), gardé hors du dépôt, et rend des taux suivis d'un essai à l'autre : carte
en tête, carte parmi les trois premières, extension en tête, copyright lu, langue
juste, temps de lecture. Les mesures et décisions sont tenues dans
[`lots/a-venir/card-scan-etude.md`](lots/a-venir/card-scan-etude.md) ; l'agent
`card-scan` en a la charge, avec les skills `card-scan` et `etude-ocr`. Rien
n'entre dans `frontend/` avant l'ouverture du lot.

**Où en est l'étude (2026-12-31).** Sur 180 photos, la bonne carte sort en tête
169 fois et, parmi elles, la bonne extension 145 fois. La langue est juste 167
fois, l'année de copyright lue 134 fois. La carte est localisée et remise à plat
avant la lecture, puis reconnue par son texte autant que par son titre ; le
symbole d'extension aide à classer les impressions. Avant d'ouvrir un lot, il
reste à mesurer le temps de scan sur un téléphone, à alléger les modèles de
symboles (6,5 Mo) et à vérifier les droits sur ces découpes de scans.

Le jeu d'étude vise au moins trente photos des cartes de l'utilisateur : anglais
et autres langues, crypte et bibliothèque, impressions anciennes, titres sur fond
clair, photos de travers. Les pistes s'essaient de la moins chère à la plus
chère, en passant à la suivante quand la précédente plafonne : préfiltrer le
rapprochement (0,8 s sur PC contre 5 955 noms, trop lent pour un téléphone),
limiter le vocabulaire de l'OCR aux noms du catalogue, recadrer la carte (titre
et bas de carte agrandi), reconnaître le symbole d'extension, comparer
l'illustration, puis entraîner l'OCR sur la police des titres. La prise de vue se
guide par un cadre de visée en portrait : l'essai a demandé de tourner la photo
à la main.

**Les symboles d'extension.** L'utilisateur peut les demander à l'éditeur. Ce
n'est pas de l'OCR : on compare une petite zone de la photo à un jeu fermé de
modèles, ce qui reste faisable en local. À savoir avant de s'en servir : sur
quelles impressions ils figurent (aucun n'est visible sur les deux cartes de la
première photo), si un symbole désigne une seule extension de krcg (Promo et
Promo Pack 3, par exemple), et si on a le droit de les embarquer dans
l'application.

**Les images de krcg.** `static.krcg.org/card/` publie l'image générique de
chaque carte, l'image anglaise de chaque impression (`card/set/<extension>/`,
58 extensions), des images par langue sans extension (`card/fr/`, `card/es/`,
`card/pt/` : 1 302, 1 335 et 320 images au 2026-12-12) et l'archive complète
`_all_cards.zip` (255 Mo). Aucune image ne croise extension et langue
(`card/set/new-blood/fr/conditioning.jpg` répond 404). Ces images servent
l'étude de trois façons : l'empreinte de l'illustration par impression,
départager une réimpression dont l'art change ; la matière d'un entraînement de
l'OCR, titres découpés puis dégradés (flou, angle, lumière) ; et des cartes
traduites pour mesurer le rapprochement sans tout photographier. Elles restent
des ressources d'étude : la PWA n'en embarque aucune, et les droits d'un
éventuel usage dans l'application sont à vérifier.

### Recherche dans le catalogue (après le lot Chercher)

#### Filtres de VDB non repris par le lot Chercher

Versée le 2026-11-03, à l'étape A0 du lot Chercher (`docs/lots/07b-chercher/plan.md`,
P1). L'utilisateur a décidé que les filtres de Chercher suivent ceux de VDB,
dans leur cœur ; ce qui suit est le reste. Relevé fait dans le code source de
VDB (`smeea/vdb`, branche `master`, commit
`99520ec991fac52c57cb629b0585d796aecb27ee`, 2026-11-01) :
`frontend/src/utils/cardFilters.js` (`filterCrypt`, `filterLibrary`),
`frontend/src/components/search_forms/` pour les formulaires,
`frontend/src/utils/traitsRegexMaps.js` pour les traits. VDB filtre côté client
sur des fichiers générés depuis les CSV de vtescsv
(`update/generate_crypt.py`, `update/generate_library.py`).

| Filtre de VDB | Ce qu'il fait chez VDB | Pourquoi il attend |
| --- | --- | --- |
| Traits de crypte | +1 intercept, +1 stealth, +1/+2 bleed, +1/+2 strength, Maneuver, Additional Strike, Aggravated, Prevent, Press, Enter combat, Unlock, Black Hand, Seraph, Infernal, Red List, Flight, Hand Size, Advancement, Banned, Not in TWD, Playtest ; en ET, par expressions régulières sur le texte (`CryptTraitsRegexMap`) | une table d'expressions à écrire, tenir et tester ; la recherche dans le texte en couvre une partie |
| Traits de bibliothèque | une trentaine (+Intercept/−Stealth, +Bleed, Dodge, Burn Option, Multi-Type, Multi-Discipline, No Requirement…), en ET, par expressions régulières | même raison |
| Regex libre | une ligne de texte peut être une expression régulière (`RegExp(saisie, "i")`) ; une expression invalide fait tout correspondre | utile aux joueurs avancés ; si elle entre, une expression invalide ne correspondra à rien et le dira |
| Capacité exigée (bibliothèque) | `≤` ou `≥` suivi de 1 à 11, par expression régulière sur le texte | à faire avec les exigences brutes de `vteslibmeta.csv` (« capacity 7 or … »), mieux qu'en lisant le texte |
| Artiste | égalité exacte | une seule colonne `card.artist`, artistes joints par une virgule |
| Précon | OU entre produits, avec Only In, First Print, Reprint | les occurrences `precon` sont en base ; demande une lecture par produit dans le miroir |
| Not in TWD | cartes jamais jouées dans un deck de la TWDA (nombre `twd` calculé depuis l'archive) | dépend de l'import de la TWDA, prévu avec les suggestions de decklists (v2.5, V11, V12, V15) |
| Options d'extension | pour une extension seule : Or Newer, Or Older, Not Newer, Not Older ; Only In, First Print, Reprint ; « ANY BCP (incl. Promo) », extensions datées du 2018-01-01 ou après | Or Newer serait bon marché (dates d'extension dans le miroir) ; First Print et Reprint demandent une chronologie des impressions par carte |
| Alias de nom | `aka` chez VDB | krcg publie `name_variants`, non importé (décision 1 de `docs/lots/00-02-socle/decisions.md`) |
| Titre fusionné | un *advanced* répond aussi par un titre nommé après `[MERGED]` | le lot Chercher prend le titre de la face ; 52 textes `[MERGED]` |
| Exigences de bibliothèque autres que secte et titre | `non-sterile`, `Gehenna`, `capacity …`, `black hand`, `red list`, lues dans `vteslibmeta.csv` | stockées brutes par le lot Chercher, non filtrées |
| Format limité, playtest | modes globaux de VDB | sans usage aujourd'hui |

Barème des votes de VDB, repris tel quel par le lot Chercher pour mémoire :
primogen 1, prince 2, justicar 3, imperator 3, inner circle 4, bishop 1,
archbishop 2, priscus 3, cardinal 3, regent 4, 1 vote 1, 2 votes 2, magaji 2,
kholo 2, baron 2.

Comportements de VDB que le lot Chercher ne reprend pas, par choix : la
recherche dans le texte sensible aux accents (Chercher replie par
`fold_text`), une expression invalide qui fait tout correspondre, l'exclusion
des cartes de groupe « Any » dès qu'un groupe est coché, et le sens par
sous-chaîne des modes ET et SEULEMENT des disciplines de bibliothèque (Chercher
lit l'exigence `mono` / `choice` / `combo` de krcg).

#### Autres pistes de la recherche

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| `ETag` sur le catalogue | une relecture du catalogue sans changement coûterait un 304 au lieu de 440 Ko ; dérivé de la date du dernier import (revue backend du lot Chercher) | quand le catalogue se relira plus souvent |
| Cache des images de cartes | garder les images déjà vues hors ligne (Workbox, expiration bornée) ; exige `crossOrigin="anonymous"` sur `CardImage`, sinon la réponse est opaque et pèse très lourd dans le quota | si l'image manque à l'usage au club |
| Images par impression dans le miroir | environ 0,8 Mo par base de compte | si la lecture à la demande se révèle trop lente |
| Black Hand et Seraph exigés par une carte de bibliothèque | ce sont des traits du Sabbat : une carte qui exige un vampire Black Hand ou Seraph exige de fait un vampire Sabbat. Le lot Chercher les laisse dans les autres valeurs de l'exigence (`other_requirements`), sans impliquer le Sabbat ni les rendre filtrables (décision de l'utilisateur du 2026-11-03, après A1). Les traiter demanderait de décider s'ils impliquent le Sabbat, comme un titre implique sa secte, et d'en faire une valeur de filtre, côté bibliothèque comme côté crypte (où VDB les range parmi les traits) | avec les traits de VDB ci-dessus, ou dès qu'un deck Black Hand le demande |

#### L'art de l'extension dans la Collection (→ Lot 13)

Demandée par l'utilisateur le 2026-11-12, entrée au Lot 13 le 2026-11-17. Une entrée de collection désigne un
exemplaire précis (carte × langue × extension), mais la Collection montre
encore l'image générique de la carte : l'aperçu au survol du tableau bureau
lit `CardRow.imageUrl` du miroir (`StockList.tsx`), et le mobile n'affiche
aucune image, ni dans la liste ni dans la feuille d'entrée (`StockForm.tsx`).
On veut voir l'art de l'extension de l'exemplaire.

**L'extension.** Le patron existe depuis le lot Chercher : `ChosenCardImage`
lit la fiche `GET /cartes/{id}` à la demande (`useCardOnline`), prend l'image
de l'impression (`printingImage`), puis l'image générique, puis le
pictogramme. Il suffit de le brancher sur l'aperçu bureau, sur la feuille
d'entrée (l'image suit le sélecteur d'extension pendant une création) et, au
mobile, sur une image à toucher comme dans le picker. Couverture relevée dans
la base de développement : 9397 impressions sur 10 131 ont une image.

**La langue, plus tard.** Écartée par l'utilisateur le 2026-11-12 : krcg ne
publie pas de scan par extension et par langue. Ses impressions n'ont que le
scan anglais (`card/set/<extension>/<nom>.jpg`), ses traductions un seul scan
par langue sans extension (`card/fr/<nom>.jpg`, 370 cartes en français et 297
en espagnol sur 428 traductions), et `card/set/<extension>/fr/<nom>.jpg`
répond 404 (vérifié le même jour). Montrer le scan français reviendrait à
perdre l'art de l'extension, puisque ce scan peut venir d'une autre extension.
La piste revient si une source publie l'image par extension et par langue.

En ligne seulement, comme toutes les images (P7 du lot Chercher) : hors ligne,
la Collection garde son pictogramme. Front seul, sans route, champ de contrat,
type d'opération `/sync`, migration ni version Dexie.

### Socle hors ligne

| Piste | Ce qu'elle apporterait | Place proposée |
| --- | --- | --- |
| Garde optimiste par version | refuser une écriture faite sur un état périmé, au lieu de « dernière écriture gagnante » ; extension notée au Lot 3, plus utile depuis que plusieurs appareils saisissent des parties | si des conflits entre appareils apparaissent à l'usage |
| Verrou `/sync` par compte | limite connue du Lot 6 ; sous Postgres, `pg_advisory_xact_lock(user_id)` | si la migration Postgres a lieu (le Lot 11 est resté sur SQLite) |
| Background Sync du service worker | rejouer la file même application fermée ; Chromium seulement, le moteur actuel couvre déjà retour réseau et premier plan | faible priorité |
| Fermer la course entre `/sync` et une écriture en ligne | dernier `xfail` lié au Lot 3 | si une écriture en ligne gagne en usage |
