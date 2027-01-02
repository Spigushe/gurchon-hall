"""`*Create` / `*Update` schemas: input validation.

What the contract promises to a client (and therefore to the offline queue that
replays operations): required fields, bounds, closed enumerations, refusal of unknown
fields (`extra="forbid"`). Multi-row VtES rules (deck crypt >= 12, library 60-90,
single-deck tournament, VP/GW) do not belong to these schemas and are not tested
here.
"""

from datetime import UTC, date, datetime

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

import app.schemas.catalog as catalog
import app.schemas.collection as collection
import app.schemas.inventory as inventory
import app.schemas.loan as loan
import app.schemas.play as play
import app.schemas.reference as reference
from app.models import (
    CardCopy,
    Deck,
    DeckCard,
    Game,
    Inventory,
    Language,
    Participation,
    Player,
    Tournament,
    Venue,
)
from app.models.enums import (
    DeckPolicy,
    DeckStatus,
    EventTier,
    FinalDeckRule,
    RoundType,
    TournamentFormat,
)
from app.schemas.base import MAX_DB_INT, WriteModel
from app.schemas.collection import (
    BundleDeposit,
    CardCopyCreate,
    CardCopyUpdate,
    DeckCardCreate,
    DeckCardUpdate,
    DeckCreate,
    DeckListState,
    DeckUpdate,
)
from app.schemas.play import (
    MAX_TABLE_SIZE,
    GameCreate,
    GameTableReplace,
    GameUpdate,
    ParticipationCreate,
    PlayedDecklistLine,
    PlayerCreate,
    PlayerUpdate,
    TournamentCreate,
    TournamentUpdate,
)
from app.schemas.reference import LanguageCreate, VenueCreate, VenueUpdate
from tests.helpers import (
    add_languages,
    default_user_id,
    make_card,
    make_copy,
    make_deck,
    make_game,
    make_player,
    unsorted_inventory_id,
)

PLAYED_AT = datetime(2026, 2, 1, 14, 0, tzinfo=UTC)
ME = {"player": {"me": True}}
"""My table line, as short as possible: a game always has one (Lot 7, A2)."""

# creation schema -> minimal valid payload
MINIMAL_CREATE = {
    LanguageCreate: {"code": "DE", "label": "Allemand"},
    VenueCreate: {"name": "Club"},
    CardCopyCreate: {"card_id": 1, "language_code": "EN", "card_set_id": 1},
    DeckCreate: {"name": "Grinder"},
    DeckCardCreate: {
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": 1,
    },
    BundleDeposit: {"language_code": "EN"},
    PlayerCreate: {"name": "Alice"},
    ParticipationCreate: ME,
    PlayedDecklistLine: {"card_id": 1, "quantity": 1},
    GameCreate: {"played_at": PLAYED_AT, "player_count": 4, "participations": [ME]},
    GameTableReplace: {"participations": [ME]},
    TournamentCreate: {"name": "Open", "start_date": date(2026, 2, 1)},
    # Lot 14 (A1, A6): storages and transfer.
    inventory.InventoryCreate: {"name": "Échanges", "kind": "binder"},
    collection.StockTransfer: {
        "source": {"inventory_id": 1},
        "destination": {"inventory_id": 2},
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": 1,
    },
    # Lot 18 (A1): changing the printing of a share of a deck line.
    collection.DeckCardReprint: {
        "language_code": "FR",
        "card_set_id": 1,
        "proxy_quantity": 1,
    },
    # Lot 14b (A1): card loans.
    loan.LoanCreate: {
        "direction": "out",
        "player": {"player_id": 2},
        "lent_on": date(2026, 12, 1),
        "lines": [
            {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 1}
        ],
    },
    loan.LoanLineWrite: {
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": 1,
    },
    loan.LoanReturnWrite: {"returned_on": date(2026, 12, 5), "quantity": 1},
    loan.LoanReturnCreate: {
        "returned_on": date(2026, 12, 5),
        "lines": [
            {"card_id": 1, "language_code": "EN", "card_set_id": 1, "quantity": 1}
        ],
    },
    loan.LoanReturnLine: {
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": 1,
    },
    # Lot 23 (A1): a loan being prepared.
    loan.LoanDraftWrite: {
        "direction": "out",
        "player": {"player_id": 2},
        "lent_on": date(2027, 1, 2),
    },
}

UPDATE_SCHEMAS = [
    VenueUpdate,
    CardCopyUpdate,
    DeckUpdate,
    DeckCardUpdate,
    PlayerUpdate,
    GameUpdate,
    TournamentUpdate,
    inventory.InventoryUpdate,
    loan.LoanUpdate,
]


def error_locations(excinfo) -> set[tuple]:
    return {error["loc"] for error in excinfo.value.errors()}


def all_write_schemas() -> list[type[WriteModel]]:
    found = []
    for module in (catalog, collection, inventory, loan, play, reference):
        for obj in vars(module).values():
            if (
                isinstance(obj, type)
                and issubclass(obj, WriteModel)
                and obj is not WriteModel
                and obj.__module__ == module.__name__
            ):
                found.append(obj)
    return found


# --------------------------------------------------------------------------
# Common properties
# --------------------------------------------------------------------------


@pytest.mark.parametrize("schema", list(MINIMAL_CREATE), ids=lambda s: s.__name__)
def test_minimal_payload_is_valid(schema):
    schema.model_validate(MINIMAL_CREATE[schema])


