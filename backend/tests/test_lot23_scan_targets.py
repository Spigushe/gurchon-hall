"""Lot 23, step A1: card scan for decks and loans.

`docs/lots/23-scan-decks-prets/plan.md` ("Design decisions (A1)", "Cases") sets the
contract of the targets of a scan, of the three answers (`scan.confirm_deck`,
`scan.confirm_loan`, `scan.confirm_return`) and of the loans being prepared.

The tests of the contract, of the model and of the pure rules pass from A1. Those of the
table of cases are written against the stubs and stay expected failures (`PENDING_B1`)
until step B1, which removes the mark without changing a verdict. Each case carries its
number in the plan (T1, K1, L1, R1, P1).
"""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.models import (
    CardCategory,
    CardCopy,
    DeckCard,
    Loan,
    Scan,
    StudyPhoto,
    SyncOperation,
)
from app.models.base import utcnow
from app.models.enums import ScanTargetKind, SyncOperationType, SyncResourceKind
from app.schemas.scan import (
    ScanDeckValidation,
    ScanLoanValidation,
    ScanReturnValidation,
    ScanTarget,
    ScanWrite,
)
from app.schemas.sync import LOT23_SYNC_OPERATIONS, ScanConfirmOperation, fingerprint
from app.services import players, scan_rules, scan_storage, scans
from app.services.scan_rules import ProxyLine, SourceChoice, SourceVerdict
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_card_set,
    make_copy,
    make_deck,
    make_player,
    make_printing,
    unsorted_inventory_id,
)
from tests.scan_helpers import encoded, jpeg

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "scan_source_cases.json").read_text("utf-8")
)
TODAY = "2027-01-02"

PENDING_B1 = pytest.mark.xfail(
    strict=True,
    raises=NotImplementedError,
    reason="Scan for decks and loans: service of step B1 (Lot 23).",
)


# --------------------------------------------------------------------------
# Pure rules, shared with the front end
# --------------------------------------------------------------------------


def _named(section: str):
    return [pytest.param(case, id=case["name"]) for case in CASES[section]]


def _choice(case: dict) -> SourceChoice:
    return SourceChoice(SourceVerdict(case["verdict"]), case["source"])


@pytest.mark.parametrize("case", _named("deck"))
def test_source_of_a_card_for_a_deck(case):
    free = [tuple(row) for row in case["free"]]
    assert scan_rules.deck_source(free, "unsorted") == _choice(case)


@pytest.mark.parametrize("case", _named("loan"))
def test_source_of_a_lent_card(case):
    assert scan_rules.loan_source([tuple(row) for row in case["free"]]) == _choice(case)


@pytest.mark.parametrize("case", _named("proxy"))
def test_proxy_replaced_by_a_scanned_card(case):
    lines = [ProxyLine(*line) for line in case["lines"]]
    for order in (lines, lines[::-1]):
        found = scan_rules.replaced_proxy(order, *case["scanned"])
        key = None if found is None else [found.language_code, found.card_set_id]
        assert key == case["expected"]


# --------------------------------------------------------------------------
# Contract
# --------------------------------------------------------------------------

PRINTING = {"card_id": 1, "card_set_id": 2, "language_code": "EN"}


def test_the_five_types_are_in_the_journal_and_in_the_batch():
    names = [
        operation.model_fields["type"].annotation.__args__[0]
        for operation in LOT23_SYNC_OPERATIONS
    ]
    assert names == [
        "scan.confirm_deck",
        "scan.confirm_loan",
        "scan.confirm_return",
        "loan_draft.save",
        "loan_draft.delete",
    ]
    assert set(names) <= {name.value for name in SyncOperationType}
    assert SyncResourceKind.LOAN_DRAFT == "loan_draft"


