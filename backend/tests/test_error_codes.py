"""The error code registry against the source that raises them.

`app.services.errors` lets any service raise a code; nothing checks it at run
time, where a mislabelled refusal must stay a refusal. These tests read the
source instead: every code raised is a registered literal, with the declared
params and no other, and every registered code is raised somewhere.
"""

import ast
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

import app.main  # noqa: F401  (imports every module that defines an error)
from app.models.sync import ERROR_REASON_LENGTH
from app.services import errors
from app.services.error_codes import (
    CODE_MAX_LENGTH,
    ERROR_CODES,
    ErrorCode,
    index,
)

BACKEND_DIR = Path(__file__).resolve().parent.parent
APP_DIR = BACKEND_DIR / "app"
SCRIPT = BACKEND_DIR / "scripts" / "export_error_codes.py"
CONTRACT = BACKEND_DIR.parent / "contracts" / "error-codes.json"

# Keyword arguments of the constructors that are not params.
RESERVED = {"code", "causes", "headers", "loc"}
SNAKE_CASE = re.compile(r"[a-z][a-z0-9]*(_[a-z0-9]+)*")
# Raised by `errors.py` itself, the only module that is not read.
INTERNAL_CODES = {"several_reasons"}


def error_names() -> set[str]:
    def subclasses(cls: type) -> set[type]:
        return {cls}.union(*(subclasses(child) for child in cls.__subclasses__()))

    return {cls.__name__ for cls in subclasses(errors.DomainError)} | {"Cause"}


def read_calls(source: str) -> tuple[set[str], list[str]]:
    """Codes raised by a module, and what is wrong with the way they are."""
    names = error_names()
    raised: set[str] = set()
    problems: list[str] = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call):
            continue
        name = getattr(node.func, "id", getattr(node.func, "attr", None))
        if name not in names:
            continue
        keywords = {keyword.arg: keyword.value for keyword in node.keywords}
        params = set(keywords) - RESERVED - {None}
        where = f"line {node.lineno}"
        if None in keywords:
            problems.append(f"{where}: params must be written out, not unpacked")
            continue
        if "code" not in keywords:
            if params:
                problems.append(f"{where}: params without a code")
            continue
        code = keywords["code"]
        if not (isinstance(code, ast.Constant) and isinstance(code.value, str)):
            problems.append(f"{where}: the code must be a literal")
            continue
        raised.add(code.value)
        if code.value not in ERROR_CODES:
            problems.append(f"{where}: {code.value} is not registered")
        elif params != set(ERROR_CODES[code.value]):
            problems.append(
                f"{where}: {code.value} takes {sorted(ERROR_CODES[code.value])}, "
                f"not {sorted(params)}"
            )
    return raised, problems


# --------------------------------------------------------------------------
# The source
# --------------------------------------------------------------------------


def test_every_code_raised_is_registered_and_every_registered_code_is_raised():
    raised = set(INTERNAL_CODES)
    problems = []
    for path in sorted(APP_DIR.rglob("*.py")):
        if path == Path(errors.__file__):
            continue
        codes, found = read_calls(path.read_text(encoding="utf-8"))
        raised |= codes
        problems += [f"{path.relative_to(APP_DIR)}, {problem}" for problem in found]
    assert problems == []
    assert set(ERROR_CODES) - raised == set()


@pytest.mark.parametrize(
    ("source", "problem"),
    [
        ("raise ConflictError('x', code='no_such_code')", "not registered"),
        ("raise NotFoundError('x', code='venue_not_found')", "takes ['venue_id']"),
        ("raise NotFoundError('x', code='venue_not_found', id=1)", "not ['id']"),
        ("raise NotFoundError('x', venue_id=1)", "params without a code"),
        ("raise NotFoundError('x', code=CODE, venue_id=1)", "must be a literal"),
        ("raise NotFoundError('x', code='venue_not_found', **p)", "unpacked"),
        ("issues.append(errors.Cause('x', code='no_such_code'))", "not registered"),
        ("UnresolvedClientRef('x', code='no_such_code')", "not registered"),
    ],
)
def test_the_reading_catches_each_mistake(source, problem):
    _, [found] = read_calls(source)
    assert problem in found


def test_the_reading_accepts_a_correct_call_and_ignores_other_calls():
    source = (
        "raise NotFoundError('x', code='venue_not_found', venue_id=1)\n"
        "raise InvalidRequestError('x', loc=('body',))\n"
        "Language(code=code, label=label)\n"
    )
    assert read_calls(source) == ({"venue_not_found"}, [])


# --------------------------------------------------------------------------
# The registry
# --------------------------------------------------------------------------


def test_a_code_registered_twice_is_refused():
    with pytest.raises(ValueError, match="registered twice: a_code"):
        index([ErrorCode("a_code", ()), ErrorCode("a_code", ("name",))])


def test_codes_and_params_follow_the_naming_rules():
    assert CODE_MAX_LENGTH == ERROR_REASON_LENGTH
    for code, params in ERROR_CODES.items():
        assert SNAKE_CASE.fullmatch(code) and len(code) <= CODE_MAX_LENGTH, code
        assert len(set(params)) == len(params), code
        for param in params:
            assert SNAKE_CASE.fullmatch(param) and param not in RESERVED, code


# --------------------------------------------------------------------------
# contracts/error-codes.json
# --------------------------------------------------------------------------


def test_the_exported_file_is_up_to_date():
    exported = json.loads(CONTRACT.read_text(encoding="utf-8"))
    assert exported == {
        "codes": {code: {"params": list(p)} for code, p in ERROR_CODES.items()}
    }
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--check"],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert result.returncode == 0, result.stderr


def test_check_fails_on_a_stale_or_missing_file(tmp_path, monkeypatch, capsys):
    sys.path.insert(0, str(SCRIPT.parent))
    try:
        import export_error_codes as script
    finally:
        sys.path.pop(0)
    target = tmp_path / "error-codes.json"
    monkeypatch.setattr(script, "OUTPUT_PATH", target)

    monkeypatch.setattr(sys, "argv", ["export_error_codes.py", "--check"])
    assert script.main() == 1
    monkeypatch.setattr(sys, "argv", ["export_error_codes.py"])
    assert script.main() == 0
    monkeypatch.setattr(sys, "argv", ["export_error_codes.py", "--check"])
    assert script.main() == 0
    assert b"\r\n" not in target.read_bytes()

    target.write_text("{}\n", encoding="utf-8")
    assert script.main() == 1
    assert "out of date" in capsys.readouterr().err
