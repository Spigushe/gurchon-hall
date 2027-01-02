"""Smoke test of the data model (Lot 1).

Deliberately modest goal: build the whole schema on an in-memory SQLite database and
insert a row in each table, to catch a model inconsistency early (a foreign key that
does not match, a constraint impossible to satisfy, a relation pointing the wrong
way). The real test suite (business rules, edge cases, deck validation) belongs to
`qa-tests` and Lot 2.

Two checks go beyond the bare insert, because they bear on the decisions of
`docs/lots/00-02-socle/decisions.md` that this lot had to settle:

* a language unknown to the `language` table cannot enter a deck (last database net;
  the collection is no longer required at this level since Lot 4b, track A1: it is
  `decks.add_card` that requires it for a real consumption);
* the same card can enter a deck in two different languages.
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import create_app_engine
from app.models import (
    Base,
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
    CatalogVersion,
    Clan,
    Deck,
    DeckArchetype,
    DeckCard,
    DeckPolicy,
    DeckShare,
    DeckShareCard,
    DeckShareKind,
    DeckStatus,
    DeckVersion,
    DeckVersionCard,
    DeletedDeckCard,
    Discipline,
    Game,
    Inventory,
    InventoryColor,
    InventoryIcon,
    InventoryKind,
    Language,
    Loan,
    LoanDirection,
    LoanDraft,
    LoanLine,
    LoanReturn,
    Participation,
    Player,
    PrintOccurrence,
    RoundType,
    Scan,
    Sect,
    StudyPhoto,
    StudyPhotoSource,
    SyncOperation,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
    Tournament,
    TournamentDeckVersion,
    TournamentFormat,
    TournamentReport,
    TournamentReportVersion,
    TutorialProgress,
    TutorialStatus,
    Venue,
)
from app.models.account import AuthSession, UserAccount
from app.services import auth as auth_service


@pytest.fixture
def session():
    """Session on an in-memory database, schema created from the metadata.

    Goes through `create_app_engine` and not `create_engine` directly, to inherit
    `PRAGMA foreign_keys = ON`: without it SQLite ignores foreign keys and the test
    would prove nothing.
    """
    engine = create_app_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db_session:
        yield db_session
    engine.dispose()


@pytest.fixture
def seeded(session):
    """One row in each table, linked to one another."""
    account = UserAccount(
        email="smoke@example.com",
        username="smoke",
        password_hash=auth_service.hash_password("Sup3r-Secret-1!"),
    )
    session.add(account)
    session.flush()
    user_id = account.id
    session.add(
        AuthSession(
            user_id=user_id,
            token_hash="a" * 64,
            created_at=datetime(2026, 2, 1, tzinfo=UTC),
            expires_at=datetime(2026, 2, 1, tzinfo=UTC) + timedelta(days=14),
        )
    )
    language_en = Language(code="EN", label="Anglais", sort_order=10)
    language_fr = Language(code="FR", label="Français", sort_order=20)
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
    venue = Venue(user_id=user_id, name="Club de test", city="Nantes")
    # Lot 14: the account's "Non rangé", and an empty binder.
    unsorted = Inventory(user_id=user_id, name="Non rangé", kind=InventoryKind.UNSORTED)
    binder = Inventory(
        user_id=user_id,
        name="Échanges",
        kind=InventoryKind.BINDER,
        icon=InventoryIcon.NOTEBOOK,
        color=InventoryColor.VIOLET,
    )
    session.add_all(
        [
            language_en,
            language_fr,
            clan,
            sect,
            discipline,
            card_type,
            card_set,
            venue,
            unsorted,
            binder,
        ]
    )
    session.flush()

    card = Card(
        vekn_id=200001,
        name="Aabbt Kindred",
        category=CardCategory.CRYPT,
        clan=clan,
        sect=sect,
        capacity=4,
        group_code="G2",
        card_text="Independent.",
        image_url="https://static.krcg.org/card/aabbtkindredg2.jpg",
    )
    session.add(card)
    session.flush()

    bundle = Bundle(
        card_set_id=card_set.id, code="PS", name="Followers of Set", size=89
    )
    printing = CardPrinting(card_id=card.id, card_set_id=card_set.id)
    session.add_all([bundle, printing])
    session.flush()

    session.add_all(
        [
            CardTypeLink(card_id=card.id, card_type_id=card_type.id),
            CardDisciplineLink(
                card_id=card.id, discipline_id=discipline.id, superior=True
            ),
            CardPrintingOccurrence(
                card_printing_id=printing.id,
                occurrence_type=PrintOccurrence.PRECON,
                bundle_id=bundle.id,
                copies=2,
            ),
            CardTranslation(
                card_id=card.id, language_code="FR", name="Parenté Aabbt"
            ),
            CardCopy(
                user_id=user_id,
                inventory_id=unsorted.id,
                card_id=card.id,
                language_code="EN",
                card_set_id=card_set.id,
                quantity_owned=4,
            ),
            # Proxy case: nothing in stock, as a card only enters the collection to be
            # played as proxy (the permission lives on the deck, Lot 4, not here).
            CardCopy(
                user_id=user_id,
                inventory_id=unsorted.id,
                card_id=card.id,
                language_code="FR",
                card_set_id=card_set.id,
                quantity_owned=0,
            ),
        ]
    )

    deck = Deck(
        user_id=user_id,
        name="Ventrue Grinder",
        discriminator="8561",
        created_on=date(2026, 1, 15),
        legacy_status=DeckStatus.ACTIVE,
        archetype=DeckArchetype.VOTE,
        inventory_id=unsorted.id,
    )
    # A deleted deck, whose decklist was frozen: this is the only way to have a row in
    # `deleted_deck_card`.
    gone = Deck(
        user_id=user_id,
        name="Ventrue Grinder",
        discriminator="0042",
        legacy_status=DeckStatus.DRAFT,
        archived_at=datetime(2026, 1, 20, tzinfo=UTC),
        deleted_at=datetime(2026, 1, 21, tzinfo=UTC),
    )
    player = Player(user_id=user_id, name="Moi", is_me=True)
    tournament = Tournament(
        user_id=user_id,
        name="Tournoi de test",
        start_date=date(2026, 2, 1),
        deck_policy=DeckPolicy.MONO,
        format=TournamentFormat.CONSTRUCTED,
        venue=venue,
        round_count=2,
    )
    session.add_all([deck, gone, player, tournament])
    session.flush()

    session.add_all(
        [
            DeckCard(
                deck_id=deck.id,
                user_id=user_id,
                card_id=card.id,
                language_code="EN",
                card_set_id=card_set.id,
                quantity=4,
                proxy_quantity=0,
            ),
            DeletedDeckCard(
                deck_id=gone.id,
                card_id=card.id,
                language_code="EN",
                card_set_id=card_set.id,
                quantity=4,
                proxy_quantity=0,
            ),
        ]
    )

    game = Game(
        user_id=user_id,
        played_at=datetime(2026, 2, 1, 14, 0, tzinfo=UTC),
        venue=venue,
        tournament=tournament,
        round_number=1,
        round_type=RoundType.PRELIMINARY,
        player_count=5,
    )
    # Lot 8: the deck list frozen at this game, as card × quantity.
    version = DeckVersion(user_id=user_id, deck_id=deck.id, number=1)
    version.cards.append(DeckVersionCard(card_id=card.id, quantity=4))
    session.add_all([game, version])
    session.flush()

    session.add_all(
        [
            Participation(
                game_id=game.id,
                user_id=user_id,
                player_id=player.id,
                deck_id=deck.id,
                deck_version_id=version.id,
                seat=3,
                victory_points=2.5,
                game_win=True,
            ),
            # An unnamed opponent (P6) whose deck is known (P5).
            Participation(
                game_id=game.id,
                user_id=user_id,
                seat=4,
                opponent_deck_name="Ventrue bleed",
                opponent_deck_archetype=DeckArchetype.BLEED,
                opponent_clan_id=clan.id,
            ),
            # The deck version in the tournament, frozen by this game (A9).
            TournamentDeckVersion(
                tournament_id=tournament.id,
                deck_id=deck.id,
                user_id=user_id,
                deck_version_id=version.id,
                frozen_by_game_id=game.id,
            ),
        ]
    )

    # A public link frozen on this version, with its copied list (Lot 13).
    share = DeckShare(
        user_id=user_id,
        deck_id=deck.id,
        token="aB3x_9pQ",
        kind=DeckShareKind.FROZEN,
        frozen_name=deck.name,
        frozen_archetype=DeckArchetype.BLEED,
        deck_version_id=version.id,
    )
    share.cards.append(DeckShareCard(card_id=card.id, quantity=4))
    session.add(share)

    # The tournament report, with one version (tournament report lot).
    report = TournamentReport(
        user_id=user_id, tournament_id=tournament.id, token="Zz_00000"
    )
    report.versions.append(TournamentReportVersion(number=1, snapshot="{}"))
    session.add(report)

    # A loan to a friend, taken from the deck, partly returned (Lot 14b).
    friend = Player(user_id=user_id, name="Léa", is_me=False)
    session.add(friend)
    session.flush()
    loan = Loan(
        user_id=user_id,
        direction=LoanDirection.OUT,
        player_id=friend.id,
        lent_on=date(2026, 2, 2),
        due_on=date(2026, 3, 1),
    )
    lent = LoanLine(
        user_id=user_id,
        direction=LoanDirection.OUT,
        card_id=card.id,
        language_code="EN",
        card_set_id=card_set.id,
        quantity=2,
        deck_id=deck.id,
    )
    lent.returns.append(LoanReturn(returned_on=date(2026, 2, 10), quantity=1))
    loan.lines.append(lent)
    session.add(loan)

    # Journal of the offline queue (Lot 3): the creation of the deck above, as it would
    # have come back from a `POST /sync`. No foreign key: `deck_id` is only a copied
    # identifier, `user_id` included (Lot 6).
    session.add(
        SyncOperation(
            user_id=user_id,
            operation_id="0f8f8b8e-1111-4222-8333-444444444444",
            batch_id="6f1d2a4e-0e9e-4a1a-9a0f-2f7b3c4d5e6f",
            operation_type=SyncOperationType.DECK_CREATE,
            request_hash="a" * 64,
            status=SyncOperationStatus.APPLIED,
            client_ref="ref-ventrue-grinder",
            resource_kind=SyncResourceKind.DECK,
            deck_id=deck.id,
            recorded_at=datetime(2026, 2, 1, 19, 0, tzinfo=UTC),
        )
    )
    # Progress of a tutorial (Lot 19): key held by the client.
    session.add(
        TutorialProgress(
            user_id=user_id,
            tutorial_key="decouvrir-l-application",
            status=TutorialStatus.COMPLETED,
        )
    )
    # Card scan (Lot 22): the files live outside the database.
    session.add(
        Scan(
            user_id=user_id,
            id="0f8f8b8e-1111-4222-8333-444444444444",
            taken_at=datetime(2027, 1, 1, tzinfo=UTC),
            draw=0.5,
            sha256="a" * 64,
            bytes=1,
        )
    )
    # A loan being prepared (Lot 23).
    session.add(
        LoanDraft(
            user_id=user_id,
            id="0f8f8b8e-1111-4222-8333-666666666666",
            direction=LoanDirection.OUT,
            player_id=player.id,
            lent_on=date(2027, 1, 2),
        )
    )
    session.add(CatalogVersion(id=1, version="0" * 64))
    session.add(
        StudyPhoto(
            id="0f8f8b8e-1111-4222-8333-555555555555",
            source=StudyPhotoSource.STUDY,
            beta=False,
            user_id=user_id,
            card_id=card.id,
            sha256="a" * 64,
            bytes=1,
        )
    )
    session.commit()
    return {
        "card": card,
        "deck": deck,
        "game": game,
        "player": player,
        "card_set_id": card_set.id,
        "user_id": user_id,
    }


def test_every_table_accepts_a_row(session, seeded):
    """All the tables of the model contain at least one row."""
    empty = [
        table.name
        for table in Base.metadata.sorted_tables
        if session.execute(select(table).limit(1)).first() is None
    ]
    assert empty == []


def test_metadata_creates_on_a_blank_database():
    """`create_all` passes on a blank database, without order dependency."""
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    engine.dispose()


def test_deck_card_still_requires_a_known_language(session, seeded):
    """Last database net: a language never seeded stays refused.

    Since Lot 4b (track A1), `deck_card` no longer references `card_copy`: only the
    simple FK to `language` still protects the line, not the presence of a collection
    entry (see the next test).
    """
    session.add(
        DeckCard(
            deck_id=seeded["deck"].id,
            user_id=seeded["user_id"],
            card_id=seeded["card"].id,
            language_code="ZZ",
            card_set_id=seeded["card_set_id"],
            quantity=1,
        )
    )
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_deck_card_no_longer_requires_a_collection_entry(session, seeded):
    """Since Lot 4b (track A1), a card outside the collection can now enter a deck at
    model level: the card exists in the catalogue and so does the language, but no
    Spanish copy is declared, and the line is written all the same. It is
    `services/decks.add_card` that still requires an entry for a line that consumes
    real copies
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`).
    """
    session.add(Language(code="ES", label="Espagnol", sort_order=30))
    session.commit()

    session.add(
        DeckCard(
            deck_id=seeded["deck"].id,
            user_id=seeded["user_id"],
            card_id=seeded["card"].id,
            language_code="ES",
            card_set_id=seeded["card_set_id"],
            quantity=1,
        )
    )
    session.commit()


def test_deck_mixes_languages_for_the_same_card(session, seeded):
    """A same deck accepts the same card in several languages
    (`docs/lots/00-02-socle/decisions.md` (decision 4)).
    """
    session.add(
        DeckCard(
            deck_id=seeded["deck"].id,
            user_id=seeded["user_id"],
            card_id=seeded["card"].id,
            language_code="FR",
            card_set_id=seeded["card_set_id"],
            quantity=2,
            proxy_quantity=2,
        )
    )
    session.commit()

    lines = session.scalars(
        select(DeckCard).where(DeckCard.deck_id == seeded["deck"].id)
    ).all()
    assert sorted(line.language_code for line in lines) == ["EN", "FR"]
    assert sum(line.quantity for line in lines) == 6
