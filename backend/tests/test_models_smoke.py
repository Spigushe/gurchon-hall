"""Test de fumée du modèle de données (Lot 1).

Objectif volontairement modeste : monter tout le schéma sur une base SQLite en
mémoire et insérer une ligne dans chacune des tables, pour attraper tôt une
incohérence de modèle (clé étrangère qui ne tombe pas en face, contrainte
impossible à satisfaire, relation mal orientée). La suite de tests réelle —
règles métier, cas limites, validation de deck — est du ressort de `qa-tests`
et du Lot 2.

Deux vérifications dépassent l'insertion nue, parce qu'elles portent sur les
décisions de `docs/lots/00-02-socle/decisions.md` que ce lot devait trancher :

* une langue inconnue de la table `language` ne peut pas entrer dans un deck
  (dernier filet de base ; la collection, elle, n'est plus exigée à ce niveau
  depuis le Lot 4b, piste A1 — c'est `decks.add_card` qui l'exige pour une
  consommation réelle) ;
* la même carte peut entrer dans un deck en deux langues différentes.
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
    LoanLine,
    LoanReturn,
    Participation,
    Player,
    PrintOccurrence,
    RoundType,
    Sect,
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
    """Session sur une base en mémoire, schéma créé depuis les métadonnées.

    Passe par `create_app_engine` et non `create_engine` directement, pour
    hériter du `PRAGMA foreign_keys = ON` : sans lui SQLite ignore les clés
    étrangères et le test ne prouverait rien.
    """
    engine = create_app_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db_session:
        yield db_session
    engine.dispose()


@pytest.fixture
def seeded(session):
    """Une ligne dans chaque table, reliées entre elles."""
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
    # Lot 14 : le « Non rangé » du compte, et un classeur vide.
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
            # Cas proxy : rien en stock, ainsi qu'une carte n'entre en
            # collection que pour être jouée en proxy (l'autorisation vit sur
            # le deck, Lot 4, pas ici).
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
    # Un deck supprimé, dont la decklist a été figée : c'est la seule façon
    # d'avoir une ligne dans `deleted_deck_card`.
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
    # Lot 8 : la liste du deck figée à cette partie, en carte × quantité.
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
            # Un adversaire non nommé (P6) dont on connaît le deck (P5).
            Participation(
                game_id=game.id,
                user_id=user_id,
                seat=4,
                opponent_deck_name="Ventrue bleed",
                opponent_deck_archetype=DeckArchetype.BLEED,
                opponent_clan_id=clan.id,
            ),
            # La version du deck dans le tournoi, figée par cette partie (A9).
            TournamentDeckVersion(
                tournament_id=tournament.id,
                deck_id=deck.id,
                user_id=user_id,
                deck_version_id=version.id,
                frozen_by_game_id=game.id,
            ),
        ]
    )

    # Un lien public figé sur cette version, avec sa liste copiée (Lot 13).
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

    # Le compte-rendu du tournoi, avec une version (lot Compte-rendu).
    report = TournamentReport(
        user_id=user_id, tournament_id=tournament.id, token="Zz_00000"
    )
    report.versions.append(TournamentReportVersion(number=1, snapshot="{}"))
    session.add(report)

    # Un prêt à une amie, tiré du deck, rendu en partie (Lot 14b).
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

    # Journal de la file hors ligne (Lot 3) : la création du deck ci-dessus,
    # telle qu'elle serait revenue d'un `POST /sync`. Aucune clé étrangère —
    # `deck_id` n'est qu'un identifiant recopié, `user_id` compris (Lot 6).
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
    # Progression d'un tutoriel (Lot 19) : clé tenue par le client.
    session.add(
        TutorialProgress(
            user_id=user_id,
            tutorial_key="decouvrir-l-application",
            status=TutorialStatus.COMPLETED,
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
    """Toutes les tables du modèle contiennent au moins une ligne."""
    empty = [
        table.name
        for table in Base.metadata.sorted_tables
        if session.execute(select(table).limit(1)).first() is None
    ]
    assert empty == []


def test_metadata_creates_on_a_blank_database():
    """`create_all` passe sur une base vierge, sans dépendance d'ordre."""
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    engine.dispose()


def test_deck_card_still_requires_a_known_language(session, seeded):
    """Dernier filet de base : une langue jamais seedée reste refusée.

    Depuis le Lot 4b (piste A1), `deck_card` ne référence plus `card_copy` :
    seule la FK simple vers `language` protège encore la ligne, pas la
    présence d'une entrée de collection (cf. le test suivant).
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
    """Depuis le Lot 4b (piste A1), une carte hors collection peut désormais
    entrer dans un deck au niveau du modèle : la carte existe au catalogue et
    la langue aussi, mais aucun exemplaire espagnol n'est déclaré — la ligne
    s'écrit tout de même. C'est `services/decks.add_card` qui exige encore une
    entrée pour une ligne qui consomme du réel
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
    """Un même deck accepte la même carte en plusieurs langues
    (`docs/lots/00-02-socle/decisions.md` (décision 4))."""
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
