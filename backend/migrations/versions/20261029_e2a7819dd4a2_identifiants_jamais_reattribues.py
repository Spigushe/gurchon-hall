"""Identifiers never reassigned

Eleventh revision, second of Lot 7 (`docs/lot7-plan-parties.md`, "R11"). It fixes a
defect found on rereading step B3, without changing anything to the contract or the
columns.

**The defect.** `player`, `venue`, `tournament` and `game` are physically deleted,
and their primary key was a plain `INTEGER PRIMARY KEY`: SQLite then gives a new row
`MAX(id) + 1`, and therefore reassigns the identifier of the last deleted row. A
`client_ref` of the sync journal (or an identifier kept by a stale local mirror) that
targeted the deleted resource silently designated the next one: a `player.update`
through the reference of Marc, deleted, renamed Julie, created just after.

**The fix.** The four tables move to `AUTOINCREMENT` (`sqlite_autoincrement` option
of the models, `NEVER_REUSE_IDS`): SQLite keeps in `sqlite_sequence` the largest
identifier ever assigned and never goes back below it. A stale reference finds
nothing any more and returns `not_found`, which it should have done from the start.

**`participation` is not concerned.** It is physically deleted too (its game replaces
its lines as a block, or takes them along by cascade), but nothing designates it by
its identifier: neither route, `/sync` operation, client reference, nor journal
column. Its `id` is only a read of `ParticipationRead`. Neither is `deck`: its
deletion is soft, the row stays and its identifier with it.

**Recreation by hand, no batch mode**, like R7, R9 and R10, so that the order of
constraints is stable from one process to another: drop the named indexes, rename the
table (`<table>_avant_e2a7819dd4a2`), create the new one with a fixed DDL, copy all
rows identically (`INSERT … SELECT`, same identifiers), drop the old one. `PRAGMA
legacy_alter_table = ON` for the duration of the revision, so that renaming `venue`,
`player`, `tournament` or `game` does not rewrite the foreign keys of `tournament`,
`game` and `participation`, which must keep targeting the table name (see R9). Order:
`venue`, `player`, `tournament`, `game`, parents before children; the downgrade walks
it backwards. Columns, composite foreign keys, uniquenesses, named CHECKs and partial
indexes (`ux_player_is_me`, `ux_game_preliminary_round`, `ux_game_final`) are those
of R10. Only visible difference of the DDL: under SQLite, an `AUTOINCREMENT` key is
written inline (`id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT`), and the primary key
constraint loses its `pk_<table>` name.

**Starting point of the sequence.** After the copy, the sequence of each table is set
to the larger of two numbers: the largest identifier copied, and the largest
identifier of that kind quoted by the journal (`sync_operation.player_id`,
`venue_id`, `tournament_id`, `game_id`). The second covers the exact case of the
defect: a resource created then deleted through `/sync` before the revision, whose
identifier the journal keeps while the table forgot it. An identifier assigned then
deleted outside `/sync`, and that nothing retained, cannot be reconstructed; it stays
exposed to a single reassignment. Other accounts do not matter: the sequence is that
of the table, common to all.

**No data is converted** and the upgrade has no guard: it only reads the database in
SQL and **renders offline** (`upgrade 783b24f9e769:e2a7819dd4a2 --sql`).

**Downgrade**: without row loss, without guard, and offline too. It recreates the
four tables in their R10 shape; their `sqlite_sequence` entries disappear with the
dropped tables, and the `sqlite_sequence` table itself stays in place, empty (SQLite
forbids dropping it). The identifiers become reassignable again: this is R10's
behaviour, defect included.

Revision ID: e2a7819dd4a2
Revises: 783b24f9e769
Create Date: 2026-10-29 18:00:00.000000
"""

from collections.abc import Callable, Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = 'e2a7819dd4a2'
down_revision: str | Sequence[str] | None = '783b24f9e769'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_e2a7819dd4a2'

IS_ME = sa.text('is_me = 1')
# Postgres does not compare a boolean to an integer; SQLite ignores this variant.
IS_ME_POSTGRES = sa.text('is_me')
PRELIMINARY = sa.text("round_type = 'preliminary'")
FINAL = sa.text("round_type = 'final'")

EVENT_TIERS = (
    'standard',
    'national_championship',
    'grand_prix',
    'continental_championship',
)
FINAL_DECK_RULES = ('best_performing', 'free_choice')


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


# --------------------------------------------------------------------------
# venue (R9 shape, unchanged since)
# --------------------------------------------------------------------------

VENUE_COLUMNS = ('id', 'user_id', 'name', 'city', 'notes')


