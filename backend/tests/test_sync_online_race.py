"""Online write during a batch: the known limit of the lock, frozen by tests.

`docs/reference/sync.md` (the section on known limits of the lock) describes it: the
write lock only closes the race **between two batches**. Online routes (`POST
/decks/{id}/cartes`, `PATCH /stock/...`) write on an ordinary session, without
`serialized_writes`: a write made in the interface while a batch is synchronising is
not serialised with it.

These tests **document** this limit, they do not fix it (Lot 3 decision, "without
effect in sequential single-user use"):

* `test_the_stock_accounting_race_between_a_route_and_a_batch_is_open` is an
  `xfail(strict=True)` that expresses the wanted invariant (never more copies
  allocated than owned). It fails today; the day online routes go through the lock,
  it will pass, `strict` will report it, and the limit will have to be removed from
  the contract document and from `docs/lots/03-sync/decisions.md`;
* `test_an_online_write_meeting_a_batch_fails_with_a_500_not_a_503` freezes the other
  side: an online route that hits the lock held by a batch has neither the 503 +
  `Retry-After` of `/sync`; the driver's error comes out as is.
"""

import threading
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db.locking import serialized_writes
from app.db.session import get_session
from app.main import app
from app.models import CardCategory
from app.services import decks, stock
from tests.auth_helpers import DEFAULT_PASSWORD, log_in
from tests.helpers import (
    DEFAULT_ACCOUNT_EMAIL,
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    unsorted_inventory_id,
)
from tests.test_sync_service import op, sync_batch


@pytest.fixture
def api(api, db):
    """`api` authenticated by default (Lot 6): these tests bear on the race between an
    online route and a batch, not on authentication.
    """
    return login_default_account(api, db)


@pytest.mark.xfail(
    strict=True,
    reason=(
        "Limite connue du Lot 3 : les routes en ligne écrivent hors du verrou "
        "d'écriture de /sync (docs/reference/sync.md, « Limites connues du "
        "verrou »). Une ligne de deck saisie en ligne peut sur-allouer une entrée "
        "qu'un lot vient de consommer."
    ),
)
def test_the_stock_accounting_race_between_a_route_and_a_batch_is_open(api, db):
    """3 copies owned; an online route and a batch each want 3.

    The online route checks availability (3 free), then waits; the batch goes
    entirely through in the interval (3 free too, the route has not written anything
    yet); the route finally writes: 6 allocated for 3 owned. The two moments of the
    race are forced by events, not by luck.
    """
    add_languages(db, "EN", "FR")
    card = make_card(db, "Rare Copy", CardCategory.LIBRARY)
    copy = make_copy(db, card, "EN", quantity_owned=3)
    online_deck = make_deck(db, "Saisie en ligne")
    queued_deck = make_deck(db, "Saisie en file")
    db.commit()
    card_id, online_id, queued_id = card.id, online_deck.id, queued_deck.id
    card_set_id = copy.card_set_id

    checked = threading.Event()
    batch_done = threading.Event()
    check = decks._check_allocation
    calls: list[int] = []

    def pause_after_the_first_check(*args, **kwargs):
        check(*args, **kwargs)
        calls.append(1)
        if len(calls) == 1:  # the online route, started first
            checked.set()
            batch_done.wait(timeout=10)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(decks, "_check_allocation", pause_after_the_first_check)
        online_response: list = []

        def online_write():
            online_response.append(
                api.post(
                    f"/decks/{online_id}/cartes",
                    json={
                        "card_id": card_id,
                        "language_code": "EN",
                        "card_set_id": card_set_id,
                        "quantity": 3,
                    },
                )
            )

        thread = threading.Thread(target=online_write)
        thread.start()
        assert checked.wait(timeout=10)
        # The batch goes through during the pause of the online route.
        result = sync_batch(
            api,
            op(
                "deck_card.upsert",
                deck={"deck_id": queued_id},
                data={
                    "card_id": card_id,
                    "language_code": "EN",
                    "card_set_id": card_set_id,
                    "quantity": 3,
                },
            ),
        )["results"][0]
        batch_done.set()
        thread.join(timeout=10)

    assert result["outcome"] == "applied"
    db.expire_all()
    # The wanted invariant: never more copies allocated than owned.
    user_id = default_user_id(db)
    unsorted = unsorted_inventory_id(db, user_id)
    assert stock.allocated_real(db, user_id, unsorted, card_id, "EN", card_set_id) <= 3


def test_an_online_write_meeting_a_batch_fails_with_a_500_not_a_503(db_engine, db):
    """A batch holds the lock: the online route has neither its own wait nor its own
    503.

    It waits for the driver's timeout (here 0.2 s) then the `database is locked`
    error comes out of the service untranslated: in production, a 500. Nothing is
    written.
    """
    add_languages(db, "EN", "FR")
    card = make_card(db, "Rare Copy", CardCategory.LIBRARY)
    copy = make_copy(db, card, "EN", quantity_owned=3)
    user_id = default_user_id(db)
    db.commit()
    card_id = card.id
    card_set_id = copy.card_set_id
    url = f"/stock/{card_id}/EN/{card_set_id}"
    impatient = create_engine(db_engine.url, connect_args={"timeout": 0.2})

    def session_on_impatient():
        with Session(impatient, autoflush=False, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = session_on_impatient
    try:
        with TestClient(app) as client:
            log_in(client, DEFAULT_ACCOUNT_EMAIL, DEFAULT_PASSWORD)
            with serialized_writes(db_engine):  # a batch is in progress
                started = time.perf_counter()
                with pytest.raises(OperationalError, match="database is locked"):
                    client.patch(url, json={"quantity_owned": 9})
                waited = time.perf_counter() - started
            # The lock is released: the same write goes through, nothing had been
            # written.
            db.expire_all()
            assert (
                stock.get_copy(
                    db,
                    user_id,
                    unsorted_inventory_id(db, user_id),
                    card_id,
                    "EN",
                    card_set_id,
                ).quantity_owned
                == 3
            )
            assert client.patch(url, json={"quantity_owned": 9}).status_code == 200
        assert waited >= 0.1  # it waited for the driver's timeout before failing
    finally:
        app.dependency_overrides.clear()
        impatient.dispose()