@pytest.mark.parametrize("schema", list(MINIMAL_CREATE), ids=lambda s: s.__name__)
def test_create_schema_rejects_unknown_fields(schema):
    """`extra="forbid"`: an older/newer client does not get through silently."""
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**MINIMAL_CREATE[schema], "champ_inconnu": 1})
    assert error_locations(excinfo) == {("champ_inconnu",)}
    assert excinfo.value.errors()[0]["type"] == "extra_forbidden"


@pytest.mark.parametrize("schema", UPDATE_SCHEMAS, ids=lambda s: s.__name__)
def test_update_schema_rejects_unknown_fields(schema):
    with pytest.raises(ValidationError):
        schema.model_validate({"champ_inconnu": 1})


@pytest.mark.parametrize("schema", UPDATE_SCHEMAS, ids=lambda s: s.__name__)
def test_update_schema_accepts_an_empty_payload(schema):
    """All the fields of an update are optional."""
    update = schema.model_validate({})
    assert update.model_fields_set == set()
    assert update.model_dump(exclude_unset=True) == {}


@pytest.mark.parametrize("schema", UPDATE_SCHEMAS, ids=lambda s: s.__name__)
def test_update_schema_has_only_optional_fields(schema):
    assert [n for n, f in schema.model_fields.items() if f.is_required()] == []


@pytest.mark.parametrize(
    ("schema", "field"),
    [
        (VenueUpdate, "city"),
        (DeckUpdate, "archetype"),
        (DeckUpdate, "notes"),
        (GameUpdate, "notes"),
        (TournamentUpdate, "end_date"),
        (GameUpdate, "venue"),
        (GameUpdate, "tournament"),
        (TournamentUpdate, "venue"),
        (TournamentUpdate, "final_deck_rule"),
        (CardCopyUpdate, "notes"),
    ],
)
def test_update_distinguishes_explicit_null_from_absent(schema, field):
    """Explicit `None` = "clear the value"; absent = "do not touch"."""
    cleared = schema.model_validate({field: None})
    assert cleared.model_fields_set == {field}
    assert cleared.model_dump(exclude_unset=True) == {field: None}
    assert schema.model_validate({}).model_dump(exclude_unset=True) == {}


def test_every_write_schema_is_covered_by_this_module():
    """A write class added to the contract must come with its tests."""
    covered = set(MINIMAL_CREATE) | set(UPDATE_SCHEMAS)
    covered |= {collection.DeckCardWrite}  # common base, tested via DeckCardCreate
    assert set(all_write_schemas()) == covered


# --------------------------------------------------------------------------
# Required fields
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("schema", "required"),
    [
        (LanguageCreate, {"code", "label"}),
        (VenueCreate, {"name"}),
        (CardCopyCreate, {"card_id", "language_code", "card_set_id"}),
        (DeckCreate, {"name"}),
        (DeckCardCreate, {"card_id", "language_code", "card_set_id", "quantity"}),
        (BundleDeposit, {"language_code"}),
        (PlayerCreate, {"name"}),
        # No required field since Lot 8: a line may designate no player (P6); "a seat or
        # a deck" is a service rule.
        (ParticipationCreate, set()),
        (GameCreate, {"played_at", "player_count", "participations"}),
        (GameTableReplace, {"participations"}),
        (TournamentCreate, {"name", "start_date"}),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_required_fields_are_exactly_those_expected(schema, required):
    actual = {n for n, f in schema.model_fields.items() if f.is_required()}
    assert actual == required


@pytest.mark.parametrize(
    "schema",
    [
        schema
        for schema in MINIMAL_CREATE
        if any(f.is_required() for f in schema.model_fields.values())
    ],
    ids=lambda s: s.__name__,
)
def test_empty_payload_reports_every_required_field(schema):
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({})
    expected = {(n,) for n, f in schema.model_fields.items() if f.is_required()}
    assert error_locations(excinfo) == expected
    assert {e["type"] for e in excinfo.value.errors()} == {"missing"}


# --------------------------------------------------------------------------
# Bounds: strings
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("schema", "field", "limit"),
    [
        (LanguageCreate, "code", 8),
        (LanguageCreate, "label", 50),
        (VenueCreate, "name", 120),
        (VenueCreate, "city", 80),
        (VenueUpdate, "name", 120),
        (VenueUpdate, "city", 80),
        (CardCopyCreate, "language_code", 8),
        (DeckCardCreate, "language_code", 8),
        (BundleDeposit, "language_code", 8),
        (DeckCreate, "name", 120),
        (DeckUpdate, "name", 120),
        (PlayerCreate, "name", 80),
        (PlayerUpdate, "name", 80),
        (TournamentCreate, "name", 120),
        (TournamentUpdate, "name", 120),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_string_maximum_length(schema, field, limit):
    base = MINIMAL_CREATE.get(schema, {})
    schema.model_validate({**base, field: "x" * limit})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: "x" * (limit + 1)})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "string_too_long"


@pytest.mark.parametrize(
    ("schema", "field"),
    [
        (LanguageCreate, "code"),
        (LanguageCreate, "label"),
        (VenueCreate, "name"),
        (VenueUpdate, "name"),
        (CardCopyCreate, "language_code"),
        (DeckCardCreate, "language_code"),
        (BundleDeposit, "language_code"),
        (DeckCreate, "name"),
        (DeckUpdate, "name"),
        (PlayerCreate, "name"),
        (PlayerUpdate, "name"),
        (TournamentCreate, "name"),
        (TournamentUpdate, "name"),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_identifying_strings_cannot_be_empty(schema, field):
    base = MINIMAL_CREATE.get(schema, {})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: ""})
    assert excinfo.value.errors()[0]["type"] == "string_too_short"