def test_an_answer_of_v290_keeps_its_fingerprint():
    """A queue written before the lot replays: same body, same key, same verdict."""
    operation = ScanConfirmOperation.model_validate(
        {
            "type": "scan.confirm",
            "operation_id": "7b0e9b62-3a75-4d0f-9f0e-0f4f0f0a0001",
            "recorded_at": "2027-01-01T20:00:00+01:00",
            "scan_id": "7b0e9b62-3a75-4d0f-9f0e-0f4f0f0a0002",
            "data": PRINTING,
        }
    )
    assert fingerprint(operation) == V290_FINGERPRINT


V290_FINGERPRINT = "4c492d76e70ad597bebf3b2cb1e4a4e759941defc28d3754e03585cc7b91dcd5"


def test_a_scan_of_v290_is_for_the_collection():
    body = {"photo": encoded(jpeg()), "taken_at": datetime.now(UTC).isoformat()}
    scan = ScanWrite.model_validate(body)
    assert (scan.target, scan.sure) == (None, False)


@pytest.mark.parametrize(
    ("kind", "fields", "valid"),
    [
        ("deck", {"deck": {"deck_id": 1}}, True),
        ("checklist", {"deck": {"deck_id": 1}}, True),
        ("checklist", {"loan": {"loan_id": 1}}, False),
        ("loan", {"loan": {"client_ref": "draft"}}, True),
        ("return", {"loan": {"loan_id": 1}}, True),
        ("deck", {}, False),
        ("deck", {"loan": {"loan_id": 1}}, False),
        ("loan", {"deck": {"deck_id": 1}}, False),
        ("return", {"deck": {"deck_id": 1}, "loan": {"loan_id": 1}}, False),
    ],
)
def test_a_target_designates_what_its_kind_calls_for(kind, fields, valid):
    body = {"kind": kind, **fields}
    if valid:
        assert ScanTarget.model_validate(body).kind is ScanTargetKind(kind)
    else:
        with pytest.raises(ValidationError, match="target takes"):
            ScanTarget.model_validate(body)


@pytest.mark.parametrize(
    ("schema", "fields"),
    [
        (
            ScanDeckValidation,
            {
                "deck": {"deck_id": 1},
                "new_copy": True,
                "inventory": {"inventory_id": 1},
            },
        ),
        (
            ScanLoanValidation,
            {
                "loan": {"loan_id": 1},
                "inventory": {"inventory_id": 1},
                "deck": {"deck_id": 1},
            },
        ),
        (
            ScanReturnValidation,
            {
                "loan": {"loan_id": 1},
                "inventory": {"inventory_id": 1},
                "deck": {"deck_id": 1},
                "returned_on": TODAY,
            },
        ),
    ],
)
def test_an_answer_names_one_source(schema, fields):
    with pytest.raises(ValidationError, match="exclude each other"):
        schema.model_validate(PRINTING | fields)


# --------------------------------------------------------------------------
# World of the cases
# --------------------------------------------------------------------------


@pytest.fixture
def api(api, db):
    return login_default_account(api, db)


@pytest.fixture
def world(db, api):
    """A card in two sets, a deck that allows proxies, two storages, a friend."""
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    old, new = make_card_set(db, "Jyhad"), make_card_set(db, "V5")
    for card_set in (old, new):
        make_printing(db, card, card_set)
    deck = make_deck(db, "Ventrue", proxy_allowed=True)
    friend = make_player(db, "Léa")
    unsorted_id = unsorted_inventory_id(db)
    db.commit()
    storages = {
        name: api.post("/inventaires", json={"name": name, "kind": "binder"}).json()[
            "id"
        ]
        for name in ("Binder", "Box")
    }
    return SimpleNamespace(
        card=card,
        old=old.id,
        new=new.id,
        deck_id=deck.id,
        friend_id=friend.id,
        unsorted=unsorted_id,
        binder=storages["Binder"],
        box=storages["Box"],
    )


def own(db, world, quantity=1, inventory_id=None, card_set_id=None):
    make_copy(
        db,
        world.card,
        "EN",
        quantity,
        card_set_id=card_set_id or world.new,
        inventory_id=inventory_id or world.unsorted,
    )
    db.commit()


