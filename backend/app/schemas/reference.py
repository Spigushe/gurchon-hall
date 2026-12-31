"""Schemas of the reference tables."""

from datetime import date

from pydantic import Field

from app.schemas.base import (
    MAX_DB_INT,
    UNSET,
    ReadModel,
    RequiredText,
    WriteModel,
)


class LanguageRead(ReadModel):
    """A language of copies.

    Open list served by the API rather than hard-coded in the front end: the exact
    set of languages remains to be confirmed (`docs/lots/00-02-socle/decisions.md`
    (decision 2)), and a language added to the database must appear in the UI without
    redeployment.
    """

    code: str = Field(description="Short code of the language (EN, FR, ES, XX…).")
    label: str = Field(description="Displayable label.")
    sort_order: int = Field(description="Display order in pickers.")


class LanguageCreate(WriteModel):
    """Adding a language."""

    # `RequiredText` and not a mere `min_length`: a card always has a printed language,
    # so a code made of blanks (spaces, tab, non-breaking space) is not a language.
    # Trimmed first, measured next: "EN" surrounded by spaces gets in, a blank entry is
    # refused (422) instead of creating a ghost language. Upper-casing stays in the
    # service (`normalize_language_code`).
    code: RequiredText = Field(max_length=8)
    label: RequiredText = Field(max_length=50)
    sort_order: int = Field(
        default=0,
        ge=0,
        le=MAX_DB_INT,
        description=(
            "Display rank, increasing. The last bounded integer of the "
            "contract."
        ),
    )


class ClanRead(ReadModel):
    """Clan."""

    id: int
    name: str
    abbrev: str | None = None


class DisciplineRead(ReadModel):
    """Discipline."""

    id: int
    name: str
    abbrev: str | None = None


class SectRead(ReadModel):
    """Sect."""

    id: int
    name: str


class CardTypeRead(ReadModel):
    """Card type."""

    id: int
    name: str


class CardSetRead(ReadModel):
    """Set.

    List served by `GET /extensions` (Lot 4): the offline client uses it to offer,
    and display, the set of a collection entry.
    """

    id: int
    abbrev: str
    full_name: str | None = None
    release_date: date | None = None
    company: str | None = None
    is_placeholder: bool = Field(
        default=False,
        description=(
            "Placeholder set created by the import for a card published without "
            "any printing (a single one for the whole catalogue). An entry "
            "filed under it is to be reassigned to a real set as soon as the "
            "source is fixed."
        ),
    )


class BundleRead(ReadModel):
    """Product sold in a set (preconstructed deck, box…).

    The unit of purchase: what one aims at to complete a deck, and what one adds to
    the collection in a single gesture. `code` may be empty: 14 sets have only one
    precon, without a code of its own.
    """

    id: int
    card_set_id: int
    code: str
    name: str | None = None
    size: int | None = Field(
        default=None,
        description=(
            "Number of cards announced by the product. Declarative: does not "
            "always match the listed content exactly."
        ),
    )
    release_date: date | None = None


class VenueRead(ReadModel):
    """Play venue, private to the account (Lot 6)."""

    id: int
    name: str
    city: str | None = None
    notes: str | None = None
    game_count: int = Field(
        description=(
            "Games played at this venue, computed by the server (Lot 7). A referenced "
            "venue is not deleted."
        )
    )
    tournament_count: int = Field(
        description="Tournaments held at this venue, computed by the server (Lot 7)."
    )


class VenueCreate(WriteModel):
    """Creation of a venue."""

    name: RequiredText = Field(max_length=120)
    city: str | None = Field(default=None, max_length=80)
    notes: str | None = None


class VenueUpdate(WriteModel):
    """Partial change of a venue.

    `name` is optional but not nullable: the column is NOT NULL, so `{"name": null}`
    is refused on input rather than at the database level.
    """

    name: RequiredText = Field(default=UNSET, max_length=120)
    city: str | None = Field(default=None, max_length=80)
    notes: str | None = None
