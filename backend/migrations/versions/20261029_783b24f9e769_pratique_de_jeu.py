"""Play

Tenth revision, only one of Lot 7 (`docs/lot7-plan-parties.md`, "R10"). The play
tables have existed since Lot 1 and carry their owner since R9; it completes them for
the lot's rules, widens the sync journal to the four new kinds of resource, and gives
a "Moi" to each account.

* `tournament`: `player_count` (nullable, at least 2: P6), `event_tier` (not null,
  `standard` for every existing row) and `final_deck_rule` (nullable), with two cross
  constraints: the final deck rule only makes sense in multi-deck
  (`ck_tournament_final_deck_rule_only_multi`), and multi-deck only exists at the
  standard level (`ck_tournament_multi_only_standard_tier`, VEKN 3.1.5) (A11);
* `game`: a casual game has no tournament and a tournament game has one
  (`ck_game_casual_iff_no_tournament`), only a preliminary carries a round number
  (`ck_game_round_number_iff_preliminary`), one preliminary per number and per
  tournament (`ux_game_preliminary_round`), one final per tournament
  (`ux_game_final`) (A6);
* `sync_operation`: `player_id`, `venue_id`, `tournament_id`, `game_id`, nullable and
  without a foreign key, like `deck_id` (A10); the CHECKs of `sync_operation_type`
  and `sync_resource_kind` gain the twelve types and four kinds of Lot 7;
* `player`: no column changes, but each account that has none receives its "Moi"
  (`name` = `username`, `is_me` = 1) (A1).

`participation` does not change: an opponent has neither VP nor GW, which depends on
`player.is_me` and stays in the service (A13, P7).

**Recreation by hand, no batch mode**, like R9 and `f3a91c47b2de`, so that the order
of constraints is stable from one process to another: drop the named indexes, rename
the table (`<table>_avant_783b24f9e769`), create the new one with a fixed DDL, copy
the rows (`INSERT … SELECT`), drop the old one. `PRAGMA legacy_alter_table = ON` for
the duration of the revision, so that renaming `tournament` or `game` does not
rewrite the foreign keys of `game` and `participation` (see R9).

**The journal is the only populated table of the lot.** Its rows are copied
identically, new columns NULL: same identifier, same hash, same verdict, same
`client_ref`. An operation already decided that still waits in a queue remains a
replay.

**Insertion of the "Moi".** Second data conversion of the project after R9, just as
simple: one row per account that does not yet have a "Moi", with no choice to make.
The code that creates the "Moi" at sign-up ships with this revision; an account
created between the two would have none.

**Upgrade guards**, before any change, skipped offline: a game already in the
database that would contradict the new constraints of `game`, or an account without
"Moi" that already had a player named after its `username`, stop the revision with a
message rather than with a constraint error. The play tables never having had a
route, no database in service is concerned. Without schema reflection otherwise, the
**upgrade renders offline** (`upgrade 89695b77ef45:783b24f9e769 --sql`).

**Downgrade**: refused (`RuntimeError`, before any change, with the number of rows
per table) as soon as there is a tournament, a game, a participation or a journal
operation that belongs to Lot 7. One does not go back below Lot 7 once games have
been entered. Venues and opponents, whose shape does not change, block nothing and
stay in place. Otherwise, it removes the "Moi" (which no participation can designate
any more), the columns, constraints and indexes. It does not render offline: its
guard reads the data.

Revision ID: 783b24f9e769
Revises: 89695b77ef45
Create Date: 2026-10-29 14:00:00.000000
"""

from collections.abc import Callable, Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = '783b24f9e769'
down_revision: str | Sequence[str] | None = '89695b77ef45'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_SUFFIX = '_avant_783b24f9e769'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")
PRELIMINARY = sa.text("round_type = 'preliminary'")
FINAL = sa.text("round_type = 'final'")

# Enumeration values before and after the revision. The order is that of the `StrEnum`s
# of `app.models.enums`, which the text of the CHECKs reproduces.
SYNC_OPERATION_TYPES_LOT6 = (
    'stock.upsert',
    'stock.delete',
    'deck.create',
    'deck.update',
    'deck.delete',
    'deck_card.upsert',
    'deck_card.delete',
    'bundle.deposit',
)
SYNC_OPERATION_TYPES_LOT7 = (
    'player.create',
    'player.update',
    'player.delete',
    'venue.create',
    'venue.update',
    'venue.delete',
    'tournament.create',
    'tournament.update',
    'tournament.delete',
    'game.create',
    'game.update',
    'game.delete',
)
SYNC_RESOURCE_KINDS_LOT6 = ('card_copy', 'deck', 'deck_card', 'bundle')
SYNC_RESOURCE_KINDS_LOT7 = ('player', 'venue', 'tournament', 'game')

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
# tournament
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
    'round_count',
    'my_ranking',
    'notes',
    'created_at',
    'updated_at',
)


