"""Data factories shared by the model and schema tests.

These are not fixtures: plain functions, callable with explicit values when a test
wants to control a precise field.

**Default owner (Lot 6).** `card_copy`, `deck`, `player`, `tournament` and `game` now
carry a mandatory `user_id` (`docs/lots/06-comptes/plan.md`). The corresponding
factories (`make_copy`, `make_deck`, `make_player`, `make_tournament`, `make_game`)
accept a parameter `user_id: int | None = None`: omitted, they give it to the
**default test account** (`default_user_id`), created if needed, once per test
database. This is a deliberate choice, different from that of the services (which
have no default value, see `app.services.stock`, `app.services.decks`): here, the
goal is **not** to break the dozens of existing calls that ignore the notion of
account, while letting an isolation test pass a second one explicitly. The default
account is the same as the one `tests.auth_helpers.authenticated_api` opens with its
default arguments (same address), so that `world` (whose rows are given to this
account) and an `api` authenticated by default designate the same owner; see
`login_default_account` below, used by the test modules that need an already
signed-in `api`.
"""

from datetime import date, datetime
from itertools import count, cycle
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Bundle,
    Card,
    CardCategory,
    CardCopy,
    CardDisciplineLink,
    CardPrinting,
    CardPrintingOccurrence,
    CardSet,
    CardTranslation,
    CardType,
    CardTypeLink,
    Clan,
    Deck,
    DeckArchetype,
    DeckCard,
    DeckPolicy,
    DeckStatus,
    Discipline,
    Game,
    Language,
    Participation,
    Player,
    PrintOccurrence,
    RoundType,
    Sect,
    Tournament,
    TournamentFormat,
    Venue,
)
from app.models.account import UserAccount

_vekn_ids = count(100_000)
# A deck's discriminator is set by the service (four digits drawn at random, unique
# within a name). Tests have no service: they are handed out in order, which is enough
# never to fall on the same pair.
_discriminators = cycle(f"{number:04d}" for number in range(1, 10_000))

# Same default values as `tests.auth_helpers.make_account` / `authenticated_api`: a
# single test account, whether reached through this function or by opening a session
# through the API.
DEFAULT_ACCOUNT_EMAIL = "joueur@example.com"
DEFAULT_ACCOUNT_USERNAME = "joueur"


def default_user_id(session: Session) -> int:
    """Identifier of the default test account, created if needed.

    Looked up by address (unique) before being created, to stay idempotent within a
    same test database: `populate_world` and factories called independently in the
    same test must designate the same account.
    """
    from tests.auth_helpers import make_account  # late import: avoids a cycle

    account = session.scalars(
        select(UserAccount).where(UserAccount.email == DEFAULT_ACCOUNT_EMAIL)
    ).one_or_none()
    if account is None:
        account = make_account(
            session, email=DEFAULT_ACCOUNT_EMAIL, username=DEFAULT_ACCOUNT_USERNAME
        )
    return account.id


def unsorted_inventory_id(session: Session, user_id: int | None = None) -> int:
    """The account's "Non rangé" (Lot 14), created if needed, as the service does: test
    accounts are created in the database, outside `auth.create_account`. Without
    `user_id`, that of the default test account.
    """
    from app.services import inventories  # late import: as above

    if user_id is None:
        user_id = default_user_id(session)
    return inventories.unsorted_id(session, user_id)


def login_default_account(api, db: Session):
    """Signs `api` in under the default test account (created if needed).

    Meant to be called by a local `api` fixture, which *overrides* that of
    `tests.conftest` in the modules whose routes now require a session (`/stock`,
    `/decks`, `/sync`, Lot 6) but which do not test authentication itself: see the
    pytest pattern "override a fixture on a test module level".
    """
    from tests.auth_helpers import DEFAULT_PASSWORD, log_in

    default_user_id(db)
    db.commit()
    log_in(api, DEFAULT_ACCOUNT_EMAIL, DEFAULT_PASSWORD)
    return api