BLANKS = ["   ", "\t", "\n", "   "]
"""Four ways of writing "nothing": spaces, tab, line break, non-breaking space (the one
a copy and paste from a web page produces).
"""

BLANK_REFUSED = [
    (LanguageCreate, "label", 50),
    (VenueCreate, "name", 120),
    (VenueUpdate, "name", 120),
    (DeckCreate, "name", 120),
    (DeckUpdate, "name", 120),
    (PlayerCreate, "name", 80),
    (PlayerUpdate, "name", 80),
    (TournamentCreate, "name", 120),
    (TournamentUpdate, "name", 120),
]


@pytest.mark.parametrize(
    ("schema", "field", "limit"),
    BLANK_REFUSED,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
@pytest.mark.parametrize("blank", BLANKS)
def test_a_name_made_only_of_spaces_is_refused(schema, field, limit, blank):
    """A name of spaces passed `min_length=1`: the deck became impossible to find.

    Trimmed first, measured afterwards (see `RequiredText`): a blank entry is
    therefore empty, and empty is refused, where a displayable name is expected.
    """
    base = MINIMAL_CREATE.get(schema, {})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: blank})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "string_too_short"


@pytest.mark.parametrize(
    ("schema", "field", "limit"),
    BLANK_REFUSED,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_a_name_keeps_its_inner_spaces_but_loses_its_edges(schema, field, limit):
    """"Ventrue Grinder" comes in with its edges trimmed, not its middle."""
    base = MINIMAL_CREATE.get(schema, {})
    parsed = schema.model_validate({**base, field: "  Ventrue Grinder \n"})
    assert getattr(parsed, field) == "Ventrue Grinder"


@pytest.mark.parametrize(
    ("schema", "field", "limit"),
    BLANK_REFUSED,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_trimming_does_not_move_the_length_ceiling(schema, field, limit):
    """The ceiling is measured after trimming, and does not move by a character.

    Counter-test of the reverse trap: edge spaces must not serve to get a too long
    name through, nor make a name at the exact limit fail.
    """
    base = MINIMAL_CREATE.get(schema, {})
    at_limit = schema.model_validate({**base, field: f"  {'x' * limit}  "})
    assert getattr(at_limit, field) == "x" * limit

    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: f"  {'x' * (limit + 1)}  "})
    assert excinfo.value.errors()[0]["type"] == "string_too_long"


# Every place of the contract where a language code comes in, capped at 8 characters.
LANGUAGE_CODE_FIELDS = [
    (LanguageCreate, "code"),
    (CardCopyCreate, "language_code"),
    (DeckCardCreate, "language_code"),
    (BundleDeposit, "language_code"),
    (collection.StockTransfer, "language_code"),
    (collection.DeckCardReprint, "language_code"),
    (loan.LoanLineWrite, "language_code"),
    (loan.LoanReturnLine, "language_code"),
]


@pytest.mark.parametrize(
    ("schema", "field"),
    LANGUAGE_CODE_FIELDS,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
@pytest.mark.parametrize("blank", BLANKS)
def test_a_language_code_made_only_of_blanks_is_refused(schema, field, blank):
    """A card always has a printing language: a blank code is not one.

    Without trimming, `"  "` passed validation then failed much further on, as a 404
    "unknown language": an empty entry disguised as a missing resource.
    """
    base = MINIMAL_CREATE.get(schema, {})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: blank})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "string_too_short"


@pytest.mark.parametrize(
    ("schema", "field"),
    LANGUAGE_CODE_FIELDS,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_a_language_code_loses_its_surrounding_blanks(schema, field):
    """"EN" copy-pasted with its spaces stays "EN", not "␣␣EN␣␣"."""
    base = MINIMAL_CREATE.get(schema, {})
    assert getattr(schema.model_validate({**base, field: "  EN  "}), field) == "EN"
    assert getattr(schema.model_validate({**base, field: "\tfr\n"}), field) == "fr"


@pytest.mark.parametrize(
    ("schema", "field"),
    LANGUAGE_CODE_FIELDS,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_the_language_code_ceiling_is_measured_after_trimming(schema, field):
    """Eight characters after trimming: neither gained nor lost through the edges."""
    base = MINIMAL_CREATE.get(schema, {})
    at_limit = schema.model_validate({**base, field: f"  {'x' * 8}  "})
    assert getattr(at_limit, field) == "x" * 8

    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: f"  {'x' * 9}  "})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "string_too_long"


def test_every_language_code_field_of_the_contract_is_covered():
    """A language field added to the contract must join the list above.

    Found by its name (`code` on `LanguageCreate`, `language_code` elsewhere) among
    all write schemas: the cap of 8 characters is not the criterion, being a language
    code is.
    """
    found = {
        (schema, name)
        for schema in all_write_schemas()
        for name in schema.model_fields
        if name == "language_code" or (name == "code" and schema is LanguageCreate)
    }
    assert found == set(LANGUAGE_CODE_FIELDS)


def test_optional_free_text_keeps_its_spaces():
    """Optional free fields are not touched.

    `notes`, `city` and, since Lot 8, the opponent deck name can be cleared by
    `null`; their content is prose, not a display identifier. Trimming them would be
    another decision, to be taken for better reasons than symmetry. `archetype` is no
    longer one of them: it is one of the six codes.
    """
    deck = DeckCreate.model_validate({"name": "D", "notes": "  Vote  "})
    assert deck.notes == "  Vote  "
    assert VenueCreate.model_validate({"name": "V", "city": " Lyon "}).city == " Lyon "
    line = ParticipationCreate.model_validate({"opponent_deck_name": " Banu bleed "})
    assert line.opponent_deck_name == " Banu bleed "


