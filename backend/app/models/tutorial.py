"""Tutorial progress, per account (Lot 19, D4).

One table, `tutorial_progress`: one row per account and per tutorial whose outcome
the user has seen, "finished" or "left"
(`docs/lots/19-aide-utilisateur/decisions.md`, D4 and A1 to A8).

* **Natural key** (`user_id`, `tutorial_key`): a tutorial has only one row per
  account, and the client designates it by the key it already knows, without a server
  identifier or client reference. No `AUTOINCREMENT`: nothing is designated by an
  identifier that could be reassigned.
* **Open `tutorial_key`**: the content of tutorials lives in the client (D1), which
  holds their list. The server only knows the format (lower-case letters, digits and
  hyphens, at most 64 characters, named CHECK): a tutorial added by a client version
  requires neither a revision nor a back end deployment.
* **Monotonic `status`** (`TutorialStatus.rank`): `dismissed` then `completed`, never
  the other way. The service keeps the higher of the two (A4), which makes merging
  two devices independent of order.
* **Server timestamps** (`TimestampMixin`): `created_at` at the first outcome,
  `updated_at` at the last real change of status. The phone's time stays in the
  journal (`sync_operation.recorded_at`), as elsewhere.

The foreign key to `user_account` has no `ON DELETE`, like all private data: deleting
an account will go through an explicit service.
"""

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin
from app.models.enums import TutorialStatus, enum_column

TUTORIAL_KEY_MAX_LENGTH = 64
"""Cap of a tutorial key (`decouvrir-l-application` is 23 long)."""

TUTORIAL_KEY_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
"""Shape of a key, checked by the input schema. The database only keeps its alphabet and
length (CHECK `ck_tutorial_progress_tutorial_key_format`).
"""

MAX_TUTORIALS_PER_ACCOUNT = 100
"""Progress rows an account may have (A6). The key being open, the cap bounds what a
faulty client could write; two tutorials exist in v2.5, and the help expects only a
handful.
"""

# Alphabet and length. `GLOB` is case-sensitive and specific to SQLite, like the CHECK
# of the `deck_share` token (Postgres equivalent: `tutorial_key ~ '^[a-z0-9-]{1,64}$'`).
_TUTORIAL_KEY_FORMAT = (
    f"length(tutorial_key) BETWEEN 1 AND {TUTORIAL_KEY_MAX_LENGTH} "
    "AND tutorial_key NOT GLOB '*[^a-z0-9-]*'"
)


class TutorialProgress(Base, TimestampMixin):
    """Outcome of a tutorial for an account: finished or left."""

    __tablename__ = "tutorial_progress"
    __table_args__ = (
        CheckConstraint(_TUTORIAL_KEY_FORMAT, name="tutorial_key_format"),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id"), primary_key=True
    )
    tutorial_key: Mapped[str] = mapped_column(
        String(TUTORIAL_KEY_MAX_LENGTH), primary_key=True
    )
    status: Mapped[TutorialStatus] = mapped_column(
        enum_column(TutorialStatus, "tutorial_status")
    )
