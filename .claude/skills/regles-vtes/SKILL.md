---
name: regles-vtes
description: Règles métier VtES pour valider decks, scores et tournois, avec recherche sourcée de cartes et rulings par Primogen : légalité de deck, VP, Game Win, mono/multi-deck, deck de finale, classement saisi. Source de vérité métier, à exposer en fonctions pures testables. Marque explicitement toute règle non confirmée par le règlement VEKN.
---

# Règles métier VtES

> Principe de véracité : les règles marquées **[à confirmer]** ne sont pas
> établies avec certitude. Ne jamais les coder comme définitives : les rendre
> **paramétrables**, les documenter, et signaler le doute. Vérifier au règlement
> VEKN en vigueur avant de figer.

## Recherche avec Primogen

Le MCP Primogen du projet est configuré dans `.mcp.json` à
`https://mcp.krcg.org/mcp`. Quand il est disponible, s'en servir comme aide de
recherche sur les cartes, rulings et règles VtES : `vtes_cards` pour une carte,
`vtes_rules_case` pour une question de règles, `vtes_rules_search` et
`vtes_rules_read` pour les documents, et `vtes_rulings_archive` pour l'historique.
Les outils de decks, statistiques, méta et événements servent aux questions de
contenu correspondantes, pas à définir une règle du produit.

Primogen facilite la recherche et la citation, mais sa réponse n'est pas à elle
seule une autorité : pour une règle de tournoi ou de jeu, vérifier le document
officiel VEKN en vigueur et distinguer le texte officiel d'une interprétation,
d'un ruling ou d'une règle avancée non officielle. Les décisions déjà tranchées
dans `CLAUDE.md` et les choix propres à l'outil restent prioritaires pour
l'implémentation. Si le MCP n'est pas accessible, le signaler plutôt que de
prétendre l'avoir consulté.

Ne pas appeler `vtes_feedback` sans demande explicite : il crée un ticket public.
Ne pas tenter d'accéder aux données Archon réservées aux membres sans
authentification explicitement autorisée. Pour les textes de cartes protégés,
préférer une référence et un court extrait nécessaire à l'analyse plutôt que de
reproduire le texte complet.

Les règles de partie et de tournoi ci-dessous ont été relues le 2026-10-28 dans
les règles de tournoi de la VEKN (vekn.net/tournament-rules, sections entre
parenthèses) et adoptées pour le Lot 7 (P1 de `docs/lots/07-parties/plan.md`) : elles
ne sont plus **[à confirmer]**. Le § 5 de CLAUDE.md en est la version de référence.

## Règles

- **Deck légal** (codé depuis le Lot 2) : crypt ≥ 12 cartes ; crypt limitée à
  deux groupes **adjacents** au plus (groupe « Any » neutre) ; library entre 60 et
  90 cartes (inclus) ; aucune carte bannie (à partir de `banned_on`, jour inclus) ;
  aucune carte pas encore légale (jouable à partir de `legal_from`, jour inclus ;
  sans date, légale). Les proxies comptent dans les effectifs. Tout se lit à une
  date d'évaluation passée en paramètre, jamais à l'horloge.
- **Table** : 4 ou 5 joueurs en tournoi. L'outil accepte de 2 à 6 joueurs par
  partie (borne de saisie, pas règle VEKN).
- **Victory Points** (3.7.2) : 1 VP au prédateur quand sa proie est évincée ; 1 VP
  au dernier survivant ; 0,5 VP à chaque joueur en lice à la fin du temps ; 0,5 VP
  à un joueur qui se retire. Multiples de 0,5 ; une table de *n* joueurs
  distribue au plus *n* VP, donc un joueur n'en dépasse jamais *n*.
- **Game Win** (3.7.1) : au moins **2 VP**, à toute table, et strictement plus que
  chacun des autres ; pas de GW sur égalité en tête. **GW certain** : au moins
  2 VP et plus de la moitié des VP que la table peut distribuer, soit *n*, ou
  *n* − 0,5 quand mes VP ne sont pas entières (le joueur est forcément seul en
  tête). Seuils : 2 VP à deux et à trois, 2,5 VP à quatre et à cinq, 3,5 VP à
  six. **Règle déduite, pas écrite** dans le barème 3.7.2 (correction du
  2026-11-02, décidée par l'utilisateur ; elle posait 3 VP à cinq) : une
  demi-VP ne vient que d'une fin au temps (au moins deux survivants à 0,5 VP,
  total ≤ *n* − 1) ou d'un retrait (0,5 au joueur, rien au prédateur, total
  ≤ *n* − 0,5). Le test `test_certain_game_win_matches_every_possible_end_of_game`
  la confronte à l'énumération de toutes les fins de partie, de deux à six
  joueurs : un seuil plus bas serait faux, un seuil plus haut laisserait passer
  un GW certain. Règle de l'outil, pas de la VEKN : un GW déclaré sans VP saisis
  est refusé.
