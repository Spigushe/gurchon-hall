"""FastAPI application of the VtES tracker.

`__version__` is derived from `pyproject.toml` (single source of truth) instead of
being duplicated here: the file is read directly with `tomllib`, which works in dev
without having to install the package (`pip install -e .`). If the file cannot be
found (package shipped without its pyproject.toml, a case that does not yet arise for
this pilot), a default version is used rather than crashing at start-up.
"""

import tomllib
from pathlib import Path

_PYPROJECT_PATH = Path(__file__).resolve().parent.parent / "pyproject.toml"
_FALLBACK_VERSION = "0.0.0"


def _read_version() -> str:
    try:
        with _PYPROJECT_PATH.open("rb") as f:
            data = tomllib.load(f)
        return data["project"]["version"]
    except (FileNotFoundError, KeyError):
        return _FALLBACK_VERSION


__version__ = _read_version()

__all__ = ["__version__"]
