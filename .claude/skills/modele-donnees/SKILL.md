---
name: modele-donnees
description: Model the relational entities of the VtES tracker in SQLAlchemy 2.0 (Mapped/mapped_column style), with naming conventions, keys, relations and composite keys. Use to create or evolve the data schema.
---

# Data model (SQLAlchemy 2.0)

## Conventions
- Tables and columns in **technical English**, `snake_case`; models in
  `backend/app/models/` (one file per domain: `account`, `reference`,
  `catalog`, `collection`, `play`, `sync`).
- All tables inherit from `Base` (`app/models/base.py`), which sets a
  **constraint naming convention**: without it, SQLite gives anonymous
  names that a migration cannot target.
- Integer PK `id` by default; composite PKs where identity is natural
  (`card_copy`: `user_id`, `card_id`, `language_code`, `card_set_id`).
- Closed enums carried by **named CHECKs**; `language` stays an open
  table, not an enum.
- Date-times in UTC (`UtcDateTime`, `TimestampMixin` for entered entities).
- **Owner per account (Lot 6)**: every private piece of data carries `user_id`, its
  uniqueness constraints are per account, and FKs between private data are composite
  (`…_id`, `user_id`) so that the database refuses a link to another
  account's data. The catalogue and the reference tables (except `venue`) are shared.

## 2.0 (typed) style, real excerpt
```python
class CardCopy(Base):
    __tablename__ = "card_copy"
    __table_args__ = (
        ForeignKeyConstraint(
            ["card_id", "card_set_id"],
            ["card_printing.card_id", "card_printing.card_set_id"],
        ),
        CheckConstraint("quantity_owned >= 0", name="quantity_owned_positive"),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), primary_key=True)
    card_id: Mapped[int] = mapped_column(ForeignKey("card.id"), primary_key=True)
    language_code: Mapped[str] = mapped_column(ForeignKey("language.code"), primary_key=True)
    card_set_id: Mapped[int] = mapped_column(primary_key=True)
    quantity_owned: Mapped[int] = mapped_column(default=0)
```

## Entities
See `CLAUDE.md` §6 (25 tables): accounts (`user_account`, `auth_session`),
reference, catalogue (`card`, `card_printing`, `card_translation`…), collection
(`card_copy`, `deck`, `deck_card`, `deleted_deck_card`), practice (`player`,
`tournament`, `game`, `participation`, still empty before Lot 7) and
`sync_operation`.

## Pitfalls
- Do not encode in the schema the rules that span several rows (crypt
  ≥ 12, stock accounting, single-deck tournament): they go into the validation
  services (`regles-vtes` skill, `services/stock.py`).
- No SQLite trigger to simulate a conditional constraint: invisible to
  SQLAlchemy and to autogeneration, and porting debt for Barrin (`docs/lots/hors-lot/decisions.md`, 2026-09-29).
- Any schema change → Alembic migration (`migrations-alembic` skill),
  never a direct modification.
- Check the SQLAlchemy 2.0 syntax against the docs of the version pinned in the project.