UPDATE_TO_MODEL = {
    VenueUpdate: Venue,
    CardCopyUpdate: CardCopy,
    DeckUpdate: Deck,
    DeckCardUpdate: DeckCard,
    PlayerUpdate: Player,
    GameUpdate: Game,
    TournamentUpdate: Tournament,
}

NULL_ON_REQUIRED_COLUMN = [
    pytest.param(schema, field, id=f"{schema.__name__}.{field}")
    for schema, model in UPDATE_TO_MODEL.items()
    for field in schema.model_fields
    if field in model.__table__.c and not model.__table__.c[field].nullable
]


def test_the_null_on_required_column_matrix_is_not_empty():
    """Safeguard: the automatic discovery of NOT NULL columns does find them."""
    assert len(NULL_ON_REQUIRED_COLUMN) >= 10


@pytest.mark.parametrize(("schema", "field"), NULL_ON_REQUIRED_COLUMN)
def test_update_refuses_explicit_null_on_a_not_null_column(schema, field):
    """Explicit `null` = "clear the value" only makes sense for a nullable column; on a
    NOT NULL column it is refused on input (422) rather than by the database (500).
    These fields stay optional (`UNSET`).
    """
    with pytest.raises(ValidationError):
        schema.model_validate({field: None})


# --------------------------------------------------------------------------
# Bounds: numbers
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("schema", "field", "lowest_valid", "highest_invalid"),
    [
        (CardCopyCreate, "quantity_owned", 0, -1),
        (CardCopyUpdate, "quantity_owned", 0, -1),
        (DeckCardCreate, "quantity", 1, 0),
        (GameCreate, "round_number", 1, 0),
        (BundleDeposit, "count", 1, 0),
        (DeckCardUpdate, "quantity", 1, 0),
        (DeckCardCreate, "proxy_quantity", 0, -1),
        (DeckCardUpdate, "proxy_quantity", 0, -1),
        (LanguageCreate, "sort_order", 0, -1),
        (ParticipationCreate, "seat", 1, 0),
        (ParticipationCreate, "victory_points", 0, -0.5),
        (GameUpdate, "round_number", 1, 0),
        (GameCreate, "player_count", 2, 1),
        (GameUpdate, "player_count", 2, 1),
        (TournamentCreate, "round_count", 1, 0),
        (TournamentUpdate, "round_count", 1, 0),
        (TournamentCreate, "my_ranking", 1, 0),
        (TournamentUpdate, "my_ranking", 1, 0),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_numeric_lower_bounds(schema, field, lowest_valid, highest_invalid):
    base = MINIMAL_CREATE.get(schema, {})
    schema.model_validate({**base, field: lowest_valid})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: highest_invalid})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "greater_than_equal"


UPPER_BOUNDED = [
    (LanguageCreate, "sort_order"),
    (CardCopyCreate, "card_id"),
    (CardCopyCreate, "card_set_id"),
    (CardCopyCreate, "quantity_owned"),
    (CardCopyUpdate, "quantity_owned"),
    (DeckCardCreate, "card_id"),
    (DeckCardCreate, "card_set_id"),
    (DeckCardCreate, "quantity"),
    (DeckCardUpdate, "quantity"),
    (DeckCardUpdate, "proxy_quantity"),
    (BundleDeposit, "count"),
    (GameCreate, "round_number"),
    (GameUpdate, "round_number"),
    (TournamentCreate, "round_count"),
    (TournamentCreate, "player_count"),
    (TournamentUpdate, "player_count"),
]


@pytest.mark.parametrize(
    ("schema", "field"),
    UPPER_BOUNDED,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_integers_are_capped_at_the_database_maximum(schema, field):
    """An integer out of a column's bounds must be a 422, not a 500.

    Without a ceiling, the value goes down to the SQLite driver, which refuses it
    with an execution error: the client then receives a server error for an entry
    that never had the slightest chance of existing in the database.
    """
    base = MINIMAL_CREATE.get(schema, {})
    schema.model_validate({**base, field: MAX_DB_INT})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: MAX_DB_INT + 1})
    assert error_locations(excinfo) == {(field,)}
    assert excinfo.value.errors()[0]["type"] == "less_than_equal"


@pytest.mark.parametrize(
    ("schema", "field"),
    [
        (CardCopyCreate, "card_id"),
        (CardCopyCreate, "card_set_id"),
        (DeckCardCreate, "card_id"),
        (DeckCardCreate, "card_set_id"),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_identifiers_in_the_body_start_at_one(schema, field):
    base = MINIMAL_CREATE.get(schema, {})
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**base, field: 0})
    assert error_locations(excinfo) == {(field,)}


def test_proxy_quantity_is_capped_too():
    """Separately: the ceiling must stay under the quantity, itself capped."""
    line = {
        "card_id": 1,
        "language_code": "EN",
        "card_set_id": 1,
        "quantity": MAX_DB_INT,
    }
    DeckCardCreate.model_validate({**line, "proxy_quantity": MAX_DB_INT})
    with pytest.raises(ValidationError) as excinfo:
        DeckCardCreate.model_validate({**line, "proxy_quantity": MAX_DB_INT + 1})
    assert error_locations(excinfo) == {("proxy_quantity",)}


def test_max_db_int_is_the_signed_32_bit_ceiling():
    assert MAX_DB_INT == 2**31 - 1 == 2147483647


def test_victory_points_accept_half_points():
    """0.5 VP per survivor at the end of a game or by withdrawal (§5)."""
    for value in (0, 0.5, 1, 2.5, 5):
        assert ParticipationCreate(**ME, victory_points=value).victory_points == value