def _create_tournament(*, lot7: bool) -> None:
    lot7_columns = (
        [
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
        ]
        if lot7
        else []
    )
    lot7_player_count = (
        [sa.Column('player_count', sa.Integer(), nullable=True)] if lot7 else []
    )
    lot7_checks = (
        [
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
        if lot7
        else []
    )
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
        *lot7_columns,
        sa.Column('round_count', sa.Integer(), nullable=True),
        *lot7_player_count,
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
    )
    op.create_index(
        op.f('ix_tournament_user_id'), 'tournament', ['user_id'], unique=False
    )


def _drop_tournament_indexes(*, lot7: bool) -> None:
    op.drop_index(op.f('ix_tournament_user_id'), table_name='tournament')


# --------------------------------------------------------------------------
# game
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


def _create_game(*, lot7: bool) -> None:
    lot7_checks = (
        [
            sa.CheckConstraint(
                "(round_type = 'casual') = (tournament_id IS NULL)",
                name=op.f('ck_game_casual_iff_no_tournament'),
            ),
            sa.CheckConstraint(
                "(round_type = 'preliminary') = (round_number IS NOT NULL)",
                name=op.f('ck_game_round_number_iff_preliminary'),
            ),
        ]
        if lot7
        else []
    )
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
    )
    op.create_index(
        op.f('ix_game_tournament_id'), 'game', ['tournament_id'], unique=False
    )
    op.create_index(op.f('ix_game_user_id'), 'game', ['user_id'], unique=False)
    if lot7:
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


def _drop_game_indexes(*, lot7: bool) -> None:
    if lot7:
        op.drop_index('ux_game_final', table_name='game')
        op.drop_index('ux_game_preliminary_round', table_name='game')
    op.drop_index(op.f('ix_game_user_id'), table_name='game')
    op.drop_index(op.f('ix_game_tournament_id'), table_name='game')


# --------------------------------------------------------------------------
# sync_operation
# --------------------------------------------------------------------------

SYNC_OPERATION_COLUMNS = (
    'id',
    'user_id',
    'operation_id',
    'batch_id',
    'operation_type',
    'request_hash',
    'status',
    'error_code',
    'error_message',
    'client_ref',
    'resource_kind',
    'deck_id',
    'card_id',
    'language_code',
    'card_set_id',
    'bundle_id',
    'recorded_at',
    'processed_at',
)