def play(db, world, quantity, proxies, card_set_id=None):
    db.add(
        DeckCard(
            deck_id=world.deck_id,
            user_id=default_user_id(db),
            card_id=world.card.id,
            language_code="EN",
            card_set_id=card_set_id or world.new,
            quantity=quantity,
            proxy_quantity=proxies,
        )
    )
    db.commit()


def printing(world, **changes) -> dict:
    return {
        "card_id": world.card.id,
        "card_set_id": world.new,
        "language_code": "EN",
        **changes,
    }


def take_photo(api, world, target, **changes):
    scan_id = str(uuid4())
    body = {
        "photo": encoded(jpeg()),
        "taken_at": datetime.now(UTC).isoformat(),
        "card_ids": [world.card.id],
        "card_set_id": world.new,
        "language_code": "EN",
        "target": target,
        **changes,
    }
    return scan_id, api.put(f"/scans/{scan_id}", json=body)


def waiting(api) -> list[dict]:
    return api.get("/scans", params={"scope": "all"}).json()


def sync(api, type_, **fields) -> dict:
    operation = {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": f"{TODAY}T20:00:00+01:00",
        **fields,
    }
    response = api.post("/sync", json={"operations": [operation]})
    assert response.status_code == 200, response.text
    return response.json()["results"][0]


def outcome(result: dict) -> str:
    """`applied`, or the code of the refusal."""
    error = result.get("error")
    return result["outcome"] if error is None else error["reason"]


def for_deck(api, world, scan_id=None, **changes) -> str:
    data = printing(world, deck={"deck_id": world.deck_id}, **changes)
    scan_id = scan_id or str(uuid4())
    return outcome(sync(api, "scan.confirm_deck", scan_id=scan_id, data=data))


def for_loan(api, world, loan, **changes) -> str:
    data = printing(world, loan=loan, **changes)
    return outcome(sync(api, "scan.confirm_loan", scan_id=str(uuid4()), data=data))


def prepare(api, world, direction="out", draft_id=None, **changes) -> dict:
    """Prepares a loan; returns its designation."""
    draft_id = draft_id or str(uuid4())
    data = {
        "direction": direction,
        "player": {"player_id": world.friend_id},
        "lent_on": TODAY,
        **changes,
    }
    assert outcome(sync(api, "loan_draft.save", draft_id=draft_id, data=data)) == (
        "applied"
    )
    return {"client_ref": draft_id}


def lines(db) -> dict[int, tuple[int, int]]:
    """Lines of the deck by set: quantity, proxies."""
    db.expire_all()
    return {
        line.card_set_id: (line.quantity, line.proxy_quantity)
        for line in db.scalars(select(DeckCard))
    }


def owned(db, card_set_id) -> dict[int, int]:
    db.expire_all()
    rows = select(CardCopy).where(
        CardCopy.card_set_id == card_set_id, CardCopy.quantity_owned > 0
    )
    return {row.inventory_id: row.quantity_owned for row in db.scalars(rows)}


def loan_lines(api) -> list[tuple]:
    return [
        (
            line["quantity"],
            line["returned_quantity"],
            line["inventory_id"],
            line["deck_id"],
        )
        for loan in api.get("/prets").json()
        for line in loan["lines"]
    ]


# --------------------------------------------------------------------------
# Targets (T)
# --------------------------------------------------------------------------


@PENDING_B1
@pytest.mark.parametrize("kind", ["deck", "checklist"])
def test_t1_a_scan_for_a_deck_is_not_one_of_the_collection(api, world, kind):
    target = {"kind": kind, "deck": {"deck_id": world.deck_id}}
    _, response = take_photo(api, world, target, sure=True)
    assert response.status_code == 200, response.text
    assert api.get("/scans").json() == []
    (scan,) = waiting(api)
    assert (scan["sure"], scan["target"]["deck_id"]) == (True, world.deck_id)
    assert scan["target"]["kind"] == kind