@pytest.mark.parametrize("value", [0.25, 1.3, 2.75])
def test_victory_points_are_half_points_only(value):
    with pytest.raises(ValidationError) as excinfo:
        ParticipationCreate(**ME, victory_points=value)
    assert excinfo.value.errors()[0]["type"] == "multiple_of"


def test_table_size_is_capped_at_six():
    """Entry bound of Lot 7, not a VEKN rule: a tournament table has 4 or 5 players, the
    tool accepts 2 to 6 and refuses a typo. The ceiling also bounds the seats and VP
    of a line.
    """
    assert MAX_TABLE_SIZE == 6
    game = {"played_at": PLAYED_AT, "participations": [ME]}
    assert GameCreate(**game, player_count=6).player_count == 6
    with pytest.raises(ValidationError):
        GameCreate(**game, player_count=7)
    with pytest.raises(ValidationError):
        GameUpdate(player_count=7)
    assert ParticipationCreate(**ME, seat=6, victory_points=6).seat == 6
    with pytest.raises(ValidationError):
        ParticipationCreate(**ME, seat=7)
    with pytest.raises(ValidationError):
        ParticipationCreate(**ME, victory_points=6.5)


# --------------------------------------------------------------------------
# Defaults
# --------------------------------------------------------------------------


def test_create_defaults():
    assert LanguageCreate(code="DE", label="Allemand").sort_order == 0
    copy = CardCopyCreate(card_id=1, language_code="EN", card_set_id=1)
    assert (copy.quantity_owned, copy.notes) == (0, None)
    deck = DeckCreate(name="D")
    # `status` is deprecated since Lot 17: reading it warns, and the test expects it.
    with pytest.warns(DeprecationWarning):
        assert deck.status is DeckStatus.DRAFT
    assert deck.proxy_allowed is False
    line = DeckCardCreate(card_id=1, language_code="EN", card_set_id=1, quantity=2)
    assert line.proxy_quantity == 0
    game = GameCreate(played_at=PLAYED_AT, player_count=4, participations=[ME])
    assert game.round_type is RoundType.CASUAL
    assert (game.venue, game.tournament) == (None, None)
    tournament = TournamentCreate(name="T", start_date=date(2026, 1, 1))
    assert tournament.deck_policy is DeckPolicy.MONO
    assert tournament.format is TournamentFormat.CONSTRUCTED
    assert tournament.event_tier is EventTier.STANDARD
    assert tournament.final_deck_rule is None


def test_create_defaults_match_the_model_defaults(db):
    """The schema and the model agree on default values.

    The discriminator is added to the payload: it is the service that draws it, the
    client never provides it (see `DeckCreate`).
    """
    user_id = default_user_id(db)
    deck = Deck(
        user_id=user_id,
        discriminator="0001",
        inventory_id=unsorted_inventory_id(db, user_id),
        **DeckCreate(name="D").model_dump(exclude={"status"}),
    )
    db.add(deck)
    tournament = Tournament(
        user_id=user_id,
        **TournamentCreate(name="T", start_date=date(2026, 1, 1)).model_dump(
            exclude={"venue"}
        ),
    )
    db.add(tournament)
    db.flush()
    # `status` is computed (Lot 17, P11): the legacy column keeps its default.
    assert deck.legacy_status is DeckStatus.DRAFT
    assert (
        tournament.deck_policy
        is TournamentCreate(name="T", start_date=date(2026, 1, 1)).deck_policy
    )
    assert (
        tournament.format
        is TournamentCreate(name="T", start_date=date(2026, 1, 1)).format
    )
    assert (
        tournament.event_tier
        is TournamentCreate(name="T", start_date=date(2026, 1, 1)).event_tier
    )


# --------------------------------------------------------------------------
# Enumerations
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("schema", "field", "enum"),
    [
        (GameCreate, "round_type", RoundType),
        (GameUpdate, "round_type", RoundType),
        (TournamentCreate, "deck_policy", DeckPolicy),
        (TournamentUpdate, "deck_policy", DeckPolicy),
        (TournamentCreate, "format", TournamentFormat),
        (TournamentUpdate, "format", TournamentFormat),
        (TournamentCreate, "event_tier", EventTier),
        (TournamentUpdate, "event_tier", EventTier),
        (TournamentCreate, "final_deck_rule", FinalDeckRule),
        (TournamentUpdate, "final_deck_rule", FinalDeckRule),
    ],
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_enum_fields_accept_every_value_and_refuse_others(schema, field, enum):
    base = MINIMAL_CREATE.get(schema, {})
    for member in enum:
        assert (
            getattr(schema.model_validate({**base, field: member.value}), field)
            is member
        )
    for bogus in ("bogus", "", member.name.upper() + "_"):
        with pytest.raises(ValidationError) as excinfo:
            schema.model_validate({**base, field: bogus})
        assert error_locations(excinfo) == {(field,)}
        assert excinfo.value.errors()[0]["type"] == "enum"


@pytest.mark.parametrize("schema", [DeckCreate, DeckUpdate])
def test_deprecated_status_field_accepts_every_value_and_refuses_others(schema):
    """`status` set apart from the generic test: deprecated (Lot 17), reading it
    warns.
    """
    base = MINIMAL_CREATE.get(schema, {})
    for member in DeckStatus:
        deck = schema.model_validate({**base, "status": member.value})
        with pytest.warns(DeprecationWarning):
            assert deck.status is member
    for bogus in ("bogus", "", "ACTIVE_"):
        with pytest.raises(ValidationError) as excinfo:
            schema.model_validate({**base, "status": bogus})
        assert error_locations(excinfo) == {("status",)}
        assert excinfo.value.errors()[0]["type"] == "enum"


