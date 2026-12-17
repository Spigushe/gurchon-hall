"""Prêts de cartes : `/prets` et `loan.*` de `/sync` (Lot 14b, v2.5).

**Étape A1 : stubs.** Les routes (`app.routers.loans`) et `/sync`
(`app.services.sync`) appellent déjà ces fonctions, qui lèvent
`NotImplementedError` jusqu'à l'étape B1. Les tests de la table de cas
(`tests/test_lot14b_loans.py`) sont écrits contre elles, en échec attendu strict
(`PENDING_B1`). La conception est dans `docs/lots/14b-prets/plan.md`
(« Décisions de conception (A1) », « Table de cas ») ; les docstrings ci-dessous
fixent l'ordre des contrôles.

Ce que B1 écrit ici, outre les six fonctions :

* `lent_from_inventory(db, user_id, inventory_id, card_id, language_code,
  card_set_id, *, excluding_loan_id=None) -> int` : les exemplaires non rendus
  des lignes prêtées **depuis ce rangement** (`loan_line.inventory_id`), que
  `stock.allocated_real` ajoute à ce que prennent les decks (C5). Les lignes
  prêtées depuis un deck n'y entrent pas : leurs exemplaires sont déjà comptés
  dans le deck (D12) ;
* `lent_from_deck(db, user_id, deck_id, card_id, language_code, card_set_id,
  *, excluding_loan_id=None) -> int` : les exemplaires non rendus prêtés depuis
  la ligne de ce deck, bornés par ses exemplaires réels (C6) ;
* `release_beyond_deck_line(db, user_id, deck, card_id, language_code,
  card_set_id) -> None` : appelée par toute écriture qui baisse les exemplaires
  réels d'une ligne de deck (`decks.update_card`, `remove_card`,
  `reprint_card`, `delete_deck` pour toutes ses lignes) ; si la ligne n'en a
  plus assez pour ses exemplaires prêtés, le surplus passe sur une ligne du
  même prêt prise dans le rangement d'où le deck puise, créée ou augmentée,
  les lignes les plus récentes d'abord (D14, C7) ;
* `lent_deck_problems(db, user_id, deck_ids, tournament) -> list[str]` : D12
  pour les parties et les tournois, par `vtes_rules.lent_deck_issues` (C9) ;
  `games` l'appelle à la création et à la modification d'une partie de
  tournoi, `tournaments` quand le niveau ou les dates changent, et ce module à
  toute écriture qui allonge un prêt depuis un deck (C10).

Ailleurs : `stock.allocated_real` (C5), `players.delete_player` (409 tant qu'un
prêt désigne le joueur, `loan_count` de `PlayerRead`), `inventories.delete_inventory`
(les lignes prêtées depuis le rangement passent sur « Non rangé », comme ses
entrées, P6 du Lot 14), `account_export` (forme 5, `loans`, D10).

Portée par compte : tout prend `user_id`, sans valeur par défaut. Le prêt d'un
autre compte rend 404 avec le message d'un identifiant inconnu.
"""

from sqlalchemy.orm import Session

from app.schemas.loan import LoanCreate, LoanRead, LoanReturnCreate, LoanUpdate

PENDING_B1 = "Prêts pas encore livrés (Lot 14b, étape B1)."


def list_loans(db: Session, user_id: int) -> list[LoanRead]:
    """Tous les prêts du compte, lignes et retours compris : prêts sortants
    puis emprunts, et dans chaque sens ceux qui courent avant ceux qui sont
    rendus, par date de prêt décroissante puis identifiant (C12)."""
    raise NotImplementedError(PENDING_B1)


def get_loan(db: Session, user_id: int, loan_id: int) -> LoanRead:
    """Un prêt du compte ; 404 sinon."""
    raise NotImplementedError(PENDING_B1)


def create_loan(
    db: Session,
    user_id: int,
    payload: LoanCreate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Crée un prêt, d'un bloc. Contrôles, tous avant la première écriture :

    1. la personne (`refs.resolve_player`) : 404, `unresolved_client_ref`, 422
       pour une `client_ref` en ligne ; « Moi » : 422 (`InvalidRequestError`) ;
    2. les dates : `due_on` avant `lent_on`, ou un retour avant `lent_on` :
       422 ;
    3. chaque ligne : langue normalisée (`catalog.normalize_language_code`),
       langue puis impression (404) ; source : rangement résolu par compte
       (`inventories.resolve_ref`, « Non rangé » si omis pour un prêt
       sortant), deck résolu par compte (`refs.resolve_deck`, 404) puis non
       supprimé (409) ; deux lignes de même impression et de même source une
       fois résolues : 422 ;
    4. le prélèvement, sur l'état final : pour une ligne prise dans un
       rangement, ses exemplaires non rendus plus ce que prennent déjà les
       decks et les autres prêts ne dépassent pas l'entrée (409) ; pour une
       ligne prise dans un deck, ses exemplaires non rendus plus ceux déjà
       prêtés depuis la même ligne ne dépassent pas ses exemplaires réels
       (409) ; un emprunt ne prélève rien ;
    5. D12 à rebours : aucune partie enregistrée ne joue un deck source dans
       un tournoi de niveau interdit pendant que la ligne court (409).

    Puis écrit le prêt, ses lignes (`user_id` et `direction` recopiés) et
    leurs retours, valide (`commit_or_conflict`) et rend le prêt relu.
    """
    raise NotImplementedError(PENDING_B1)


def update_loan(
    db: Session,
    user_id: int,
    loan_id: int,
    payload: LoanUpdate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Modification partielle. Le prêt (404), puis les contrôles de
    `create_loan` sur l'état fusionné : personne si fournie, dates fusionnées
    (y compris les retours existants si seul `lent_on` change), et si `lines`
    est fourni, chaque ligne et le prélèvement **hors ce que ce prêt prélevait
    avant** (`excluding_loan_id`), D12 compris. `lines` remplace toutes les
    lignes et leurs retours ; sans `lines`, seuls les champs du prêt changent,
    mais un `lent_on` antidaté rejoue D12."""
    raise NotImplementedError(PENDING_B1)


def return_loan(
    db: Session,
    user_id: int,
    loan_id: int,
    payload: LoanReturnCreate,
    *,
    allow_client_ref: bool = False,
) -> LoanRead:
    """Ajoute un retour à chaque ligne désignée, d'un bloc.

    Le prêt (404) ; `returned_on` avant `lent_on` : 422 ; chaque ligne,
    désignée par son impression (langue normalisée) et sa source résolue
    (« Non rangé » si omise sur un prêt sortant) : 404 si le prêt n'a pas
    cette ligne, 409 si la quantité dépasse ce qui court encore. Un retour du
    même jour sur la même ligne est augmenté, sinon créé. Aucun contrôle D12 :
    un retour ne fait que raccourcir le prêt."""
    raise NotImplementedError(PENDING_B1)


def delete_loan(db: Session, user_id: int, loan_id: int) -> None:
    """Supprime le prêt, ses lignes et ses retours (D11) ; 404 sinon. Jamais
    refusé pour une règle : ce qu'il prélevait redevient libre."""
    raise NotImplementedError(PENDING_B1)