@PENDING_B1
def test_t2_a_deck_created_offline_is_designated_by_its_reference(api, world):
    ref = str(uuid4())
    created = sync(api, "deck.create", client_ref=ref, data={"name": "Tremere"})
    target = {"kind": "deck", "deck": {"client_ref": ref}}
    _, response = take_photo(api, world, target)
    assert response.json()["target"]["deck_id"] == created["resource"]["deck_id"]


@PENDING_B1
@pytest.mark.parametrize(
    "target",
    [
        {"kind": "deck", "deck": {"deck_id": 999}},
        {"kind": "loan", "loan": {"loan_id": 999}},
        {"kind": "return", "loan": {"loan_id": 999}},
        {"kind": "loan", "loan": {"client_ref": "unknown"}},
    ],
)
def test_t3_an_unknown_target_is_a_404(api, world, target):
    _, response = take_photo(api, world, target)
    assert response.status_code == 404
    assert waiting(api) == []


@PENDING_B1
def test_t4_t5_an_archived_deck_still_receives_and_a_deleted_one_refuses(api, world):
    target = {"kind": "deck", "deck": {"deck_id": world.deck_id}}
    api.patch(f"/decks/{world.deck_id}", json={"archived": True})
    _, archived = take_photo(api, world, target)
    assert archived.status_code == 200
    api.delete(f"/decks/{world.deck_id}")
    _, deleted = take_photo(api, world, target)
    assert (deleted.status_code, deleted.json()["code"]) == (
        409,
        "deck_deleted_read_only",
    )
    # T7: its waiting scans went with it, photos included.
    assert waiting(api) == []
    assert list(scan_storage.pending_files()) == []


@PENDING_B1
@pytest.mark.parametrize("confirmed", [False, True])
def test_t7_deleting_a_loan_deletes_its_waiting_scans(api, db, world, confirmed):
    loan = prepare(api, world, "in")
    take_photo(api, world, {"kind": "loan", "loan": loan})
    if confirmed:
        assert for_loan(api, world, loan) == "applied"
        assert outcome(sync(api, "loan.delete", loan=loan)) == "applied"
    else:
        draft_id = loan["client_ref"]
        assert outcome(sync(api, "loan_draft.delete", draft_id=draft_id)) == "applied"
    assert waiting(api) == []
    assert list(scan_storage.pending_files()) == []


@PENDING_B1
def test_t8_the_waiting_scans_of_a_prepared_loan_follow_it(api, world):
    loan = prepare(api, world, "in")
    take_photo(api, world, {"kind": "loan", "loan": loan})
    assert waiting(api)[0]["target"]["loan_draft_id"] == loan["client_ref"]
    assert for_loan(api, world, loan) == "applied"
    (created,) = api.get("/prets").json()
    target = waiting(api)[0]["target"]
    assert (target["loan_id"], target.get("loan_draft_id")) == (created["id"], None)
    # A photo that arrives later still finds the loan.
    _, late = take_photo(api, world, {"kind": "loan", "loan": loan})
    assert late.json()["target"]["loan_id"] == created["id"]


# --------------------------------------------------------------------------
# Decks (K)
# --------------------------------------------------------------------------


@PENDING_B1
def test_k1_a_free_copy_of_unsorted_goes_to_the_deck(api, db, world):
    own(db, world)
    own(db, world, inventory_id=world.binder)
    assert for_deck(api, world) == "applied"
    assert lines(db) == {world.new: (1, 0)}
    assert owned(db, world.new) == {world.unsorted: 1, world.binder: 1}


@PENDING_B1
def test_k2_the_only_storage_gives_its_copy(api, db, world):
    own(db, world, inventory_id=world.binder)
    assert for_deck(api, world) == "applied"
    assert lines(db) == {world.new: (1, 0)}
    # The deck draws from "Non rangé": the copy moves there.
    assert owned(db, world.new) == {world.unsorted: 1}