def test_enum_member_names_are_not_accepted_only_values():
    """The contract speaks in values ("active"), not member names ("ACTIVE")."""
    with pytest.raises(ValidationError):
        DeckCreate(name="D", status="ACTIVE")
    deck = DeckCreate(name="D", status="active")
    with pytest.warns(DeprecationWarning):
        assert deck.status is DeckStatus.ACTIVE


def test_deck_list_state_has_exactly_three_values():
    """List filter with three positions; the deleted ones never appear."""
    assert [state.value for state in DeckListState] == ["active", "archived", "all"]


# --------------------------------------------------------------------------
# Deck: discriminator drawn by the server, archiving by PATCH
# --------------------------------------------------------------------------


def test_the_client_never_supplies_a_discriminator():
    assert "discriminator" not in DeckCreate.model_fields
    assert "discriminator" not in DeckUpdate.model_fields
    with pytest.raises(ValidationError) as excinfo:
        DeckCreate.model_validate({"name": "D", "discriminator": "0042"})
    assert error_locations(excinfo) == {("discriminator",)}


def test_archiving_is_a_boolean_field_of_the_update():
    """"Archived" is not a status: it is a toggle, hence a boolean."""
    assert DeckUpdate.model_validate({"archived": True}).archived is True
    assert DeckUpdate.model_validate({"archived": False}).archived is False
    assert "archived" not in DeckUpdate.model_validate({}).model_fields_set
    assert "archived" not in DeckUpdate.model_fields["status"].annotation.__members__


def test_archived_refuses_an_explicit_null():
    """`null` would mean "clear": `archived_at` is cleared with `false`."""
    with pytest.raises(ValidationError):
        DeckUpdate.model_validate({"archived": None})


def test_deck_status_is_reduced_to_draft_and_active():
    assert [status.value for status in DeckStatus] == ["draft", "active"]
    with pytest.raises(ValidationError):
        DeckCreate.model_validate({"name": "D", "status": "retired"})


def test_language_is_not_a_closed_enum_in_the_contract():
    """`docs/lots/00-02-socle/decisions.md` (decision 2): the language code is a free
    string (open list).
    """
    for code in ("EN", "FR", "ES", "XX", "DE", "pt-BR"):
        copy = CardCopyCreate(card_id=1, language_code=code, card_set_id=1)
        assert copy.language_code == code


# --------------------------------------------------------------------------
# Decklist lines: proxy_quantity <= quantity
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("quantity", "proxy_quantity"), [(1, 0), (1, 1), (3, 2), (3, 3)]
)
def test_deck_card_create_accepts_proxy_up_to_quantity(quantity, proxy_quantity):
    line = DeckCardCreate(
        card_id=1,
        language_code="FR",
        card_set_id=1,
        quantity=quantity,
        proxy_quantity=proxy_quantity,
    )
    assert (line.quantity, line.proxy_quantity) == (quantity, proxy_quantity)


@pytest.mark.parametrize("quantity", [1, 3])
def test_deck_card_create_rejects_proxy_above_quantity(quantity):
    with pytest.raises(ValidationError) as excinfo:
        DeckCardCreate(
            card_id=1,
            language_code="FR",
            card_set_id=1,
            quantity=quantity,
            proxy_quantity=quantity + 1,
        )
    message = excinfo.value.errors()[0]["msg"]
    assert "proxy_quantity" in message


@pytest.mark.parametrize(
    ("quantity", "proxy", "valid"),
    [
        (1, 0, True),
        (2, 2, True),
        (3, 1, True),
        (1, 2, False),
        (0, 0, False),
        (2, -1, False),
    ],
)
def test_deck_card_rules_agree_between_schema_and_database(db, quantity, proxy, valid):
    """The schema refuses exactly what the CHECK of `deck_card` refuses."""
    add_languages(db)
    card = make_card(db)
    copy = make_copy(db, card, "EN", quantity_owned=0)
    deck = make_deck(db, proxy_allowed=True)

    try:
        DeckCardCreate(
            card_id=card.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy,
        )
        schema_accepts = True
    except ValidationError:
        schema_accepts = False

    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=card.id,
            language_code="EN",
            card_set_id=copy.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy,
        )
    )
    try:
        db.flush()
        database_accepts = True
    except IntegrityError:
        database_accepts = False

    assert schema_accepts == database_accepts == valid


# --------------------------------------------------------------------------
# Types and coercion
# --------------------------------------------------------------------------


def test_ids_reject_non_numeric_strings():
    with pytest.raises(ValidationError):
        CardCopyCreate(card_id="abc", language_code="EN", card_set_id=1)
    with pytest.raises(ValidationError):
        ParticipationCreate(player={"player_id": "abc"})


def test_played_at_is_parsed_from_iso_8601():
    game = GameCreate.model_validate(
        {"played_at": "2026-02-01T14:00:00Z", "player_count": 4, "participations": [ME]}
    )
    assert game.played_at == PLAYED_AT
    assert game.played_at.tzinfo is not None


def test_played_at_rejects_garbage():
    with pytest.raises(ValidationError):
        GameCreate.model_validate(
            {"played_at": "hier soir", "player_count": 4, "participations": [ME]}
        )


def test_dates_are_parsed_from_iso_8601():
    tournament = TournamentCreate.model_validate(
        {"name": "T", "start_date": "2026-02-01"}
    )
    assert tournament.start_date == date(2026, 2, 1)
    with pytest.raises(ValidationError):
        TournamentCreate.model_validate({"name": "T", "start_date": "01/02/2026"})


