"""Prêts de cartes : `/prets` et `loan.*` de `/sync` (Lot 14b, v2.5).

**Étape B1 : service.** Les routes (`app.routers.loans`) et `/sync`
(`app.services.sync`) appellent ces fonctions. La conception est dans
`docs/lots/14b-prets/plan.md` (« Décisions de conception (A1) », « Table de
cas »), les tests de la table de cas dans `tests/test_lot14b_loans.py` ; les
docstrings ci-dessous fixent l'ordre des contrôles.

Ce que ce module écrit, outre les six fonctions :

* `lent_from_inventory(db, user_id, inventory_id, card_id, language_code,
  card_set_id, *, excluding_loan_id=None) -> int` : les exemplaires non rendus
  des lignes prêtées **depuis ce rangement** (`loan_line.inventory_id`), que
  `stock.allocated_real` ajoute à ce que prennent les decks (C5). Les lignes
  prêtées depuis un deck n'y entrent pas : leurs exemplaires sont déjà comptés
  dans le deck (D12) ;
* `lent_from_deck(db, user_id, deck_id, card_id, language_code, card_set_id,
  *, excluding_loan_id=None) -> int` : les exemplaires non rendus prêtés depuis
  la ligne de ce deck, que l'invariant de C6 borne par ses exemplaires réels ;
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

**Étape B2 (D19, D20, D21, D22 ; C19 à C27 du plan).** Une ligne d'emprunt
peut servir un deck (`loan_line.deck_id` sur une ligne `in`), à la place de
proxies de la même impression :

* `borrowed_in_deck(db, user_id, deck_id, card_id, language_code, card_set_id,
  *, excluding_loan_id=None) -> int` : les exemplaires non rendus des lignes
  d'emprunt qui servent cette ligne de deck ;
* `borrowed_in_inventory_decks(db, user_id, inventory_id, card_id,
  language_code, card_set_id, *, excluding_deck_id=None) -> int` : la même
  somme sur les decks vivants qui puisent dans ce rangement, que
  `stock.allocated_real` retire de ce que prennent les decks (C20) ;
* `proxy_deck_problems(db, user_id, deck_ids, tournament) -> list[str]` : D20
  pour les parties et les tournois, par `vtes_rules.proxy_deck_issues` (C25,
  C26), sauf pour un tournoi déjà terminé (D22).

L'entrée d'un emprunt dans un deck baisse `proxy_quantity` de la ligne du deck
(`create_loan`, `update_loan`), sa sortie la remonte (`return_loan`,
`update_loan`, `delete_loan`, jamais refusée) et rend `proxy_allowed` d'office
(D21) ; `release_beyond_deck_line` fait d'abord sortir du deck les empruntés
que la ligne ne tient plus (C23). La carte empruntée compte comme **réelle**
pour le retrait de l'autorisation du Lot 17 (D21, qui remplace C22) : l'entrée
passe par la même décision que toute écriture de ligne
(`decks._status_before_write`, `_drop_proxy_on_completion`, donc la veille de
`/sync`).

Ailleurs : `stock.allocated_real` (C5), `players.delete_player` (409 tant qu'un
prêt désigne le joueur, `loan_count` de `PlayerRead`), `inventories.delete_inventory`
(les lignes prêtées depuis le rangement passent sur « Non rangé », comme ses
entrées, P6 du Lot 14), `account_export` (forme 5, `loans`, D10).

Portée par compte : tout prend `user_id`, sans valeur par défaut. Le prêt d'un
autre compte rend 404 avec le message d'un identifiant inconnu.

Dépendances : `app.services.stock` et `app.services.decks` importent ce module
(C5) ; ce module n'importe `stock` et `decks` que dans les fonctions qui en ont
besoin, pour ne pas fermer le cycle à l'import. Il n'importe pas
`play_checks`, qui l'importe.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Card,
    CardCopy,
    CardSet,
    Deck,
    DeckCard,
    DeletedDeckCard,
    Game,
    Inventory,
    Loan,
    LoanLine,
    LoanReturn,
    Participation,
    Player,
    Tournament,
)
from app.models.base import utcnow
from app.models.enums import InventoryKind, LoanDirection
from app.schemas.catalog import CardSummary
from app.schemas.loan import (
    LoanCreate,
    LoanLineRead,
    LoanLineWrite,
    LoanRead,
    LoanReturnCreate,
    LoanReturnLine,
    LoanReturnRead,
    LoanUpdate,
)
from app.schemas.refs import PlayerRef
from app.services import catalog, inventories, refs, vtes_rules
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict

# --------------------------------------------------------------------------
# Sommes : ce que les prêts prélèvent
# --------------------------------------------------------------------------


def _returned_quantity():
    """Sous-requête corrélée : exemplaires déjà rendus d'une ligne."""
    return (
        select(func.coalesce(func.sum(LoanReturn.quantity), 0))
        .where(LoanReturn.loan_line_id == LoanLine.id)
        .correlate(LoanLine)
        .scalar_subquery()
    )


def _outstanding_sum(
    db: Session,
    user_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    source,
    excluding_loan_id: int | None,
) -> int:
    """Exemplaires non rendus des lignes du compte pour cette impression et
    cette source (condition sur `LoanLine`)."""
    stmt = select(
        func.coalesce(func.sum(LoanLine.quantity - _returned_quantity()), 0)
    ).where(
        LoanLine.user_id == user_id,
        LoanLine.card_id == card_id,
        LoanLine.language_code == language_code,
        LoanLine.card_set_id == card_set_id,
        source,
    )
    if excluding_loan_id is not None:
        stmt = stmt.where(LoanLine.loan_id != excluding_loan_id)
    return int(db.scalar(stmt))


def lent_from_inventory(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Exemplaires non rendus des lignes prêtées depuis ce rangement (C5)."""
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        LoanLine.inventory_id == inventory_id,
        excluding_loan_id,
    )


def lent_from_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Exemplaires non rendus prêtés depuis la ligne de ce deck (C6)."""
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        and_(LoanLine.deck_id == deck_id, LoanLine.direction == LoanDirection.OUT),
        excluding_loan_id,
    )


# --------------------------------------------------------------------------
# D14 : une ligne de deck qui baisse sous ses exemplaires prêtés
# --------------------------------------------------------------------------


def _key_conditions(
    user_id: int, card_id: int, language_code: str, card_set_id: int
) -> tuple:
    return (
        LoanLine.user_id == user_id,
        LoanLine.card_id == card_id,
        LoanLine.language_code == language_code,
        LoanLine.card_set_id == card_set_id,
    )