- **Points de tournoi** (3.7.3) : 60 / 48 / 36 / 24 / 12 selon le rang, 60 / 48 /
  24 / 12 à quatre, ex aequo moyennés. **Non suivis** par l'outil (P7) : ne pas
  les calculer, ne pas saisir de place à la table.
- **Suivi du seul point de vue du joueur** (P7) : on saisit ses propres VP et GW ;
  jamais le score ni le GW d'un adversaire. Un adversaire n'a qu'un nom, un siège
  et, s'il joue l'un de mes decks prêté, ce deck (P4).
- **Tournoi** (3.1, 3.7.5) : au moins trois rondes préliminaires (repère, pas
  contrainte), puis une finale à **cinq**, facultative sous 8 joueurs. Classement
  des préliminaires par GW, VP, puis TP (l'outil s'arrête aux VP). Vainqueur : le
  plus de VP en finale seulement ; les autres finalistes sont deuxièmes ex aequo,
  mais l'outil accepte un classement saisi de 2 à 5.
- **Mono-deck** : toutes mes participations d'un tournoi mono-deck, finale
  comprise, référencent le **même** deck, « mes » désignant le joueur `is_me` du
  compte propriétaire du tournoi (Lot 6). Un deck prêté à un adversaire n'entre
  pas dans le contrôle.
- **Multi-deck** (3.1.5) : deck libre par ronde, **interdit** en championnat
  national, Grand Prix et championnat continental. Pas de limite à 12 joueurs.
