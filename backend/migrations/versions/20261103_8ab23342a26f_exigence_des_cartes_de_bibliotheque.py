"""Requirement of library cards

Twelfth revision, only one of the Chercher lot (`docs/lot-chercher-plan.md`, A3, step
A1). It adds `card.library_requirement`, nullable text: the raw copy of the
`Requirement` column of `vteslibmeta.csv` (vtescsv repository), what a library card
requires of the vampire who plays it ("prince,justicar", "sabbat,titled", "capacity 5
or more"…). krcg does not publish this data; the import reads it from this file, a
second source next to krcg (P15).

**A raw column, no table.** Splitting it into required sects, required titles and
other values is a reading done by the server on each output of `GET /cartes`
(`vtes_rules.library_requirement`), on the model of `latest_card_set_id`: the rule "a
title implies its sect" is written once, on the server side, and the client only
compares lists. Two link tables would have allowed queries and database constraints
for filters that only run in the client (P5). The model stays at 25 tables.

The sect of crypt cards, derived from the text (P13), needs no migration: the `sect`
table and `card.sect_id` have existed since the initial revision.

**`ADD COLUMN`, without recreating the table.** SQLite adds a nullable column without
a default in place, without copying rows: the safest form here. Recreating `card` by
hand, as R7 and R9 to R11 do for their tables, would touch a table that six foreign
keys target (stock, frozen decklists, printings, translations, type and discipline
links; deck lines target it through `card_printing`), for nothing: no constraint
changes. Alembic's batch mode is not used either.

**No data is converted**: the column is born empty, and it is the replay of the
import (`scripts/import_catalog.py`) that fills it. The upgrade has no guard and
**renders offline** (`upgrade e2a7819dd4a2:8ab23342a26f --sql`).

**Downgrade**: `ALTER TABLE card DROP COLUMN` (SQLite 3.35 or later), without guard,
offline too. It loses the imported requirements, knowingly: this is not user data but
a copy of a public source, which a replay of the import restores after a new upgrade.
An emptiness guard would make the downgrade impossible from the first import.

Revision ID: 8ab23342a26f
Revises: e2a7819dd4a2
Create Date: 2026-11-03 15:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = '8ab23342a26f'
down_revision: str | Sequence[str] | None = 'e2a7819dd4a2'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Adds `card.library_requirement`, nullable, empty."""
    op.add_column(
        'card', sa.Column('library_requirement', sa.Text(), nullable=True)
    )


def downgrade() -> None:
    """Removes the column, and the imported requirements with it."""
    op.drop_column('card', 'library_requirement')
