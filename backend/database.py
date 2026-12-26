"""SQLite database initialization, helpers, and safe app settings."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .config import Settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect_db(db_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session(db_path: Path) -> Iterator[sqlite3.Connection]:
    conn = connect_db(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    portal TEXT NOT NULL CHECK (portal IN ('user', 'admin')),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ip_address TEXT,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    original_filename TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    file_format TEXT NOT NULL CHECK (file_format IN ('csv', 'tsv', 'json', 'xlsx')),
    file_size_bytes INTEGER NOT NULL,
    row_count INTEGER NOT NULL,
    column_count INTEGER NOT NULL,
    missing_cell_count INTEGER NOT NULL,
    columns_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_datasets_user_id ON datasets(user_id);

CREATE TABLE IF NOT EXISTS analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    dataset_id INTEGER,
    dataset_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('question', 'code')),
    language TEXT,
    prompt TEXT NOT NULL,
    response_text TEXT NOT NULL,
    generated_code TEXT,
    source TEXT NOT NULL CHECK (source IN ('ollama', 'local_summary', 'template')),
    model_used TEXT,
    used_sample_rows INTEGER NOT NULL DEFAULT 0,
    ollama_notice TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_analyses_user_id ON analyses(user_id);

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    dataset_id INTEGER,
    notes TEXT NOT NULL DEFAULT '',
    charts_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by_user_id INTEGER,
    FOREIGN KEY (updated_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER,
    actor_email TEXT,
    actor_role TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    details_json TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
"""


def init_database(settings: Settings) -> None:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    settings.avatars_dir.mkdir(parents=True, exist_ok=True)

    defaults: dict[str, Any] = {
        "allow_registration": settings.default_allow_registration,
        "max_upload_mb": settings.default_max_upload_mb,
        "ollama_url": settings.ollama_url,
        "ollama_default_model": settings.ollama_default_model,
        "ollama_sample_rows": settings.default_ollama_sample_rows,
        "maintenance_notice": "",
    }

    now = utc_now_iso()
    with db_session(settings.db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        user_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        if "avatar_filename" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN avatar_filename TEXT;")
        if "profile_json" not in user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN profile_json TEXT NOT NULL DEFAULT '{}';")

        dataset_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(datasets)").fetchall()
        }
        if "parent_dataset_id" not in dataset_cols:
            conn.execute("ALTER TABLE datasets ADD COLUMN parent_dataset_id INTEGER;")
        if "is_cleaned" not in dataset_cols:
            conn.execute("ALTER TABLE datasets ADD COLUMN is_cleaned INTEGER NOT NULL DEFAULT 0;")

        analysis_cols = {
            row["name"] for row in conn.execute("PRAGMA table_info(analyses)").fetchall()
        }
        if "title" not in analysis_cols:
            conn.execute("ALTER TABLE analyses ADD COLUMN title TEXT;")
        if "tags_json" not in analysis_cols:
            conn.execute("ALTER TABLE analyses ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';")
        if "project_id" not in analysis_cols:
            conn.execute("ALTER TABLE analyses ADD COLUMN project_id INTEGER;")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_analyses_project_id ON analyses(project_id);")
        for key, value in defaults.items():
            conn.execute(
                """
                INSERT OR IGNORE INTO app_settings (key, value_json, updated_at, updated_by_user_id)
                VALUES (?, ?, ?, NULL)
                """,
                (key, json.dumps(value), now),
            )


def get_app_settings(conn: sqlite3.Connection, fallback: Settings) -> dict[str, Any]:
    rows = conn.execute("SELECT key, value_json FROM app_settings").fetchall()
    result: dict[str, Any] = {
        "allow_registration": fallback.default_allow_registration,
        "max_upload_mb": fallback.default_max_upload_mb,
        "ollama_url": fallback.ollama_url,
        "ollama_default_model": fallback.ollama_default_model,
        "ollama_sample_rows": fallback.default_ollama_sample_rows,
        "maintenance_notice": "",
    }
    for row in rows:
        try:
            result[row["key"]] = json.loads(row["value_json"])
        except json.JSONDecodeError:
            continue
    return result


def write_audit_log(
    conn: sqlite3.Connection,
    *,
    actor_user_id: int | None,
    actor_email: str | None,
    actor_role: str | None,
    action: str,
    target_type: str | None = None,
    target_id: str | int | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_logs (
            actor_user_id, actor_email, actor_role, action,
            target_type, target_id, details_json, ip_address, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            actor_user_id,
            actor_email,
            actor_role,
            action,
            target_type,
            str(target_id) if target_id is not None else None,
            json.dumps(details or {}, ensure_ascii=True),
            ip_address,
            utc_now_iso(),
        ),
    )