def _move_to_inventory(
    db: Session, line: LoanLine, quantity: int, inventory_id: int
) -> None:
    """Passe `quantity` exemplaires non rendus de `line` sur la ligne du même
    prêt tirée de ce rangement, créée ou augmentée ; `line` baisse d'autant et
    disparaît si elle ne garde rien (ses retours, eux, restent sur elle)."""
    target = db.scalar(
        select(LoanLine).where(
            LoanLine.loan_id == line.loan_id,
            LoanLine.user_id == line.user_id,
            LoanLine.card_id == line.card_id,
            LoanLine.language_code == line.language_code,
            LoanLine.card_set_id == line.card_set_id,
            LoanLine.inventory_id == inventory_id,
        )
    )
    if target is None:
        db.add(
            LoanLine(
                loan_id=line.loan_id,
                user_id=line.user_id,
                direction=line.direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=quantity,
                inventory_id=inventory_id,
            )
        )
    else:
        target.quantity += quantity
    line.quantity -= quantity
    if line.quantity == 0:
        db.delete(line)
    db.flush()


def _move_off_deck(db: Session, line: LoanLine, quantity: int) -> None:
    """Passe `quantity` exemplaires non rendus d'une ligne d'emprunt qui sert un
    deck sur la ligne du même emprunt sans deck, créée ou augmentée ; `line`
    baisse d'autant et disparaît si elle ne garde rien (ses retours restent sur
    elle, C23)."""
    target = db.scalar(
        select(LoanLine).where(
            LoanLine.loan_id == line.loan_id,
            LoanLine.user_id == line.user_id,
            LoanLine.card_id == line.card_id,
            LoanLine.language_code == line.language_code,
            LoanLine.card_set_id == line.card_set_id,
            LoanLine.inventory_id.is_(None),
            LoanLine.deck_id.is_(None),
        )
    )
    if target is None:
        db.add(
            LoanLine(
                loan_id=line.loan_id,
                user_id=line.user_id,
                direction=line.direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=quantity,
            )
        )
    else:
        target.quantity += quantity
    line.quantity -= quantity
    if line.quantity == 0:
        db.delete(line)
    db.flush()


def _recent_first(
    db: Session,
    user_id: int,
    deck: Deck,
    key: tuple[int, str, int],
    direction: LoanDirection,
) -> list[LoanLine]:
    """Les lignes de prêt de ce sens qui touchent ce deck pour cette impression,
    les plus récentes d'abord (date du prêt décroissante, puis identifiant)."""
    return list(
        db.scalars(
            select(LoanLine)
            .join(
                Loan,
                and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id),
            )
            .where(
                *_key_conditions(user_id, *key),
                LoanLine.deck_id == deck.id,
                LoanLine.direction == direction,
            )
            .options(selectinload(LoanLine.returns))
            .order_by(Loan.lent_on.desc(), Loan.id.desc(), LoanLine.id.desc())
        ).all()
    )


def _release_surplus(
    db: Session,
    user_id: int,
    deck: Deck,
    key: tuple[int, str, int],
    direction: LoanDirection,
    surplus: int,
) -> None:
    """Fait partir `surplus` exemplaires non rendus des lignes de ce sens, les
    plus récentes d'abord : sur le rangement du deck pour un prêt sortant
    (D14), hors du deck pour un emprunt (C23)."""
    for candidate in _recent_first(db, user_id, deck, key, direction):
        if surplus == 0:
            break
        moved = min(_outstanding(candidate), surplus)
        if moved == 0:
            continue
        loan_id = candidate.loan_id
        if direction is LoanDirection.OUT:
            _move_to_inventory(db, candidate, moved, deck.inventory_id)
        else:
            _move_off_deck(db, candidate, moved)
        db.get(Loan, loan_id).updated_at = utcnow()
        surplus -= moved


def release_beyond_deck_line(
    db: Session,
    user_id: int,
    deck: Deck,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    """Fait partir de la ligne du deck les exemplaires empruntés puis prêtés
    qu'elle ne couvre plus (C23, D14, C7).

    À appeler après la modification de la ligne (ou sa suppression) et avant le
    commit. Deux passes, dans cet ordre, sur la ligne après l'écriture
    (`real = quantity - proxy_quantity`, 0 si elle a disparu) :

    1. les empruntés d'abord gardent leur place : si les exemplaires non rendus
       des lignes d'emprunt qui servent cette ligne (`borrowed_in_deck`)
       dépassent `real`, le surplus quitte le deck, sur une ligne du même
       emprunt sans deck, créée ou augmentée, les emprunts les plus récents
       d'abord ; ses retours restent sur la ligne d'origine. Aucun proxy n'est
       remis : c'est la ligne du deck elle-même qui a baissé ;
    2. puis D14, contre les réels **possédés** (`real - empruntés restants`) :
       les lignes prêtées depuis le deck cèdent le surplus sur une ligne du même
       prêt tirée du rangement du deck, les plus récentes d'abord.

    Seuls les exemplaires non rendus se déplacent. Ne valide pas.
    """
    key = (card_id, language_code, card_set_id)
    borrowed = borrowed_in_deck(db, user_id, deck.id, *key)
    lent = lent_from_deck(db, user_id, deck.id, *key)
    if borrowed == 0 and lent == 0:
        return
    db.flush()
    line = db.scalar(
        select(DeckCard).where(
            DeckCard.deck_id == deck.id,
            DeckCard.user_id == user_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
    )
    real = 0 if line is None else line.quantity - line.proxy_quantity
    if borrowed > real:
        _release_surplus(db, user_id, deck, key, LoanDirection.IN, borrowed - real)
        borrowed = real
    surplus = lent - (real - borrowed)
    if surplus > 0:
        _release_surplus(db, user_id, deck, key, LoanDirection.OUT, surplus)


# --------------------------------------------------------------------------
# D12 : un deck à carte prêtée, en championnat
# --------------------------------------------------------------------------


def _outstanding(line: LoanLine) -> int:
    return line.quantity - sum(returned.quantity for returned in line.returns)


def _lent_copies_by_deck(
    db: Session, user_id: int, deck_ids: set[int]
) -> dict[int, list[vtes_rules.LentCopies]]:
    """Les lignes de prêt tirées de ces decks, rendues ou non, avec leurs
    retours (les emprunts qui servent un deck n'en font pas partie : D19)."""
    rows = db.execute(
        select(LoanLine, Loan.lent_on)
        .join(
            Loan, and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)
        )
        .where(
            LoanLine.user_id == user_id,
            LoanLine.deck_id.in_(deck_ids),
            LoanLine.direction == LoanDirection.OUT,
        )
        .options(selectinload(LoanLine.returns))
    )
    lent: dict[int, list[vtes_rules.LentCopies]] = {ident: [] for ident in deck_ids}
    for line, lent_on in rows:
        lent[line.deck_id].append(
            vtes_rules.LentCopies(
                lent_on,
                line.quantity,
                tuple((r.returned_on, r.quantity) for r in line.returns),
            )
        )
    return lent


def _deck_labels(db: Session, user_id: int, deck_ids: set[int]) -> dict[int, str]:
    decks = db.scalars(
        select(Deck).where(Deck.user_id == user_id, Deck.id.in_(deck_ids))
    )
    return {deck.id: f"{deck.name}#{deck.discriminator}" for deck in decks}


def borrowed_in_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_loan_id: int | None = None,
) -> int:
    """Exemplaires non rendus des lignes d'emprunt qui servent la ligne de ce
    deck pour cette impression (D19, C20) ; `excluding_loan_id` écarte un
    emprunt qu'on s'apprête à réécrire.

    La ligne du deck les compte parmi ses réels (`quantity - proxy_quantity`)
    sans les prendre à la collection : ses réels possédés, ce qu'elle prélève
    dans le rangement du deck et ce qu'elle peut prêter (C6), sont
    `quantity - proxy_quantity - borrowed_in_deck`.
    """
    return _outstanding_sum(
        db,
        user_id,
        card_id,
        language_code,
        card_set_id,
        and_(LoanLine.deck_id == deck_id, LoanLine.direction == LoanDirection.IN),
        excluding_loan_id,
    )


