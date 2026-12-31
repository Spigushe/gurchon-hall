---
name: migrations-alembic
description: Create, review and apply safe Alembic migrations on SQLite (autogenerate, batch operations, up/down tests). Use for any database schema change.
---

# Alembic migrations

## Golden rule
No schema modification without a migration. The schema in the database must always
match an Alembic revision.

## Workflow
From `backend/`, always through `uv run`. **Check `DATABASE_URL` before any
command**: without it, Alembic targets `backend/vtes.db`, the development database
that holds the user's real collection.
1. Modify the SQLAlchemy models.
2. Generate: `uv run alembic revision --autogenerate -m "clear message"`.
3. **Reread the generated script**: autogenerate gets things wrong (types, indexes,
   renames seen as drop+add). Fix by hand if needed.
4. Apply: `uv run alembic upgrade head`. Go back: `uv run alembic downgrade -1`.
5. On a database that holds real data: try on a copy first,
   and keep a dated backup of the pre-migration database.

## SQLite specifics
SQLite does not support every `ALTER TABLE`. `env.py` turns on **batch mode**
(`render_as_batch=True`), switches off `PRAGMA foreign_keys` for the duration of the migration
(without which recreating `deck` emptied `deck_card` in cascade) and runs a
`PRAGMA foreign_key_check` before handing back.

Since `f3a91c47b2de`, revisions that recreate a table do it **by hand**
(rename, create, copy, drop) rather than through batch mode: the latter
copies the constraints in an order that changes from one process to another, and a
round trip compared to the exact text was only green one time in two. Bonus: the
upgrade can be rendered offline (`upgrade <rev>:<rev> --sql`).

## Existing data
- A revision that cannot convert data refuses to run
  (`RuntimeError` before any modification) rather than lose it (Lot 4).
- A revision that converts it does so by a rule without heuristics (Lot 6:
  attachment to account `1` by constant value); its downgrade refuses to run
  if it would lose information.

## Good practices
- One intent = one revision; explicit messages.
- Test `upgrade` then `downgrade` on a throwaway database
  (`backend/tests/test_migrations.py`).
- Do not edit a revision already applied/shared: create a new one.
- Check the commands against the Alembic version pinned in the project.