@PENDING_B1
def test_k3_k4_several_storages_wait_for_a_choice(api, db, world):
    own(db, world, inventory_id=world.binder)
    own(db, world, inventory_id=world.box)
    scan_id, _ = take_photo(
        api, world, {"kind": "deck", "deck": {"deck_id": world.deck_id}}
    )
    assert for_deck(api, world, scan_id) == "scan_source_ambiguous"
    assert [scan["id"] for scan in waiting(api)] == [scan_id]
    chosen = {"inventory_id": world.box}
    assert for_deck(api, world, scan_id, inventory=chosen) == "applied"
    assert owned(db, world.new) == {world.unsorted: 1, world.binder: 1}
    assert waiting(api) == []


@PENDING_B1
def test_k5_a_chosen_storage_without_a_free_copy_refuses(api, db, world):
    own(db, world)
    chosen = {"inventory_id": world.box}
    assert for_deck(api, world, inventory=chosen) not in ("applied", "replayed")
    assert lines(db) == {}


@PENDING_B1
@pytest.mark.parametrize(("held", "new_copy"), [(0, False), (1, True)])
def test_k6_k7_without_a_free_copy_or_when_new_one_joins(
    api, db, world, held, new_copy
):
    if held:
        own(db, world, held)
    assert for_deck(api, world, new_copy=new_copy) == "applied"
    assert lines(db) == {world.new: (1, 0)}
    assert owned(db, world.new) == {world.unsorted: held + 1}


@PENDING_B1
def test_k8_k9_a_proxy_is_replaced_whatever_its_printing(api, db, world):
    play(db, world, 1, 1)
    play(db, world, 2, 1, card_set_id=world.old)
    own(db, world, card_set_id=world.old)
    assert for_deck(api, world) == "applied"
    assert lines(db) == {world.new: (1, 0), world.old: (2, 1)}
    assert for_deck(api, world) == "applied"
    assert lines(db) == {world.new: (2, 0), world.old: (1, 0)}
    assert for_deck(api, world) == "applied"
    assert lines(db) == {world.new: (3, 0), world.old: (1, 0)}


@PENDING_B1
def test_k10_an_archived_deck_is_locked(api, db, world):
    target = {"kind": "deck", "deck": {"deck_id": world.deck_id}}
    scan_id, _ = take_photo(api, world, target)
    api.patch(f"/decks/{world.deck_id}", json={"archived": True})
    assert for_deck(api, world, scan_id) == "deck_archived"
    assert len(waiting(api)) == 1
    api.patch(f"/decks/{world.deck_id}", json={"archived": False})
    assert for_deck(api, world, scan_id) == "applied"


@PENDING_B1
def test_k11_k12_a_scan_is_handled_once_even_if_never_sent(api, db, world):
    scan_id = str(uuid4())
    assert for_deck(api, world, scan_id) == "applied"
    assert for_deck(api, world, scan_id) == "scan_already_handled"
    assert lines(db) == {world.new: (1, 0)}


# --------------------------------------------------------------------------
# Checklist (V)
# --------------------------------------------------------------------------


def checked(api, world, replaced_set_id, scan_id=None) -> str:
    """Answers a scan of the checklist with the real copy it stands for."""
    replaced = {"card_set_id": replaced_set_id, "language_code": "EN"}
    return for_deck(api, world, scan_id, in_place_of=replaced)


@PENDING_B1
def test_v1_a_copy_already_in_the_deck_changes_nothing(api, db, world):
    own(db, world)
    play(db, world, 1, 0)
    target = {"kind": "checklist", "deck": {"deck_id": world.deck_id}}
    scan_id, _ = take_photo(api, world, target)
    assert checked(api, world, world.new, scan_id) == "applied"
    assert lines(db) == {world.new: (1, 0)}
    assert owned(db, world.new) == {world.unsorted: 1}
    assert waiting(api) == []
    assert checked(api, world, world.new, scan_id) == "scan_already_handled"