def borrowed_in_inventory_decks(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_deck_id: int | None = None,
) -> int:
    """Exemplaires non rendus des lignes d'emprunt qui servent les decks vivants
    du compte puisant dans ce rangement, pour cette impression (D19, C20).

    `stock.allocated_real` les retire de la somme des réels des decks : une
    carte empruntée ne prélève rien dans la collection. `excluding_deck_id`
    suit celui de `allocated_real`.
    """
    stmt = (
        select(func.coalesce(func.sum(LoanLine.quantity - _returned_quantity()), 0))
        .select_from(LoanLine)
        .join(
            Deck,
            and_(Deck.id == LoanLine.deck_id, Deck.user_id == LoanLine.user_id),
        )
        .where(
            *_key_conditions(user_id, card_id, language_code, card_set_id),
            LoanLine.direction == LoanDirection.IN,
            Deck.inventory_id == inventory_id,
        )
    )
    if excluding_deck_id is not None:
        stmt = stmt.where(Deck.id != excluding_deck_id)
    return int(db.scalar(stmt))


def _today() -> date:
    """Le jour UTC du serveur (D22) ; seule fonction à remplacer dans un test."""
    return datetime.now(UTC).date()


def _proxy_lines(
    db: Session, user_id: int, deck: Deck
) -> list[vtes_rules.DeckProxyLine]:
    """Les lignes d'un deck pour D20, dans leur état courant : vivantes, ou
    figées pour un deck supprimé, chacune avec les lignes d'emprunt, rendues ou
    non, qui la servent ou l'ont servie (C25)."""
    line_type = DeletedDeckCard if deck.deleted_at is not None else DeckCard
    rows = db.execute(
        select(LoanLine, Loan.lent_on)
        .join(
            Loan, and_(Loan.id == LoanLine.loan_id, Loan.user_id == LoanLine.user_id)
        )
        .where(
            LoanLine.user_id == user_id,
            LoanLine.deck_id == deck.id,
            LoanLine.direction == LoanDirection.IN,
        )
        .options(selectinload(LoanLine.returns))
    )
    borrowed: dict[tuple, list[vtes_rules.BorrowedCopies]] = {}
    for line, lent_on in rows:
        copies = vtes_rules.BorrowedCopies(
            lent_on,
            line.quantity,
            tuple((r.returned_on, r.quantity) for r in line.returns),
        )
        key = (line.card_id, line.language_code, line.card_set_id)
        borrowed.setdefault(key, []).append(copies)
    return [
        vtes_rules.DeckProxyLine(
            row.proxy_quantity,
            tuple(borrowed.get((row.card_id, row.language_code, row.card_set_id), ())),
        )
        for row in db.scalars(select(line_type).where(line_type.deck_id == deck.id))
    ]


def tournament_is_over(tournament) -> bool:
    """Un tournoi est terminé quand son dernier jour (`end_date`, à défaut
    `start_date`) est strictement avant le jour UTC du serveur (D22)."""
    last = tournament.end_date or tournament.start_date
    return last < _today()


def proxy_deck_problems(
    db: Session, user_id: int, deck_ids, tournament
) -> list[str]:
    """D20 pour ces decks et ce tournoi (C25, C26) : un message par deck qui
    joue un proxy pendant le tournoi, `[]` hors des trois niveaux de
    championnat (`vtes_rules.PROXY_FORBIDDEN_TIERS`) et pour un tournoi déjà
    terminé (D22 : pas de contrôle rétroactif, l'état actuel du deck ne dit rien
    de ce qu'il était alors).

    `tournament` porte `event_tier`, `start_date` et `end_date`, comme pour
    `lent_deck_problems`. Chaque deck se lit dans son **état courant** : ses
    lignes vivantes (figées dans `deleted_deck_card` pour un deck supprimé),
    chacune en `vtes_rules.DeckProxyLine` avec ses lignes d'emprunt, rendues
    ou non, de même deck et même impression (`BorrowedCopies` : `lent_on` du
    prêt, quantité, retours). Les lignes d'emprunt qu'un deck supprimé a
    laissées sur son deck d'origine (leurs retours) comptent comme les autres.
    `play_checks.proxy_problems` l'appelle.
    """
    ids = {ident for ident in deck_ids if ident is not None}
    if not ids or tournament.event_tier not in vtes_rules.PROXY_FORBIDDEN_TIERS:
        return []
    if tournament_is_over(tournament):
        return []
    decks = db.scalars(select(Deck).where(Deck.user_id == user_id, Deck.id.in_(ids)))
    problems = []
    for deck in sorted(decks, key=lambda found: found.id):
        problems += vtes_rules.proxy_deck_issues(
            tournament.event_tier,
            tournament.start_date,
            tournament.end_date,
            _proxy_lines(db, user_id, deck),
            f"{deck.name}#{deck.discriminator}",
        )
    return problems


