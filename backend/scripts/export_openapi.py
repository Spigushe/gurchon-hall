"""Exports the OpenAPI schema of the FastAPI application to contracts/openapi.json.

Usage (from `backend/`, with the project's Python environment active):

    python scripts/export_openapi.py            # writes contracts/openapi.json
    python scripts/export_openapi.py --check     # checks without writing (CI)

The file is written in UTF-8, 2-space indent, with explicit `\n` line endings
(parameter `newline="\n"` at opening) to keep Windows from converting them to CRLF
and polluting the diff of the versioned contract.
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
CONTRACT_PATH = REPO_ROOT / "contracts" / "openapi.json"

# Allows running the script directly (`python scripts/export_openapi.py`) without having
# installed the `app` package.
sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402  (import after adjusting sys.path)


def render_schema() -> str:
    """Serialises the current OpenAPI schema into text ready to write to disk."""
    schema = app.openapi()
    return json.dumps(schema, indent=2, ensure_ascii=False) + "\n"


def _read_current_contract() -> str | None:
    if not CONTRACT_PATH.exists():
        return None
    # newline="" disables universal newline translation: the content is compared byte
    # for byte (LF vs CRLF included).
    with CONTRACT_PATH.open("r", encoding="utf-8", newline="") as f:
        return f.read()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help=(
            "Writes nothing; fails if contracts/openapi.json differs from the "
            "application."
        ),
    )
    args = parser.parse_args()

    rendered = render_schema()

    if args.check:
        current = _read_current_contract()
        if current is None:
            print(f"{CONTRACT_PATH} not found.", file=sys.stderr)
            return 1
        if current != rendered:
            print(
                f"{CONTRACT_PATH} is out of sync with the application. "
                "Run `python scripts/export_openapi.py` to regenerate it.",
                file=sys.stderr,
            )
            return 1
        print(f"{CONTRACT_PATH} is up to date.")
        return 0

    CONTRACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CONTRACT_PATH.open("w", encoding="utf-8", newline="\n") as f:
        f.write(rendered)
    print(f"Written: {CONTRACT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
