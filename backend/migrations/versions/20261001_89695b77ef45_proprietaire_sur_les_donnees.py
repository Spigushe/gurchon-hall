"""Owner on the data

Ninth revision, second of Lot 6 (`docs/lot6-plan-comptes.md`, "R9"). All private data
receives a NOT NULL `user_id`, and all existing rows are attached to the legacy
account (`1`), created by the previous revision (`32d62f354d89`).

Nine tables, in the order imposed by the keys (`deck` before `deck_card`, `venue` and
`tournament` before `game`, `game` before `participation`):

* `venue`: `user_id`; `name` unique per account (`uq_venue_user_id_name`);
  `uq_venue_id_user_id`, target of the composite keys of `tournament` and `game`;
* `player`: `user_id`; `name` unique per account; `ux_player_is_me` becomes a partial
  unique index on `user_id` (`WHERE is_me = 1`): one "Moi" per account;
  `uq_player_id_user_id`, target of `participation`;
* `deck`: `user_id`; `uq_deck_name_discriminator` gives way to
  `uq_deck_user_id_name_discriminator` (the discriminator is unique per account, D2);
  `uq_deck_id_user_id`, target of `deck_card` and `participation`;
* `tournament`: `user_id` (indexed); `(venue_id, user_id)` → `venue`;
  `uq_tournament_id_user_id`;
* `game`: `user_id` (indexed); `(venue_id, user_id)` → `venue`, `(tournament_id,
  user_id)` → `tournament`; `uq_game_id_user_id`;
* `participation`: `user_id`; `(game_id, user_id)` → `game` (cascade), `(player_id,
  user_id)` → `player`, `(deck_id, user_id)` → `deck`;
* `deck_card`: `user_id`, copy of the deck's: the simple key to `deck` becomes the
  composite `(deck_id, user_id)` → `deck (id, user_id)` (cascade), and the
  reconciliation index starts with the account
  (`ix_deck_card_user_id_card_id_language_code_card_set_id`);
* `card_copy`: `user_id` at the head of the primary key;
* `sync_operation`: `user_id` **without** a foreign key (the journal has none, by
  design); idempotency and client references become per account
  (`uq_sync_operation_user_id_operation_id`, `ux_sync_operation_client_ref` on
  `(user_id, client_ref)`).

`deleted_deck_card` does not change: a frozen decklist reserves nothing and is only
read through its deck. Everywhere else, `user_id` points to `user_account.id` without
`ON DELETE` (an account deletion will go through an explicit service). The key
`participation (player_id, user_id)` → `player` is not in the table of the brief,
which only mentions the game and the deck; it follows the same intention (a
participation cannot designate the player of another account).

**Conversion, not refusal (D5).** This is the first revision of the project that
rewrites business data, unlike the emptiness guards of Lot 4: every existing row has
only one possible owner, since there has only ever been one user. The conversion is a
constant (`user_id = 1`), without heuristic, and the same rule applies to tables
empty or not: a forgotten test row in a Lot 7 table is attached to the legacy account
instead of blocking the migration. The `sync_operation` journal is converted like the
rest: an operation already decided that still waits in a queue must remain a replay
after the migration.

**Recreation by hand, no batch mode**, for the reason measured at `f3a91c47b2de`:
batch mode copies constraints in an order that varies from one process to another,
and the round trip compared to the letter would be green only one time in two. For
each table: drop its named indexes, rename the table (`<table>_avant_89695b77ef45`),
create the new one with a fixed DDL, copy the rows (`INSERT … SELECT`, `user_id` set
to the constant), drop the old one. Existing constraint names are copied identically.

`PRAGMA legacy_alter_table = ON` for the duration of the revision: since SQLite 3.26,
`ALTER TABLE … RENAME` also rewrites the foreign keys of **other** tables that target
the renamed table. Renaming `deck` would then make `deleted_deck_card` (which this
revision does not recreate) point to `deck_avant_89695b77ef45`, then to a dropped
table. In legacy mode, with foreign keys cut by `migrations/env.py`, only the table
name changes; the references of other tables stay textually `deck` and designate the
new table as soon as it exists. The final `foreign_key_check` of `env.py` verifies
it.

**Every copied `user_id` designates an existing account**, through two checks:

* on the eight tables whose `user_id` carries a foreign key (`deck_card` through its
  composite one to `deck`), it is the final `foreign_key_check` of `env.py`;
* `sync_operation` has no foreign key, by design: no key check covers it. The upgrade
  therefore checks **before any change** that the legacy account exists
  (`_require_the_legacy_account`), which is enough since all rows receive this
  constant.

Without schema reflection, the **upgrade renders offline** (`upgrade
32d62f354d89:89695b77ef45 --sql`): the prior check is then skipped, the SQL script
following that of the previous revision, which inserts the account.

**Downgrade**: refused (`RuntimeError`, before any change, with the number of rows
per table) as soon as a row of one of the nine tables belongs to an account other
than `1`. This is the exact criterion of what the previous schema cannot represent:
two namesake decks with the same discriminator in two accounts, two stock entries
with the same key, two operations with the same `operation_id`. Otherwise, the
downgrade removes the columns and restores the global uniquenesses without loss. It
does not render offline: its guard reads the data.

Revision ID: 89695b77ef45
Revises: 32d62f354d89
Create Date: 2026-10-01 19:10:44.894507
"""