def lent_deck_problems(
    db: Session, user_id: int, deck_ids, tournament
) -> list[str]:
    """D12 pour ces decks et ce tournoi : un message par deck dont une ligne
    prêtée court pendant le tournoi, `[]` hors des trois niveaux de championnat.

    `tournament` porte `event_tier`, `start_date` et `end_date` : un
    `Tournament` ou l'état fusionné d'une écriture (`TournamentState`).
    """
    ids = {ident for ident in deck_ids if ident is not None}
    if not ids or tournament.event_tier not in vtes_rules.LENT_DECK_FORBIDDEN_TIERS:
        return []
    lent = _lent_copies_by_deck(db, user_id, ids)
    labels = _deck_labels(db, user_id, ids)
    problems = []
    for deck_id in sorted(ids):
        problems += vtes_rules.lent_deck_issues(
            tournament.event_tier,
            tournament.start_date,
            tournament.end_date,
            lent[deck_id],
            labels.get(deck_id, f"Le deck {deck_id}"),
        )
    return problems


def _championships_played(
    db: Session, user_id: int, deck_id: int
) -> list[Tournament]:
    """Les tournois de niveau interdit où **ma** ligne joue ce deck."""
    return list(
        db.scalars(
            select(Tournament)
            .join(Game, Game.tournament_id == Tournament.id)
            .join(
                Participation,
                and_(
                    Participation.game_id == Game.id,
                    Participation.user_id == Game.user_id,
                ),
            )
            .join(
                Player,
                and_(
                    Player.id == Participation.player_id,
                    Player.user_id == Participation.user_id,
                ),
            )
            .where(
                Game.user_id == user_id,
                Participation.deck_id == deck_id,
                Player.is_me.is_(True),
                Tournament.event_tier.in_(vtes_rules.LENT_DECK_FORBIDDEN_TIERS),
            )
            .distinct()
            .order_by(Tournament.start_date, Tournament.id)
        )
    )


def _check_recorded_games(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lent_on: date,
    lines: list[_Line],
) -> None:
    """D12 à rebours (C10) : aucune partie déjà enregistrée ne joue un deck
    source en championnat pendant que sa ligne court. 409 sinon, un motif par
    deck et par tournoi, qui compte les seules lignes du prêt écrit (C52). Un
    emprunt
    n'a pas de deck source : il ne contrôle rien (C26, pas de contrôle de D20 à
    rebours)."""
    if direction is LoanDirection.IN:
        return
    by_deck: dict[int, list[vtes_rules.LentCopies]] = {}
    for line in lines:
        if line.deck_id is not None:
            by_deck.setdefault(line.deck_id, []).append(
                vtes_rules.LentCopies(lent_on, line.quantity, line.returns)
            )
    if not by_deck:
        return
    labels = _deck_labels(db, user_id, set(by_deck))
    problems = []
    for deck_id, copies in by_deck.items():
        for tournament in _championships_played(db, user_id, deck_id):
            problems += [
                f"Tournoi « {tournament.name} » : {issue}"
                for issue in vtes_rules.lent_deck_issues(
                    tournament.event_tier,
                    tournament.start_date,
                    tournament.end_date,
                    copies,
                    labels.get(deck_id, f"Le deck {deck_id}"),
                )
            ]
    if problems:
        raise ConflictError("\n".join(problems))


# --------------------------------------------------------------------------
# Lignes résolues
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class _Line:
    """Une ligne de prêt dont toutes les désignations sont résolues."""

    card_id: int
    language_code: str
    card_set_id: int
    quantity: int
    inventory_id: int | None
    deck_id: int | None
    returns: tuple[tuple[date, int], ...]
    lost: bool = False
    """Ligne de `base_lines` dont la désignation ne mène à rien (D37)."""

    @property
    def returned(self) -> int:
        return sum(count for _, count in self.returns)

    @property
    def outstanding(self) -> int:
        return self.quantity - self.returned

    @property
    def identity(self) -> tuple:
        return (
            self.card_id,
            self.language_code,
            self.card_set_id,
            self.inventory_id,
            self.deck_id,
            self.lost,
        )


def _line_of_row(row: LoanLine) -> _Line:
    return _Line(
        row.card_id,
        row.language_code,
        row.card_set_id,
        row.quantity,
        row.inventory_id,
        row.deck_id,
        tuple((r.returned_on, r.quantity) for r in row.returns),
    )


