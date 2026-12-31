"""Row-by-row snapshot and comparison of a SQLite database (Chercher lot, B1).

A tool for going live, not part of the application: it serves to check that a
migration followed by a replay of the import leaves the user's data intact and keeps
the identifiers of the catalogue. Full procedure, tried on a copy of
`backend/vtes.db`, in `docs/lots/07b-chercher/plan.md` (B1 delivery). Usage, from
`backend/`:

    uv run python scripts/compare_db.py backup DATABASE COPY
    uv run python scripts/compare_db.py snapshot DATABASE SNAPSHOT.json
    uv run python scripts/compare_db.py diff BEFORE.json AFTER.json
        [--same TABLE ...] [--by-content TABLE ...]

`backup` copies the database with SQLite's backup API, source opened read-only, and
refuses to overwrite an existing file: the copy is consistent even if another process
is reading the database. It is the dated backup from before the migration, and the
copy the trial is made on. The copy is first written under a hidden name
(`.COPY.part`), renamed once the copy is finished (Lot 12, D3): `ops/fetch_backups`
can pull the backups from the VPS while the nightly one is being written without ever
taking a half-made copy.

`snapshot` opens the database read-only (`mode=ro`): it never modifies it, even by a
wrong path. It records all rows of all tables, the Alembic revision (apart, outside
the compared tables), `integrity_check` and `foreign_key_check`.

`diff` compares two snapshots table by table, by primary key: rows gone, new,
changed, and columns touched. `--same` names tables that must be strictly identical;
`--by-content` names tables compared without their primary key, as multisets of rows:
this is the case of `card_printing_occurrence`, which the import rewrites as a block
at each replay (new identifiers, unchanged content). The exit code is 1 if a `--same`
table differs, if a row has disappeared from any table, or if the second snapshot is
not healthy (integrity, foreign keys).
"""

import argparse
import json
import sqlite3
import sys
from collections import Counter
from pathlib import Path

ABSENT = "<absent>"


def _read_only(database: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{database.as_posix()}?mode=ro", uri=True)


def partial_path(target: Path) -> Path:
    """Name of the copy in progress: hidden, and outside the `vtes-*.db` pattern."""
    return target.with_name(f".{target.name}.part")


def backup(database: Path, target: Path) -> None:
    partial = partial_path(target)
    partial.unlink(missing_ok=True)
    source = _read_only(database)
    try:
        copy = sqlite3.connect(partial)
        try:
            source.backup(copy)
        finally:
            copy.close()
        partial.rename(target)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    finally:
        source.close()


def snapshot(database: Path) -> dict:
    connection = _read_only(database)
    try:
        names = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' "
                "AND name NOT LIKE 'sqlite_%' AND name != 'alembic_version' "
                "ORDER BY name"
            )
        ]
        tables = {name: _table(connection, name) for name in names}
        run = connection.execute
        meta = {
            "alembic": [row[0] for row in run("SELECT * FROM alembic_version")],
            "integrity": run("PRAGMA integrity_check").fetchone()[0],
            "foreign_keys": run("PRAGMA foreign_key_check").fetchall(),
        }
    finally:
        connection.close()
    return {"meta": meta, "tables": tables}


def _table(connection: sqlite3.Connection, name: str) -> dict:
    info = list(connection.execute(f'PRAGMA table_info("{name}")'))
    columns = [row[1] for row in info]
    # `pk` (sixth column of `table_info`) gives the position in the primary key, 0
    # outside the key; a table without a key is compared on all its columns.
    key = [row[1] for row in sorted(info, key=lambda row: row[5]) if row[5]]
    selected = connection.execute(f'SELECT * FROM "{name}"')
    rows = [dict(zip(columns, row)) for row in selected]
    return {"columns": columns, "key": key or columns, "rows": rows}


def _by_key(table: dict) -> dict[str, dict]:
    return {
        json.dumps([row[column] for column in table["key"]], default=str): row
        for row in table["rows"]
    }


