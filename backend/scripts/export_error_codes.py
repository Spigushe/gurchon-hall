"""Exports the error code registry to contracts/error-codes.json.

Usage (from `backend/`, with the project's Python environment active):

    python scripts/export_error_codes.py            # writes the file
    python scripts/export_error_codes.py --check    # compares only (CI)

The frontend reads the file to check that its catalogues have a sentence for
every code, using only the listed params:

    {"codes": {"venue_not_found": {"params": ["venue_id"]}, ...}}

UTF-8, 2-space indent, explicit `\n` line endings, codes sorted by name: same
conventions as `export_openapi.py`.
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
OUTPUT_PATH = BACKEND_DIR.parent / "contracts" / "error-codes.json"

# Lets the script run without the `app` package being installed.
sys.path.insert(0, str(BACKEND_DIR))

from app.services.error_codes import ERROR_CODES  # noqa: E402


def render_codes() -> str:
    codes = {
        code: {"params": list(params)} for code, params in sorted(ERROR_CODES.items())
    }
    return json.dumps({"codes": codes}, indent=2, ensure_ascii=False) + "\n"


def _read_current() -> str | None:
    if not OUTPUT_PATH.exists():
        return None
    # newline="" keeps line endings as they are: LF and CRLF must differ.
    with OUTPUT_PATH.open("r", encoding="utf-8", newline="") as f:
        return f.read()


def main() -> int:
    parser = argparse.ArgumentParser(description="Exports the error code registry.")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Writes nothing; fails if the file differs from the registry.",
    )
    args = parser.parse_args()
    rendered = render_codes()

    if args.check:
        if _read_current() != rendered:
            print(
                f"{OUTPUT_PATH} is missing or out of date. "
                "Run `python scripts/export_error_codes.py`.",
                file=sys.stderr,
            )
            return 1
        print(f"{OUTPUT_PATH} is up to date.")
        return 0

    with OUTPUT_PATH.open("w", encoding="utf-8", newline="\n") as f:
        f.write(rendered)
    print(f"Written: {OUTPUT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