- **Deck de finale en multi-deck** (3.1.5a), selon la règle annoncée par
  l'organisateur : **meilleur deck** = deck de ma meilleure ronde préliminaire,
  comparée par GW puis VP (le TP n'étant pas suivi, tous les decks à égalité sur
  GW et VP sont admis, comme l'est l'issue d'un tirage au sort) ; **choix libre** =
  n'importe quel deck de mes préliminaires. Règle non annoncée, ou aucune
  préliminaire avec deck : rien à contrôler. Une saisie incomplète ne fait
  jamais refuser : en choix libre, une ronde sans deck rend le contrôle
  impossible ; en meilleur deck, une ronde sans VP peut être la meilleure (son
  deck est admis), et une ronde sans deck qui pourrait égaler la meilleure rend
  le contrôle impossible. Le contrôle peut être plus permissif que le
  règlement, jamais plus strict.
- **Classement final saisi** : au plus le nombre de joueurs du tournoi ; de 1 à 5
  si j'ai joué la finale ; 1 si j'y ai le GW (le GW de finale implique la
  victoire). L'inverse ne se contrôle pas : on gagne une finale sans GW avec
  1,5 VP seul en tête. Le contrôle se rejoue quand la finale change.
- **Table** : exactement une ligne « Moi », joueurs et sièges distincts, au plus
  `player_count` lignes et sièges ; à contrôler une fois les joueurs résolus.

## Forme d'implémentation

Fonctions **pures et testables**, indépendantes du transport HTTP, réutilisées
par le backend et couvertes par `qa-tests`. Tout vit dans
`backend/app/services/vtes_rules.py`.

Légalité (Lot 2) : `deck_issues`, `deck_is_legal`, `group_issues`,
`banned_cards`, `not_yet_legal_cards`, `card_label` ; les cartes y circulent en
libellés déjà formés (« Theo Bell (G2, Adv) »), un nom seul ne désignant pas une
carte de crypt.

Cartes seules (lot Chercher, étape A1, tests dans `backend/tests/test_vtes_rules_catalog.py`
sur trois tables de cas de `backend/tests/fixtures/`) :

```python
class CardLegality(NamedTuple): banned: bool; not_yet_legal: bool  # ne s'excluent pas
def card_legality(banned_on: date | None, legal_from: date | None, on: date) -> CardLegality: ...
def crypt_sect(card_text: str | None, *, imbued: bool) -> str | None: ...
def library_requirement(raw: str | None) -> LibraryRequirement: ...
```

- `card_legality` donne deux booléens et non un verdict unique : *Playing for
  Keeps*, bannie le 1995-11-01 et légale à partir du 1996-01-14, est les deux à
  la fois entre ces dates. `banned_cards` et `not_yet_legal_cards` passent par
  les mêmes prédicats. Table `card_legality_cases.json`, lue aussi par vitest
  (`cardLegality`, jumelle TypeScript de `frontend/src/offline/vtes/`).
- `crypt_sect` lit le premier mot du texte (le second après « Advanced, »),
  comme VDB ; un *imbued* est « Imbued ». Un premier mot inconnu rend `None`,
  que l'import signale sans deviner. Un *advanced* fusionné qui change de secte
  garde celle de sa face. Table `crypt_sect_cases.json`.
- `library_requirement` découpe la colonne `Requirement` de `vteslibmeta.csv`
  (vtescsv). Un titre implique sa secte (`TITLE_SECTS`, celle de VDB sauf
  « bishop », titre du Sabbat ici) ; une exclusion (« non-anarch ») exige
  toute autre secte de vampire et restreint une secte exigée par ailleurs ;
  Black Hand, Seraph et les valeurs inconnues restent brutes. Table
  `library_requirement_cases.json`.

Ces deux dernières sont lues côté serveur seulement (à l'import pour la secte, à
chaque sortie de `GET /cartes` pour l'exigence) : le client compare des listes
et n'a pas de jumelle.

Score et tournoi (Lot 7, livrées à l'étape A2, tests dans
`backend/tests/test_vtes_rules_play.py`) :

```python
GAME_WIN_MINIMUM_VP = 2.0  # constante nommée : une évolution du règlement ne touche qu'une ligne
VP_STEP = 0.5
FINAL_TABLE_SIZE = 5
MULTI_DECK_FORBIDDEN_TIERS: frozenset[EventTier]

@dataclass(frozen=True)
class RoundResult: deck_id: int | None; victory_points: float | None; game_win: bool | None
@dataclass(frozen=True)
class TableLine: player_id: int; is_me: bool; seat: int | None
@dataclass(frozen=True)
class TournamentTally:  # mon bilan (A12)
    preliminary_game_wins: int; preliminary_victory_points: float; rounds_played: int
    final_victory_points: float | None; final_game_win: bool | None

def vp_issues(player_count: int, vp: float | None) -> list[str]: ...
def certain_game_win(player_count: int, vp: float | None, minimum: float = GAME_WIN_MINIMUM_VP) -> bool | None: ...
def game_win_issues(player_count: int, vp: float | None, declared: bool | None) -> list[str]: ...
def resolved_game_win(player_count: int, vp: float | None, declared: bool | None) -> bool | None: ...
def round_issues(round_type: RoundType, in_tournament: bool, round_number: int | None, round_count: int | None = None) -> list[str]: ...
def table_issues(player_count: int, lines: Iterable[TableLine]) -> list[str]: ...
def date_range_issues(start_date: date, end_date: date | None) -> list[str]: ...
def mono_deck_issues(deck_ids: Iterable[int | None], labels: Mapping[int, str] | None = None) -> list[str]: ...
def multi_deck_tier_issues(deck_policy: DeckPolicy, event_tier: EventTier) -> list[str]: ...
def final_deck_rule_issues(deck_policy: DeckPolicy, rule: FinalDeckRule | None) -> list[str]: ...
def admissible_final_decks(rule: FinalDeckRule | None, preliminaries: Iterable[RoundResult]) -> set[int] | None: ...
def final_deck_issues(rule: FinalDeckRule | None, preliminaries: Iterable[RoundResult], final_deck_id: int | None, labels: Mapping[int, str] | None = None) -> list[str]: ...
def ranking_issues(my_ranking: int | None, player_count: int | None, played_final: bool, final_game_win: bool | None) -> list[str]: ...
def tournament_summary(preliminaries: Iterable[RoundResult], final: RoundResult | None) -> TournamentTally: ...
```

La table de cas de `certain_game_win` vit dans
`backend/tests/fixtures/certain_game_win_cases.json`, partagée avec le test de
`certainGameWin` côté TypeScript.

Un ensemble vide et `None` ne disent pas la même chose : `None` = rien de
contrôlable, ensemble vide = aucun deck admis.

Ces règles s'appliquent **au service**, à la création comme à la modification,
jamais dans un `model_validator` de schéma : par `/sync`, un refus du schéma
fait échouer le lot entier en 422, sans verdict (décision du 2026-10-29).

## À ne pas faire

- Coder une règle « [à confirmer] » comme certaine.
- Calculer des TP ou demander une place à la table (P7).
- Dupliquer ces règles dans le front : le front affiche, le back valide. **Seule
  exception** (A14 du plan du Lot 7) : `certainGameWin`, portée dans
  `frontend/src/offline/vtes/` pour cocher le GW hors ligne, testée sur la même
  table de cas que `certain_game_win`. Le client suggère, le serveur tranche.
  Le lot Chercher en ajoute une seconde, `cardLegality`, pour filtrer le
  catalogue hors ligne : elle lit `card_legality_cases.json`, comme la fonction
  Python. Le Lot 15 (D2) en ajoute une troisième, `deckLegality`
  (`frontend/src/offline/vtes/deckLegality.ts`), jumelle de `_legality_fields`
  et `deck_issues` pour l'accueil, sur `deck_legality_cases.json` ; sans
  détails du catalogue, son verdict est « indisponible », jamais « légal ».
