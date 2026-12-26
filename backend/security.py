"""Security helpers: scrypt password hashing, opaque sessions, CSRF & rate limiting."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import HTTPException, Request, Response, status

from .config import Settings
from .database import utc_now_iso

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$")

# Scrypt parameters (strong memory-hard stdlib KDF, no external C compilation needed)
SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_str, r_str, p_str, salt_hex, expected_hex = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=int(n_str),
            r=int(r_str),
            p=int(p_str),
            dklen=len(bytes.fromhex(expected_hex)),
        )
        return hmac.compare_digest(derived.hex(), expected_hex)
    except (ValueError, TypeError):
        return False


def validate_email(email: str) -> str:
    cleaned = email.strip().lower()
    if len(cleaned) > 254 or not EMAIL_RE.match(cleaned):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid email address.",
        )
    return cleaned


def validate_password_strength(password: str) -> str:
    if len(password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password must be at least 8 characters long.",
        )
    if len(password) > 128:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password must be 128 characters or fewer.",
        )
    has_letter = any(c.isalpha() for c in password)
    has_digit_or_sym = any(not c.isalpha() for c in password)
    if not (has_letter and has_digit_or_sym):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password should include both letters and at least one number or symbol.",
        )
    return password


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_session(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    portal: str,
    settings: Settings,
    ip_address: str | None,
) -> tuple[str, str]:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_session_token(raw_token)
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=settings.session_ttl_hours)).isoformat(
        timespec="seconds"
    )
    conn.execute(
        """
        INSERT INTO sessions (user_id, token_hash, portal, created_at, expires_at, ip_address)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (user_id, token_hash, portal, utc_now_iso(), expires_at, ip_address),
    )
    return raw_token, expires_at


def set_session_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        max_age=settings.session_ttl_hours * 3600,
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
    )


def delete_session_by_token(conn: sqlite3.Connection, raw_token: str | None) -> None:
    if not raw_token:
        return
    conn.execute(
        "DELETE FROM sessions WHERE token_hash = ?", (hash_session_token(raw_token),)
    )


def delete_expired_sessions(conn: sqlite3.Connection) -> None:
    conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (utc_now_iso(),))


@dataclass(frozen=True)
class AuthenticatedUser:
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    portal: str
    created_at: str
    last_login_at: str | None
    avatar_url: str | None
    profile_data: dict


def get_session_user(
    conn: sqlite3.Connection, request: Request, settings: Settings
) -> AuthenticatedUser | None:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        return None

    row = conn.execute(
        """
        SELECT u.id, u.email, u.full_name, u.role, u.is_active,
               u.created_at, u.updated_at, u.last_login_at,
               u.avatar_filename, u.profile_json,
               s.portal, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (hash_session_token(raw_token),),
    ).fetchone()

    if row is None:
        return None

    if row["expires_at"] <= utc_now_iso() or not row["is_active"]:
        conn.execute(
            "DELETE FROM sessions WHERE token_hash = ?",
            (hash_session_token(raw_token),),
        )
        return None

    try:
        profile_data = json.loads(row["profile_json"]) if row["profile_json"] else {}
        if not isinstance(profile_data, dict):
            profile_data = {}
    except (ValueError, TypeError):
        profile_data = {}

    avatar_url = (
        f"/api/auth/avatar?v={row['updated_at']}"
        if row["avatar_filename"]
        else None
    )

    return AuthenticatedUser(
        id=row["id"],
        email=row["email"],
        full_name=row["full_name"],
        role=row["role"],
        is_active=bool(row["is_active"]),
        portal=row["portal"],
        created_at=row["created_at"],
        last_login_at=row["last_login_at"],
        avatar_url=avatar_url,
        profile_data=profile_data,
    )


def verify_csrf_header(request: Request, settings: Settings) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    header_val = request.headers.get(settings.csrf_header_name, "")
    if header_val != settings.csrf_header_value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Request verification failed. Please refresh the page and try again.",
        )


def get_client_ip(request: Request) -> str:
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def validate_ollama_url(raw_url: str) -> str:
    cleaned = raw_url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ollama URL must start with http:// or https:// and include a host.",
        )
    if parsed.username or parsed.password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Ollama URL must not include embedded credentials.",
        )
    return cleaned


class LoginRateLimiter:
    """Simple in-memory sliding-window failed-login limiter for local deployments."""

    def __init__(self, max_attempts: int = 6, window_seconds: int = 300) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> None:
        bucket = self._attempts[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if not bucket:
            self._attempts.pop(key, None)

    def check(self, key: str) -> None:
        now = time.monotonic()
        self._prune(key, now)
        if len(self._attempts.get(key, ())) >= self.max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed sign-in attempts. Please wait a few minutes and try again.",
            )

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        self._prune(key, now)
        self._attempts[key].append(now)

    def reset(self, key: str) -> None:
        self._attempts.pop(key, None)
