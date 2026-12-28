# Lot Import VDB : recette courte et mise en service (A5)

> Statut : close le 2026-12-10, v2.2.0 en production (PR #89, tag sur `a71a86e`) ; proposée le même jour, revue après P10, P11 et les retouches du détail d'une carte
> Lot : Import VDB (v2.2), décidé le 2026-12-09 (V11), décalé en v2.2 (V12)
> Voir aussi : [plan.md](plan.md) (P9, P10, P11, A5), [decisions.md](decisions.md), [../../reference/deploiement.md](../../reference/deploiement.md)

Ni révision, ni contrat, ni type `/sync`, ni version Dexie : seul l'ordre des
écritures d'une transaction de deck change. La recette porte donc sur la saisie
hors ligne et le rejeu. Rien ne s'écrit en production : tout se joue en local ou
sur le staging. Le playbook ne change pas (`docs/reference/deploiement.md`).

Depuis A4, le lot a reçu, le 2026-12-10 :

- **P10** : « Prendre au stock » pour une seule carte, depuis son détail ;
- dans le détail d'une carte, **possédés et proxies d'une même impression sur
  deux rangées**, chacune avec son retrait ;
- les boutons d'exemplaires du stock qui **remplacent un proxy** au lieu
  d'ajouter une carte, quand la carte joue des proxies ;
- la **liste des changements** de « Mettre à jour depuis VDB » qui suit les
  compteurs du formulaire.

## Tests

- [X] **T1. Suites complètes sur la branche à jour** : pytest (3488 verts,
  2 `xfail`, vert le 2026-12-10 après le rebase, rien de back n'a changé
  depuis), vitest complet après le remplacement de proxy, Playwright (132
  tests, dont l'e2e de P6 au nouveau texte de garde), CRAP sans hausse aux deux
  couches, recensement des `data-testid` sans disparition (nouveaux :
  `deck-card-line-part`, `deck-card-take`, `deck-card-take-stock`,
  `deck-card-take-hint`, `deck-card-stock-kicker`).
- [X] **T2. En local, import et « Prendre au stock »**, aux deux largeurs
  (`scripts\run.ps1 preview`) : importer un deck VDB dont des cartes sont
  libres dans « Non rangé », sous une autre impression et dans un classeur ;
  compteurs à zéro, « Tout prendre dans Non rangé » ; vérifier la collection et
  le deck (proxies restants, autorisation retirée sans proxy). Puis « Prendre au
  stock » sur le deck entier.
- [X] **T3. En local, « Mettre à jour depuis VDB »** : une carte ajoutée en 2
  avec 1 libre ; la liste des changements passe de « 2 proxies » à
  « 2 exemplaires : 1 de la collection, 1 proxy » quand on monte le compteur ;
  après « Appliquer », la ligne compte 2 exemplaires dont 1 proxy.
- [X] **T4. En local, le détail d'une carte** (base de développement : les
  masters en proxy du deck « Aaradhya in the Sky » ont un exemplaire libre
  depuis le 2026-12-10) :
  - « Prendre au stock » de la carte seule : la feuille ne montre qu'elle,
    l'autorisation reste tant qu'une autre carte joue des proxies ;
  - un bouton « + EN · … · N disponibles » sous « Remplacer un proxy par un
    exemplaire du stock » : le compte de la ligne ne bouge pas, un proxy devient
    possédé ; sans proxy, le même bouton ajoute une carte ;
  - une ligne avec possédé et proxy : deux rangées, « Retirer du deck » ne
    retire que la sienne, la conversion reste sur la rangée des proxies.
- [X] **T5. Staging, téléphone en HTTPS, file à travers la mise à jour** : le
  staging sur `main` (v2.1.0), saisir hors ligne une partie et une carte ;
  déployer la branche
  (`ansible-playbook gurchon_hall.yml -e deploy_env=staging -e gurchon_git_branch=lot-import-vdb`),
  puis, toujours hors ligne, importer un deck avec une prise et remplacer un
  proxy depuis le détail d'une carte ; rétablir le réseau : tout se rejoue sans
  perte ni refus.
- [X] **T6. Staging, prise refusée** : téléphone hors ligne qui prend les
  derniers libres d'une carte (« Prendre au stock » ou bouton du détail), bureau
  en ligne qui les met ailleurs ; au retour du réseau, la ligne du téléphone
  reste en proxy et le deck garde son compte.
  **Réussi le 2026-12-10** : Lost in Crowds dans « 💥 Dummy Banu Resist »,
  remplacé depuis le détail sur le téléphone hors ligne, transféré dans le
  classeur depuis le bureau ; au retour du réseau, seule la prise est refusée
  (« 1 réel(s) demandé(s), 0 disponible(s) ») et la ligne reste à 4 dont 4
  proxies. Le détail propose ensuite l'exemplaire du classeur, avec transfert.
- [X] **T7. Staging, ajout depuis le stock refusé au rejeu** (2026-12-10, joué
  avant T6, d'où P11) : le téléphone hors ligne ajoute
  3 Abuse of Power EN · SV5, les 3 exemplaires libres, à « Deck importé » par
  l'ajout de carte du deck ; le bureau en ligne les met en exemplaires possédés
  dans « Recette R20 en cours ». **Constaté** : au retour du réseau, la seule
  écriture du téléphone (3 possédés, 0 proxy) est refusée (`conflict`,
  « Exemplaires insuffisants ») et « Deck importé » perd la ligne. L'ajout de
  carte, le `+` du tableau et les steppers écrivaient les réels en une fois,
  hors de l'ordre « proxy d'abord, prise ensuite ». **Attendu après P11** : la
  ligne reste à 3 cartes, toutes en proxy, et seule la prise est refusée. À
  rejouer après le déploiement de P11 sur le staging.
  **Réussi le 2026-12-10 après P11** (staging sur `ee7afb0`) : même scénario ;
  au retour du réseau, la ligne en proxy passe (3 Abuse of Power, 3 proxies
  dans « Deck importé ») et seule la prise, rangée dans la même transaction,
  est refusée.

### Données du staging (préparées le 2026-12-10)

Le staging (compte `spigushe`, `main` à `8b1cb5b`, v2.1.0) n'avait que
« Non rangé » et quatre decks VDB tout en proxy. Copie faite avant toute
écriture : `backend/vtes.db.avant-recette-v2.2-2026-12-10` dans le clone du
staging, par l'API de sauvegarde de SQLite. Ajouté en une transaction :

- le rangement **« Classeur recette v2.2 »** (classeur, id 3), avec
  **2 Decapitate EN · Third** ;
- **1 Lost in Crowds EN · V5C** dans « Non rangé ».

Ce que chaque test utilise :

- **T5, import** : réimporter le deck VDB `9b82b48f4` (« 🔮 SSH Tunnel »). Le
  formulaire propose Taste of Vitae (4 libres, même impression), Majesty
  (1 libre, EN · V5 au lieu de SV5) et Decapitate (2 dans le classeur, donc un
  transfert vers « Non rangé »). La lecture de VDB demande le réseau : lire le
  deck, puis couper le réseau avant « Importer ».
- **T5, remplacement** : Govern the Unaligned dans « Allons ! Ventrue de la
  Patrie » (9 proxies ; libres : 2 EN · Jyhad et 1 FR · Jyhad).
- **T6** : Lost in Crowds dans « 💥 Dummy Banu Resist » (4 proxies, 1 seul
  libre). Le téléphone, hors ligne, remplace un proxy par cet exemplaire ; le
  bureau, en ligne, le transfère dans « Classeur recette v2.2 ». Au retour du
  réseau, la prise du téléphone est refusée et la ligne reste à 4 dont 4 proxies.

Pour revenir en arrière : arrêter `gurchon-api-staging`, remettre la copie à la
place de `vtes.db` (mode `0600`), relancer le service.

## Mise en service

1. [X] Commits : le lot et ses retouches sont faits (`a8c15cc` à P11 et aux
   corrections des tests) ; restent `chore(release): v2.2.0` (versions de
   `pyproject.toml`, `uv.lock`, `openapi.json`, `package.json`,
   `package-lock.json`, déjà prêtes dans la copie de travail), la recette et les
   documents de pilotage (feuille de route V13 à V16, plan). Push, PR, CI verte,
   fusion.
2. [X] Release `v2.2.0` sur `main` avec les notes ci-dessous, puis
   `ansible-playbook gurchon_hall.yml`.
3. [X] Relevés en lecture seule : `/health`, version dans l'écran Compte, popup
   des notes sur le téléphone, `scripts/sync_report.py` les jours suivants
   (pas de hausse des refus de `deck_card.upsert`). Le 2026-12-10 : `/health`
   répond `2.2.0`, déploiement validé par l'utilisateur ; `sync_report.py`
   depuis le 2026-12-01 : 242 opérations, aucun refus, aucune saisie encore
   faite sous la v2.2.0. À relire les jours suivants.
   *Relu le 2026-12-28*, sur une copie de la sauvegarde de production de la
   nuit : aucune saisie sous la v2.2.0 (10 et 11 décembre) ; depuis le
   2026-12-12, 116 `deck_card.upsert` parmi 271 opérations, aucune refusée.
4. [X] Clôture : `docs/CHANGELOG.md`, état actuel de `CLAUDE.md`, statut du lot
   dans `docs/roadmap.md` et `docs/README.md`, plan « Prendre au stock »
   (`docs/lots/a-venir/prendre-au-stock-plan.md`) marqué soldé, `decisions.md`
   du lot complété (mise en service).

## Notes de la release (brouillon)

À coller dans la release GitHub `v2.2.0`. Markdown simple, écrit pour
l'utilisateur (`docs/reference/deploiement.md`, « Notes de release dans
l'application »).

```markdown
## Nouveautés

- **Importer un deck avec vos propres cartes.** À l'import d'un deck VDB, un formulaire montre, carte par carte, les exemplaires libres de votre collection, rangement par rangement. Rien n'est coché d'avance : montez les compteurs, ou « Tout prendre dans Non rangé ». Ce que vous ne prenez pas entre en proxy, comme avant. Une carte prise dans un classeur ou une boîte passe dans « Non rangé ».
- **Mettre à jour depuis VDB en servant les ajouts.** Le formulaire des changements propose les exemplaires libres pour les cartes ajoutées et les quantités en hausse, et la liste des changements dit ce qui vient de la collection.
- **Prendre au stock.** Sur un deck qui joue des proxies, ce bouton remplace d'un coup ses proxies par les exemplaires libres de la collection, dans n'importe quelle langue ou extension. Quand il ne reste plus de proxy, l'autorisation est retirée. Le même bouton existe dans le détail d'une carte, pour elle seule.
- **Remplacer un proxy par une carte de la collection.** Dans le détail d'une carte qui joue des proxies, les exemplaires du stock remplacent un proxy au lieu d'ajouter une carte au deck. « Ajouter à ma collection » remplace « Plus un proxy », pour une carte que vous venez d'acquérir.
- **Possédé et proxy lisibles.** Une ligne qui mêle cartes possédées et proxies s'affiche sur deux rangées, chacune avec son propre « Retirer du deck ».

Tout marche hors ligne. Si un autre appareil a pris les mêmes cartes entre-temps, la ligne reste en proxy au lieu de disparaître, que les cartes viennent de l'import, de « Prendre au stock » ou d'un simple ajout au deck : le deck ne perd aucune carte, et l'écran Synchronisation signale la prise refusée, que vous pouvez abandonner. Dans un deck qui n'autorise pas les proxies, un ajout refusé est retiré, comme avant.

Aucune donnée ne change, aucune migration.

**Historique complet** : https://github.com/Spigushe/gurchon-hall/compare/v2.1.0...v2.2.0
```