@PENDING_B1
@pytest.mark.parametrize("held", [0, 1])
def test_v2_another_printing_takes_the_place_of_the_real_copy(api, db, world, held):
    own(db, world, card_set_id=world.old)
    play(db, world, 2, 1, card_set_id=world.old)
    if held:
        own(db, world, inventory_id=world.binder)
    assert checked(api, world, world.old) == "applied"
    # The proxy stays; the replaced copy is free again in "Non rangé".
    assert lines(db) == {world.old: (1, 1), world.new: (1, 0)}
    assert owned(db, world.old) == {world.unsorted: 1}
    assert owned(db, world.new) == {world.unsorted: 1}


@PENDING_B1
def test_v3_v4_the_replaced_copy_must_be_real(api, db, world):
    assert checked(api, world, world.old) == "deck_card_not_found"
    play(db, world, 1, 1, card_set_id=world.old)
    assert checked(api, world, world.old) == "deck_line_real_copies_insufficient"
    assert lines(db) == {world.old: (1, 1)}


# --------------------------------------------------------------------------
# Loans (L)
# --------------------------------------------------------------------------


@PENDING_B1
def test_l1_l2_the_first_card_creates_the_loan_and_the_next_join_it(api, db, world):
    own(db, world, 2)
    loan = prepare(api, world)
    assert for_loan(api, world, loan) == "applied"
    (created,) = api.get("/prets").json()
    assert created["draft_id"] == loan["client_ref"]
    assert api.get("/prets/preparations").json() == []
    # Second device: it still designates the prepared loan.
    assert for_loan(api, world, loan) == "applied"
    assert loan_lines(api) == [(2, 0, world.unsorted, None)]


@PENDING_B1
def test_l3_several_sources_wait_for_a_choice(api, db, world):
    own(db, world)
    own(db, world, inventory_id=world.binder)
    loan = prepare(api, world)
    assert for_loan(api, world, loan) == "scan_source_ambiguous"
    # Nothing was written: the loan is still being prepared.
    assert len(api.get("/prets/preparations").json()) == 1
    chosen = {"inventory_id": world.binder}
    assert for_loan(api, world, loan, inventory=chosen) == "applied"
    assert loan_lines(api) == [(1, 0, world.binder, None)]


@PENDING_B1
def test_l4_a_deck_can_be_the_only_source(api, db, world):
    own(db, world)
    play(db, world, 1, 0)
    assert for_loan(api, world, prepare(api, world)) == "applied"
    assert loan_lines(api) == [(1, 0, None, world.deck_id)]


@PENDING_B1
def test_l5_a_card_without_a_free_copy_joins_then_is_lent(api, db, world):
    assert for_loan(api, world, prepare(api, world)) == "applied"
    assert owned(db, world.new) == {world.unsorted: 1}
    assert loan_lines(api) == [(1, 0, world.unsorted, None)]


@PENDING_B1
def test_l6_a_borrowed_card_stays_out_of_the_collection(api, db, world):
    assert for_loan(api, world, prepare(api, world, "in")) == "applied"
    assert owned(db, world.new) == {}
    assert loan_lines(api) == [(1, 0, None, None)]


@PENDING_B1
def test_l7_a_borrowed_card_serves_a_deck(api, db, world):
    play(db, world, 1, 1, card_set_id=world.old)
    served = {"deck_id": world.deck_id}
    assert for_loan(api, world, prepare(api, world, "in"), deck=served) == "applied"
    assert lines(db) == {world.new: (1, 0)}
    assert loan_lines(api) == [(1, 0, None, world.deck_id)]


@PENDING_B1
def test_l8_a_returned_loan_is_locked(api, db, world):
    loan = prepare(api, world, "in")
    assert for_loan(api, world, loan) == "applied"
    line = printing(world, quantity=1)
    data = {"returned_on": TODAY, "lines": [line]}
    assert outcome(sync(api, "loan.return", loan=loan, data=data)) == "applied"
    assert for_loan(api, world, loan) == "loan_returned_locked"


