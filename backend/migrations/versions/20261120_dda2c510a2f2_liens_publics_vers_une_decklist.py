"""Public links to a decklist

Sixteenth revision, only one of Lot 13 (`docs/lot13-plan-partage.md`, P1, P3, A2,
step A1). It creates two tables, without touching the existing ones:

* `deck_share`: a public link to the list of a deck, read without a session through
  its token (`GET /listes/{token}`). `id` with `AUTOINCREMENT` (a link is physically
  purged, and a purged identifier is never reassigned, see R11); `user_id` and
  `deck_id`, under the composite key (`deck_id`, `user_id`) to `deck`; `token`, eight
  characters of `[A-Za-z0-9_]` in clear, unique, under the CHECK
  `ck_deck_share_token_format`; `kind` (`live` or `frozen`, CHECK
  `ck_deck_share_deck_share_kind`); `show_notes`; `created_at`; for a frozen one,
  `frozen_name`, `frozen_archetype` (the six archetypes, CHECK
  `ck_deck_share_deck_archetype`), `frozen_notes` and `deck_version_id`, under the
  composite key (`deck_version_id`, `deck_id`, `user_id`) to `deck_version`, like
  `participation`. The CHECK `ck_deck_share_frozen_fields_match_kind` forbids these
  four fields on a live link and requires the copied name of a frozen one. Index
  (`user_id`, `deck_id`) for the links of an account and those of a deck;
* `deck_share_card`: card × quantity (≥ 1) of the copied list of a frozen link,
  primary key (`deck_share_id`, `card_id`), foreign key to `card` only (a frozen list
  reserves nothing, like `deck_version_card`), deleted with its link (`ON DELETE
  CASCADE`).

The model goes to 30 tables and sixteen revisions.

**No conversion**: two new tables, born empty. The upgrade has no guard and **renders
offline** (`upgrade c4e8a1f2d7b3:dda2c510a2f2 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, number of links quoted) as
soon as a link exists: a link is a user entry, already sent to third parties, that
nothing would rebuild (pattern of R14). Otherwise, it drops the two tables. It
therefore does not render offline, like those of R10, R13 and R14: its guard reads
the database (departure from A2, which wanted it offline too).

Second revision applied to the production database, after a trial on a copy of the
served database, like R15 (step F).

Revision ID: dda2c510a2f2
Revises: c4e8a1f2d7b3
Create Date: 2026-11-20 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'dda2c510a2f2'
down_revision: str | Sequence[str] | None = 'c4e8a1f2d7b3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Order of `app.models.enums.DeckArchetype` and `DeckShareKind`, which the text of the
# CHECKs reproduces.
ARCHETYPES = ('bleed', 'vote', 'wall', 'toolbox', 'rush', 'combo')
SHARE_KINDS = ('live', 'frozen')

SHARE_INDEX = 'ix_deck_share_user_id_deck_id'


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def _create_deck_share() -> None:
    op.create_table(
        'deck_share',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('token', sa.String(length=8), nullable=False),
        sa.Column('kind', _enum('deck_share_kind', SHARE_KINDS), nullable=False),
        sa.Column(
            'show_notes',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.Column('frozen_name', sa.String(length=120), nullable=True),
        sa.Column(
            'frozen_archetype', _enum('deck_archetype', ARCHETYPES), nullable=True
        ),
        sa.Column('frozen_notes', sa.Text(), nullable=True),
        sa.Column('deck_version_id', sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "length(token) = 8 AND token NOT GLOB '*[^A-Za-z0-9_]*'",
            name=op.f('ck_deck_share_token_format'),
        ),
        sa.CheckConstraint(
            "(kind = 'live' AND frozen_name IS NULL AND frozen_archetype IS NULL "
            "AND frozen_notes IS NULL AND deck_version_id IS NULL) "
            "OR (kind = 'frozen' AND frozen_name IS NOT NULL)",
            name=op.f('ck_deck_share_frozen_fields_match_kind'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_deck_share_deck_id_user_id_deck'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_version_id', 'deck_id', 'user_id'],
            ['deck_version.id', 'deck_version.deck_id', 'deck_version.user_id'],
            name=op.f('fk_deck_share_deck_version_id_deck_id_user_id_deck_version'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_deck_share')),
        sa.UniqueConstraint('token', name=op.f('uq_deck_share_token')),
        sqlite_autoincrement=True,
    )
    op.create_index(
        op.f(SHARE_INDEX), 'deck_share', ['user_id', 'deck_id'], unique=False
    )


def _create_deck_share_card() -> None:
    op.create_table(
        'deck_share_card',
        sa.Column('deck_share_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_deck_share_card_quantity_positive')
        ),
        sa.ForeignKeyConstraint(
            ['deck_share_id'],
            ['deck_share.id'],
            name=op.f('fk_deck_share_card_deck_share_id_deck_share'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['card_id'],
            ['card.id'],
            name=op.f('fk_deck_share_card_card_id_card'),
        ),
        sa.PrimaryKeyConstraint(
            'deck_share_id', 'card_id', name=op.f('pk_deck_share_card')
        ),
    )


def _require_no_share() -> None:
    """Refuses the downgrade as soon as a link exists. Precedes any change; does not
    render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration dda2c510a2f2 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no public link "
            "exists. Downgrade on a real connection. The upgrade does "
            'render offline.'
        )
    bind = op.get_bind()
    count = bind.execute(sa.text('SELECT COUNT(*) FROM deck_share')).scalar_one()
    if not count:
        return
    raise RuntimeError(
        'Migration dda2c510a2f2 (downgrade) aborted before any '
        f'change: {count} public link(s) to a decklist. A link '
        "is a user entry, perhaps already sent, that nothing would "
        'rebuild after a new upgrade; purge the links '
        '(`DELETE /moi/partages`) before going back below Lot 13.'
    )


def upgrade() -> None:
    """Creates `deck_share` then `deck_share_card`, empty."""
    _create_deck_share()
    _create_deck_share_card()


def downgrade() -> None:
    """Drops the two tables, refused if a link exists."""
    _require_no_share()
    op.drop_table('deck_share_card')
    op.drop_index(op.f(SHARE_INDEX), table_name='deck_share')
    op.drop_table('deck_share')