def add_languages(session: Session, *codes: str) -> None:
    """Inserts languages (by default EN and FR), as the migration would."""
    labels = {"EN": "Anglais", "FR": "Français", "ES": "Espagnol", "XX": "Autre"}
    for order, code in enumerate(codes or ("EN", "FR"), start=1):
        session.add(Language(code=code, label=labels.get(code, code), sort_order=order))
    session.flush()


def make_card(
    session: Session,
    name: str = "Aabbt Kindred",
    category: CardCategory = CardCategory.CRYPT,
    **fields,
) -> Card:
    """A catalogue card, unique `vekn_id` generated."""
    card = Card(vekn_id=next(_vekn_ids), name=name, category=category, **fields)
    session.add(card)
    session.flush()
    return card


_card_set_abbrevs = count(1)


def make_card_set(session: Session, abbrev: str | None = None, **fields) -> CardSet:
    """A catalogue set, unique `abbrev` generated if omitted."""
    if abbrev is None:
        abbrev = f"TS{next(_card_set_abbrevs)}"
    card_set = CardSet(abbrev=abbrev, **fields)
    session.add(card_set)
    session.flush()
    return card_set


def make_printing(
    session: Session, card: Card, card_set: CardSet | None = None, **fields
) -> CardPrinting:
    """A printing (card × set); the set is created if omitted.

    This is what the composite FK of `card_copy` to `card_printing` (Lot 4, D2)
    requires before any collection entry.
    """
    if card_set is None:
        card_set = make_card_set(session)
    printing = CardPrinting(card_id=card.id, card_set_id=card_set.id, **fields)
    session.add(printing)
    session.flush()
    return printing


def make_copy(
    session: Session,
    card: Card,
    language_code: str = "EN",
    quantity_owned: int = 1,
    card_set_id: int | None = None,
    user_id: int | None = None,
    inventory_id: int | None = None,
) -> CardCopy:
    """A collection entry. Without `card_set_id`, a test printing is created for the
    card (new set), as `make_card` generates its own `vekn_id`. Without `user_id`,
    given to the default test account (`default_user_id`, Lot 6); without
    `inventory_id`, filed in its "Non rangé" (Lot 14), created if needed.
    """
    if card_set_id is None:
        card_set_id = make_printing(session, card).card_set_id
    if user_id is None:
        user_id = default_user_id(session)
    if inventory_id is None:
        inventory_id = unsorted_inventory_id(session, user_id)
    copy = CardCopy(
        user_id=user_id,
        inventory_id=inventory_id,
        card_id=card.id,
        language_code=language_code,
        card_set_id=card_set_id,
        quantity_owned=quantity_owned,
    )
    session.add(copy)
    session.flush()
    return copy


def make_deck(
    session: Session,
    name: str = "Deck de test",
    proxy_allowed: bool = False,
    user_id: int | None = None,
    **fields,
) -> Deck:
    """Without `user_id`, given to the default test account (Lot 6). A deck not deleted
    draws from the account's "Non rangé" (Lot 14), unless `inventory_id` is explicit;
    a deleted deck from none.
    """
    fields.setdefault("discriminator", next(_discriminators))
    if "status" in fields:
        # Lot 17, P11: the status is computed; the old column is now only used by these
        # model tests, under the name `legacy_status`.
        fields["legacy_status"] = fields.pop("status")
    if user_id is None:
        user_id = default_user_id(session)
    if "inventory_id" not in fields and fields.get("deleted_at") is None:
        fields["inventory_id"] = unsorted_inventory_id(session, user_id)
    deck = Deck(user_id=user_id, name=name, proxy_allowed=proxy_allowed, **fields)
    session.add(deck)
    session.flush()
    return deck