# --------------------------------------------------------------------------
# Game entered in one block (nested participations)
# --------------------------------------------------------------------------


def test_game_create_accepts_a_whole_table_in_one_payload():
    """My line, a known opponent, an opponent created offline with one of my decks lent
    (P4), designated by reference.
    """
    game = GameCreate.model_validate(
        {
            "played_at": "2026-02-01T14:00:00Z",
            "player_count": 5,
            "round_type": "preliminary",
            "round_number": 1,
            "tournament": {"client_ref": "t-1"},
            "venue": {"venue_id": 3},
            "participations": [
                {
                    "player": {"me": True},
                    "deck": {"deck_id": 7},
                    "seat": 3,
                    "victory_points": 2.5,
                    "game_win": True,
                },
                {"player": {"player_id": 2}, "seat": 1},
                {"player": {"client_ref": "p-1"}, "deck": {"client_ref": "d-1"}},
            ],
        }
    )
    players = [line.player for line in game.participations]
    assert [(p.me, p.player_id, p.client_ref) for p in players] == [
        (True, None, None),
        (None, 2, None),
        (None, None, "p-1"),
    ]
    assert game.participations[0].victory_points == 2.5
    assert game.participations[2].deck.client_ref == "d-1"
    assert game.tournament.client_ref == "t-1"
    assert game.venue.venue_id == 3


def test_nested_participation_errors_are_located_in_the_payload():
    with pytest.raises(ValidationError) as excinfo:
        GameCreate.model_validate(
            {
                "played_at": "2026-02-01T14:00:00Z",
                "player_count": 4,
                "participations": [ME, {"player": {"player_id": 2}, "seat": 0}],
            }
        )
    assert error_locations(excinfo) == {("participations", 1, "seat")}


def test_nested_participation_rejects_unknown_fields():
    with pytest.raises(ValidationError) as excinfo:
        GameCreate.model_validate(
            {
                "played_at": "2026-02-01T14:00:00Z",
                "player_count": 4,
                "participations": [{**ME, "opponent_deck": "x"}],
            }
        )
    assert error_locations(excinfo) == {("participations", 0, "opponent_deck")}


@pytest.mark.parametrize("schema", [GameCreate, GameTableReplace])
def test_a_table_is_never_empty(schema):
    """A game always contains my line (A2)."""
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({**MINIMAL_CREATE[schema], "participations": []})
    assert error_locations(excinfo) == {("participations",)}


RULE_BREAKING_GAMES = [
    pytest.param({"participations": [ME, ME]}, id="deux-fois-moi"),
    pytest.param(
        {
            "participations": [
                {**ME, "seat": 1},
                {"player": {"player_id": 2}, "seat": 1},
            ]
        },
        id="meme-siege",
    ),
    pytest.param(
        {
            "player_count": 2,
            "participations": [
                ME,
                {"player": {"player_id": 2}},
                {"player": {"player_id": 3}},
            ],
        },
        id="plus-de-lignes-que-de-joueurs",
    ),
    pytest.param({"tournament": {"tournament_id": 1}}, id="amicale-en-tournoi"),
    pytest.param({"round_type": "final"}, id="finale-hors-tournoi"),
    pytest.param({"round_number": 1}, id="numero-hors-preliminaire"),
    pytest.param(
        {"participations": [{"player": {"player_id": 2}, "victory_points": 4}]},
        id="sans-moi-et-vp-adversaire",
    ),
]


@pytest.mark.parametrize("fields", RULE_BREAKING_GAMES)
def test_game_rules_are_left_to_the_service(fields):
    """Decision of 2026-10-29: the schema checks the shape, the service the rules
    (table, round, VP, GW). Through `/sync`, a schema refusal would fail the whole
    batch without verdict; at the service, it is the `invalid` verdict of a single
    operation. The rules have their tests in `test_vtes_rules_play.py`.
    """
    GameCreate.model_validate({**MINIMAL_CREATE[GameCreate], **fields})


@pytest.mark.parametrize(
    "fields",
    [
        {"deck_policy": "multi", "event_tier": "grand_prix"},
        {"final_deck_rule": "free_choice"},
        {"player_count": 27, "my_ranking": 28},
        {"start_date": "2026-10-24", "end_date": "2026-10-23"},
    ],
)
def test_tournament_rules_are_left_to_the_service(fields):
    TournamentCreate.model_validate({**MINIMAL_CREATE[TournamentCreate], **fields})


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {
            "tournament": {"tournament_id": 1},
            "round_type": "preliminary",
            "round_number": 3,
        },
        {"tournament": {"client_ref": "t"}, "round_type": "final"},
    ],
)
def test_game_create_accepts_each_kind_of_round(fields):
    GameCreate.model_validate({**MINIMAL_CREATE[GameCreate], **fields})


@pytest.mark.parametrize("value", [0, MAX_DB_INT + 1])
def test_game_round_number_is_bounded(value):
    """Guarantee carried over from before Lot 7: the bound holds whatever the rest of
    the payload.
    """
    with pytest.raises(ValidationError) as excinfo:
        GameCreate.model_validate({**MINIMAL_CREATE[GameCreate], "round_number": value})
    assert error_locations(excinfo) == {("round_number",)}


@pytest.mark.parametrize("schema", [PlayerCreate, PlayerUpdate])
def test_is_me_cannot_be_written(schema):
    """"Moi" is created by the server, never by the API (A1)."""
    with pytest.raises(ValidationError) as excinfo:
        schema.model_validate({"name": "Alice", "is_me": True})
    assert error_locations(excinfo) == {("is_me",)}
    assert excinfo.value.errors()[0]["type"] == "extra_forbidden"


