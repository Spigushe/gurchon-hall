"""Played versions and opponent's deck

Thirteenth revision, only one of Lot 8 (`docs/lot8-plan-analyse.md`, A1, A2, A8 and
A9). It gives the model what it needs to freeze the list of a deck when it is played,
describe an opponent's deck, and closes the list of archetypes.

* `deck_version` (new): a frozen list of a deck, numbered per deck (`number` ≥ 1,
  unique per deck), with `AUTOINCREMENT` like the Lot 7 tables since R11. Composite
  key (`deck_id`, `user_id`) to `deck`, and uniqueness (`id`, `deck_id`, `user_id`)
  that the two following tables target;
* `deck_version_card` (new): card × total quantity of a version (P2), foreign key to
  `card` only, like `deleted_deck_card` to `card_set`: a frozen list reserves
  nothing;
* `tournament_deck_version` (new, A9): the version of a deck in a tournament and the
  game that froze it; its primary key (`tournament_id`, `deck_id`) holds the P3 rule
  "one version per deck and per tournament";
* `participation`: `player_id` becomes nullable (P6, unnamed opponent);
  `deck_version_id`, with a composite key (`deck_version_id`, `deck_id`, `user_id`)
  to `deck_version` and the CHECK `ck_participation_version_requires_deck`;
  `opponent_deck_name` (120 characters), `opponent_deck_archetype` (the six
  archetypes, CHECK `ck_participation_deck_archetype`) and `opponent_clan_id`
  (foreign key to `clan`);
* `deck`: `archetype` goes from free text (120 characters) to the six codes `bleed`,
  `vote`, `wall`, `toolbox`, `rush`, `combo` (P5), under the CHECK
  `ck_deck_deck_archetype`.

The model goes to 28 tables and thirteen revisions.

**Recreation by hand, no batch mode**, like R9 to R11: drop the named indexes, rename
the table (`<table>_avant_ac6cda5ad252`), create the new one with a fixed DDL, copy
the rows (`INSERT … SELECT`), drop the old one. A composite foreign key or a CHECK
cannot be added by `ALTER TABLE` under SQLite. `PRAGMA legacy_alter_table = ON` for
the duration of the revision: renaming `deck`, which `deck_card`, `deleted_deck_card`
and `participation` target, must not rewrite their foreign keys to the renamed table
(see R9). The foreign keys are cut by `migrations/env.py`, which runs a final
`foreign_key_check`.

**A single conversion: the archetype of decks.** A value equal to one of the six
codes once trimmed and folded (`fold_text`, "Toolbox" → `toolbox`) becomes that code;
an empty value or one made of spaces becomes NULL (it said nothing). Any other value
makes the **upgrade refused**, before any change, with the list of offending values:
the revision does not guess that a "stealth bleed" is a Bleed (pattern of the Lot 4
guards). Participations are copied as is, new columns NULL: the revision freezes no
list, since nothing says which list was played (P4).

**Offline.** The guard is skipped, and the upgrade renders offline (`upgrade
8ab23342a26f:ac6cda5ad252 --sql`). The produced script calls `fold_text`, a SQL
function that the application registers on each SQLite connection (`app.db.session`):
it is run on a connection opened by the application, not in the bare `sqlite3`
client.

**Downgrade**: refused (`RuntimeError`, before any change, with the number of rows
per reason) as soon as there is a version, a line that carries an opponent field, or
a line without a player: the previous schema cannot represent any of the three.
Otherwise, it turns the archetypes back into text, without loss, and removes the
three tables and the columns. It does not render offline, like that of R10: its guard
reads the data (departure from A8, which wanted it offline too; a downgrade rendered
without a guard would lose the versions without warning).

Revision ID: ac6cda5ad252
Revises: 8ab23342a26f
Create Date: 2026-11-08 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = 'ac6cda5ad252'
down_revision: str | Sequence[str] | None = '8ab23342a26f'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_ac6cda5ad252'

# Order of `app.models.enums.DeckArchetype`, which the text of the CHECKs reproduces.
ARCHETYPES = ('bleed', 'vote', 'wall', 'toolbox', 'rush', 'combo')
ARCHETYPES_SQL = ', '.join(f"'{value}'" for value in ARCHETYPES)

# Archetype of a deck as the upgrade reads it: trimmed, folded, empty = NULL. The guard
# and the conversion use the same expression, so that a value accepted by one is exactly
# a value converted by the other.
FOLDED_ARCHETYPE = "NULLIF(fold_text(trim(archetype)), '')"


def _enum(name: str, values: Sequence[str]) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False, create_constraint=True)


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.Column(
            'updated_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
    ]


def _owner_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ['user_id'],
        ['user_account.id'],
        name=op.f(f'fk_{table}_user_id_user_account'),
    )


def _rename_away(table: str) -> str:
    old = f'{table}{OLD_SUFFIX}'
    op.rename_table(table, old)
    return old


# --------------------------------------------------------------------------
# deck
# --------------------------------------------------------------------------

DECK_COLUMNS = (
    'id',
    'user_id',
    'name',
    'discriminator',
    'created_on',
    'status',
    'archetype',
    'notes',
    'proxy_allowed',
    'archived_at',
    'deleted_at',
    'created_at',
    'updated_at',
)


def _create_deck(*, lot8: bool) -> None:
    archetype_type = (
        _enum('deck_archetype', ARCHETYPES) if lot8 else sa.String(length=120)
    )
    op.create_table(
        'deck',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('discriminator', sa.String(length=4), nullable=False),
        sa.Column('created_on', sa.Date(), nullable=True),
        sa.Column(
            'status', _enum('deck_status', ('draft', 'active')), nullable=False
        ),
        sa.Column('archetype', archetype_type, nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column(
            'proxy_allowed',
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column('archived_at', sa.DateTime(), nullable=True),
        sa.Column('deleted_at', sa.DateTime(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            "discriminator GLOB '[0-9][0-9][0-9][0-9]' AND discriminator <> '0000'",
            name=op.f('ck_deck_discriminator_format'),
        ),
        _owner_fk('deck'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_deck')),
        sa.UniqueConstraint(
            'user_id',
            'name',
            'discriminator',
            name=op.f('uq_deck_user_id_name_discriminator'),
        ),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_deck_id_user_id')),
    )


def _rebuild_deck(*, to_lot8: bool) -> None:
    """Recreates `deck`, archetype converted on upgrade, copied on downgrade."""
    old = _rename_away('deck')
    _create_deck(lot8=to_lot8)
    columns = ', '.join(DECK_COLUMNS)
    selected = (
        columns.replace('archetype', FOLDED_ARCHETYPE, 1) if to_lot8 else columns
    )
    op.execute(f'INSERT INTO deck ({columns}) SELECT {selected} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# deck_version, deck_version_card
# --------------------------------------------------------------------------


def _create_deck_version() -> None:
    op.create_table(
        'deck_version',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('number', sa.Integer(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False,
        ),
        sa.CheckConstraint(
            'number >= 1', name=op.f('ck_deck_version_number_positive')
        ),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_deck_version_deck_id_user_id_deck'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_deck_version')),
        sa.UniqueConstraint(
            'deck_id', 'number', name=op.f('uq_deck_version_deck_id_number')
        ),
        sa.UniqueConstraint(
            'id',
            'deck_id',
            'user_id',
            name=op.f('uq_deck_version_id_deck_id_user_id'),
        ),
        sqlite_autoincrement=True,
    )


def _create_deck_version_card() -> None:
    op.create_table(
        'deck_version_card',
        sa.Column('deck_version_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.CheckConstraint(
            'quantity >= 1', name=op.f('ck_deck_version_card_quantity_positive')
        ),
        sa.ForeignKeyConstraint(
            ['deck_version_id'],
            ['deck_version.id'],
            name=op.f('fk_deck_version_card_deck_version_id_deck_version'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['card_id'],
            ['card.id'],
            name=op.f('fk_deck_version_card_card_id_card'),
        ),
        sa.PrimaryKeyConstraint(
            'deck_version_id', 'card_id', name=op.f('pk_deck_version_card')
        ),
    )


# --------------------------------------------------------------------------
# participation
# --------------------------------------------------------------------------

# Columns common to both shapes, copied in both directions.
PARTICIPATION_COLUMNS = (
    'id',
    'user_id',
    'game_id',
    'player_id',
    'deck_id',
    'seat',
    'victory_points',
    'game_win',
    'notes',
)
PARTICIPATION_INDEX = 'ix_participation_deck_id'


def _create_participation(*, lot8: bool) -> None:
    version_column = (
        [sa.Column('deck_version_id', sa.Integer(), nullable=True)] if lot8 else []
    )
    opponent_columns = (
        [
            sa.Column('opponent_deck_name', sa.String(length=120), nullable=True),
            sa.Column(
                'opponent_deck_archetype',
                _enum('deck_archetype', ARCHETYPES),
                nullable=True,
            ),
            sa.Column('opponent_clan_id', sa.Integer(), nullable=True),
        ]
        if lot8
        else []
    )
    lot8_constraints = (
        [
            sa.CheckConstraint(
                'deck_version_id IS NULL OR deck_id IS NOT NULL',
                name=op.f('ck_participation_version_requires_deck'),
            ),
            sa.ForeignKeyConstraint(
                ['deck_version_id', 'deck_id', 'user_id'],
                ['deck_version.id', 'deck_version.deck_id', 'deck_version.user_id'],
                name=op.f(
                    'fk_participation_deck_version_id_deck_id_user_id_deck_version'
                ),
            ),
            sa.ForeignKeyConstraint(
                ['opponent_clan_id'],
                ['clan.id'],
                name=op.f('fk_participation_opponent_clan_id_clan'),
            ),
        ]
        if lot8
        else []
    )
    op.create_table(
        'participation',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('game_id', sa.Integer(), nullable=False),
        # Nullable in Lot 8 (P6): an opponent may go unnamed.
        sa.Column('player_id', sa.Integer(), nullable=lot8),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        *version_column,
        sa.Column('seat', sa.Integer(), nullable=True),
        sa.Column('victory_points', sa.Float(), nullable=True),
        sa.Column('game_win', sa.Boolean(), nullable=True),
        *opponent_columns,
        sa.Column('notes', sa.Text(), nullable=True),
        sa.CheckConstraint('seat >= 1', name=op.f('ck_participation_seat_positive')),
        sa.CheckConstraint(
            'victory_points >= 0',
            name=op.f('ck_participation_victory_points_positive'),
        ),
        sa.UniqueConstraint(
            'game_id', 'player_id', name=op.f('uq_participation_game_id_player_id')
        ),
        sa.UniqueConstraint(
            'game_id', 'seat', name=op.f('uq_participation_game_id_seat')
        ),
        sa.ForeignKeyConstraint(
            ['game_id', 'user_id'],
            ['game.id', 'game.user_id'],
            name=op.f('fk_participation_game_id_user_id_game'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['player_id', 'user_id'],
            ['player.id', 'player.user_id'],
            name=op.f('fk_participation_player_id_user_id_player'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_participation_deck_id_user_id_deck'),
        ),
        *lot8_constraints,
        _owner_fk('participation'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_participation')),
    )
    op.create_index(
        op.f(PARTICIPATION_INDEX), 'participation', ['deck_id'], unique=False
    )


def _rebuild_participation(*, to_lot8: bool) -> None:
    """Recreates `participation`; the Lot 8 columns are born NULL on upgrade and are
    abandoned on downgrade (the guard found them empty).
    """
    op.drop_index(op.f(PARTICIPATION_INDEX), table_name='participation')
    old = _rename_away('participation')
    _create_participation(lot8=to_lot8)
    columns = ', '.join(PARTICIPATION_COLUMNS)
    op.execute(f'INSERT INTO participation ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


# --------------------------------------------------------------------------
# tournament_deck_version
# --------------------------------------------------------------------------

TOURNAMENT_DECK_VERSION_INDEX = 'ix_tournament_deck_version_frozen_by_game_id'


def _create_tournament_deck_version() -> None:
    op.create_table(
        'tournament_deck_version',
        sa.Column('tournament_id', sa.Integer(), nullable=False),
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('deck_version_id', sa.Integer(), nullable=False),
        sa.Column('frozen_by_game_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ['tournament_id', 'user_id'],
            ['tournament.id', 'tournament.user_id'],
            name=op.f('fk_tournament_deck_version_tournament_id_user_id_tournament'),
        ),
        sa.ForeignKeyConstraint(
            ['deck_version_id', 'deck_id', 'user_id'],
            ['deck_version.id', 'deck_version.deck_id', 'deck_version.user_id'],
            name=op.f(
                'fk_tournament_deck_version_deck_version_id_deck_id_user_id_'
                'deck_version'
            ),
        ),
        sa.ForeignKeyConstraint(
            ['frozen_by_game_id', 'user_id'],
            ['game.id', 'game.user_id'],
            name=op.f('fk_tournament_deck_version_frozen_by_game_id_user_id_game'),
        ),
        sa.PrimaryKeyConstraint(
            'tournament_id', 'deck_id', name=op.f('pk_tournament_deck_version')
        ),
    )
    op.create_index(
        op.f(TOURNAMENT_DECK_VERSION_INDEX),
        'tournament_deck_version',
        ['frozen_by_game_id'],
        unique=False,
    )


# --------------------------------------------------------------------------
# Gardes
# --------------------------------------------------------------------------

UNCONVERTIBLE_ARCHETYPES = (
    'SELECT DISTINCT archetype FROM deck'
    f' WHERE {FOLDED_ARCHETYPE} IS NOT NULL'
    f' AND {FOLDED_ARCHETYPE} NOT IN ({ARCHETYPES_SQL})'
    ' ORDER BY archetype'
)

# What the schema from before Lot 8 cannot represent. A row of `tournament_deck_version`
# or a frozen participation assumes a version: counting versions is enough to cover
# them.
LOT8_DATA = {
    'deck_version': 'SELECT COUNT(*) FROM deck_version',
    'participation with an opponent deck': (
        'SELECT COUNT(*) FROM participation'
        ' WHERE opponent_deck_name IS NOT NULL'
        ' OR opponent_deck_archetype IS NOT NULL'
        ' OR opponent_clan_id IS NOT NULL'
    ),
    'participation without a player': (
        'SELECT COUNT(*) FROM participation WHERE player_id IS NULL'
    ),
}


def _require_convertible_archetypes() -> None:
    """Refuses the upgrade if a deck carries an archetype outside the six codes.

    Precedes any change; skipped offline, where the database is not readable.
    """
    if context.is_offline_mode():
        return
    bind = op.get_bind()
    values = [value for (value,) in bind.execute(sa.text(UNCONVERTIBLE_ARCHETYPES))]
    if not values:
        return
    listed = ', '.join(repr(value) for value in values)
    raise RuntimeError(
        'Migration ac6cda5ad252 (upgrade) aborted before any change: '
        f'deck archetype outside the six codes ({", ".join(ARCHETYPES)}): '
        f'{listed}. The revision does not guess which of the six fits; '
        'fix or clear these archetypes, then run the upgrade again.'
    )


def _require_no_lot8_data() -> None:
    """Refuses the downgrade as soon as a Lot 8 datum exists. Precedes any change; does
    not render offline, since it reads the database.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration ac6cda5ad252 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no deck "
            'version and no opponent deck exists. Downgrade on a '
            'real connection. The upgrade does render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in LOT8_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration ac6cda5ad252 (downgrade) aborted: the database contains '
        f"Lot 8 data ({detail}). The previous schema cannot "
        'represent it; one does not go back below Lot 8 once games have been '
        'frozen or opponent decks entered.'
    )


def upgrade() -> None:
    _require_convertible_archetypes()

    op.execute('PRAGMA legacy_alter_table = ON')
    _rebuild_deck(to_lot8=True)
    _create_deck_version()
    _create_deck_version_card()
    _rebuild_participation(to_lot8=True)
    _create_tournament_deck_version()
    op.execute('PRAGMA legacy_alter_table = OFF')


def downgrade() -> None:
    _require_no_lot8_data()

    op.execute('PRAGMA legacy_alter_table = ON')
    op.drop_index(
        op.f(TOURNAMENT_DECK_VERSION_INDEX), table_name='tournament_deck_version'
    )
    op.drop_table('tournament_deck_version')
    _rebuild_participation(to_lot8=False)
    op.drop_table('deck_version_card')
    op.drop_table('deck_version')
    _rebuild_deck(to_lot8=False)
    op.execute('PRAGMA legacy_alter_table = OFF')
