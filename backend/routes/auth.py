"""Authentication, first-run administrator setup, and profile routes."""

from __future__ import annotations

import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile, status
from fastapi.responses import FileResponse

from ..config import Settings
from ..database import db_session, get_app_settings, utc_now_iso, write_audit_log
from ..schemas import (
    LoginRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    SetupRequest,
)
from ..security import (
    AuthenticatedUser,
    LoginRateLimiter,
    clear_session_cookie,
    create_session,
    delete_expired_sessions,
    delete_session_by_token,
    get_client_ip,
    get_session_user,
    hash_password,
    set_session_cookie,
    validate_email,
    validate_password_strength,
    verify_password,
)


def _parse_profile_json(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _serialize_user(user: AuthenticatedUser | sqlite3.Row, portal: str | None = None) -> dict[str, Any]:
    if isinstance(user, AuthenticatedUser):
        return {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "is_active": user.is_active,
            "portal": portal or user.portal,
            "created_at": user.created_at,
            "last_login_at": user.last_login_at,
            "avatar_url": user.avatar_url,
            "profile_data": user.profile_data,
        }
    has_avatar = bool(user["avatar_filename"]) if "avatar_filename" in user.keys() else False
    profile_data = _parse_profile_json(user["profile_json"]) if "profile_json" in user.keys() else {}
    return {
        "id": user["id"],
        "email": user["email"],
        "full_name": user["full_name"],
        "role": user["role"],
        "is_active": bool(user["is_active"]),
        "portal": portal or user["role"],
        "created_at": user["created_at"],
        "last_login_at": user["last_login_at"],
        "avatar_url": f"/api/auth/avatar?v={user['updated_at']}" if has_avatar else None,
        "profile_data": profile_data,
    }


def require_authenticated(request: Request) -> AuthenticatedUser:
    settings: Settings = request.app.state.settings
    with db_session(settings.db_path) as conn:
        user = get_session_user(conn, request, settings)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )
    return user


def require_admin(request: Request) -> AuthenticatedUser:
    user = require_authenticated(request)
    if user.role != "admin" or user.portal != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required for this action.",
        )
    return user


