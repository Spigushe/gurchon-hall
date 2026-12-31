"""`POST /sync` under real concurrency: does the write lock hold?

What is at stake is known limit no. 1 of `docs/lots/00-02-socle/decisions.md`: the
stock accounting is a "check then write", so two simultaneous writes could each find
enough copies and, together, allocate too many. These tests start **real threads**
against a **real SQLite database** (file), without simulating concurrency.

As the race is rare in the natural state, **its window is widened**: the availability
check is wrapped in a short pause, after it has given its verdict and before the
write. Without the lock, all threads pass the check before any writes; with it, they
queue up. (Checked by hand: with a deferred `BEGIN` instead of `BEGIN IMMEDIATE` in
`app.db.locking`, the three race tests fail, at each try.)
"""

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import Session

from app.db.locking import WriteLockTimeout, serialized_writes
from app.db.session import get_session
from app.main import app
from app.models import CardCategory, CardCopy, DeckCard
from app.schemas.collection import CardCopyCreate
from app.services import decks, stock
from tests.auth_helpers import DEFAULT_PASSWORD, log_in
from tests.helpers import (
    DEFAULT_ACCOUNT_EMAIL,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_printing,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-09-20T20:00:00+02:00"
RACE_WINDOW = 0.05  # seconds between the check and the write


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): these concurrency tests bear on the write
    lock, not on authentication itself.
    """
    return login_default_account(api, db)


def op(type_: str, **fields) -> dict:
    return {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
    } | fields


def widen_the_race(monkeypatch) -> None:
    """Pause after the availability check, before writing the line."""
    check = decks._check_allocation

    def slow_check(*args, **kwargs):
        check(*args, **kwargs)
        time.sleep(RACE_WINDOW)

    monkeypatch.setattr(decks, "_check_allocation", slow_check)


def run_concurrently(calls):
    """Starts all the calls at once (barrier) and returns their results."""
    barrier = threading.Barrier(len(calls))

    def run(call):
        barrier.wait()
        return call()

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        return [future.result() for future in [pool.submit(run, c) for c in calls]]


# --------------------------------------------------------------------------
# The core: stock accounting no longer over-allocates
# --------------------------------------------------------------------------


def test_concurrent_batches_cannot_oversubscribe_a_stock_entry(
    api, db, world, monkeypatch
):
    """Three copies, six decks each wanting one, at the same instant."""
    card = make_card(db, "Rare Copy", CardCategory.LIBRARY)
    copy = make_copy(db, card, "EN", quantity_owned=3)
    deck_ids = [make_deck(db, f"Course {n}").id for n in range(6)]
    db.commit()
    # The identifiers are read here: the threads must not refresh, at the same time,
    # objects of the test session (it is not shared).
    card_id = card.id
    card_set_id = copy.card_set_id
    widen_the_race(monkeypatch)

    def send(deck_id):
        return lambda: api.post(
            "/sync",
            json={
                "operations": [
                    op(
                        "deck_card.upsert",
                        deck={"deck_id": deck_id},
                        data={
                            "card_id": card_id,
                            "language_code": "EN",
                            "card_set_id": card_set_id,
                            "quantity": 1,
                        },
                    )
                ]
            },
        )

    responses = run_concurrently([send(deck_id) for deck_id in deck_ids])

    assert [r.status_code for r in responses] == [200] * 6
    results = [r.json()["results"][0] for r in responses]
    applied = [r for r in results if r["outcome"] == "applied"]
    refused = [r for r in results if r["outcome"] == "rejected"]
    assert len(applied) == 3
    assert len(refused) == 3
    assert {r["error"]["code"] for r in refused} == {"conflict"}
    assert all("Not enough" in r["error"]["message"] for r in refused)

    db.expire_all()
    unsorted = unsorted_inventory_id(db, world.user_id)
    assert (
        stock.allocated_real(db, world.user_id, unsorted, card_id, "EN", card_set_id)
        == 3
    )  # never 4-6
    assert db.scalar(select(func.count()).select_from(DeckCard)) == 3 + 1  # + `world`


def test_concurrent_replays_of_one_batch_apply_it_once(api, db, world):
    """The replay that overtakes the original (slow network, impatient client)."""
    deposit = op(
        "bundle.deposit",
        bundle_id=world.bundle.id,
        data={"language_code": "FR", "count": 1},
    )
    body = {"operations": [deposit]}

    responses = run_concurrently([lambda: api.post("/sync", json=body)] * 5)

    assert [r.status_code for r in responses] == [200] * 5
    outcomes = sorted(r.json()["results"][0]["outcome"] for r in responses)
    assert outcomes == ["applied"] + ["replayed"] * 4
    db.expire_all()
    # 0 owned at the start, 2 copies in the product: deposited only once.
    assert (
        db.scalar(
            select(CardCopy.quantity_owned).where(
                CardCopy.card_id == world.card.id, CardCopy.language_code == "FR"
            )
        )
        == 2
    )


def test_concurrent_lowering_of_the_stock_cannot_undercut_an_allocation(
    api, db, world, monkeypatch
):
    """The other direction of the race: lowering the stock while it is being
    allocated.
    """
    card = make_card(db, "Contested", CardCategory.LIBRARY)
    copy = make_copy(db, card, "EN", quantity_owned=3)
    card_set_id = copy.card_set_id
    deck = make_deck(db, "Preneur")
    db.commit()
    widen_the_race(monkeypatch)

    take = op(
        "deck_card.upsert",
        deck={"deck_id": deck.id},
        data={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": card_set_id,
            "quantity": 3,
        },
    )
    lower = op(
        "stock.upsert",
        data={
            "card_id": card.id,
            "language_code": "EN",
            "card_set_id": card_set_id,
            "quantity_owned": 1,
        },
    )
    responses = run_concurrently(
        [
            lambda: api.post("/sync", json={"operations": [take]}),
            lambda: api.post("/sync", json={"operations": [lower]}),
        ]
    )
    assert [r.status_code for r in responses] == [200, 200]
    # Exactly one of the two passes: they contradict each other (3 allocated ≠ 1 owned).
    outcomes = sorted(r.json()["results"][0]["outcome"] for r in responses)
    assert outcomes == ["applied", "rejected"]

    db.expire_all()
    owned = db.scalar(
        select(CardCopy.quantity_owned).where(CardCopy.card_id == card.id)
    )
    # Depending on the arrival order, one of the two is refused: never both applied.
    unsorted = unsorted_inventory_id(db, world.user_id)
    assert (
        stock.allocated_real(db, world.user_id, unsorted, card.id, "EN", card_set_id)
        <= owned
    )


# --------------------------------------------------------------------------
# The lock itself
# --------------------------------------------------------------------------


def test_the_lock_survives_the_commits_of_the_services(db_engine, db, world):
    """A service `commit()` only releases its savepoint.

    On an ordinary session it would release the lock; that is what would prevent
    holding a batch from end to end.
    """
    card = make_card(db, "Locked", CardCategory.LIBRARY)
    printing = make_printing(db, card)
    db.commit()
    impatient = create_engine(db_engine.url, connect_args={"timeout": 0.2})

    with serialized_writes(db_engine) as session:
        stock.create_copy(
            session,
            world.user_id,
            unsorted_inventory_id(session, world.user_id),
            CardCopyCreate(
                card_id=card.id,
                language_code="EN",
                card_set_id=printing.card_set_id,
                quantity_owned=1,
            ),
        )  # commit() of the service, inside the block
        with pytest.raises(WriteLockTimeout):
            with serialized_writes(impatient):
                pytest.fail("le verrou aurait dû être tenu")

    # The block has exited: the lock is released, and the write is committed.
    with serialized_writes(impatient) as session:
        assert (
            session.scalar(
                select(func.count())
                .select_from(CardCopy)
                .where(CardCopy.card_id == card.id)
            )
            == 1
        )
    impatient.dispose()


def test_an_exception_in_the_block_undoes_everything_and_releases_the_lock(
    db_engine, db, world
):
    card = make_card(db, "Undone", CardCategory.LIBRARY)
    printing = make_printing(db, card)
    db.commit()

    with pytest.raises(RuntimeError):
        with serialized_writes(db_engine) as session:
            stock.create_copy(
                session,
                world.user_id,
                unsorted_inventory_id(session, world.user_id),
                CardCopyCreate(
                    card_id=card.id,
                    language_code="EN",
                    card_set_id=printing.card_set_id,
                    quantity_owned=1,
                ),
            )
            raise RuntimeError("boum")

    assert (
        db.scalar(
            select(func.count())
            .select_from(CardCopy)
            .where(CardCopy.card_id == card.id)
        )
        == 0
    )
    with serialized_writes(db_engine):  # lock released
        pass


def test_a_service_rollback_only_undoes_its_own_operation(db_engine, db, world):
    """A service `rollback()` goes back to its savepoint, no further."""
    kept = make_card(db, "Kept", CardCategory.LIBRARY)
    printing = make_printing(db, kept)
    db.commit()

    with serialized_writes(db_engine) as session:
        stock.create_copy(
            session,
            world.user_id,
            unsorted_inventory_id(session, world.user_id),
            CardCopyCreate(
                card_id=kept.id,
                language_code="EN",
                card_set_id=printing.card_set_id,
            ),
        )
        session.add(
            CardCopy(
                user_id=world.user_id,
                inventory_id=unsorted_inventory_id(db, world.user_id),
                card_id=kept.id,
                language_code="FR",
                card_set_id=printing.card_set_id,
                quantity_owned=1,
            )
        )
        session.rollback()  # what a refusing service does

    languages = list(
        db.scalars(select(CardCopy.language_code).where(CardCopy.card_id == kept.id))
    )
    assert languages == ["EN"]


def test_readers_are_not_blocked_while_a_batch_holds_the_lock(db_engine, db, world):
    """`BEGIN IMMEDIATE` only takes the right to write: one can read in parallel."""
    impatient = create_engine(db_engine.url, connect_args={"timeout": 0.2})
    with serialized_writes(db_engine):
        with Session(impatient) as reader:
            assert reader.execute(text("SELECT count(*) FROM card")).scalar() >= 1
    impatient.dispose()


# --------------------------------------------------------------------------
# Lock not obtained
# --------------------------------------------------------------------------


def test_a_batch_that_cannot_get_the_lock_answers_503_and_writes_nothing(
    db_engine, db, world
):
    """Outside the 200 contract: it is not a verdict on the batch, it is sent back as
    is.
    """
    impatient = create_engine(db_engine.url, connect_args={"timeout": 0.2})

    def session_on_impatient():
        with Session(impatient, autoflush=False, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = session_on_impatient
    batch = {
        "operations": [
            op(
                "stock.upsert",
                data={
                    "card_id": world.card.id,
                    "language_code": "EN",
                    "card_set_id": world.printing.card_set_id,
                    "quantity_owned": 9,
                },
            )
        ]
    }
    try:
        with TestClient(app) as client:
            log_in(client, DEFAULT_ACCOUNT_EMAIL, DEFAULT_PASSWORD)
            with serialized_writes(db_engine):  # another write is in progress
                blocked = client.post("/sync", json=batch)
            assert blocked.status_code == 503
            assert blocked.headers["retry-after"] == "1"
            db.expire_all()
            assert db.scalar(
                select(CardCopy.quantity_owned).where(
                    CardCopy.card_id == world.card.id, CardCopy.language_code == "EN"
                )
            ) == 4

            # The lock is released: the same batch, key included, passes.
            retried = client.post("/sync", json=batch)
            assert retried.status_code == 200
            assert retried.json()["results"][0]["outcome"] == "applied"
    finally:
        app.dependency_overrides.clear()
        impatient.dispose()
