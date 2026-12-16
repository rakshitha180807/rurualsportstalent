"""Database connection and initialization helpers for the SQLite backend."""

import os
import re
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "sports_talent.db")
SCHEMA_PATH = os.path.join(BASE_DIR, "schema.sql")

_ALLOWED_ID_TABLES = {"athletes", "coaches", "trial_invitations"}


def get_db_path():
    """Return the active SQLite database file path."""
    return os.environ.get("DATABASE_PATH", DEFAULT_DB_PATH)


def get_connection():
    """Open a SQLite connection with row dict access and foreign keys enabled."""
    conn = sqlite3.connect(get_db_path())
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db():
    """Create the SQLite database file and tables from schema.sql if needed."""
    with open(SCHEMA_PATH, "r", encoding="utf-8") as schema_file:
        schema_sql = schema_file.read()

    conn = get_connection()
    try:
        conn.executescript(schema_sql)
        conn.commit()
    finally:
        conn.close()


def generate_next_id(conn, table_name, prefix, base_number):
    """Generate the next sequential formatted ID (e.g., ATH-1001, COA-2001, INV-3001)."""
    if table_name not in _ALLOWED_ID_TABLES:
        raise ValueError(f"Unsupported table for ID generation: {table_name}")

    rows = conn.execute(f"SELECT id FROM {table_name}").fetchall()
    max_num = base_number
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$")

    for row in rows:
        match = pattern.match(str(row["id"]))
        if match:
            num = int(match.group(1))
            if num > max_num:
                max_num = num

    return f"{prefix}-{max_num + 1}"


def is_email_taken(conn, email, exclude_id=None):
    """Return True if email already exists in either athletes or coaches."""
    if exclude_id:
        athlete_match = conn.execute(
            "SELECT 1 FROM athletes WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1",
            (email, exclude_id),
        ).fetchone()
        coach_match = conn.execute(
            "SELECT 1 FROM coaches WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1",
            (email, exclude_id),
        ).fetchone()
    else:
        athlete_match = conn.execute(
            "SELECT 1 FROM athletes WHERE LOWER(email) = LOWER(?) LIMIT 1",
            (email,),
        ).fetchone()
        coach_match = conn.execute(
            "SELECT 1 FROM coaches WHERE LOWER(email) = LOWER(?) LIMIT 1",
            (email,),
        ).fetchone()

    return athlete_match is not None or coach_match is not None