@PENDING_B1
def test_l9_an_unknown_prepared_loan_is_unresolved(api, world):
    data = printing(world, loan={"client_ref": str(uuid4())})
    result = sync(api, "scan.confirm_loan", scan_id=str(uuid4()), data=data)
    assert result["error"]["code"] == "unresolved_client_ref"


@PENDING_B1
def test_l10_the_loan_is_changed_by_the_identifier_it_was_prepared_under(api, world):
    loan = prepare(api, world, "in")
    assert for_loan(api, world, loan) == "applied"
    data = {"notes": "For the tournament"}
    assert outcome(sync(api, "loan.update", loan=loan, data=data)) == "applied"
    assert api.get("/prets").json()[0]["notes"] == "For the tournament"


# --------------------------------------------------------------------------
# Returns (R)
# --------------------------------------------------------------------------


@PENDING_B1
def test_r1_r2_r3_a_return_follows_the_lines_of_the_loan(api, world):
    loan = prepare(api, world, "in")
    assert for_loan(api, world, loan) == "applied"
    assert for_loan(api, world, loan) == "applied"

    def give_back(**changes) -> str:
        data = printing(world, loan=loan, returned_on=TODAY, **changes)
        fields = {"scan_id": str(uuid4()), "data": data}
        return outcome(sync(api, "scan.confirm_return", **fields))

    assert give_back(card_set_id=world.old) == "loan_line_not_found"
    assert give_back() == "applied"
    assert loan_lines(api) == [(2, 1, None, None)]
    assert give_back() == "applied"
    assert give_back() == "loan_return_exceeds_outstanding"


@PENDING_B1
@pytest.mark.parametrize(
    ("read", "result"), [("new", "validated"), ("old", "corrected")]
)
def test_r4_a_return_joins_the_study_set_like_any_scan(
    api, db, world, monkeypatch, read, result
):
    api.put("/moi/partage-scans", json={"enabled": True})
    monkeypatch.setattr(scans.random, "random", lambda: 0)
    loan = prepare(api, world, "in")
    assert for_loan(api, world, loan) == "applied"
    target = {"kind": "return", "loan": loan}
    scan_id, sent = take_photo(
        api, world, target, card_set_id=getattr(world, read)
    )
    assert sent.json()["kept_if_corrected"] is True
    data = printing(world, loan=loan, returned_on=TODAY)
    sync(api, "scan.confirm_return", scan_id=scan_id, data=data)
    assert len(list(scan_storage.study_files())) == 1
    assert db.scalars(select(StudyPhoto.outcome)).all() == [result]


# --------------------------------------------------------------------------
# Loans being prepared (P)
# --------------------------------------------------------------------------


@PENDING_B1
def test_p1_p2_a_prepared_loan_is_rewritten_as_a_whole(api, world):
    loan = prepare(api, world, due_on="2027-02-01", notes="Club")
    prepare(api, world, "in", draft_id=loan["client_ref"])
    (draft,) = api.get("/prets/preparations").json()
    assert (draft["id"], draft["direction"]) == (loan["client_ref"], "in")
    assert (draft["due_on"], draft["notes"]) == (None, None)


@PENDING_B1
def test_p3_p4_the_header_follows_the_rules_of_a_loan(api, db, world):
    me_id = players.get_or_create_me(db, default_user_id(db), "Moi").id
    db.commit()
    base = {"direction": "out", "lent_on": TODAY}
    for changes, code in (
        ({"player": {"player_id": me_id}}, "loan_to_me"),
        ({"player": {"player_id": 999}}, "player_not_found"),
        (
            {"player": {"player_id": world.friend_id}, "due_on": "2027-01-01"},
            "loan_due_before_lent",
        ),
    ):
        response = api.put(f"/prets/preparations/{uuid4()}", json=base | changes)
        assert response.json()["code"] == code