from collections.abc import Callable, Sequence

import sqlalchemy as sa
from alembic import context, op

# Revision identifiers, used by Alembic.
revision: str = '89695b77ef45'
down_revision: str | Sequence[str] | None = '32d62f354d89'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LEGACY_ACCOUNT_ID = 1
OLD_SUFFIX = '_avant_89695b77ef45'

APPLIED_CLIENT_REF = sa.text("client_ref IS NOT NULL AND status = 'applied'")
IS_ME = sa.text('is_me = 1')
# Postgres does not compare a boolean to an integer; SQLite ignores this variant.
IS_ME_POSTGRES = sa.text('is_me')

# Upgrade order; the downgrade walks it backwards.
OWNED_TABLES = (
    'venue',
    'player',
    'deck',
    'tournament',
    'game',
    'participation',
    'deck_card',
    'card_copy',
    'sync_operation',
)


# --------------------------------------------------------------------------
# Columns common to both shapes of each table
# --------------------------------------------------------------------------
#
# Functions and not lists: an `sa.Column` attaches to only one table. The names also
# serve to copy the rows (`INSERT … SELECT`), hence the tuple of names that comes with
# them, in the same order.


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


def _user_id() -> sa.Column:
    return sa.Column('user_id', sa.Integer(), nullable=False)


def _owner_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ['user_id'],
        ['user_account.id'],
        name=op.f(f'fk_{table}_user_id_user_account'),
    )