@pytest.mark.parametrize(
    ("schema", "field"),
    [
        (GameUpdate, "venue"),
        (GameUpdate, "tournament"),
        (GameUpdate, "round_number"),
        (TournamentUpdate, "venue"),
        (TournamentUpdate, "final_deck_rule"),
    ],
)
def test_omitted_and_null_are_two_different_updates(schema, field):
    """The service reads `model_fields_set`: "remove the venue" is not "do not touch
    it".
    """
    assert schema.model_validate({}).model_fields_set == set()
    assert schema.model_validate({field: None}).model_fields_set == {field}


# --------------------------------------------------------------------------
# Consistency of field names with the ORM models
# --------------------------------------------------------------------------

SCHEMA_TO_MODEL = [
    (LanguageCreate, Language, set()),
    (VenueCreate, Venue, set()),
    (VenueUpdate, Venue, set()),
    # Lot 14: `inventory` designates the storage, which the service resolves.
    (CardCopyCreate, CardCopy, {"inventory"}),
    (CardCopyUpdate, CardCopy, set()),
    # `status` is computed at read time (Lot 17, P11): accepted, without column.
    (DeckCreate, Deck, {"status"}),
    # `archived` is not a column: the service translates it into `archived_at`.
    (DeckUpdate, Deck, {"archived", "status"}),
    # `acquired_quantity` is not a column of the line: it is a side effect on the
    # collection entry (Lot 4b).
    (DeckCardCreate, DeckCard, {"acquired_quantity"}),
    (DeckCardUpdate, DeckCard, {"acquired_quantity"}),
    (PlayerCreate, Player, set()),
    (PlayerUpdate, Player, set()),
    # Lot 7: writes designate player, deck, venue and tournament by a reference
    # (`app.schemas.refs`), which the service resolves into an identifier; the field
    # bears the name of the relation, not of the column.
    (ParticipationCreate, Participation, {"player", "deck"}),
    # Lot 20: `played_decklist` becomes a deck version, not a column.
    (GameCreate, Game, {"participations", "venue", "tournament", "played_decklist"}),
    (GameUpdate, Game, {"venue", "tournament", "refreeze_decklists"}),
    (TournamentCreate, Tournament, {"venue"}),
    # Tournament report lot: `report` is a request to the report, applied by the service
    # after the other fields, not a column of the tournament.
    (TournamentUpdate, Tournament, {"venue", "report"}),
    (inventory.InventoryCreate, Inventory, set()),
    (inventory.InventoryUpdate, Inventory, set()),
]


@pytest.mark.parametrize(
    ("schema", "model", "extra"),
    SCHEMA_TO_MODEL,
    ids=lambda v: v.__name__ if isinstance(v, type) else None,
)
def test_write_schema_fields_are_attributes_of_the_model(schema, model, extra):
    """A field renamed on one side only would make `Model(**payload)` fail at Lot 2."""
    attributes = set(model.__mapper__.attrs.keys())
    assert set(schema.model_fields) - extra <= attributes


def test_string_limits_do_not_exceed_the_database_column_lengths():
    """A field accepted by the schema must not exceed the target column."""
    pairs = [
        (LanguageCreate, "code", Language, "code"),
        (LanguageCreate, "label", Language, "label"),
        (VenueCreate, "name", Venue, "name"),
        (VenueCreate, "city", Venue, "city"),
        (CardCopyCreate, "language_code", CardCopy, "language_code"),
        (DeckCardCreate, "language_code", DeckCard, "language_code"),
        (DeckCreate, "name", Deck, "name"),
        (PlayerCreate, "name", Player, "name"),
        (TournamentCreate, "name", Tournament, "name"),
    ]
    for schema, field, model, column in pairs:
        limits = [
            m.max_length
            for m in schema.model_fields[field].metadata
            if hasattr(m, "max_length")
        ]
        assert limits, f"{schema.__name__}.{field} sans max_length"
        assert limits[0] <= model.__table__.c[column].type.length, (
            f"{schema.__name__}.{field}"
        )


@pytest.mark.parametrize(
    ("field", "value", "valid"),
    [
        ("victory_points", 0, True),
        ("victory_points", 0.5, True),
        ("victory_points", -0.5, False),
        ("seat", 1, True),
        ("seat", 0, False),
    ],
)
def test_participation_bounds_agree_between_schema_and_database(
    db, field, value, valid
):
    """Boundary value accepted by the schema = accepted by the database, and vice
    versa.
    """
    game = make_game(db)
    player = make_player(db, user_id=game.user_id)

    try:
        ParticipationCreate(player={"player_id": player.id}, **{field: value})
        schema_accepts = True
    except ValidationError:
        schema_accepts = False

    db.add(
        Participation(
            game_id=game.id, user_id=game.user_id, player_id=player.id, **{field: value}
        )
    )
    try:
        db.flush()
        database_accepts = True
    except IntegrityError:
        database_accepts = False

    assert schema_accepts == database_accepts == valid


def test_game_player_count_bound_agrees_between_schema_and_database(db):
    for count, valid in [(1, False), (2, True)]:
        schema_accepts = True
        try:
            GameCreate(played_at=PLAYED_AT, player_count=count, participations=[ME])
        except ValidationError:
            schema_accepts = False
        assert schema_accepts is valid
    make_game(db, player_count=2)
    with pytest.raises(IntegrityError):
        make_game(db, player_count=1)