def _resolve_source(
    db: Session,
    user_id: int,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> tuple[int | None, Deck | None]:
    """La source d'une ligne de prêt sortant : (rangement, deck), l'un des deux.
    « Non rangé » si rien n'est désigné ; 409 pour un deck supprimé sur une
    ligne qui a encore des exemplaires dehors. Une ligne entièrement rendue
    garde son deck supprimé, à la création comme à la modification."""
    where = ("body", "lines", index)
    if line.deck is not None:
        deck = refs.resolve_deck(
            db,
            user_id,
            line.deck,
            allow_client_ref=allow_client_ref,
            loc=(*where, "deck"),
        )
        outstanding = line.quantity - sum(r.quantity for r in line.returns)
        if deck.deleted_at is not None and outstanding > 0:
            raise ConflictError(
                f"Le deck {deck.name}#{deck.discriminator} est supprimé : il ne "
                "peut plus prêter de cartes."
            )
        return None, deck
    inventory_id = inventories.resolve_ref(
        db,
        user_id,
        line.inventory,
        allow_client_ref=allow_client_ref,
        loc=(*where, "inventory"),
    )
    return inventory_id, None


def _resolve_served_deck(
    db: Session,
    user_id: int,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> Deck | None:
    """Le deck qu'une ligne d'emprunt sert (D19), résolu par compte (404), ou
    `None`. Un rangement sur un emprunt : 422 (le schéma ne le voit pas à la
    modification, le sens n'étant pas dans le corps). Que le deck soit
    supprimé ou archivé ne se juge qu'à l'entrée d'exemplaires (C21)."""
    where = ("body", "lines", index)
    if line.inventory is not None:
        raise InvalidRequestError(
            f"ligne {index} : un emprunt ne se range dans aucun rangement ; il "
            "peut seulement servir un deck.",
            loc=(*where, "inventory"),
        )
    if line.deck is None:
        return None
    return refs.resolve_deck(
        db,
        user_id,
        line.deck,
        allow_client_ref=allow_client_ref,
        loc=(*where, "deck"),
    )


def _resolve_lines(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lines: list[LoanLineWrite],
    allow_client_ref: bool,
) -> list[_Line]:
    """Langue, impression et source de chaque ligne ; deux lignes identiques
    une fois résolues : 422."""
    resolved: list[_Line] = []
    seen: set[tuple] = set()
    for index, line in enumerate(lines):
        code = catalog.normalize_language_code(line.language_code)
        catalog.get_language(db, code)
        catalog.get_printing(db, line.card_id, line.card_set_id)
        if direction is LoanDirection.OUT:
            inventory_id, deck = _resolve_source(
                db, user_id, line, index, allow_client_ref
            )
        else:
            inventory_id, deck = None, _resolve_served_deck(
                db, user_id, line, index, allow_client_ref
            )
        item = _Line(
            line.card_id,
            code,
            line.card_set_id,
            line.quantity,
            inventory_id,
            None if deck is None else deck.id,
            tuple((r.returned_on, r.quantity) for r in line.returns),
        )
        if item.identity in seen:
            raise InvalidRequestError(
                f"ligne {index} : même carte, langue, extension et source qu'une "
                "ligne précédente (une fois les désignations résolues) ; "
                "additionner les quantités sur une seule ligne.",
                loc=("body", "lines", index),
            )
        seen.add(item.identity)
        resolved.append(item)
    return resolved


def _resolve_player(
    db: Session, user_id: int, ref: PlayerRef, allow_client_ref: bool
) -> Player:
    """La personne du carnet ; « Moi » ne prête pas à « Moi » (422)."""
    player = refs.resolve_player(db, user_id, ref, allow_client_ref=allow_client_ref)
    if player.is_me:
        raise InvalidRequestError(
            "On ne prête pas à « Moi » : choisir une autre personne du carnet.",
            loc=("body", "player"),
        )
    return player


def _check_dates(lent_on: date, due_on: date | None, lines: list[_Line]) -> None:
    """422 : date prévue ou retour avant le jour du prêt (règle du service, pas
    du schéma : un refus du schéma ferait échouer tout le lot de `/sync`)."""
    if due_on is not None and due_on < lent_on:
        raise InvalidRequestError(
            "La date de retour prévue précède le jour du prêt.",
            loc=("body", "due_on"),
        )
    for index, line in enumerate(lines):
        if any(returned_on < lent_on for returned_on, _ in line.returns):
            raise InvalidRequestError(
                "Un retour précède le jour du prêt.",
                loc=("body", "lines", index, "returns"),
            )


def _check_draw(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    lines: list[_Line],
    loan_id: int | None,
) -> None:
    """Le prélèvement sur l'état final (409), hors ce que ce prêt prélevait
    avant : rangement source assez libre, ligne de deck assez de réels
    possédés non prêtés (C20 : une carte empruntée ne se prête pas). Un
    emprunt ne prélève rien dans la collection ; ce qu'il prend aux proxies d'un
    deck se contrôle à part (`_check_borrowing`)."""
    from app.services import stock  # cycle : stock importe ce module (C5)

    if direction is LoanDirection.IN:
        return
    for line in lines:
        wanted = line.outstanding
        if wanted == 0:
            continue
        key = (line.card_id, line.language_code, line.card_set_id)
        if line.inventory_id is not None:
            copy = db.get(CardCopy, (user_id, line.inventory_id, *key))
            owned = 0 if copy is None else copy.quantity_owned
            taken = stock.allocated_real(
                db, user_id, line.inventory_id, *key, excluding_loan_id=loan_id
            )
            if wanted > owned - taken:
                raise ConflictError(
                    f"Exemplaires libres insuffisants : {wanted} à prêter, "
                    f"{max(owned - taken, 0)} libre(s) dans ce rangement sur "
                    f"{owned} possédé(s) (le reste est joué dans des decks ou "
                    "déjà prêté)."
                )
        elif line.deck_id is not None:
            deck_line = db.get(DeckCard, (line.deck_id, *key))
            possessed = 0
            if deck_line is not None:
                possessed = (
                    deck_line.quantity
                    - deck_line.proxy_quantity
                    - borrowed_in_deck(db, user_id, line.deck_id, *key)
                )
            already = lent_from_deck(
                db, user_id, line.deck_id, *key, excluding_loan_id=loan_id
            )
            if wanted + already > possessed:
                raise ConflictError(
                    f"Le deck n'a que {max(possessed - already, 0)} exemplaire(s) "
                    "réel(s) possédé(s) non prêté(s) de cette carte (une carte "
                    f"empruntée ne se prête pas) : {wanted} demandé(s)."
                )


# --------------------------------------------------------------------------
# D37 : un `loan.update` à base ne réécrit que ce que le geste a changé
# --------------------------------------------------------------------------

_LineKey = tuple  # `_Line.identity` : (carte, langue, extension, source, perdue)


def _value(line: _Line | None) -> tuple | None:
    """La valeur d'une ligne : quantité et retours, sans ordre ; `None` pour
    « pas de ligne »."""
    return None if line is None else (line.quantity, tuple(sorted(line.returns)))


def merge_loan_lines(
    base: list[_Line], target: list[_Line], current: list[_Line]
) -> tuple[list[_Line], list[_LineKey]]:
    """Fusion ligne à ligne de D37, sur des lignes résolues : (fusion, conflits).

    `base` est l'état d'où le client est parti, `target` ce qu'il veut,
    `current` l'état du serveur. Une ligne de même valeur dans `base` et
    `target` garde la version du serveur ; une ligne changée, ajoutée ou retirée
    prend celle de `target` si le serveur a encore celle de `base`, ou déjà
    celle de `target`. Une ligne que le serveur a seul est gardée. Une clé
    répétée dans `base`, ou une ligne de base perdue, est en conflit.

    La fusion suit l'ordre de `target` puis celui de `current` ; les conflits,
    l'ordre de première apparition dans `base` puis dans `target`. La fusion
    n'a de sens que sans conflit. Jumelle : `mergeLoanLines` (`loanDeck.ts`),
    sur `tests/fixtures/loan_merge_cases.json`.
    """
    before = {line.identity: line for line in base}
    wanted = {line.identity: line for line in target}
    server = {line.identity: line for line in current}
    seen = Counter(line.identity for line in base)
    kept: dict[_LineKey, _Line | None] = {}
    conflicts: list[_LineKey] = []
    for key in dict.fromkeys([*before, *wanted]):
        old, new, now = before.get(key), wanted.get(key), server.get(key)
        broken = seen[key] > 1 or (old is not None and old.lost)
        if not broken and _value(old) == _value(new):
            kept[key] = now
        elif not broken and _value(now) in (_value(old), _value(new)):
            kept[key] = new
        else:
            conflicts.append(key)
    merged = [line for key in wanted if (line := kept.get(key)) is not None]
    merged += [line for key, line in server.items() if key not in {*before, *wanted}]
    return merged, conflicts


def _base_line(
    db: Session,
    user_id: int,
    direction: LoanDirection,
    line: LoanLineWrite,
    index: int,
    allow_client_ref: bool,
) -> _Line:
    """Une ligne de `base_lines` résolue. Elle décrit un état et ne demande
    rien : aucun contrôle du catalogue, ni refus d'un deck supprimé. Une
    désignation qui ne mène à rien (ou un rangement sur un emprunt) la rend
    `lost`, au lieu d'un 404."""
    where = ("body", "base_lines", index)
    inventory_id = deck_id = None
    lost = direction is LoanDirection.IN and line.inventory is not None
    try:
        if lost:
            pass
        elif line.deck is not None:
            deck_id = refs.resolve_deck(
                db,
                user_id,
                line.deck,
                allow_client_ref=allow_client_ref,
                loc=(*where, "deck"),
            ).id
        elif direction is LoanDirection.OUT:
            inventory_id = inventories.resolve_ref(
                db,
                user_id,
                line.inventory,
                allow_client_ref=allow_client_ref,
                loc=(*where, "inventory"),
            )
    except (NotFoundError, refs.UnresolvedClientRef):
        lost = True
    return _Line(
        line.card_id,
        catalog.normalize_language_code(line.language_code),
        line.card_set_id,
        line.quantity,
        inventory_id,
        deck_id,
        tuple((r.returned_on, r.quantity) for r in line.returns),
        lost,
    )


def _source_label(db: Session, user_id: int, key: _LineKey) -> str:
    inventory_id, deck_id, lost = key[3:]
    if lost:
        return "source introuvable"
    if deck_id is not None:
        return f"deck {_deck_labels(db, user_id, {deck_id})[deck_id]}"
    if inventory_id is None:
        return "sans deck"
    inventory = db.get(Inventory, inventory_id)
    if inventory.kind is InventoryKind.UNSORTED:
        return "Non rangé"
    return f"rangement {inventory.name}"


def _changed_label(db: Session, user_id: int, key: _LineKey) -> str:
    """« {carte} ({langue} · {extension}), {source} » ; la base n'étant pas
    contrôlée au catalogue, une carte ou une extension inconnue se dit par son
    identifiant."""
    card_id, code, card_set_id = key[:3]
    card = db.get(Card, card_id)
    card_set = db.get(CardSet, card_set_id)
    name = f"carte {card_id}" if card is None else card.name
    abbrev = f"extension {card_set_id}" if card_set is None else card_set.abbrev
    return f"{name} ({code} · {abbrev}), {_source_label(db, user_id, key)}"


def _loan_changed(db: Session, user_id: int, keys: list[_LineKey]) -> ConflictError:
    """Le refus de D37, sans saut de ligne (C49)."""
    labels = " ; ".join(_changed_label(db, user_id, key) for key in keys)
    head = "Ligne qui a changé" if len(keys) == 1 else "Lignes qui ont changé"
    return ConflictError(
        "Ce prêt a changé depuis que cette modification a été préparée, par "
        f"exemple par un retour saisi sur un autre appareil. {head} : {labels}. "
        "Rien n'est écrit : relire le prêt dans « Mes prêts » et refaire la "
        "modification."
    )


def _lines_after_update(
    db: Session,
    user_id: int,
    loan: Loan,
    payload: LoanUpdate,
    allow_client_ref: bool,
) -> list[_Line]:
    """Les lignes du prêt après la modification : inchangées sans `lines`,
    `lines` sans `base_lines`, leur fusion avec celles du serveur sinon (409 sur
    un conflit, ou si la fusion ne laisserait aucune ligne)."""
    current = [_line_of_row(row) for row in loan.lines]
    if "lines" not in payload.model_fields_set:
        return current
    target = _resolve_lines(
        db, user_id, loan.direction, payload.lines, allow_client_ref
    )
    if "base_lines" not in payload.model_fields_set:
        return target
    base = [
        _base_line(db, user_id, loan.direction, line, index, allow_client_ref)
        for index, line in enumerate(payload.base_lines)
    ]
    merged, conflicts = merge_loan_lines(base, target, current)
    if not merged:
        # Un prêt sans ligne n'existe pas : les lignes parties ailleurs refusent.
        server = {line.identity for line in current}
        conflicts = conflicts or [
            line.identity for line in base if line.identity not in server
        ]
    if conflicts:
        raise _loan_changed(db, user_id, conflicts)
    return merged


# --------------------------------------------------------------------------
# D19, D21 : une carte empruntée tient la place d'un proxy dans un deck
# --------------------------------------------------------------------------

_DeckKey = tuple[int, int, str, int]  # (deck, carte, langue, extension)


def _borrowing_changes(
    direction: LoanDirection, old: list[_Line], new: list[_Line]
) -> dict[_DeckKey, int]:
    """Par ligne de deck, ce que l'écriture change aux exemplaires non rendus
    servis : positif à l'entrée (les proxies baissent), négatif à la sortie (ils
    remontent). Vide pour un prêt sortant."""
    if direction is LoanDirection.OUT:
        return {}
    delta: Counter = Counter()
    for sign, lines in ((1, new), (-1, old)):
        for line in lines:
            if line.deck_id is not None:
                key = (line.deck_id, line.card_id, line.language_code, line.card_set_id)
                delta[key] += sign * line.outstanding
    return {key: change for key, change in delta.items() if change}


def _check_borrowing(db: Session, user_id: int, changes: dict[_DeckKey, int]) -> None:
    """409 si une entrée n'a pas où se poser (C19) : deck supprimé ou archivé,
    impression absente du deck, ou moins de proxies que d'exemplaires. Une
    sortie n'est jamais refusée (C21)."""
    for (deck_id, *key), change in changes.items():
        if change <= 0:
            continue
        deck = db.get(Deck, deck_id)
        name = f"{deck.name}#{deck.discriminator}"
        if deck.deleted_at is not None:
            raise ConflictError(f"Le deck {name} est supprimé : il ne sert plus.")
        if deck.archived_at is not None:
            raise ConflictError(
                f"Le deck {name} est archivé : le désarchiver avant d'y mettre "
                "une carte empruntée."
            )
        deck_line = db.get(DeckCard, (deck_id, *key))
        proxies = 0 if deck_line is None else deck_line.proxy_quantity
        if change > proxies:
            raise ConflictError(
                f"Le deck {name} n'a que {proxies} proxy(s) de cette impression "
                f"à remplacer : {change} carte(s) empruntée(s) demandée(s)."
            )


def _apply_borrowing(
    db: Session, user_id: int, changes: dict[_DeckKey, int]
) -> None:
    """Baisse ou remonte `proxy_quantity` des lignes de deck touchées, une
    décision par deck (C20, C21, D21).

    L'entrée d'un emprunt passe par la décision du Lot 17 comme toute écriture
    de ligne : la carte empruntée compte comme réelle, un deck rendu « Complet »
    perd `proxy_allowed` (hors ligne de `/sync`, c'est `settle_proxy_watch` qui
    tranche, sur le résultat du lot). Une sortie, qui remet un proxy, rend
    `proxy_allowed` d'office, sans refus. Aucun commit.
    """
    from app.services import decks  # cycle : decks importe ce module

    by_deck: dict[int, list[tuple[tuple, int]]] = {}
    for (deck_id, *key), change in changes.items():
        by_deck.setdefault(deck_id, []).append((tuple(key), change))
    for deck_id, items in by_deck.items():
        deck = db.get(Deck, deck_id)
        before = decks._status_before_write(db, deck)
        for key, change in items:
            deck_line = db.get(DeckCard, (deck_id, *key))
            if deck_line is None:
                continue
            deck_line.proxy_quantity -= change
            if change < 0:
                deck.proxy_allowed = True
        deck.updated_at = utcnow()
        decks._drop_proxy_on_completion(db, deck, before)


# --------------------------------------------------------------------------
# Lecture
# --------------------------------------------------------------------------

_LOAD = (
    selectinload(Loan.lines).options(
        selectinload(LoanLine.returns),
        selectinload(LoanLine.card).joinedload(Card.clan),
    ),
)


def _not_found(loan_id: int) -> NotFoundError:
    return NotFoundError(f"Prêt {loan_id} introuvable.")


def _load(db: Session, user_id: int, loan_id: int) -> Loan:
    """Le prêt du compte avec ses lignes, leurs retours et leurs cartes, relu
    depuis la base ; 404 sinon, avec le message d'un identifiant inconnu."""
    loan = db.scalar(
        select(Loan)
        .where(Loan.id == loan_id, Loan.user_id == user_id)
        .options(*_LOAD)
        .execution_options(populate_existing=True)
    )
    if loan is None:
        raise _not_found(loan_id)
    return loan


def _read_line(line: LoanLine) -> LoanLineRead:
    return LoanLineRead(
        card_id=line.card_id,
        language_code=line.language_code,
        card_set_id=line.card_set_id,
        quantity=line.quantity,
        inventory_id=line.inventory_id,
        deck_id=line.deck_id,
        returned_quantity=sum(r.quantity for r in line.returns),
        returns=[
            LoanReturnRead(returned_on=r.returned_on, quantity=r.quantity)
            for r in line.returns
        ],
        card=None if line.card is None else CardSummary.model_validate(line.card),
    )


def _read(loan: Loan) -> LoanRead:
    return LoanRead(
        id=loan.id,
        direction=loan.direction,
        player_id=loan.player_id,
        lent_on=loan.lent_on,
        due_on=loan.due_on,
        notes=loan.notes,
        lines=[_read_line(line) for line in loan.lines],
        created_at=loan.created_at,
        updated_at=loan.updated_at,
    )


def _list_key(loan: Loan) -> tuple:
    running = any(_outstanding(line) > 0 for line in loan.lines)
    return (
        loan.direction is LoanDirection.IN,
        not running,
        -loan.lent_on.toordinal(),
        -loan.id,
    )


def list_loans(db: Session, user_id: int) -> list[LoanRead]:
    """Tous les prêts du compte, lignes et retours compris : prêts sortants
    puis emprunts, et dans chaque sens ceux qui courent avant ceux qui sont
    rendus, par date de prêt décroissante puis identifiant décroissant (C12)."""
    found = db.scalars(
        select(Loan)
        .where(Loan.user_id == user_id)
        .options(*_LOAD)
        .execution_options(populate_existing=True)
    ).all()
    return [_read(loan) for loan in sorted(found, key=_list_key)]


def get_loan(db: Session, user_id: int, loan_id: int) -> LoanRead:
    """Un prêt du compte ; 404 sinon."""
    return _read(_load(db, user_id, loan_id))


# --------------------------------------------------------------------------
# Écriture
# --------------------------------------------------------------------------

_WRITE_CONFLICT = "Le prêt contredit des données existantes."


def _add_lines(
    db: Session, loan: Loan, lines: list[_Line], *, direction: LoanDirection
) -> None:
    for line in lines:
        db.add(
            LoanLine(
                loan_id=loan.id,
                user_id=loan.user_id,
                direction=direction,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=line.quantity,
                inventory_id=line.inventory_id,
                deck_id=line.deck_id,
                returns=[
                    LoanReturn(returned_on=returned_on, quantity=count)
                    for returned_on, count in line.returns
                ],
            )
        )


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
       supprimé si la ligne a encore des exemplaires dehors (409) ; deux lignes
       de même impression et de même source une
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

    **Étape B2 (D19, C19, C20).** Une ligne d'emprunt peut désigner un deck
    (`deck`) : au point 3, deck résolu par compte (404), puis ni supprimé ni
    archivé (409) ; au point 4, la ligne du deck de la même impression existe
    et ses `proxy_quantity` couvrent les exemplaires non rendus de la ligne
    d'emprunt, toutes lignes du prêt confondues pour ce deck et cette
    impression (409 sinon). À l'écriture, `proxy_quantity` de la ligne du deck
    baisse d'autant et `deck.updated_at` change ; la carte empruntée compte
    comme réelle, donc le deck que l'entrée rend « Complet » perd
    `proxy_allowed` comme tout deck complété (D21, qui remplace C22 ; dans un lot
    `/sync`, `settle_proxy_watch` décide en fin de lot). Aucun contrôle de D20
    (C26).
    """
    player = _resolve_player(db, user_id, payload.player, allow_client_ref)
    lines = _resolve_lines(
        db, user_id, payload.direction, payload.lines, allow_client_ref
    )
    _check_dates(payload.lent_on, payload.due_on, lines)
    _check_draw(db, user_id, payload.direction, lines, None)
    changes = _borrowing_changes(payload.direction, [], lines)
    _check_borrowing(db, user_id, changes)
    _check_recorded_games(db, user_id, payload.direction, payload.lent_on, lines)

    loan = Loan(
        user_id=user_id,
        direction=payload.direction,
        player_id=player.id,
        lent_on=payload.lent_on,
        due_on=payload.due_on,
        notes=payload.notes,
    )
    db.add(loan)
    db.flush()
    _add_lines(db, loan, lines, direction=payload.direction)
    _apply_borrowing(db, user_id, changes)
    commit_or_conflict(db, _WRITE_CONFLICT)
    return get_loan(db, user_id, loan.id)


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
    mais un `lent_on` antidaté rejoue D12.

    **Étape B2 (D19, C19, C21).** Sur un emprunt, un rangement sur une ligne :
    422 (`InvalidRequestError`, le sens n'étant pas dans le corps). Par deck et
    par impression, la différence entre les exemplaires non rendus que les
    nouvelles lignes y mettent et ceux que les anciennes y tenaient : une
    hausse se contrôle comme à la création (deck vivant et non archivé, assez
    de proxies, 409) et baisse `proxy_quantity` ; une baisse la remonte,
    jamais refusée, même sur un deck archivé, et rend `proxy_allowed` d'office
    (D21).

    **D37 (v2.5.1).** Avec `base_lines`, l'état contrôlé et écrit n'est pas
    `lines` mais sa fusion ligne à ligne avec les lignes du serveur
    (`merge_loan_lines`), faite après la résolution de `lines` et avant les
    contrôles qui précèdent ; un conflit (409) n'écrit rien du patch."""
    loan = _load(db, user_id, loan_id)
    fields = payload.model_fields_set
    player_id = loan.player_id
    if "player" in fields:
        player_id = _resolve_player(db, user_id, payload.player, allow_client_ref).id
    lent_on = payload.lent_on if "lent_on" in fields else loan.lent_on
    due_on = payload.due_on if "due_on" in fields else loan.due_on
    replaced = "lines" in fields
    lines = _lines_after_update(db, user_id, loan, payload, allow_client_ref)
    _check_dates(lent_on, due_on, lines)
    changes: dict[_DeckKey, int] = {}
    if replaced:
        _check_draw(db, user_id, loan.direction, lines, loan.id)
        changes = _borrowing_changes(
            loan.direction, [_line_of_row(row) for row in loan.lines], lines
        )
        _check_borrowing(db, user_id, changes)
    if replaced or "lent_on" in fields:
        _check_recorded_games(db, user_id, loan.direction, lent_on, lines)

    loan.player_id = player_id
    loan.lent_on = lent_on
    loan.due_on = due_on
    if "notes" in fields:
        loan.notes = payload.notes
    if replaced:
        for old in list(loan.lines):
            db.delete(old)
        db.flush()
        _add_lines(db, loan, lines, direction=loan.direction)
        _apply_borrowing(db, user_id, changes)
    loan.updated_at = utcnow()
    commit_or_conflict(db, _WRITE_CONFLICT)
    return get_loan(db, user_id, loan_id)


def _find_line(
    db: Session,
    user_id: int,
    loan: Loan,
    row: LoanReturnLine,
    index: int,
    allow_client_ref: bool,
) -> LoanLine:
    """La ligne du prêt qu'une ligne de retour désigne (impression et source,
    « Non rangé » si omise sur un prêt sortant) ; 404 sinon."""
    code = catalog.normalize_language_code(row.language_code)
    inventory_id = deck_id = None
    where = ("body", "lines", index)
    if row.deck is not None:
        deck_id = refs.resolve_deck(
            db,
            user_id,
            row.deck,
            allow_client_ref=allow_client_ref,
            loc=(*where, "deck"),
        ).id
    elif loan.direction is LoanDirection.OUT:
        inventory_id = inventories.resolve_ref(
            db,
            user_id,
            row.inventory,
            allow_client_ref=allow_client_ref,
            loc=(*where, "inventory"),
        )
    for line in loan.lines:
        if (
            line.card_id,
            line.language_code,
            line.card_set_id,
            line.inventory_id,
            line.deck_id,
        ) == (row.card_id, code, row.card_set_id, inventory_id, deck_id):
            return line
    raise NotFoundError(
        f"Le prêt {loan.id} n'a pas de ligne pour la carte {row.card_id} en "
        f"{code} (extension {row.card_set_id}) avec cette source."
    )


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
    un retour ne fait que raccourcir le prêt.

    **Étape B2 (D19, C21, C24).** Une ligne d'emprunt qui sert un deck se
    désigne par ce deck (`deck`), comme une ligne prêtée depuis un deck : c'est
    le « Rendre » de la ligne du deck. Les exemplaires rendus y redeviennent des
    proxies (`proxy_quantity` remonte d'autant, `deck.updated_at` change), sur
    un deck archivé comme sur un autre, et `proxy_allowed` est rendu d'office
    (D21). Jamais d'autre refus, ni D12 ni D20."""
    loan = _load(db, user_id, loan_id)
    if payload.returned_on < loan.lent_on:
        raise InvalidRequestError(
            "Le retour précède le jour du prêt.", loc=("body", "returned_on")
        )
    planned: dict[int, int] = {}
    targets: list[tuple[LoanLine, int]] = []
    for index, row in enumerate(payload.lines):
        line = _find_line(db, user_id, loan, row, index, allow_client_ref)
        planned[line.id] = planned.get(line.id, 0) + row.quantity
        if planned[line.id] > _outstanding(line):
            raise ConflictError(
                f"Le prêt {loan_id} n'a plus que {_outstanding(line)} exemplaire(s) "
                f"à rendre sur cette ligne : {planned[line.id]} demandé(s)."
            )
        targets.append((line, row.quantity))
    back: Counter = Counter()
    for line, count in targets:
        _add_return(line, payload.returned_on, count)
        if line.deck_id is not None and line.direction is LoanDirection.IN:
            slot = (line.deck_id, line.card_id, line.language_code, line.card_set_id)
            back[slot] -= count
    _apply_borrowing(db, user_id, dict(back))
    loan.updated_at = utcnow()
    commit_or_conflict(db, _WRITE_CONFLICT)
    return get_loan(db, user_id, loan_id)


def _add_return(line: LoanLine, returned_on: date, quantity: int) -> None:
    """Ajoute un retour à la ligne, additionné à celui du même jour s'il existe."""
    same_day = next((r for r in line.returns if r.returned_on == returned_on), None)
    if same_day is not None:
        same_day.quantity += quantity
    else:
        line.returns.append(LoanReturn(returned_on=returned_on, quantity=quantity))


def delete_loan(db: Session, user_id: int, loan_id: int) -> None:
    """Supprime le prêt, ses lignes et ses retours (D11) ; 404 sinon. Jamais
    refusé pour une règle : ce qu'il prélevait redevient libre.

    **Étape B2 (D19, C21).** Les exemplaires non rendus d'une ligne d'emprunt
    qui sert un deck y redeviennent des proxies, comme à un retour, et
    `proxy_allowed` est rendu d'office (D21)."""
    loan = _load(db, user_id, loan_id)
    _apply_borrowing(
        db,
        user_id,
        _borrowing_changes(
            loan.direction, [_line_of_row(row) for row in loan.lines], []
        ),
    )
    db.delete(loan)
    commit_or_conflict(db, _WRITE_CONFLICT)