def make_legal_deck(
    session: Session,
    name: str = "Deck légal",
    *,
    proxy_quantity: int = 0,
    user_id: int | None = None,
    **fields,
) -> Deck:
    """A legal deck (12 vampires of group 1, 60 library cards), hence "Complet"
    (`active`) as long as `proxy_quantity` stays 0: the status is computed at read
    time (Lot 17, P11). Written by the ORM, outside the stock rules. `proxy_quantity`
    applies to the library line.
    """
    if session.get(Language, "EN") is None:
        add_languages(session, "EN")
    if user_id is None:
        user_id = default_user_id(session)
    deck = make_deck(session, name, user_id=user_id, **fields)
    for category, quantity, proxies in (
        (CardCategory.CRYPT, 12, 0),
        (CardCategory.LIBRARY, 60, proxy_quantity),
    ):
        card = make_card(
            session,
            f"{name} {category.value}",
            category,
            **({"group_code": "G1"} if category is CardCategory.CRYPT else {}),
        )
        session.add(
            DeckCard(
                deck_id=deck.id,
                user_id=user_id,
                card_id=card.id,
                language_code="EN",
                card_set_id=make_printing(session, card).card_set_id,
                quantity=quantity,
                proxy_quantity=proxies,
            )
        )
    session.flush()
    return deck


def make_player(
    session: Session,
    name: str = "Joueur",
    is_me: bool = False,
    user_id: int | None = None,
) -> Player:
    """Without `user_id`, given to the default test account (Lot 6)."""
    if user_id is None:
        user_id = default_user_id(session)
    player = Player(user_id=user_id, name=name, is_me=is_me)
    session.add(player)
    session.flush()
    return player


def make_tournament(
    session: Session, name: str = "Tournoi", user_id: int | None = None, **fields
) -> Tournament:
    """Without `user_id`, given to the default test account (Lot 6)."""
    fields.setdefault("start_date", date(2026, 2, 1))
    if user_id is None:
        user_id = default_user_id(session)
    tournament = Tournament(user_id=user_id, name=name, **fields)
    session.add(tournament)
    session.flush()
    return tournament


def make_game(session: Session, user_id: int | None = None, **fields) -> Game:
    """Without `user_id`, given to the default test account (Lot 6)."""
    fields.setdefault("played_at", datetime(2026, 2, 1, 14, 0))
    fields.setdefault("player_count", 5)
    if user_id is None:
        user_id = default_user_id(session)
    game = Game(user_id=user_id, **fields)
    session.add(game)
    session.flush()
    return game


def make_venue(
    session: Session, name: str = "Club", user_id: int | None = None, **fields
) -> Venue:
    """Without `user_id`, given to the default test account (Lot 6)."""
    if user_id is None:
        user_id = default_user_id(session)
    venue = Venue(user_id=user_id, name=name, **fields)
    session.add(venue)
    session.flush()
    return venue


