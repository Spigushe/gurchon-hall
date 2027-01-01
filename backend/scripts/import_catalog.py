"""Imports (or updates) the card catalogue from krcg and vtescsv.

Usage, from `backend/`:

    uv run python scripts/import_catalog.py                 # downloads
    uv run python scripts/import_catalog.py --from-dir DIR  # local files
    uv run python scripts/import_catalog.py --json          # report as JSON

Without `--from-dir`, three files are downloaded before touching the database:
`vtes.json` and `expansions.json` from krcg, and `vteslibmeta.csv` from vtescsv
(library card requirements, Chercher lot); the failure of any one makes the import
fail. With `--from-dir`, `vtes.json` and `expansions.json` are mandatory and
`vteslibmeta.csv` optional: if absent, the requirements already in the database stay
as they are, which the error output reports.

The promos of Black Chantry that krcg lacks are added from
`card-scan/data/promos.json`, in the same repository (`app.services.catalog_promos`);
with `--from-dir`, from a `promos.json` of that folder, if there is one. Their images,
once downloaded by `scripts/promo_images.py`, illustrate them.

Safe to replay: it is an upsert (see `app.services.catalog_import`). The targeted
database is that of `DATABASE_URL` (default: `backend/vtes.db`); the schema must
exist (`uv run alembic upgrade head`).

`--json` writes the report to standard output instead of the text summary, for a run
without a human at the console (the deployed server, Lot 11). In both cases, a card
under the placeholder set (D2b) or to reassign (D2c), a vampire whose sect could not
be derived, and a `vteslibmeta.csv` row that disagrees with krcg are reported as
warnings on the error output, without making the import fail.
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROMOS_FILE = BACKEND_DIR.parent / "card-scan" / "data" / "promos.json"

# Allows running the script directly, without having installed the `app` package.
sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal  # noqa: E402
from app.services.catalog_import import (  # noqa: E402
    LIBRARY_META_FILE,
    ImportReport,
    LibraryMetaRow,
    fetch_krcg_sources,
    fetch_library_meta,
    import_catalog,
    parse_library_meta,
)
from app.services.catalog_promos import with_promos  # noqa: E402
from app.services.promo_images import (  # noqa: E402
    promo_image_dir,
    read_entries,
    with_promo_images,
)

Sources = tuple[list[dict], list[dict], list[LibraryMetaRow] | None]


def _read_local(directory: Path) -> Sources:
    def load(name: str) -> list[dict]:
        with (directory / name).open(encoding="utf-8") as f:
            return json.load(f)

    meta_path = directory / LIBRARY_META_FILE
    library_meta = (
        parse_library_meta(meta_path.read_text(encoding="utf-8-sig"))
        if meta_path.is_file()
        else None
    )
    return load("vtes.json"), load("expansions.json"), library_meta


def _download() -> Sources:
    vtes, expansions = fetch_krcg_sources()
    return vtes, expansions, parse_library_meta(fetch_library_meta())


def _read_promos(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    return json.loads(path.read_text(encoding="utf-8"))["promos"]


def _report_dict(report: ImportReport) -> dict:
    return {
        "cards": report.cards,
        "cards_created": report.cards_created,
        "cards_updated": report.cards_updated,
        "card_sets": report.card_sets,
        "bundles": report.bundles,
        "translations": report.translations,
        "placeholder_cards": [
            {"vekn_id": c.vekn_id, "name": c.name} for c in report.placeholder_cards
        ],
        "reassign_cards": [
            {"vekn_id": c.vekn_id, "name": c.name} for c in report.reassign_cards
        ],
        "crypt_sects": dict(sorted(report.crypt_sects.items())),
        "unknown_sect_cards": [
            {"vekn_id": c.vekn_id, "name": c.name} for c in report.unknown_sect_cards
        ],
        "library_requirements": report.library_requirements,
        "library_meta_issues": [
            {
                "id": issue.row_id,
                "name": issue.name,
                "reason": issue.reason,
                "catalog_name": issue.catalog_name,
            }
            for issue in report.library_meta_issues
        ],
    }


def _warn_placeholders(report: ImportReport) -> None:
    if report.placeholder_cards:
        names = ", ".join(
            f"{c.name} (#{c.vekn_id})" for c in report.placeholder_cards
        )
        print(
            f"Warning: {len(report.placeholder_cards)} card(s) with no "
            f"known printing at krcg, filed under the placeholder set: "
            f"{names}. To be fixed at the source (krcg) then reimported.",
            file=sys.stderr,
        )
    if report.reassign_cards:
        names = ", ".join(f"{c.name} (#{c.vekn_id})" for c in report.reassign_cards)
        print(
            f"Warning: {len(report.reassign_cards)} card(s) to "
            f"reassign: a placeholder printing is still used by the stock "
            f"although a real printing is now known: {names}.",
            file=sys.stderr,
        )


def _warn_lot_chercher(report: ImportReport) -> None:
    """Sect not derived, requirements not read or disagreeing (Chercher lot)."""
    if report.unknown_sect_cards:
        names = ", ".join(
            f"{c.name} (#{c.vekn_id})" for c in report.unknown_sect_cards
        )
        print(
            f"Warning: {len(report.unknown_sect_cards)} crypt card(s) "
            f"whose text does not start with a known sect, "
            f"left without a sect: {names}.",
            file=sys.stderr,
        )
    if report.library_requirements is None:
        print(
            f"Warning: {LIBRARY_META_FILE} missing, library card "
            "requirements left as they are.",
            file=sys.stderr,
        )
    if report.library_meta_issues:
        lines = "; ".join(
            f"{i.reason} #{i.row_id or '?'} {i.name!r}"
            + (f" (krcg : {i.catalog_name!r})" if i.catalog_name else "")
            for i in report.library_meta_issues
        )
        print(
            f"Warning: {len(report.library_meta_issues)} row(s) of "
            f"{LIBRARY_META_FILE} disagreeing with the catalogue: {lines}.",
            file=sys.stderr,
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--from-dir",
        type=Path,
        help=(
            "Folder containing vtes.json and expansions.json, and optionally "
            "vteslibmeta.csv (no download)."
        ),
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Report as JSON on standard output, instead of the text summary.",
    )
    args = parser.parse_args()

    vtes, expansions, library_meta = (
        _read_local(args.from_dir) if args.from_dir else _download()
    )
    promos = _read_promos(
        args.from_dir / PROMOS_FILE.name if args.from_dir else PROMOS_FILE
    )
    if not promos and not args.from_dir:
        print(f"Warning: {PROMOS_FILE} missing, promos left to krcg.", file=sys.stderr)
    vtes = with_promos(vtes, promos)
    vtes = with_promo_images(vtes, read_entries(), promo_image_dir())
    with SessionLocal() as session:
        report = import_catalog(session, vtes, expansions, library_meta)

    if args.json:
        print(json.dumps(_report_dict(report), ensure_ascii=False))
    else:
        print(
            f"Catalogue imported: {report.cards} cards "
            f"({report.cards_created} new, {report.cards_updated} updated), "
            f"{report.card_sets} sets, {report.bundles} products, "
            f"{report.translations} translations, "
            f"{sum(report.crypt_sects.values())} crypt sects, "
            f"{report.library_requirements or 0} library requirements."
        )
    _warn_placeholders(report)
    _warn_lot_chercher(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
