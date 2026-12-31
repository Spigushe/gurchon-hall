"""`/sync` refusals counted by reason, read from the journal (Lot 12, B3, P4).

An operations tool, not part of the application: it reads the `sync_operation` table
of a SQLite database **read-only** (`mode=ro`), on the VPS or on a copy brought back,
and never modifies it, even by a wrong path. The database path is mandatory: no
silent fallback to `backend/vtes.db`. Usage, from `backend/`:

    uv run python scripts/sync_report.py DATABASE [--since YYYY-MM-DD]
        [--until YYYY-MM-DD] [--user ID] [--json]

The bounds apply to `processed_at`, the instant of the verdict, in UTC days inclusive
on both sides. The report gives the number of operations decided, applied and
rejected, the refusals by reason (`SyncErrorCode`), by reason and operation type, and
by day. A replay (`replayed`) writes nothing to the journal: it is therefore not
counted there, and a refusal is only counted once, in the batch that decided it. Like
the `sync.batch` line of the API logs, the report carries no refusal message and no
client reference.

Exit code: 0, or 2 on a database without a `sync_operation` table or an unreadable
date.
"""

import argparse
import json
import sqlite3
import sys
from datetime import date, timedelta
from pathlib import Path


def _read_only(database: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"file:{database.as_posix()}?mode=ro", uri=True)


def _day(text: str) -> date:
    try:
        return date.fromisoformat(text)
    except ValueError as error:
        raise argparse.ArgumentTypeError(
            f"date expected in the YYYY-MM-DD format: {text!r}"
        ) from error


def _where(
    since: date | None, until: date | None, user_id: int | None
) -> tuple[str, list]:
    """Clause and parameters of the period and account.

    `processed_at` is stored as naive UTC, in SQLite's ISO format ("2026-11-18
    10:00:00.123456"): a string comparison is enough, and the upper bound is the day
    after `until`, excluded.
    """
    clauses: list[str] = []
    params: list = []
    if since is not None:
        clauses.append("processed_at >= ?")
        params.append(since.isoformat())
    if until is not None:
        clauses.append("processed_at < ?")
        params.append((until + timedelta(days=1)).isoformat())
    if user_id is not None:
        clauses.append("user_id = ?")
        params.append(user_id)
    return (" WHERE " + " AND ".join(clauses) if clauses else ""), params


def _has_journal(connection: sqlite3.Connection) -> bool:
    row = connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sync_operation'"
    ).fetchone()
    return row is not None


def build_report(
    database: Path,
    *,
    since: date | None = None,
    until: date | None = None,
    user_id: int | None = None,
) -> dict:
    """Report of the operations decided over the period, read-only.

    `LookupError` if the database has no `sync_operation` journal.
    """
    connection = _read_only(database)
    try:
        if not _has_journal(connection):
            raise LookupError(f"{database}: no sync_operation table.")
        where, params = _where(since, until, user_id)
        rejected = where + (" AND " if where else " WHERE ") + "status = 'rejected'"
        run = connection.execute
        totals = run(
            "SELECT count(*), coalesce(sum(status = 'applied'), 0), "
            "coalesce(sum(status = 'rejected'), 0), min(processed_at), "
            f"max(processed_at) FROM sync_operation{where}",
            params,
        ).fetchone()
        by_code = run(
            f"SELECT error_code, count(*) FROM sync_operation{rejected} "
            "GROUP BY error_code ORDER BY count(*) DESC, error_code",
            params,
        ).fetchall()
        by_code_and_type = run(
            "SELECT error_code, operation_type, count(*) FROM sync_operation"
            f"{rejected} GROUP BY error_code, operation_type "
            "ORDER BY count(*) DESC, error_code, operation_type",
            params,
        ).fetchall()
        by_day = run(
            "SELECT substr(processed_at, 1, 10) AS day, "
            "sum(status = 'applied'), sum(status = 'rejected') "
            f"FROM sync_operation{where} GROUP BY day ORDER BY day",
            params,
        ).fetchall()
    finally:
        connection.close()
    operations, applied, rejected_count, first, last = totals
    return {
        "database": str(database),
        "since": since.isoformat() if since else None,
        "until": until.isoformat() if until else None,
        "user_id": user_id,
        "operations": operations,
        "applied": applied,
        "rejected": rejected_count,
        "first_processed_at": first,
        "last_processed_at": last,
        "rejected_by_code": {code: count for code, count in by_code},
        "rejected_by_code_and_type": [
            {"code": code, "type": kind, "count": count}
            for code, kind, count in by_code_and_type
        ],
        "by_day": [
            {"day": day, "applied": day_applied, "rejected": day_rejected}
            for day, day_applied, day_rejected in by_day
        ],
    }


def _period(report: dict) -> str:
    since = report["since"] or "the start"
    until = report["until"] or "today"
    scope = f", account {report['user_id']}" if report["user_id"] is not None else ""
    return f"from {since} to {until}{scope}"


def format_report(report: dict) -> str:
    """The report as text, for a terminal."""
    lines = [
        f"/sync journal of {report['database']}, {_period(report)}",
        f"Operations decided: {report['operations']} "
        f"(applied {report['applied']}, rejected {report['rejected']})",
    ]
    if report["operations"]:
        lines.append(
            f"First verdict: {report['first_processed_at']} UTC; "
            f"last: {report['last_processed_at']} UTC"
        )
    if not report["rejected"]:
        lines.append("No refusal over the period.")
    else:
        lines.append("")
        lines.append("Refusals by reason:")
        lines.extend(
            f"  {code:<24} {count:>6}"
            for code, count in report["rejected_by_code"].items()
        )
        lines.append("")
        lines.append("Refusals by reason and operation type:")
        lines.extend(
            f"  {row['code']:<24} {row['type']:<20} {row['count']:>6}"
            for row in report["rejected_by_code_and_type"]
        )
    if report["by_day"]:
        lines.append("")
        lines.append("By day (UTC):       applied  rejected")
        lines.extend(
            f"  {row['day']}  {row['applied']:>10}  {row['rejected']:>8}"
            for row in report["by_day"]
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("database", type=Path)
    parser.add_argument("--since", type=_day, metavar="YYYY-MM-DD")
    parser.add_argument("--until", type=_day, metavar="YYYY-MM-DD")
    parser.add_argument("--user", type=int, metavar="ID", dest="user_id")
    parser.add_argument("--json", action="store_true", help="report as JSON")
    args = parser.parse_args(argv)
    if not args.database.is_file():
        print(f"{args.database}: file not found.", file=sys.stderr)
        return 2
    try:
        report = build_report(
            args.database, since=args.since, until=args.until, user_id=args.user_id
        )
    except LookupError as error:
        print(error, file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_report(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
