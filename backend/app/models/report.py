"""Tournament reports (tournament report lot, `docs/lots/13b-compte-rendu/plan.md`).

At most one report per tournament. It is generated in a fixed template from what the
tool knows of the tournament (P1, P2); what one writes in it are the notes of the
tournament and of the games, which live in their tables. It therefore has no text of
its own: only settings and versions.

* `tournament_report`: the report of a tournament: its settings (notes on opponents
  included or not, P4; my table notes included or not, ticked by default, v1.2.2 A8;
  earlier versions visible through the link or not, P9) and the token of its public
  link, null as long as it is not shared or after a purge (P8). Token in the Lot 13
  format, in clear.
* `tournament_report_version`: a frozen, numbered version (v1, v2…), which carries
  the **snapshot** of everything the report displays (P6, A3), in canonical JSON:
  comparing it to the previous one is a text equality, and nothing it shows depends
  on the state of the database afterwards (a deleted game stays in the version that
  showed it, P10).

**Owner.** `tournament_report` carries `user_id`, under the composite key
(`tournament_id`, `user_id`) to `tournament`: a report designates a tournament of its
account. A version is read through its report and has no `user_id`, like
`deck_share_card`.

A tournament is not deleted as long as it has a report (P10, in the service);
deleting the report takes its versions (`ON DELETE CASCADE`) and its link.
"""

from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import NEVER_REUSE_IDS, Base, utcnow
from app.models.play import Tournament
from app.models.share import SHARE_TOKEN_LENGTH
from app.models.types import UtcDateTime

# Same shape as the token of a decklist link (Lot 13, P3), when it exists.
_TOKEN_FORMAT = (
    f"token IS NULL OR (length(token) = {SHARE_TOKEN_LENGTH} "
    "AND token NOT GLOB '*[^A-Za-z0-9_]*')"
)


class TournamentReport(Base):
    """The report of a tournament: settings, link, versions.

    Identifier never reassigned (`AUTOINCREMENT`, see R11): a report is deleted
    physically.
    """

    __tablename__ = "tournament_report"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tournament_id", "user_id"], ["tournament.id", "tournament.user_id"]
        ),
        UniqueConstraint("tournament_id"),
        CheckConstraint(_TOKEN_FORMAT, name="token_format"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # No simple foreign key to `user_account`: the composite one to `tournament` implies
    # it, as for `deck_share`.
    user_id: Mapped[int] = mapped_column(index=True)
    tournament_id: Mapped[int] = mapped_column()
    token: Mapped[str | None] = mapped_column(
        String(SHARE_TOKEN_LENGTH), unique=True
    )
    include_opponent_notes: Mapped[bool] = mapped_column(
        default=False, server_default=false()
    )
    # My table note (`participation.notes` of my line) in the report, ticked by default
    # (v1.2.2, A8, R18).
    include_my_notes: Mapped[bool] = mapped_column(
        default=True, server_default=true()
    )
    show_previous_versions: Mapped[bool] = mapped_column(
        default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(), default=utcnow, server_default=func.now()
    )

    tournament: Mapped[Tournament] = relationship(
        primaryjoin=(
            "and_(TournamentReport.tournament_id == Tournament.id, "
            "TournamentReport.user_id == Tournament.user_id)"
        ),
        foreign_keys="TournamentReport.tournament_id",
    )
    versions: Mapped[list[TournamentReportVersion]] = relationship(
        back_populates="report",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="TournamentReportVersion.number",
    )


class TournamentReportVersion(Base):
    """A frozen version of a report: its number, its date and the snapshot it shows, in
    canonical JSON (sorted keys).
    """

    __tablename__ = "tournament_report_version"
    __table_args__ = (
        UniqueConstraint("report_id", "number"),
        CheckConstraint("number >= 1", name="number_positive"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(
        ForeignKey("tournament_report.id", ondelete="CASCADE")
    )
    number: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(
        UtcDateTime(), default=utcnow, server_default=func.now()
    )
    snapshot: Mapped[str] = mapped_column(Text())

    report: Mapped[TournamentReport] = relationship(back_populates="versions")
