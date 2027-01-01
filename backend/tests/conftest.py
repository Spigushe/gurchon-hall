"""Shared fixtures for the backend tests.

`client` instantiates a `TestClient` on the full FastAPI application.

Since Lot 1, the test database is isolated per test (see the tests-backend skill,
test database section):

* `db_engine`: a throwaway SQLite file in `tmp_path`, schema created from the
  metadata. A file rather than `:memory:`: each connection of the pool sees the same
  database, as in real use. The engine goes through `create_app_engine`, so inherits
  `PRAGMA foreign_keys = ON`; without it SQLite would ignore foreign keys and the
  constraint tests would prove nothing.
* `db`: a session on this engine.
* `world`: a minimal but complete data set (one row in each table), for tests that
  need an already linked object graph.

Never the real database (`backend/vtes.db`): `DATABASE_URL` is not read.

Lot 6: `SESSION_COOKIE_SECURE` is forced to false **before** any import of `app.*`,
hence before `app.routers.common` reads the variable (once, when the module loads,
see `_session_cookie_secure`). `TestClient` talks `http://testserver`, never HTTPS: a
`Secure` cookie would not be sent back by `httpx`'s cookie jar on any following
request, and every protected route would seem to return 401 right after a successful
sign-in. Same choice as in development (fallback documented in `app.routers.common`),
for the same reason.
"""

import os

os.environ.setdefault("SESSION_COOKIE_SECURE", "false")
# The lifespan would check the revision of `app.db.session.engine`, that is
# `backend/vtes.db` (never touched by the tests, and deliberately behind during Lot 7).
# The tests of this check turn it back on explicitly.
os.environ.setdefault("SCHEMA_REVISION_CHECK", "false")
# The hourly cleaning of the scans would write in that same database.
os.environ.setdefault("SCAN_HOUSEKEEPING", "false")

import shutil  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db.session import create_app_engine, get_session  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.services.rate_limit import limiter  # noqa: E402
from tests.helpers import populate_world  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_rate_limiter() -> None:
    """Empties `slowapi`'s in-memory counters between two tests (Lot 6).

    Without this reset, unrelated tests that call `POST /connexion` or `POST
    /inscription` would share the same rate window (same client address under
    `TestClient`) and would end up receiving a 429 because of the accumulation of
    previous calls.
    """
    limiter.reset()


@pytest.fixture
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def schema_template(tmp_path_factory):
    """SQLite file with a blank schema, created once for the whole session.

    Copying it is much faster than replaying `create_all` (and its fsync) before each
    test, and lets each test work on its own file.
    """
    path = tmp_path_factory.mktemp("schema") / "template.db"
    engine = create_app_engine(f"sqlite+pysqlite:///{path.as_posix()}")
    Base.metadata.create_all(engine)
    engine.dispose()
    return path


@pytest.fixture
def db_engine(tmp_path, schema_template, monkeypatch):
    monkeypatch.setenv("SCAN_PHOTO_DIR", str(tmp_path / "photos"))
    path = tmp_path / "test.db"
    shutil.copyfile(schema_template, path)
    engine = create_app_engine(f"sqlite+pysqlite:///{path.as_posix()}")
    yield engine
    engine.dispose()


@pytest.fixture
def db(db_engine):
    with Session(db_engine) as session:
        yield session


@pytest.fixture
def api(db_engine):
    """`TestClient` plugged on the test's throwaway database (Lot 2).

    Replaces the `get_session` dependency: each request opens its own session on
    `db_engine`, with the same settings as `SessionLocal`. Tests can therefore
    prepare data through `db` / `world` then read them through the API, and vice
    versa.
    """

    def override_session():
        with Session(db_engine, autoflush=False, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def world(db):
    """Already persisted object graph, see `tests.helpers.populate_world`."""
    return populate_world(db)


@pytest.fixture
def api_client_factory(db_engine):
    """Factory of independent `TestClient`s, on the **same** throwaway database as `db`
    / `api` (Lot 6).

    `api` is enough for a single-account test: its `TestClient` keeps the session
    cookie set by `POST /connexion` from one call to the next, like a browser. An
    **isolation test between two accounts** (step A3, `docs/lots/06-comptes/plan.md`)
    needs two distinct cookie jars on the same database; `api_client_factory()`
    creates a new one at each call, without touching `app.dependency_overrides` a
    second time (already set by this fixture, idempotent).
    """

    def override_session():
        with Session(db_engine, autoflush=False, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    clients: list[TestClient] = []

    def _make() -> TestClient:
        test_client = TestClient(app)
        clients.append(test_client)
        return test_client

    yield _make
    for test_client in clients:
        test_client.close()
    app.dependency_overrides.clear()