def _create_sync_operation(*, lot7: bool) -> None:
    operation_types = SYNC_OPERATION_TYPES_LOT6 + (
        SYNC_OPERATION_TYPES_LOT7 if lot7 else ()
    )
    resource_kinds = SYNC_RESOURCE_KINDS_LOT6 + (
        SYNC_RESOURCE_KINDS_LOT7 if lot7 else ()
    )
    lot7_columns = (
        [
            sa.Column('player_id', sa.Integer(), nullable=True),
            sa.Column('venue_id', sa.Integer(), nullable=True),
            sa.Column('tournament_id', sa.Integer(), nullable=True),
            sa.Column('game_id', sa.Integer(), nullable=True),
        ]
        if lot7
        else []
    )
    op.create_table(
        'sync_operation',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('operation_id', sa.String(length=36), nullable=False),
        sa.Column('batch_id', sa.String(length=36), nullable=False),
        sa.Column(
            'operation_type',
            _enum('sync_operation_type', operation_types),
            nullable=False,
        ),
        sa.Column('request_hash', sa.String(length=64), nullable=False),
        sa.Column(
            'status',
            _enum('sync_operation_status', ('applied', 'rejected')),
            nullable=False,
        ),
        sa.Column(
            'error_code',
            _enum(
                'sync_error_code',
                (
                    'not_found',
                    'conflict',
                    'invalid',
                    'unresolved_client_ref',
                    'mismatched_replay',
                ),
            ),
            nullable=True,
        ),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('client_ref', sa.String(length=64), nullable=True),
        sa.Column(
            'resource_kind',
            _enum('sync_resource_kind', resource_kinds),
            nullable=True,
        ),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('card_id', sa.Integer(), nullable=True),
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('card_set_id', sa.Integer(), nullable=True),
        sa.Column('bundle_id', sa.Integer(), nullable=True),
        *lot7_columns,
        sa.Column('recorded_at', sa.DateTime(), nullable=False),
        sa.Column('processed_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "(status = 'rejected') = (error_code IS NOT NULL)",
            name=op.f('ck_sync_operation_error_code_iff_rejected'),
        ),
        sa.CheckConstraint(
            "status <> 'applied' OR resource_kind IS NOT NULL",
            name=op.f('ck_sync_operation_resource_kind_when_applied'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_sync_operation')),
        sa.UniqueConstraint(
            'user_id',
            'operation_id',
            name=op.f('uq_sync_operation_user_id_operation_id'),
        ),
    )
    op.create_index(
        'ix_sync_operation_batch_id', 'sync_operation', ['batch_id'], unique=False
    )
    op.create_index(
        'ux_sync_operation_client_ref',
        'sync_operation',
        ['user_id', 'client_ref'],
        unique=True,
        sqlite_where=APPLIED_CLIENT_REF,
        postgresql_where=APPLIED_CLIENT_REF,
    )


def _drop_sync_operation_indexes(*, lot7: bool) -> None:
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')


# --------------------------------------------------------------------------
# Recreation
# --------------------------------------------------------------------------

# table -> (common columns copied, columns set on upgrade with their value, index drops,
# creation)
STEPS: dict[
    str,
    tuple[
        tuple[str, ...],
        dict[str, str],
        Callable[..., None],
        Callable[..., None],
    ],
] = {
    'tournament': (
        TOURNAMENT_COLUMNS,
        {'event_tier': "'standard'"},
        _drop_tournament_indexes,
        _create_tournament,
    ),
    'game': (GAME_COLUMNS, {}, _drop_game_indexes, _create_game),
    'sync_operation': (
        SYNC_OPERATION_COLUMNS,
        {},
        _drop_sync_operation_indexes,
        _create_sync_operation,
    ),
}
REBUILT_TABLES = ('tournament', 'game', 'sync_operation')


def _rebuild(table: str, *, to_lot7: bool) -> None:
    """Recreates `table` in its target shape, rows included.

    The named indexes go first: they would follow the renamed table and their name
    would be taken when the new table wanted to recreate them. The columns specific
    to Lot 7 receive their starting value on upgrade (NULL unless stated), and are
    simply abandoned on downgrade.
    """
    common, set_on_upgrade, drop_indexes, create = STEPS[table]
    old = f'{table}{OLD_SUFFIX}'
    columns = ', '.join(common)

    drop_indexes(lot7=not to_lot7)
    op.rename_table(table, old)
    create(lot7=to_lot7)
    if to_lot7 and set_on_upgrade:
        extra_names = ', '.join(set_on_upgrade)
        extra_values = ', '.join(set_on_upgrade.values())
        op.execute(
            f'INSERT INTO {table} ({columns}, {extra_names})'
            f' SELECT {columns}, {extra_values} FROM {old}'
        )
    else:
        op.execute(f'INSERT INTO {table} ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


def _insert_the_missing_mes() -> None:
    """One "Moi" per account that has none, named after its `username`."""
    op.execute(
        'INSERT INTO player (user_id, name, is_me)'
        ' SELECT a.id, a.username, 1 FROM user_account a'
        ' WHERE NOT EXISTS ('
        '  SELECT 1 FROM player p WHERE p.user_id = a.id AND p.is_me = 1'
        ' )'
        ' ORDER BY a.id'
    )


# --------------------------------------------------------------------------
# Gardes
# --------------------------------------------------------------------------

# Games that would contradict a constraint set by this revision.
GAME_VIOLATIONS = {
    'casual game with a tournament or tournament game without one': (
        "SELECT COUNT(*) FROM game"
        " WHERE (round_type = 'casual') <> (tournament_id IS NULL)"
    ),
    'round number outside a preliminary, or preliminary without number': (
        "SELECT COUNT(*) FROM game"
        " WHERE (round_type = 'preliminary') <> (round_number IS NOT NULL)"
    ),
    'same preliminary round entered twice': (
        "SELECT COALESCE(SUM(n - 1), 0) FROM ("
        " SELECT COUNT(*) AS n FROM game WHERE round_type = 'preliminary'"
        " GROUP BY user_id, tournament_id, round_number)"
    ),
    'several finals for one tournament': (
        "SELECT COALESCE(SUM(n - 1), 0) FROM ("
        " SELECT COUNT(*) AS n FROM game WHERE round_type = 'final'"
        " GROUP BY user_id, tournament_id)"
    ),
}

MES_NAME_TAKEN = (
    'SELECT a.username FROM user_account a'
    ' JOIN player p ON p.user_id = a.id AND p.name = a.username AND p.is_me = 0'
    ' WHERE NOT EXISTS ('
    '  SELECT 1 FROM player m WHERE m.user_id = a.id AND m.is_me = 1'
    ' )'
    ' ORDER BY a.id'
)

LOT7_OPERATION_TYPES_SQL = ', '.join(f"'{value}'" for value in SYNC_OPERATION_TYPES_LOT7)
LOT7_RESOURCE_KINDS_SQL = ', '.join(f"'{value}'" for value in SYNC_RESOURCE_KINDS_LOT7)

# Play data that forbids the downgrade. `venue` and `player` are not in it: their shape
# does not change, and their rows survive the downgrade.
PRACTICE_DATA = {
    'tournament': 'SELECT COUNT(*) FROM tournament',
    'game': 'SELECT COUNT(*) FROM game',
    'participation': 'SELECT COUNT(*) FROM participation',
    'sync_operation (Lot 7)': (
        'SELECT COUNT(*) FROM sync_operation'
        f' WHERE operation_type IN ({LOT7_OPERATION_TYPES_SQL})'
        f' OR resource_kind IN ({LOT7_RESOURCE_KINDS_SQL})'
        ' OR player_id IS NOT NULL OR venue_id IS NOT NULL'
        ' OR tournament_id IS NOT NULL OR game_id IS NOT NULL'
    ),
}


def _require_a_consistent_starting_point() -> None:
    """Refuses the upgrade if an existing row contradicts the target shape.

    The play tables never had a route: only a hand-inserted row can trigger this
    guard. It precedes any change, and is skipped offline, where the database is not
    readable.
    """
    if context.is_offline_mode():
        return
    bind = op.get_bind()
    problems = []
    for label, sql in GAME_VIOLATIONS.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            problems.append(f'game, {label}: {count}')
    taken = [name for (name,) in bind.execute(sa.text(MES_NAME_TAKEN))]
    if taken:
        problems.append(
            'player, name of the future "Moi" already taken by another player of the same '
            f'account: {", ".join(taken)}'
        )
    if not problems:
        return
    raise RuntimeError(
        'Migration 783b24f9e769 (upgrade) aborted before any change: '
        + ' ; '.join(problems)
        + '. Fix or delete these rows, then run the upgrade again.'
    )


def _require_no_practice_data() -> None:
    """Refuses the downgrade as soon as a tournament, a game or an operation of Lot 7
    exists.

    The previous schema cannot carry the level of a tournament, its final deck rule,
    its number of players, or a journal operation of a Lot 7 kind; rather than
    sorting out what would be lost, one does not go back below Lot 7 once games have
    been entered. A participation also blocks: it may designate a "Moi", which the
    downgrade deletes. The guard precedes any change.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration 783b24f9e769 (downgrade): this direction does not render '
            "offline (`--sql`). It must first check that no play data "
            'exists. Downgrade on a real connection. The '
            'upgrade does render offline.'
        )
    bind = op.get_bind()
    found = {}
    for label, sql in PRACTICE_DATA.items():
        count = bind.execute(sa.text(sql)).scalar_one()
        if count:
            found[label] = count
    if not found:
        return
    detail = ', '.join(f'{label}: {count}' for label, count in found.items())
    raise RuntimeError(
        'Migration 783b24f9e769 (downgrade) aborted: the database contains '
        f'play data ({detail}). The schema from before Lot 7 cannot '
        'represent all of it; one does not go back below Lot 7 once '
        'games have been entered.'
    )


def upgrade() -> None:
    _require_a_consistent_starting_point()

    op.execute('PRAGMA legacy_alter_table = ON')
    for table in REBUILT_TABLES:
        _rebuild(table, to_lot7=True)
    op.execute('PRAGMA legacy_alter_table = OFF')
    _insert_the_missing_mes()


def downgrade() -> None:
    _require_no_practice_data()

    op.execute('DELETE FROM player WHERE is_me = 1')
    op.execute('PRAGMA legacy_alter_table = ON')
    for table in reversed(REBUILT_TABLES):
        _rebuild(table, to_lot7=False)
    op.execute('PRAGMA legacy_alter_table = OFF')