@PENDING_B1
def test_p5_p6_once_a_loan_the_draft_is_gone_for_good(api, world):
    loan = prepare(api, world, "in")
    assert for_loan(api, world, loan) == "applied"
    draft_id = loan["client_ref"]
    body = {
        "direction": "in",
        "player": {"player_id": world.friend_id},
        "lent_on": TODAY,
    }
    late = sync(api, "loan_draft.save", draft_id=draft_id, data=body)
    assert outcome(late) == "loan_draft_confirmed"
    assert outcome(sync(api, "loan_draft.delete", draft_id=draft_id)) == "applied"
    assert len(api.get("/prets").json()) == 1


@PENDING_B1
def test_p7_a_person_with_a_prepared_loan_is_not_deleted(api, world):
    prepare(api, world)
    response = api.delete(f"/joueurs/{world.friend_id}")
    assert (response.status_code, response.json()["code"]) == (409, "player_has_loans")


@PENDING_B1
def test_p8_a_prepared_loan_lasts_as_long_as_its_scans(api, db, world, monkeypatch):
    loan = prepare(api, world)
    now = utcnow()
    monkeypatch.setattr(scans, "utcnow", lambda: now + timedelta(days=6))
    taken_at = (datetime.now(UTC) + timedelta(days=6)).isoformat()
    take_photo(api, world, {"kind": "loan", "loan": loan}, taken_at=taken_at)
    for days, kept in ((8, 1), (14, 0)):
        later = now + timedelta(days=days)
        monkeypatch.setattr(scans, "utcnow", lambda later=later: later)
        scans.housekeeping(db)
        assert len(api.get("/prets/preparations").json()) == kept


@PENDING_B1
def test_j1_the_journal_says_nothing_of_the_target(api, db, world):
    own(db, world)
    result = sync(
        api,
        "scan.confirm_deck",
        scan_id=str(uuid4()),
        data=printing(world, deck={"deck_id": world.deck_id}),
    )
    named = {key: value for key, value in result["resource"].items() if value}
    assert named == {"kind": "scan"}
    entry = db.scalars(select(SyncOperation)).one()
    assert (entry.deck_id, entry.card_id, entry.loan_id) == (None, None, None)


# --------------------------------------------------------------------------
# Model
# --------------------------------------------------------------------------


def _waiting_scan(db, **fields) -> Scan:
    scan = Scan(
        user_id=default_user_id(db),
        id=str(uuid4()),
        taken_at=utcnow(),
        draw=0.5,
        bytes=10,
        **fields,
    )
    db.add(scan)
    db.commit()
    return scan


@pytest.mark.parametrize("kind", [ScanTargetKind.DECK, ScanTargetKind.CHECKLIST])
def test_the_default_list_keeps_to_the_collection(api, db, world, kind):
    """What a device on v2.9.0 reads: it would put the other cards in the Collection."""
    here = _waiting_scan(db).id
    there = _waiting_scan(db, target=kind, deck_id=world.deck_id).id
    assert [scan["id"] for scan in api.get("/scans").json()] == [here]
    assert {scan["id"] for scan in waiting(api)} == {here, there}
    assert api.get("/scans", params={"scope": "deck"}).status_code == 422


def test_a_handled_scan_forgets_its_target(api, db, world):
    scan = _waiting_scan(db, target=ScanTargetKind.DECK, deck_id=world.deck_id)
    assert api.delete(f"/scans/{scan.id}").status_code == 204
    db.refresh(scan)
    assert (scan.target, scan.deck_id, scan.closed_at is None) == (None, None, False)


def test_deleting_a_loan_deletes_its_scans_in_the_database(api, db, world):
    loan = Loan(
        user_id=default_user_id(db),
        direction="in",
        player_id=world.friend_id,
        lent_on=utcnow().date(),
    )
    db.add(loan)
    db.commit()
    _waiting_scan(db, target=ScanTargetKind.RETURN, loan_id=loan.id)
    assert api.delete(f"/prets/{loan.id}").status_code == 204
    assert waiting(api) == []