def diff_table(before: dict | None, after: dict | None) -> dict:
    """Differences of a table between two snapshots (an absent table counts as
    empty).
    """
    old = _by_key(before) if before else {}
    new = _by_key(after) if after else {}
    columns = Counter()
    changed = 0
    for key in old.keys() & new.keys():
        touched = [
            column
            for column in old[key].keys() | new[key].keys()
            if old[key].get(column, ABSENT) != new[key].get(column, ABSENT)
        ]
        changed += bool(touched)
        columns.update(touched)
    return {
        "before": len(old),
        "after": len(new),
        "removed": len(old.keys() - new.keys()),
        "added": len(new.keys() - old.keys()),
        "changed": changed,
        "columns": dict(sorted(columns.items())),
    }


def diff_content(before: dict | None, after: dict | None) -> dict:
    """Differences of a table compared by content, without primary key."""

    def content(table: dict | None) -> Counter:
        if not table:
            return Counter()
        kept = [c for c in table["columns"] if c not in table["key"]]
        return Counter(
            json.dumps([row[c] for c in kept], default=str) for row in table["rows"]
        )

    old, new = content(before), content(after)
    return {
        "before": sum(old.values()),
        "after": sum(new.values()),
        "removed": sum((old - new).values()),
        "added": sum((new - old).values()),
        "changed": 0,
        "columns": {},
    }


def diff(
    before: dict, after: dict, same: set[str], by_content: set[str] = frozenset()
) -> tuple[list[str], bool]:
    lines, ok = [], True
    for name in sorted(before["tables"].keys() | after["tables"].keys()):
        compare = diff_content if name in by_content else diff_table
        result = compare(before["tables"].get(name), after["tables"].get(name))
        identical = not (result["removed"] or result["added"] or result["changed"])
        verdict = "identical" if identical else _describe(result)
        if name in same and not identical:
            ok, verdict = False, f"FORBIDDEN DIFFERENCE: {verdict}"
        if result["removed"]:
            ok = False
        counts = f"{result['before']:6} -> {result['after']:6}"
        lines.append(f"{name:28} {counts}  {verdict}")
    meta = after["meta"]
    healthy = meta["integrity"] == "ok" and not meta["foreign_keys"]
    ok = ok and healthy
    lines.append(
        f"revision {before['meta']['alembic']} -> {meta['alembic']}; "
        f"integrity_check {meta['integrity']}; "
        f"foreign_key_check {len(meta['foreign_keys'])} violation(s)"
    )
    return lines, ok


def _describe(result: dict) -> str:
    labels = (
        ("removed", "removed"),
        ("added", "new"),
        ("changed", "changed"),
    )
    parts = [f"{result[key]} {label}" for key, label in labels if result[key]]
    if result["columns"]:
        parts.append(f"columns {result['columns']}")
    return ", ".join(parts)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    save = commands.add_parser("backup", help="copy a database, read-only")
    save.add_argument("database", type=Path)
    save.add_argument("target", type=Path)
    take = commands.add_parser("snapshot", help="snapshot a database, read-only")
    take.add_argument("database", type=Path)
    take.add_argument("output", type=Path)
    compare = commands.add_parser("diff", help="compare two snapshots")
    compare.add_argument("before", type=Path)
    compare.add_argument("after", type=Path)
    compare.add_argument("--same", nargs="*", default=[], metavar="TABLE")
    compare.add_argument("--by-content", nargs="*", default=[], metavar="TABLE")
    args = parser.parse_args(argv)

    if not getattr(args, "database", Path(".")).exists():
        parser.error(f"database not found: {args.database}")
    if args.command == "backup":
        if args.target.exists():
            parser.error(
                f"the copy already exists, nothing is overwritten: {args.target}"
            )
        backup(args.database, args.target)
        print(f"copy written: {args.target}")
        return 0
    if args.command == "snapshot":
        taken = snapshot(args.database)
        args.output.write_text(json.dumps(taken, default=str), encoding="utf-8")
        counts = {name: len(t["rows"]) for name, t in taken["tables"].items()}
        print(json.dumps({"meta": taken["meta"], "rows": counts}, ensure_ascii=False))
        return 0
    load = lambda path: json.loads(path.read_text(encoding="utf-8"))  # noqa: E731
    lines, ok = diff(
        load(args.before), load(args.after), set(args.same), set(args.by_content)
    )
    print("\n".join(lines))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
