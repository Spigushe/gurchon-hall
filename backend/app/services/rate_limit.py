"""Shared rate limiter (`slowapi`), Lot 6, decision P1.

An isolated module, as in barrins-project
(`apps/barrins_identity/app/core/rate_limit.py`): `app.main` (registration on
`app.state.limiter` and the middleware) and `app.routers.auth` (decorator
`@limiter.limit(...)` on `POST /connexion`, `POST /inscription` and, since Lot 12, `POST
/moi/mot-de-passe`) both import it, without a circular dependency.

The key is the IP address of the request (`get_remote_address`): counters in the process
memory, reset on restart, not shared between processes, a limit accepted for a
single-process uvicorn (P1). Behind a proxy (Lot 11, hosting on Barrin's
infrastructure), the address would come from `X-Forwarded-For`; to be reconfigured at
that point, not before.
"""

import os

from slowapi import Limiter
from slowapi.util import get_remote_address

# `headers_enabled=True`: without it, `Limiter._inject_headers` sets no header
# (including `Retry-After`), silently, and the contract's 429 (§ 7) promises
# `Retry-After`.
limiter = Limiter(key_func=get_remote_address, headers_enabled=True)

_DEFAULT_RATE_LIMIT = "5/minute"


def login_rate_limit() -> str:
    """Allowed rate for `POST /connexion`, read on each call (not when the module
    loads): a test can override `LOGIN_RATE_LIMIT` by environment variable without
    restarting the process.
    """
    return os.getenv("LOGIN_RATE_LIMIT", _DEFAULT_RATE_LIMIT)


def signup_rate_limit() -> str:
    """Allowed rate for `POST /inscription` (`SIGNUP_RATE_LIMIT`), same default value as
    sign-in: sign-up is open (P2), hence just as exposed to repeated attempts.
    """
    return os.getenv("SIGNUP_RATE_LIMIT", _DEFAULT_RATE_LIMIT)


def password_change_rate_limit() -> str:
    """Allowed rate for `POST /moi/mot-de-passe` (`PASSWORD_CHANGE_RATE_LIMIT`, Lot 12,
    P2): the route checks the current password, so it lends itself to the same
    repeated attempts as sign-in, from a stolen session. Same default value.
    """
    return os.getenv("PASSWORD_CHANGE_RATE_LIMIT", _DEFAULT_RATE_LIMIT)


_DEFAULT_VDB_RATE_LIMIT = "20/minute"


def vdb_rate_limit() -> str:
    """Allowed rate for `GET /vdb/decks/{vdb_deck_id}` (`VDB_RATE_LIMIT`, Lot 9, A7):
    each call triggers one on VDB, a third-party service whose API is undocumented.
    Twenty per minute amply cover an import or an update by hand, and keep the route
    from serving as a relay in a loop.
    """
    return os.getenv("VDB_RATE_LIMIT", _DEFAULT_VDB_RATE_LIMIT)


_DEFAULT_SHARED_LIST_RATE_LIMIT = "60/minute"


def shared_list_rate_limit() -> str:
    """Allowed rate for `GET /listes/{token}` (`SHARED_LIST_RATE_LIMIT`, Lot 13, A4):
    the route reads private data without a session, behind an eight-character token
    (63⁸). It is this limit per IP address, more than the size of the space, that
    makes enumeration pointless; sixty per minute leave ample room to open a page and
    reload it.
    """
    return os.getenv("SHARED_LIST_RATE_LIMIT", _DEFAULT_SHARED_LIST_RATE_LIMIT)


_DEFAULT_REPORT_RATE_LIMIT = "60/minute"


def report_rate_limit() -> str:
    """Allowed rate for the public reading of a report (`GET /comptes-rendus/{token}…`,
    `REPORT_RATE_LIMIT`, Report lot, P8): same token as the lists of Lot 13, same
    reason for the limit.
    """
    return os.getenv("REPORT_RATE_LIMIT", _DEFAULT_REPORT_RATE_LIMIT)