def create_auth_router() -> APIRouter:
    router = APIRouter(prefix="/api/auth", tags=["auth"])
    limiter = LoginRateLimiter()

    @router.get("/status")
    def auth_status(request: Request) -> dict[str, Any]:
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            delete_expired_sessions(conn)
            admin_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
            ).fetchone()["cnt"]
            app_cfg = get_app_settings(conn, settings)
            session_user = get_session_user(conn, request, settings)

        return {
            "needs_setup": admin_count == 0,
            "allow_registration": bool(app_cfg.get("allow_registration", True)),
            "maintenance_notice": str(app_cfg.get("maintenance_notice", "")),
            "max_upload_mb": int(app_cfg.get("max_upload_mb", settings.default_max_upload_mb)),
            "ollama_default_model": str(app_cfg.get("ollama_default_model", settings.ollama_default_model)),
            "ollama_sample_rows": int(app_cfg.get("ollama_sample_rows", settings.default_ollama_sample_rows)),
            "authenticated": session_user is not None,
            "user": _serialize_user(session_user) if session_user else None,
        }

    @router.post("/setup", status_code=status.HTTP_201_CREATED)
    def initial_admin_setup(
        payload: SetupRequest, request: Request, response: Response
    ) -> dict[str, Any]:
        settings: Settings = request.app.state.settings
        email = validate_email(payload.email)
        validate_password_strength(payload.password)
        full_name = payload.full_name.strip()
        if len(full_name) < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please enter your full name.",
            )

        ip = get_client_ip(request)
        now = utc_now_iso()
        pw_hash = hash_password(payload.password)

        with db_session(settings.db_path) as conn:
            conn.execute("BEGIN IMMEDIATE")
            admin_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
            ).fetchone()["cnt"]
            if admin_count > 0:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Initial administrator setup has already been completed.",
                )

            cur = conn.execute(
                """
                INSERT INTO users (email, full_name, password_hash, role, is_active, created_at, updated_at, last_login_at)
                VALUES (?, ?, ?, 'admin', 1, ?, ?, ?)
                """,
                (email, full_name, pw_hash, now, now, now),
            )
            user_id = cur.lastrowid
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            raw_token, _ = create_session(
                conn, user_id=user_id, portal="admin", settings=settings, ip_address=ip
            )
            write_audit_log(
                conn,
                actor_user_id=user_id,
                actor_email=email,
                actor_role="admin",
                action="admin.initial_setup",
                target_type="user",
                target_id=user_id,
                details={"message": "First administrator account created"},
                ip_address=ip,
            )

        set_session_cookie(response, raw_token, settings)
        return {"user": _serialize_user(row, portal="admin"), "message": "Administrator account created."}

    @router.post("/register", status_code=status.HTTP_201_CREATED)
    def register_user(
        payload: RegisterRequest, request: Request, response: Response
    ) -> dict[str, Any]:
        settings: Settings = request.app.state.settings
        email = validate_email(payload.email)
        validate_password_strength(payload.password)
        full_name = payload.full_name.strip()
        if len(full_name) < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please enter your full name.",
            )

        ip = get_client_ip(request)
        now = utc_now_iso()
        pw_hash = hash_password(payload.password)

        with db_session(settings.db_path) as conn:
            admin_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
            ).fetchone()["cnt"]
            if admin_count == 0:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Please complete the initial administrator setup first.",
                )

            app_cfg = get_app_settings(conn, settings)
            if not app_cfg.get("allow_registration", True):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="New account registration is currently disabled by the administrator.",
                )

            existing = conn.execute(
                "SELECT id FROM users WHERE email = ?", (email,)
            ).fetchone()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this email address already exists.",
                )

            cur = conn.execute(
                """
                INSERT INTO users (email, full_name, password_hash, role, is_active, created_at, updated_at, last_login_at)
                VALUES (?, ?, ?, 'user', 1, ?, ?, ?)
                """,
                (email, full_name, pw_hash, now, now, now),
            )
            user_id = cur.lastrowid
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            raw_token, _ = create_session(
                conn, user_id=user_id, portal="user", settings=settings, ip_address=ip
            )
            write_audit_log(
                conn,
                actor_user_id=user_id,
                actor_email=email,
                actor_role="user",
                action="user.register",
                target_type="user",
                target_id=user_id,
                ip_address=ip,
            )

        set_session_cookie(response, raw_token, settings)
        return {"user": _serialize_user(row, portal="user"), "message": "Account created."}

    def _perform_login(
        payload: LoginRequest,
        request: Request,
        response: Response,
        *,
        expected_portal: str,
    ) -> dict[str, Any]:
        settings: Settings = request.app.state.settings
        email = validate_email(payload.email)
        ip = get_client_ip(request)
        rate_key = f"{expected_portal}:{ip}:{email}"
        limiter.check(rate_key)

        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE email = ?", (email,)
            ).fetchone()

            if row is None or not verify_password(payload.password, row["password_hash"]):
                limiter.record_failure(rate_key)
                write_audit_log(
                    conn,
                    actor_user_id=None,
                    actor_email=email,
                    actor_role=expected_portal,
                    action=f"{expected_portal}.login_failed",
                    details={"reason": "invalid_credentials"},
                    ip_address=ip,
                )
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect email or password.",
                )

            if not row["is_active"]:
                write_audit_log(
                    conn,
                    actor_user_id=row["id"],
                    actor_email=row["email"],
                    actor_role=row["role"],
                    action=f"{expected_portal}.login_blocked",
                    details={"reason": "account_inactive"},
                    ip_address=ip,
                )
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account has been deactivated. Contact your administrator.",
                )

            if expected_portal == "admin" and row["role"] != "admin":
                limiter.record_failure(rate_key)
                write_audit_log(
                    conn,
                    actor_user_id=row["id"],
                    actor_email=row["email"],
                    actor_role=row["role"],
                    action="admin.login_denied",
                    details={"reason": "not_admin"},
                    ip_address=ip,
                )
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This sign-in is reserved for administrator accounts.",
                )

            limiter.reset(rate_key)
            now = utc_now_iso()
            conn.execute(
                "UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?",
                (now, now, row["id"]),
            )
            # Clear any existing session token before issuing a new one
            old_token = request.cookies.get(settings.session_cookie_name)
            delete_session_by_token(conn, old_token)

            raw_token, _ = create_session(
                conn,
                user_id=row["id"],
                portal=expected_portal,
                settings=settings,
                ip_address=ip,
            )
            refreshed = conn.execute(
                "SELECT * FROM users WHERE id = ?", (row["id"],)
            ).fetchone()
            write_audit_log(
                conn,
                actor_user_id=row["id"],
                actor_email=row["email"],
                actor_role=row["role"],
                action=f"{expected_portal}.login",
                target_type="user",
                target_id=row["id"],
                ip_address=ip,
            )

        set_session_cookie(response, raw_token, settings)
        return {"user": _serialize_user(refreshed, portal=expected_portal)}

    @router.post("/login")
    def user_login(
        payload: LoginRequest, request: Request, response: Response
    ) -> dict[str, Any]:
        return _perform_login(payload, request, response, expected_portal="user")

    @router.post("/admin/login")
    def admin_login(
        payload: LoginRequest, request: Request, response: Response
    ) -> dict[str, Any]:
        return _perform_login(payload, request, response, expected_portal="admin")

    @router.post("/logout")
    def logout(request: Request, response: Response) -> dict[str, str]:
        settings: Settings = request.app.state.settings
        raw_token = request.cookies.get(settings.session_cookie_name)
        ip = get_client_ip(request)
        with db_session(settings.db_path) as conn:
            user = get_session_user(conn, request, settings)
            delete_session_by_token(conn, raw_token)
            if user is not None:
                write_audit_log(
                    conn,
                    actor_user_id=user.id,
                    actor_email=user.email,
                    actor_role=user.role,
                    action=f"{user.portal}.logout",
                    target_type="user",
                    target_id=user.id,
                    ip_address=ip,
                )
        clear_session_cookie(response, settings)
        return {"message": "Signed out."}

    @router.get("/me")
    def get_me(request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        return {"user": _serialize_user(user)}

    @router.patch("/profile")
    def update_profile(
        payload: ProfileUpdateRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        full_name = payload.full_name.strip()
        if len(full_name) < 2:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Name must be at least 2 characters long.",
            )
        settings: Settings = request.app.state.settings
        profile_json_str = (
            json.dumps(payload.profile_data.model_dump())
            if payload.profile_data is not None
            else None
        )
        with db_session(settings.db_path) as conn:
            if profile_json_str is not None:
                conn.execute(
                    "UPDATE users SET full_name = ?, profile_json = ?, updated_at = ? WHERE id = ?",
                    (full_name, profile_json_str, utc_now_iso(), user.id),
                )
            else:
                conn.execute(
                    "UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?",
                    (full_name, utc_now_iso(), user.id),
                )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone()
            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="user.profile_updated",
                target_type="user",
                target_id=user.id,
                ip_address=get_client_ip(request),
            )
        return {"user": _serialize_user(row, portal=user.portal), "message": "Profile saved."}

    @router.post("/avatar")
    async def upload_avatar(request: Request, file: UploadFile = File(...)) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        allowed_exts = {".png", ".jpg", ".jpeg", ".webp"}
        ext = Path(file.filename or "").suffix.lower()
        if ext not in allowed_exts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please upload a PNG, JPG, or WEBP image.",
            )
        max_bytes = 2 * 1024 * 1024
        raw = await file.read(max_bytes + 1)
        if not raw:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The selected image file is empty.",
            )
        if len(raw) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Profile photo must be 2 MB or smaller.",
            )

        settings.avatars_dir.mkdir(parents=True, exist_ok=True)
        stored_name = f"{uuid.uuid4().hex}{ext}"
        (settings.avatars_dir / stored_name).write_bytes(raw)

        with db_session(settings.db_path) as conn:
            old = conn.execute(
                "SELECT avatar_filename FROM users WHERE id = ?", (user.id,)
            ).fetchone()
            conn.execute(
                "UPDATE users SET avatar_filename = ?, updated_at = ? WHERE id = ?",
                (stored_name, utc_now_iso(), user.id),
            )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone()

        if old and old["avatar_filename"]:
            (settings.avatars_dir / old["avatar_filename"]).unlink(missing_ok=True)

        return {"user": _serialize_user(row, portal=user.portal), "message": "Profile photo updated."}

    @router.get("/avatar")
    def get_avatar(request: Request):
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT avatar_filename FROM users WHERE id = ?", (user.id,)
            ).fetchone()
        if not row or not row["avatar_filename"]:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile photo.")
        path = settings.avatars_dir / row["avatar_filename"]
        if not path.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile photo.")
        return FileResponse(str(path))

    @router.delete("/avatar")
    def delete_avatar(request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            old = conn.execute(
                "SELECT avatar_filename FROM users WHERE id = ?", (user.id,)
            ).fetchone()
            conn.execute(
                "UPDATE users SET avatar_filename = NULL, updated_at = ? WHERE id = ?",
                (utc_now_iso(), user.id),
            )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user.id,)).fetchone()

        if old and old["avatar_filename"]:
            (settings.avatars_dir / old["avatar_filename"]).unlink(missing_ok=True)

        return {"user": _serialize_user(row, portal=user.portal), "message": "Profile photo removed."}

    @router.post("/password")
    def change_password(
        payload: PasswordChangeRequest, request: Request
    ) -> dict[str, str]:
        user = require_authenticated(request)
        validate_password_strength(payload.new_password)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT password_hash FROM users WHERE id = ?", (user.id,)
            ).fetchone()
            if row is None or not verify_password(payload.current_password, row["password_hash"]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Current password is incorrect.",
                )
            new_hash = hash_password(payload.new_password)
            conn.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (new_hash, utc_now_iso(), user.id),
            )
            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="user.password_changed",
                target_type="user",
                target_id=user.id,
                ip_address=get_client_ip(request),
            )
        return {"message": "Password updated."}

    return router