VENUE_COLUMNS = ('id', 'name', 'city', 'notes')
PLAYER_COLUMNS = ('id', 'name', 'is_me')
DECK_COLUMNS = (
    'id',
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
TOURNAMENT_COLUMNS = (
    'id',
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
GAME_COLUMNS = (
    'id',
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
PARTICIPATION_COLUMNS = (
    'id',
    'game_id',
    'player_id',
    'deck_id',
    'seat',
    'victory_points',
    'game_win',
    'notes',
)
DECK_CARD_COLUMNS = (
    'deck_id',
    'card_id',
    'language_code',
    'card_set_id',
    'quantity',
    'proxy_quantity',
)
CARD_COPY_COLUMNS = (
    'card_id',
    'language_code',
    'card_set_id',
    'quantity_owned',
    'notes',
)
SYNC_OPERATION_COLUMNS = (
    'id',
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

COPIED_COLUMNS = {
    'venue': VENUE_COLUMNS,
    'player': PLAYER_COLUMNS,
    'deck': DECK_COLUMNS,
    'tournament': TOURNAMENT_COLUMNS,
    'game': GAME_COLUMNS,
    'participation': PARTICIPATION_COLUMNS,
    'deck_card': DECK_CARD_COLUMNS,
    'card_copy': CARD_COPY_COLUMNS,
    'sync_operation': SYNC_OPERATION_COLUMNS,
}


# --------------------------------------------------------------------------
# venue
# --------------------------------------------------------------------------


def _venue_columns() -> list[sa.Column]:
    return [
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('city', sa.String(length=80), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
    ]


def _create_venue_owned() -> None:
    op.create_table(
        'venue',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_venue_columns(),
        _owner_fk('venue'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_venue')),
        sa.UniqueConstraint('user_id', 'name', name=op.f('uq_venue_user_id_name')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_venue_id_user_id')),
    )


def _create_venue_shared() -> None:
    op.create_table(
        'venue',
        sa.Column('id', sa.Integer(), nullable=False),
        *_venue_columns(),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_venue')),
        sa.UniqueConstraint('name', name=op.f('uq_venue_name')),
    )


# --------------------------------------------------------------------------
# player
# --------------------------------------------------------------------------


def _create_player_owned() -> None:
    op.create_table(
        'player',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column('is_me', sa.Boolean(), nullable=False),
        _owner_fk('player'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_player')),
        sa.UniqueConstraint('user_id', 'name', name=op.f('uq_player_user_id_name')),
        sa.UniqueConstraint('id', 'user_id', name=op.f('uq_player_id_user_id')),
    )
    op.create_index(
        'ux_player_is_me',
        'player',
        ['user_id'],
        unique=True,
        sqlite_where=IS_ME,
        postgresql_where=IS_ME_POSTGRES,
    )


def _create_player_shared() -> None:
    op.create_table(
        'player',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column('is_me', sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_player')),
        sa.UniqueConstraint('name', name=op.f('uq_player_name')),
    )
    op.create_index(
        'ux_player_is_me',
        'player',
        ['is_me'],
        unique=True,
        sqlite_where=IS_ME,
    )


def _drop_player_indexes() -> None:
    op.drop_index('ux_player_is_me', table_name='player')


# --------------------------------------------------------------------------
# deck
# --------------------------------------------------------------------------


def _deck_columns() -> list[sa.Column]:
    return [
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('discriminator', sa.String(length=4), nullable=False),
        sa.Column('created_on', sa.Date(), nullable=True),
        sa.Column(
            'status',
            sa.Enum(
                'draft',
                'active',
                name='deck_status',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column('archetype', sa.String(length=120), nullable=True),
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
    ]


def _discriminator_format() -> sa.CheckConstraint:
    return sa.CheckConstraint(
        "discriminator GLOB '[0-9][0-9][0-9][0-9]' AND discriminator <> '0000'",
        name=op.f('ck_deck_discriminator_format'),
    )


def _create_deck_owned() -> None:
    op.create_table(
        'deck',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_deck_columns(),
        _discriminator_format(),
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


def _create_deck_shared() -> None:
    op.create_table(
        'deck',
        sa.Column('id', sa.Integer(), nullable=False),
        *_deck_columns(),
        _discriminator_format(),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_deck')),
        sa.UniqueConstraint(
            'name', 'discriminator', name=op.f('uq_deck_name_discriminator')
        ),
    )


# --------------------------------------------------------------------------
# tournament
# --------------------------------------------------------------------------


def _tournament_columns() -> list[sa.Column]:
    return [
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=True),
        sa.Column('venue_id', sa.Integer(), nullable=True),
        sa.Column(
            'deck_policy',
            sa.Enum(
                'mono',
                'multi',
                name='deck_policy',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            'format',
            sa.Enum(
                'constructed',
                'draft',
                'other',
                name='tournament_format',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column('round_count', sa.Integer(), nullable=True),
        sa.Column('my_ranking', sa.Integer(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
    ]


def _tournament_checks() -> list[sa.CheckConstraint]:
    return [
        sa.CheckConstraint(
            'round_count >= 1', name=op.f('ck_tournament_round_count_positive')
        ),
        sa.CheckConstraint(
            'my_ranking >= 1', name=op.f('ck_tournament_my_ranking_positive')
        ),
    ]


def _create_tournament_owned() -> None:
    op.create_table(
        'tournament',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_tournament_columns(),
        *_tournament_checks(),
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


def _create_tournament_shared() -> None:
    op.create_table(
        'tournament',
        sa.Column('id', sa.Integer(), nullable=False),
        *_tournament_columns(),
        *_tournament_checks(),
        sa.ForeignKeyConstraint(
            ['venue_id'], ['venue.id'], name=op.f('fk_tournament_venue_id_venue')
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_tournament')),
    )


def _drop_tournament_owned_indexes() -> None:
    op.drop_index(op.f('ix_tournament_user_id'), table_name='tournament')


# --------------------------------------------------------------------------
# game
# --------------------------------------------------------------------------


def _game_columns() -> list[sa.Column]:
    return [
        sa.Column('played_at', sa.DateTime(), nullable=False),
        sa.Column('venue_id', sa.Integer(), nullable=True),
        sa.Column('tournament_id', sa.Integer(), nullable=True),
        sa.Column('round_number', sa.Integer(), nullable=True),
        sa.Column(
            'round_type',
            sa.Enum(
                'casual',
                'preliminary',
                'final',
                name='round_type',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column('player_count', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        *_timestamps(),
    ]


def _game_checks() -> list[sa.CheckConstraint]:
    return [
        sa.CheckConstraint(
            'player_count >= 2', name=op.f('ck_game_player_count_minimum')
        ),
        sa.CheckConstraint(
            'round_number >= 1', name=op.f('ck_game_round_number_positive')
        ),
    ]


def _create_game_owned() -> None:
    op.create_table(
        'game',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_game_columns(),
        *_game_checks(),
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


def _create_game_shared() -> None:
    op.create_table(
        'game',
        sa.Column('id', sa.Integer(), nullable=False),
        *_game_columns(),
        *_game_checks(),
        sa.ForeignKeyConstraint(
            ['tournament_id'],
            ['tournament.id'],
            name=op.f('fk_game_tournament_id_tournament'),
        ),
        sa.ForeignKeyConstraint(
            ['venue_id'], ['venue.id'], name=op.f('fk_game_venue_id_venue')
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_game')),
    )
    op.create_index(
        op.f('ix_game_tournament_id'), 'game', ['tournament_id'], unique=False
    )


def _drop_game_shared_indexes() -> None:
    op.drop_index(op.f('ix_game_tournament_id'), table_name='game')


def _drop_game_owned_indexes() -> None:
    op.drop_index(op.f('ix_game_user_id'), table_name='game')
    op.drop_index(op.f('ix_game_tournament_id'), table_name='game')


# --------------------------------------------------------------------------
# participation
# --------------------------------------------------------------------------


def _participation_columns() -> list[sa.Column]:
    return [
        sa.Column('game_id', sa.Integer(), nullable=False),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('seat', sa.Integer(), nullable=True),
        sa.Column('victory_points', sa.Float(), nullable=True),
        sa.Column('game_win', sa.Boolean(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
    ]


def _participation_checks_and_uniques() -> list[sa.Constraint]:
    return [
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
    ]


def _create_participation_owned() -> None:
    op.create_table(
        'participation',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_participation_columns(),
        *_participation_checks_and_uniques(),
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
        _owner_fk('participation'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_participation')),
    )
    op.create_index(
        op.f('ix_participation_deck_id'), 'participation', ['deck_id'], unique=False
    )


def _create_participation_shared() -> None:
    op.create_table(
        'participation',
        sa.Column('id', sa.Integer(), nullable=False),
        *_participation_columns(),
        *_participation_checks_and_uniques(),
        sa.ForeignKeyConstraint(
            ['deck_id'], ['deck.id'], name=op.f('fk_participation_deck_id_deck')
        ),
        sa.ForeignKeyConstraint(
            ['game_id'],
            ['game.id'],
            name=op.f('fk_participation_game_id_game'),
            ondelete='CASCADE',
        ),
        sa.ForeignKeyConstraint(
            ['player_id'],
            ['player.id'],
            name=op.f('fk_participation_player_id_player'),
        ),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_participation')),
    )
    op.create_index(
        op.f('ix_participation_deck_id'), 'participation', ['deck_id'], unique=False
    )


def _drop_participation_indexes() -> None:
    op.drop_index(op.f('ix_participation_deck_id'), table_name='participation')


# --------------------------------------------------------------------------
# deck_card
# --------------------------------------------------------------------------

DECK_CARD_INDEX_SHARED = 'ix_deck_card_card_id_language_code_card_set_id'
DECK_CARD_INDEX_OWNED = 'ix_deck_card_user_id_card_id_language_code_card_set_id'


def _deck_card_checks() -> list[sa.CheckConstraint]:
    return [
        sa.CheckConstraint(
            'proxy_quantity >= 0 AND proxy_quantity <= quantity',
            name=op.f('ck_deck_card_proxy_quantity_within_quantity'),
        ),
        sa.CheckConstraint('quantity >= 1', name=op.f('ck_deck_card_quantity_positive')),
    ]


def _deck_card_catalogue_keys() -> list[sa.ForeignKeyConstraint]:
    return [
        sa.ForeignKeyConstraint(
            ['card_id', 'card_set_id'],
            ['card_printing.card_id', 'card_printing.card_set_id'],
            name=op.f('fk_deck_card_card_id_card_set_id_card_printing'),
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_deck_card_language_code_language'),
        ),
    ]


def _deck_card_key_columns() -> list[sa.Column]:
    return [
        sa.Column('deck_id', sa.Integer(), nullable=False),
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
    ]


def _deck_card_quantities() -> list[sa.Column]:
    return [
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('proxy_quantity', sa.Integer(), nullable=False),
    ]


def _deck_card_pk() -> sa.PrimaryKeyConstraint:
    return sa.PrimaryKeyConstraint(
        'deck_id',
        'card_id',
        'language_code',
        'card_set_id',
        name=op.f('pk_deck_card'),
    )


def _create_deck_card_owned() -> None:
    op.create_table(
        'deck_card',
        *_deck_card_key_columns(),
        _user_id(),
        *_deck_card_quantities(),
        *_deck_card_checks(),
        *_deck_card_catalogue_keys(),
        sa.ForeignKeyConstraint(
            ['deck_id', 'user_id'],
            ['deck.id', 'deck.user_id'],
            name=op.f('fk_deck_card_deck_id_user_id_deck'),
            ondelete='CASCADE',
        ),
        _deck_card_pk(),
    )
    op.create_index(
        DECK_CARD_INDEX_OWNED,
        'deck_card',
        ['user_id', 'card_id', 'language_code', 'card_set_id'],
        unique=False,
    )


def _create_deck_card_shared() -> None:
    op.create_table(
        'deck_card',
        *_deck_card_key_columns(),
        *_deck_card_quantities(),
        *_deck_card_checks(),
        *_deck_card_catalogue_keys(),
        sa.ForeignKeyConstraint(
            ['deck_id'],
            ['deck.id'],
            name=op.f('fk_deck_card_deck_id_deck'),
            ondelete='CASCADE',
        ),
        _deck_card_pk(),
    )
    op.create_index(
        DECK_CARD_INDEX_SHARED,
        'deck_card',
        ['card_id', 'language_code', 'card_set_id'],
        unique=False,
    )


# --------------------------------------------------------------------------
# card_copy
# --------------------------------------------------------------------------


def _card_copy_columns() -> list[sa.Column]:
    return [
        sa.Column('card_id', sa.Integer(), nullable=False),
        sa.Column('language_code', sa.String(length=8), nullable=False),
        sa.Column('card_set_id', sa.Integer(), nullable=False),
        sa.Column('quantity_owned', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
    ]


def _card_copy_constraints() -> list[sa.Constraint]:
    return [
        sa.CheckConstraint(
            'quantity_owned >= 0', name=op.f('ck_card_copy_quantity_owned_positive')
        ),
        sa.ForeignKeyConstraint(
            ['card_id'], ['card.id'], name=op.f('fk_card_copy_card_id_card')
        ),
        sa.ForeignKeyConstraint(
            ['card_id', 'card_set_id'],
            ['card_printing.card_id', 'card_printing.card_set_id'],
            name=op.f('fk_card_copy_card_id_card_set_id_card_printing'),
        ),
        sa.ForeignKeyConstraint(
            ['language_code'],
            ['language.code'],
            name=op.f('fk_card_copy_language_code_language'),
        ),
    ]


def _create_card_copy_owned() -> None:
    op.create_table(
        'card_copy',
        _user_id(),
        *_card_copy_columns(),
        *_card_copy_constraints(),
        _owner_fk('card_copy'),
        sa.PrimaryKeyConstraint(
            'user_id',
            'card_id',
            'language_code',
            'card_set_id',
            name=op.f('pk_card_copy'),
        ),
    )


def _create_card_copy_shared() -> None:
    op.create_table(
        'card_copy',
        *_card_copy_columns(),
        *_card_copy_constraints(),
        sa.PrimaryKeyConstraint(
            'card_id', 'language_code', 'card_set_id', name=op.f('pk_card_copy')
        ),
    )


# --------------------------------------------------------------------------
# sync_operation
# --------------------------------------------------------------------------


def _sync_operation_columns() -> list[sa.Column]:
    return [
        sa.Column('operation_id', sa.String(length=36), nullable=False),
        sa.Column('batch_id', sa.String(length=36), nullable=False),
        sa.Column(
            'operation_type',
            sa.Enum(
                'stock.upsert',
                'stock.delete',
                'deck.create',
                'deck.update',
                'deck.delete',
                'deck_card.upsert',
                'deck_card.delete',
                'bundle.deposit',
                name='sync_operation_type',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column('request_hash', sa.String(length=64), nullable=False),
        sa.Column(
            'status',
            sa.Enum(
                'applied',
                'rejected',
                name='sync_operation_status',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=False,
        ),
        sa.Column(
            'error_code',
            sa.Enum(
                'not_found',
                'conflict',
                'invalid',
                'unresolved_client_ref',
                'mismatched_replay',
                name='sync_error_code',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=True,
        ),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('client_ref', sa.String(length=64), nullable=True),
        sa.Column(
            'resource_kind',
            sa.Enum(
                'card_copy',
                'deck',
                'deck_card',
                'bundle',
                name='sync_resource_kind',
                native_enum=False,
                create_constraint=True,
            ),
            nullable=True,
        ),
        sa.Column('deck_id', sa.Integer(), nullable=True),
        sa.Column('card_id', sa.Integer(), nullable=True),
        sa.Column('language_code', sa.String(length=8), nullable=True),
        sa.Column('card_set_id', sa.Integer(), nullable=True),
        sa.Column('bundle_id', sa.Integer(), nullable=True),
        sa.Column('recorded_at', sa.DateTime(), nullable=False),
        sa.Column('processed_at', sa.DateTime(), nullable=False),
    ]


def _sync_operation_checks() -> list[sa.CheckConstraint]:
    return [
        sa.CheckConstraint(
            "(status = 'rejected') = (error_code IS NOT NULL)",
            name=op.f('ck_sync_operation_error_code_iff_rejected'),
        ),
        sa.CheckConstraint(
            "status <> 'applied' OR resource_kind IS NOT NULL",
            name=op.f('ck_sync_operation_resource_kind_when_applied'),
        ),
    ]


def _create_sync_operation_owned() -> None:
    op.create_table(
        'sync_operation',
        sa.Column('id', sa.Integer(), nullable=False),
        _user_id(),
        *_sync_operation_columns(),
        *_sync_operation_checks(),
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


def _create_sync_operation_shared() -> None:
    op.create_table(
        'sync_operation',
        sa.Column('id', sa.Integer(), nullable=False),
        *_sync_operation_columns(),
        *_sync_operation_checks(),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_sync_operation')),
        sa.UniqueConstraint(
            'operation_id', name=op.f('uq_sync_operation_operation_id')
        ),
    )
    op.create_index(
        'ix_sync_operation_batch_id', 'sync_operation', ['batch_id'], unique=False
    )
    op.create_index(
        'ux_sync_operation_client_ref',
        'sync_operation',
        ['client_ref'],
        unique=True,
        sqlite_where=APPLIED_CLIENT_REF,
        postgresql_where=APPLIED_CLIENT_REF,
    )


def _drop_sync_operation_indexes() -> None:
    op.drop_index('ux_sync_operation_client_ref', table_name='sync_operation')
    op.drop_index('ix_sync_operation_batch_id', table_name='sync_operation')


# --------------------------------------------------------------------------
# Recreation
# --------------------------------------------------------------------------


def _no_index() -> None:
    return None


# table -> (indexes of the shared shape, indexes of the owned shape, owned creation,
# shared creation)
STEPS: dict[str, tuple[Callable[[], None], ...]] = {
    'venue': (_no_index, _no_index, _create_venue_owned, _create_venue_shared),
    'player': (
        _drop_player_indexes,
        _drop_player_indexes,
        _create_player_owned,
        _create_player_shared,
    ),
    'deck': (_no_index, _no_index, _create_deck_owned, _create_deck_shared),
    'tournament': (
        _no_index,
        _drop_tournament_owned_indexes,
        _create_tournament_owned,
        _create_tournament_shared,
    ),
    'game': (
        _drop_game_shared_indexes,
        _drop_game_owned_indexes,
        _create_game_owned,
        _create_game_shared,
    ),
    'participation': (
        _drop_participation_indexes,
        _drop_participation_indexes,
        _create_participation_owned,
        _create_participation_shared,
    ),
    'deck_card': (
        lambda: op.drop_index(DECK_CARD_INDEX_SHARED, table_name='deck_card'),
        lambda: op.drop_index(DECK_CARD_INDEX_OWNED, table_name='deck_card'),
        _create_deck_card_owned,
        _create_deck_card_shared,
    ),
    'card_copy': (
        _no_index,
        _no_index,
        _create_card_copy_owned,
        _create_card_copy_shared,
    ),
    'sync_operation': (
        _drop_sync_operation_indexes,
        _drop_sync_operation_indexes,
        _create_sync_operation_owned,
        _create_sync_operation_shared,
    ),
}


def _rebuild(
    table: str,
    drop_indexes: Callable[[], None],
    create: Callable[[], None],
    *,
    with_owner: bool,
) -> None:
    """Recreates `table` in its new shape, rows included.

    The named indexes go first: they would follow the renamed table and their name
    would be taken when the new table wanted to recreate them. The implicit indexes
    of the `UNIQUE` constraints and of the primary key follow the table and disappear
    with it.
    """
    old = f'{table}{OLD_SUFFIX}'
    columns = ', '.join(COPIED_COLUMNS[table])

    drop_indexes()
    op.rename_table(table, old)
    create()
    if with_owner:
        op.execute(
            f'INSERT INTO {table} (user_id, {columns})'
            f' SELECT {LEGACY_ACCOUNT_ID}, {columns} FROM {old}'
        )
    else:
        op.execute(f'INSERT INTO {table} ({columns}) SELECT {columns} FROM {old}')
    op.drop_table(old)


def _require_every_row_owned_by_the_legacy_account() -> None:
    """Refuses the downgrade as soon as a row belongs to an account other than 1.

    The previous schema cannot represent two accounts: two namesake decks with the
    same discriminator, two stock entries with the same key or two operations with
    the same `operation_id` do not fit together in it. The guard precedes any change:
    the transaction is rolled back and the database stays at its starting revision.
    """
    if context.is_offline_mode():
        raise RuntimeError(
            'Migration 89695b77ef45 (downgrade): this direction does not render '
            "offline (`--sql`). It removes the owner of the data and must "
            "first check that all of it belongs to the legacy account. "
            'Downgrade on a real connection. The upgrade does render '
            'offline.'
        )
    bind = op.get_bind()
    foreign = {}
    for table in OWNED_TABLES:
        count = bind.execute(
            sa.text(f'SELECT COUNT(*) FROM {table} WHERE user_id <> :legacy'),
            {'legacy': LEGACY_ACCOUNT_ID},
        ).scalar_one()
        if count:
            foreign[table] = count
    if not foreign:
        return
    detail = ', '.join(f'{table}: {count}' for table, count in foreign.items())
    raise RuntimeError(
        'Migration 89695b77ef45 (downgrade) aborted: rows belong '
        f'to an account other than the legacy account ({detail}). The schema '
        "from before Lot 6 only knows one user and could not "
        "represent them. One does not go back below Lot 6 as long as there is "
        'data of another account.'
    )


def _require_the_legacy_account() -> None:
    """Refuses the upgrade if the legacy account does not exist.

    All copied rows receive `user_id = 1`. On the tables with a foreign key, a
    missing account would be caught by the final `foreign_key_check` of `env.py`, but
    not on `sync_operation`, which has none: the journal would be silently attached
    to a nonexistent account. The check precedes any change. Offline (`--sql`), it is
    skipped: the database is not readable, and the script follows that of
    `32d62f354d89`, which inserts the account.
    """
    if context.is_offline_mode():
        return
    found = (
        op.get_bind()
        .execute(
            sa.text('SELECT COUNT(*) FROM user_account WHERE id = :legacy'),
            {'legacy': LEGACY_ACCOUNT_ID},
        )
        .scalar_one()
    )
    if not found:
        raise RuntimeError(
            'Migration 89695b77ef45 (upgrade) aborted: the legacy account '
            f'(id {LEGACY_ACCOUNT_ID}) is missing from user_account. All '
            'existing data is attached to it, the sync_operation journal '
            'included, which has no foreign key to report it. It is created '
            'by revision 32d62f354d89: nothing should have removed it.'
        )


def upgrade() -> None:
    _require_the_legacy_account()

    op.execute('PRAGMA legacy_alter_table = ON')
    for table in OWNED_TABLES:
        drop_shared_indexes, _, create_owned, _ = STEPS[table]
        _rebuild(table, drop_shared_indexes, create_owned, with_owner=True)
    op.execute('PRAGMA legacy_alter_table = OFF')


def downgrade() -> None:
    _require_every_row_owned_by_the_legacy_account()

    op.execute('PRAGMA legacy_alter_table = ON')
    for table in reversed(OWNED_TABLES):
        _, drop_owned_indexes, _, create_shared = STEPS[table]
        _rebuild(table, drop_owned_indexes, create_shared, with_owner=False)
    op.execute('PRAGMA legacy_alter_table = OFF')