def populate_world(session: Session) -> SimpleNamespace:
    """One row in each table, linked to one another, and committed.

    The deck contains the card in EN (4 copies owned); the same card also exists in
    FR in the collection, with 0 copies (normal case of a card that would only be
    played as proxy; the permission lives on the deck, Lot 4).

    All private rows (Lot 6) belong to the **default test account**
    (`default_user_id`, created here first of all): `world.account` exposes it, for
    tests that want to sign in to it explicitly (`tests.auth_helpers.log_in`) rather
    than through the overridden `api` fixture (`login_default_account`).
    """
    user_id = default_user_id(session)
    session.commit()
    account = session.get(UserAccount, user_id)
    add_languages(session, "EN", "FR")
    clan = Clan(name="Ventrue", abbrev="VEN")
    sect = Sect(name="Camarilla")
    discipline = Discipline(name="Dominate", abbrev="dom")
    card_type = CardType(name="Action")
    card_set = CardSet(
        abbrev="FN",
        full_name="Final Nights",
        release_date=date(2001, 6, 11),
        company="White Wolf",
    )
    venue = Venue(user_id=user_id, name="Club de test", city="Nantes", notes="Le jeudi")
    session.add_all([clan, sect, discipline, card_type, card_set, venue])
    session.flush()

    card = make_card(
        session,
        clan=clan,
        sect=sect,
        capacity=4,
        group_code="2",
        card_text="Independent.",
        image_url="https://static.krcg.org/card/aabbtkindredg2.jpg",
    )
    bundle = Bundle(
        card_set_id=card_set.id,
        code="PS",
        name="Followers of Set",
        size=89,
    )
    printing = CardPrinting(
        card_id=card.id,
        card_set_id=card_set.id,
        image_url="https://static.krcg.org/card/set/final-nights/aabbtkindredg2.jpg",
    )
    session.add_all([bundle, printing])
    session.flush()
    session.add_all(
        [
            CardTypeLink(card_id=card.id, card_type_id=card_type.id),
            CardDisciplineLink(
                card_id=card.id, discipline_id=discipline.id, superior=True
            ),
            # The card is obtained in two ways in this set: in boosters, and in two
            # copies in the precon.
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.RARITY,
                frequency="U",
                multiplier=2.0,
            ),
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.PRECON,
                bundle_id=bundle.id,
                copies=2,
            ),
            CardTranslation(
                card_id=card.id,
                language_code="FR",
                name="Parenté Aabbt",
                card_text="Indépendant.",
                flavor_text="Le sang des anciens.",
                image_url="https://static.krcg.org/card/fr/aabbtkindredg2.jpg",
            ),
        ]
    )
    copy_en = make_copy(
        session,
        card,
        "EN",
        quantity_owned=4,
        card_set_id=printing.card_set_id,
        user_id=user_id,
    )
    copy_fr = make_copy(
        session,
        card,
        "FR",
        quantity_owned=0,
        card_set_id=printing.card_set_id,
        user_id=user_id,
    )

    deck = make_deck(
        session,
        name="Ventrue Grinder",
        created_on=date(2026, 1, 15),
        status=DeckStatus.ACTIVE,
        archetype=DeckArchetype.VOTE,
        user_id=user_id,
    )
    # Status computed at read time (Lot 17, P11): set here as
    # `app.services.decks.attach_status` does, for the schemas read on the ORM.
    deck.status = DeckStatus.ACTIVE
    deck_card = DeckCard(
        deck_id=deck.id,
        user_id=user_id,
        card_id=card.id,
        language_code="EN",
        card_set_id=printing.card_set_id,
        quantity=4,
    )
    session.add(deck_card)

    me = make_player(session, "Moi", is_me=True, user_id=user_id)
    opponent = make_player(session, "Adversaire", user_id=user_id)
    tournament = make_tournament(
        session,
        name="Tournoi de test",
        deck_policy=DeckPolicy.MONO,
        format=TournamentFormat.CONSTRUCTED,
        venue_id=venue.id,
        round_count=2,
        user_id=user_id,
    )
    game = make_game(
        session,
        played_at=datetime(2026, 2, 1, 14, 0),
        venue_id=venue.id,
        tournament_id=tournament.id,
        round_number=1,
        round_type=RoundType.PRELIMINARY,
        player_count=5,
        user_id=user_id,
    )
    mine = Participation(
        user_id=user_id,
        game_id=game.id,
        player_id=me.id,
        deck_id=deck.id,
        seat=3,
        victory_points=2.5,
        game_win=True,
    )
    theirs = Participation(
        user_id=user_id, game_id=game.id, player_id=opponent.id, seat=1
    )
    session.add_all([mine, theirs])
    session.commit()

    return SimpleNamespace(
        account=account,
        user_id=user_id,
        clan=clan,
        sect=sect,
        discipline=discipline,
        card_type=card_type,
        card_set=card_set,
        bundle=bundle,
        printing=printing,
        venue=venue,
        card=card,
        copy_en=copy_en,
        copy_fr=copy_fr,
        deck=deck,
        deck_card=deck_card,
        me=me,
        opponent=opponent,
        tournament=tournament,
        game=game,
        mine=mine,
        theirs=theirs,
    )
