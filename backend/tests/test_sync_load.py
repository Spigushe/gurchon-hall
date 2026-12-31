"""A batch of 200 operations: what it costs, and how long it holds the lock.

**These are measurements, not thresholds.** The contract caps a batch at 200
operations (`MAX_SYNC_OPERATIONS`) and makes other writes wait while it holds the
write lock (`app.db.locking`, `BEGIN IMMEDIATE`, driver wait timeout: 5 s). No test
here compares a time to a threshold: the machine, the disk and the load make the
value vary, and a brittle threshold would fail the suite for the wrong reasons. The
tests check that the batch **completes correctly** at full size, and print the
durations taken (`pytest -s` or, without `-s`, the "MEASURE" line of each test) so
that the QA report can quote them.

The lock is held from `BEGIN IMMEDIATE` to `COMMIT`: the duration taken is that of
the `serialized_writes` block, journal and commit included.
"""

import threading
import time
from contextlib import contextmanager
from uuid import uuid4

import pytest

from app.models import CardCategory
from app.schemas.sync import MAX_SYNC_OPERATIONS
from app.services import sync
from tests.helpers import add_languages, login_default_account, make_card, make_copy

RECORDED_AT = "2026-09-20T20:00:00+02:00"


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): these tests measure the cost of a batch,
    not authentication itself.
    """
    return login_default_account(api, db)


def op(type_: str, **fields) -> dict:
    return {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
    } | fields


@pytest.fixture
def lock_timings(monkeypatch, capsys):
    """Records, for each batch, the wait for the lock then how long it was held."""
    timings: list[dict] = []
    real = sync.serialized_writes

    @contextmanager
    def timed(engine):
        asked = time.perf_counter()
        record: dict[str, float] = {}
        try:
            with real(engine) as session:
                acquired = time.perf_counter()
                record["waited"] = acquired - asked
                yield session
            # Out of the block: the COMMIT is done, the lock released.
            record["held"] = time.perf_counter() - acquired
        finally:
            if "held" in record:
                timings.append(record)

    monkeypatch.setattr(sync, "serialized_writes", timed)
    return timings


def report(capsys, label: str, **values: float | int) -> None:
    """Prints a measurement line even without `-s`."""
    text = ", ".join(
        f"{key}={value * 1000:.0f} ms" if isinstance(value, float) else f"{key}={value}"
        for key, value in values.items()
    )
    with capsys.disabled():
        print(f"\nMESURE {label} : {text}")


@pytest.fixture
def library_cards(db):
    """Two hundred library cards owned in 100 EN copies each.

    `card_set_id` set as a dynamic attribute on each card (Lot 4): a shortcut for
    this file, which only needs one printing per card.
    """
    add_languages(db, "EN", "FR")
    cards = [
        make_card(db, f"Carte de charge {index:03d}", CardCategory.LIBRARY)
        for index in range(MAX_SYNC_OPERATIONS)
    ]
    for card in cards:
        card.card_set_id = make_copy(db, card, "EN", quantity_owned=100).card_set_id
    db.commit()
    return cards


def stock_batch(cards) -> list[dict]:
    """Two hundred collection writes: the widest batch, without checks."""
    return [
        op(
            "stock.upsert",
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card.card_set_id,
                "quantity_owned": 7,
            },
        )
        for card in cards
    ]


def deck_batch(cards) -> list[dict]:
    """Forty decks of four cards: 40 creations and 160 lines.

    Each line is checked against the stock allocation: the most expensive batch per
    operation.
    """
    operations: list[dict] = []
    for deck_index in range(40):
        ref = f"charge-{deck_index}"
        name = f"Deck de charge {deck_index}"
        operations.append(op("deck.create", client_ref=ref, data={"name": name}))
        for offset in range(4):
            card = cards[(deck_index * 4 + offset) % len(cards)]
            operations.append(
                op(
                    "deck_card.upsert",
                    deck={"client_ref": ref},
                    data={
                        "card_id": card.id,
                        "language_code": "EN",
                        "card_set_id": card.card_set_id,
                        "quantity": 2,
                    },
                )
            )
    assert len(operations) == MAX_SYNC_OPERATIONS
    return operations


@pytest.mark.parametrize("kind", ["stock", "decks"])
def test_a_full_batch_of_200_operations_applies_then_replays(
    api, library_cards, lock_timings, capsys, kind
):
    operations = (stock_batch if kind == "stock" else deck_batch)(library_cards)

    started = time.perf_counter()
    first = api.post("/sync", json={"operations": operations})
    first_total = time.perf_counter() - started
    assert first.status_code == 200, first.text
    body = first.json()
    assert len(body["results"]) == MAX_SYNC_OPERATIONS
    assert body["applied"] == MAX_SYNC_OPERATIONS
    assert body["rejected"] == 0

    # The same batch, same keys: nothing is redone, everything comes back replayed.
    started = time.perf_counter()
    second = api.post("/sync", json={"operations": operations})
    second_total = time.perf_counter() - started
    assert second.status_code == 200
    assert second.json()["replayed"] == MAX_SYNC_OPERATIONS
    assert second.json()["applied"] == 0

    assert len(lock_timings) == 2
    report(
        capsys,
        f"lot de 200 ({kind})",
        applique_total=first_total,
        verrou_tenu_applique=lock_timings[0]["held"],
        par_operation=lock_timings[0]["held"] / MAX_SYNC_OPERATIONS,
        rejoue_total=second_total,
        verrou_tenu_rejoue=lock_timings[1]["held"],
    )
    if kind == "decks":
        assert len(api.get("/decks").json()) == 40  # 40 decks, not 80


def test_two_full_batches_queue_behind_the_lock(
    api, library_cards, lock_timings, capsys
):
    """Two batches of 200 arrive together: the second waits for the first.

    No threshold: depending on the machine, the wait of the second may even exceed
    the driver's 5 s, in which case it receives the contract's 503 and applied
    nothing, which the test accepts while checking the consistency of the resulting
    state.
    """
    first_batch = stock_batch(library_cards)
    second_batch = [
        op(
            "stock.upsert",
            data={
                "card_id": card.id,
                "language_code": "EN",
                "card_set_id": card.card_set_id,
                "quantity_owned": 9,
            },
        )
        for card in library_cards
    ]
    barrier = threading.Barrier(2)
    responses: list = [None, None]

    def send(index: int, operations: list[dict]) -> None:
        barrier.wait()
        responses[index] = api.post("/sync", json={"operations": operations})

    threads = [
        threading.Thread(target=send, args=(0, first_batch)),
        threading.Thread(target=send, args=(1, second_batch)),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    statuses = [response.status_code for response in responses]
    assert set(statuses) <= {200, 503}
    assert 200 in statuses
    served = [r for r in responses if r.status_code == 200]
    assert all(r.json()["applied"] == MAX_SYNC_OPERATIONS for r in served)

    # Both batches bear on the same cards: the final state is that of the LAST batch
    # applied, never a mix of both.
    entries = api.get("/stock?limit=200").json()
    quantities = {entry["quantity_owned"] for entry in entries}
    assert len(quantities) == 1
    assert quantities <= {7, 9}

    assert len(lock_timings) >= 1
    report(
        capsys,
        "deux lots de 200 simultanés",
        statuts=str(statuses),
        attente_du_verrou_max=max(t["waited"] for t in lock_timings),
        verrou_tenu_max=max(t["held"] for t in lock_timings),
        lots_entres=len(lock_timings),
    )