def _create_venue(*, autoincrement: bool) -> None:
    op.create_table(
        'venue',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('city', sa.String(length=80), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        _owner_fk('venue'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_venue')),
        sa.UniqueConstraint('user_id', 'name', name=op.f('uq_venue_user_id_name')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_venue_id_user_id')),
        sqlite_autoincrement=autoincrement,
    )


def _drop_venue_indexes() -> None:
    """`venue` only has implicit indexes (uniquenesses), which follow the table."""


# --------------------------------------------------------------------------
# player (R9 shape, unchanged since)
# --------------------------------------------------------------------------

PLAYER_COLUMNS = ('id', 'user_id', 'name', 'is_me')


def _create_player(*, autoincrement: bool) -> None:
    op.create_table(
        'player',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column('is_me', sa.Boolean(), nullable=False),
        _owner_fk('player'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_player')),
        sa.UniqueConstraint('user_id', 'name', name=op.f('uq_player_user_id_name')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_player_id_user_id')),
        sqlite_autoincrement=autoincrement,
    )
    op.create_index(
        'ux_player_is_me',
        'player',
        ['user_id'],
        unique=True,
        sqlite_where=IS_ME,
        postgresql_where=IS_ME_POSTGRES,
    )


def _drop_player_indexes() -> None:
    op.drop_index('ux_player_is_me', table_name='player')


# --------------------------------------------------------------------------
# tournament (R10 shape)
# --------------------------------------------------------------------------

TOURNAMENT_COLUMNS = (
    'id',
    'user_id',
    'name',
    'start_date',
    'end_date',
    'venue_id',
    'deck_policy',
    'format',
    'event_tier',
    'final_deck_rule',
    'round_count',
    'player_count',
    'my_ranking',
    'notes',
    'created_at',
    'updated_at',
)


def _create_tournament(*, autoincrement: bool) -> None:
    # Created before the others, as in R10: SQLAlchemy writes the constraints in their
    # creation order, and the DDL must remain that of R10 to the character (the
    # downgrade is compared to the text).
    lot7_checks = [
        sa.CheckConstraint(
            'player_count >= 2', name=op.f('ck_tournament_player_count_minimum')
        ),
        sa.CheckConstraint(
            "deck_policy = 'multi' OR final_deck_rule IS NULL",
            name=op.f('ck_tournament_final_deck_rule_only_multi'),
        ),
        sa.CheckConstraint(
            "deck_policy = 'mono' OR event_tier = 'standard'",
            name=op.f('ck_tournament_multi_only_standard_tier'),
        ),
    ]
    op.create_table(
        'tournament',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=True),
        sa.Column('venue_id', sa.Integer(), nullable=True),
        sa.Column(
            'deck_policy', _enum('deck_policy', ('mono', 'multi')), nullable=False
        ),
        sa.Column(
            'format',
            _enum('tournament_format', ('constructed', 'draft', 'other')),
            nullable=False,
        ),
        sa.Column(
            'event_tier',
            _enum('event_tier', EVENT_TIERS),
            server_default='standard',
            nullable=False,
        ),
        sa.Column(
            'final_deck_rule',
            _enum('final_deck_rule', FINAL_DECK_RULES),
            nullable=True,
        ),
        sa.Column('round_count', sa.Integer(), nullable=True),
        sa.Column('player_count', sa.Integer(), nullable=True),
        sa.Column('my_ranking', sa.Integer(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            'round_count >= 1', name=op.f('ck_tournament_round_count_positive')
        ),
        sa.CheckConstraint(
            'my_ranking >= 1', name=op.f('ck_tournament_my_ranking_positive')
        ),
        *lot7_checks,
        sa.ForeignKeyConstraint(
            ['venue_id', 'user_id'],
            ['venue.id', 'venue.user_id'],
            name=op.f('fk_tournament_venue_id_user_id_venue'),
        ),
        _owner_fk('tournament'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_tournament')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_tournament_id_user_id')),
        sqlite_autoincrement=autoincrement,
    )
    op.create_index(
        op.f('ix_tournament_user_id'), 'tournament', ['user_id'], unique=False
    )


def _drop_tournament_indexes() -> None:
    op.drop_index(op.f('ix_tournament_user_id'), table_name='tournament')


# --------------------------------------------------------------------------
# game (R10 shape)
# --------------------------------------------------------------------------

GAME_COLUMNS = (
    'id',
    'user_id',
    'played_at',
    'venue_id',
    'tournament_id',
    'round_number',
    'round_type',
    'player_count',
    'notes',
    'created_at',
    'updated_at',
)


def _create_game(*, autoincrement: bool) -> None:
    # Same reason as for `tournament`: the creation order of R10.
    lot7_checks = [
        sa.CheckConstraint(
            "(round_type = 'casual') = (tournament_id IS NULL)",
            name=op.f('ck_game_casual_iff_no_tournament'),
        ),
        sa.CheckConstraint(
            "(round_type = 'preliminary') = (round_number IS NOT NULL)",
            name=op.f('ck_game_round_number_iff_preliminary'),
        ),
    ]
    op.create_table(
        'game',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('played_at', sa.DateTime(), nullable=False),
        sa.Column('venue_id', sa.Integer(), nullable=True),
        sa.Column('tournament_id', sa.Integer(), nullable=True),
        sa.Column('round_number', sa.Integer(), nullable=True),
        sa.Column(
            'round_type',
            _enum('round_type', ('casual', 'preliminary', 'final')),
            nullable=False,
        ),
        sa.Column('player_count', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            'player_count >= 2', name=op.f('ck_game_player_count_minimum')
        ),
        sa.CheckConstraint(
            'round_number >= 1', name=op.f('ck_game_round_number_positive')
        ),
        *lot7_checks,
        sa.ForeignKeyConstraint(
            ['venue_id', 'user_id'],
            ['venue.id', 'venue.user_id'],
            name=op.f('fk_game_venue_id_user_id_venue'),
        ),
        sa.ForeignKeyConstraint(
            ['tournament_id', 'user_id'],
            ['tournament.id', 'tournament.user_id'],
            name=op.f('fk_game_tournament_id_user_id_tournament'),
        ),
        _owner_fk('game'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_game')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_game_id_user_id')),
        sqlite_autoincrement=autoincrement,
    )
    op.create_index(
        op.f('ix_game_tournament_id'), 'game', ['tournament_id'], unique=False
    )
    op.create_index(op.f('ix_game_user_id'), 'game', ['user_id'], unique=False)
    op.create_index(
        'ux_game_preliminary_round',
        'game',
        ['user_id', 'tournament_id', 'round_number'],
        unique=True,
        sqlite_where=PRELIMINARY,
        postgresql_where=PRELIMINARY,
    )
    op.create_index(
        'ux_game_final',
        'game',
        ['user_id', 'tournament_id'],
        unique=True,
        sqlite_where=FINAL,
        postgresql_where=FINAL,
    )


def _drop_game_indexes() -> None:
    op.drop_index('ux_game_final', table_name='game')
    op.drop_index('ux_game_preliminary_round', table_name='game')
    op.drop_index(op.f('ix_game_user_id'), table_name='game')
    op.drop_index(op.f('ix_game_tournament_id'), table_name='game')


# --------------------------------------------------------------------------
# Recreation
# --------------------------------------------------------------------------

# table -> (copied columns, journal column that quotes this kind, named index drops,
# creation)
STEPS: dict[
    str,
    tuple[tuple[str, ...], str, Callable[[], None], Callable[..., None]],
] = {
    'venue': (VENUE_COLUMNS, 'venue_id', _drop_venue_indexes, _create_venue),
    'player': (PLAYER_COLUMNS, 'player_id', _drop_player_indexes, _create_player),
    'tournament': (
        TOURNAMENT_COLUMNS,
        'tournament_id',
        _drop_tournament_indexes,
        _create_tournament,
    ),
    'game': (GAME_COLUMNS, 'game_id', _drop_game_indexes, _create_game),
}
# Parents before children; the downgrade walks the order backwards.
REBUILT_TABLES = ('venue', 'player', 'tournament', 'game')


def _rebuild(table: str, *, autoincrement: bool) -> None:
    """Recreates `table` with or without `AUTOINCREMENT`, rows included.

    The named indexes go first: they would follow the renamed table and their name
    would be taken when the new table wanted to recreate them. The rows are copied
    with their identifier.
    """
    columns_tuple, _, drop_indexes, create = STEPS[table]
    old = f'{table}{OLD_SUFFIX}'
    columns = ', '.join(columns_tuple)

    drop_indexes()
    op.rename_table(table, old)
    create(autoincrement=autoincrement)
    op.execute(f'INSERT INTO {table} ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


def _start_the_sequence(table: str) -> None:
    """Sets the sequence above any identifier already assigned and known.

    The copy has already advanced the sequence up to the largest copied identifier
    (SQLite keeps it up to date on an explicit insert). It is rewritten to add the
    identifiers that only the journal retains: those of the resources created then
    deleted through `/sync`. A sequence at zero is not written, just as SQLite does
    not write it for an empty table.
    """
    journal_column = STEPS[table][1]
    op.execute(f"DELETE FROM sqlite_sequence WHERE name = '{table}'")
    op.execute(
        f"INSERT INTO sqlite_sequence (name, seq) SELECT '{table}', seq FROM ("
        f'SELECT MAX('
        f'COALESCE((SELECT MAX(id) FROM {table}), 0), '
        f'COALESCE((SELECT MAX({journal_column}) FROM sync_operation), 0)'
        f') AS seq) WHERE seq > 0'
    )


def upgrade() -> None:
    op.execute('PRAGMA legacy_alter_table = ON')
    for table in REBUILT_TABLES:
        _rebuild(table, autoincrement=True)
        _start_the_sequence(table)
    op.execute('PRAGMA legacy_alter_table = OFF')


def downgrade() -> None:
    op.execute('PRAGMA legacy_alter_table = ON')
    for table in reversed(REBUILT_TABLES):
        _rebuild(table, autoincrement=False)
    op.execute('PRAGMA legacy_alter_table = OFF')
