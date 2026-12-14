"""One-time read-only V7 snapshot, streamed into an empty V8 database."""

from subprocess import run
from pathlib import Path


def target(data):
    return run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "submittery",
            "-d",
            "submittery8",
            "-v",
            "ON_ERROR_STOP=1",
            "-1",
        ],
        input=data,
        cwd=Path(__file__).resolve().parents[1],
        check=True,
    )


dump = run(
    [
        "docker",
        "exec",
        "submitteryv7-db-1",
        "pg_dump",
        "-U",
        "submittery",
        "-d",
        "submittery_v7",
        "--data-only",
        "--no-owner",
        "--no-privileges",
        "-t",
        "users",
        "-t",
        "problems",
        "-t",
        "submissions",
        "-t",
        "comments",
    ],
    capture_output=True,
    check=True,
)
target(
    Path(__file__).with_name("schema.sql").read_bytes()
    + b"\nDO $$ BEGIN IF EXISTS (SELECT FROM users UNION ALL SELECT FROM problems) THEN RAISE EXCEPTION 'Destination occupied'; END IF;END $$;\n"
    + dump.stdout
)
