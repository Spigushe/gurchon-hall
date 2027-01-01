"""Version of the catalogue

Twenty-sixth revision, the second of Lot 22 (`docs/reference/modele-donnees.md`): the
`catalog_version` table, a single row with the fingerprint of the catalogue, written by
`scripts/import_catalog.py`. Devices compare it with theirs to know whether to download
the catalogue again.

The table is born empty: until the next import, `GET /cartes/version` returns null and
devices download nothing by themselves. The model goes to 40 tables.

**Downgrade**: drops the table, nothing else. The version is computed again by the next
import. Both ways render offline (`--sql`).

Revision ID: f1d6a93b7c28
Revises: c4e8b2f71a35
Create Date: 2027-01-01 16:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = 'f1d6a93b7c28'
down_revision: str | Sequence[str] | None = 'c4e8b2f71a35'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        'catalog_version',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('version', sa.String(length=64), nullable=False),
        sa.CheckConstraint('id = 1', name=op.f('ck_catalog_version_single_row')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_catalog_version')),
    )


def downgrade() -> None:
    op.drop_table('catalog_version')
