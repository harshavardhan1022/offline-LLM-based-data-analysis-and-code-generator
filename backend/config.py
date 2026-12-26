"""Environment-driven configuration for Local Data Analyst."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def _get_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _get_int(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        return default
    return max(minimum, min(maximum, value))


@dataclass(frozen=True)
class Settings:
    app_host: str
    app_port: int
    data_dir: Path
    db_path: Path
    uploads_dir: Path
    avatars_dir: Path
    frontend_dist_dir: Path
    ollama_url: str
    ollama_default_model: str
    ollama_timeout_seconds: int
    cookie_secure: bool
    session_ttl_hours: int
    default_max_upload_mb: int
    default_ollama_sample_rows: int
    default_allow_registration: bool
    dev_cors_enabled: bool
    session_cookie_name: str = "lda_session"
    csrf_header_name: str = "X-Requested-With"
    csrf_header_value: str = "LocalDataAnalyst"


def load_settings(data_dir_override: Path | None = None) -> Settings:
    raw_data_dir = os.getenv("DATA_DIR", "./data")
    data_dir = (
        data_dir_override
        if data_dir_override is not None
        else Path(raw_data_dir)
    )
    if not data_dir.is_absolute():
        data_dir = (PROJECT_ROOT / data_dir).resolve()

    uploads_dir = data_dir / "uploads"
    avatars_dir = data_dir / "avatars"
    db_path = data_dir / "local_data_analyst.db"
    frontend_dist_dir = PROJECT_ROOT / "frontend" / "dist"

    return Settings(
        app_host=os.getenv("APP_HOST", "127.0.0.1").strip() or "127.0.0.1",
        app_port=_get_int("APP_PORT", 8000, 1, 65535),
        data_dir=data_dir,
        db_path=db_path,
        uploads_dir=uploads_dir,
        avatars_dir=avatars_dir,
        frontend_dist_dir=frontend_dist_dir,
        ollama_url=os.getenv("OLLAMA_URL", "http://localhost:11434").strip().rstrip("/")
        or "http://localhost:11434",
        ollama_default_model=os.getenv("OLLAMA_DEFAULT_MODEL", "llama3.2").strip()
        or "llama3.2",
        ollama_timeout_seconds=_get_int("OLLAMA_TIMEOUT_SECONDS", 90, 5, 300),
        cookie_secure=_get_bool("COOKIE_SECURE", False),
        session_ttl_hours=_get_int("SESSION_TTL_HOURS", 12, 1, 168),
        default_max_upload_mb=_get_int("MAX_UPLOAD_MB", 10, 1, 50),
        default_ollama_sample_rows=_get_int("OLLAMA_SAMPLE_ROWS", 8, 0, 25),
        default_allow_registration=_get_bool("ALLOW_REGISTRATION", True),
        dev_cors_enabled=_get_bool("DEV_CORS_ENABLED", False),
    )
