"""Administrator routes (strictly role-scoped, auditable, never exposing dataset contents)."""

from __future__ import annotations

import json
import platform
import sqlite3
import sys
from typing import Any

from fastapi import APIRouter, HTTPException, Request, status

from ..config import Settings
from ..database import db_session, get_app_settings, utc_now_iso, write_audit_log
from ..ollama_client import check_ollama
from ..schemas import AdminSettingsUpdateRequest, AdminUserUpdateRequest
from ..security import get_client_ip, validate_ollama_url
from .auth import require_admin


def _dir_size_bytes(directory) -> int:
    if not directory.exists():
        return 0
    return sum(p.stat().st_size for p in directory.rglob("*") if p.is_file())


def create_admin_router() -> APIRouter:
    router = APIRouter(prefix="/api/admin", tags=["admin"])

    @router.get("/overview")
    def admin_overview(request: Request) -> dict[str, Any]:
        require_admin(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            total_users = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
            active_users = conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE is_active = 1"
            ).fetchone()["cnt"]
            admin_users = conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
            ).fetchone()["cnt"]
            dataset_count = conn.execute("SELECT COUNT(*) AS cnt FROM datasets").fetchone()["cnt"]
            analysis_count = conn.execute("SELECT COUNT(*) AS cnt FROM analyses").fetchone()["cnt"]
            app_cfg = get_app_settings(conn, settings)

        db_size_bytes = settings.db_path.stat().st_size if settings.db_path.exists() else 0
        uploads_size_bytes = _dir_size_bytes(settings.uploads_dir)
        ollama_status = check_ollama(
            str(app_cfg.get("ollama_url", settings.ollama_url)),
            str(app_cfg.get("ollama_default_model", settings.ollama_default_model)),
        )

        return {
            "counts": {
                "total_users": total_users,
                "active_users": active_users,
                "admin_users": admin_users,
                "datasets_metadata_only": dataset_count,
                "analyses_metadata_only": analysis_count,
            },
            "system": {
                "python_version": sys.version.split()[0],
                "platform": platform.platform(),
                "sqlite_version": sqlite3.sqlite_version,
                "db_size_bytes": db_size_bytes,
                "uploads_size_bytes": uploads_size_bytes,
            },
            "ollama": {
                "available": ollama_status.available,
                "url": ollama_status.url,
                "models": ollama_status.models,
                "selected_model": ollama_status.selected_model,
                "model_ready": ollama_status.model_ready,
                "message": ollama_status.message,
            },
            "settings": app_cfg,
        }

    @router.get("/users")
    def list_users(request: Request) -> dict[str, Any]:
        require_admin(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            # Intentionally returns metadata counts only — never dataset contents or credentials
            rows = conn.execute(
                """
                SELECT
                    u.id, u.email, u.full_name, u.role, u.is_active,
                    u.created_at, u.updated_at, u.last_login_at,
                    (SELECT COUNT(*) FROM datasets d WHERE d.user_id = u.id) AS dataset_count,
                    (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analysis_count
                FROM users u
                ORDER BY u.created_at ASC, u.id ASC
                """
            ).fetchall()

        return {
            "users": [
                {
                    "id": r["id"],
                    "email": r["email"],
                    "full_name": r["full_name"],
                    "role": r["role"],
                    "is_active": bool(r["is_active"]),
                    "created_at": r["created_at"],
                    "updated_at": r["updated_at"],
                    "last_login_at": r["last_login_at"],
                    "dataset_count": r["dataset_count"],
                    "analysis_count": r["analysis_count"],
                }
                for r in rows
            ]
        }

    @router.patch("/users/{user_id}")
    def update_user(
        user_id: int, payload: AdminUserUpdateRequest, request: Request
    ) -> dict[str, Any]:
        admin = require_admin(request)
        settings: Settings = request.app.state.settings
        ip = get_client_ip(request)

        with db_session(settings.db_path) as conn:
            target = conn.execute(
                "SELECT id, email, full_name, role, is_active FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
            if target is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="User account not found.",
                )

            changes: dict[str, Any] = {}
            new_is_active = bool(target["is_active"])
            new_full_name = target["full_name"]

            if payload.is_active is not None:
                if target["id"] == admin.id and not payload.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="You cannot deactivate your own administrator account.",
                    )
                if target["role"] == "admin" and not payload.is_active:
                    other_admins = conn.execute(
                        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
                        (target["id"],),
                    ).fetchone()["cnt"]
                    if other_admins == 0:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="At least one active administrator account is required.",
                        )
                new_is_active = payload.is_active
                changes["is_active"] = new_is_active

            if payload.full_name is not None:
                cleaned_name = payload.full_name.strip()
                if len(cleaned_name) < 2:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="Name must be at least 2 characters long.",
                    )
                new_full_name = cleaned_name
                changes["full_name"] = new_full_name

            if changes:
                conn.execute(
                    "UPDATE users SET is_active = ?, full_name = ?, updated_at = ? WHERE id = ?",
                    (1 if new_is_active else 0, new_full_name, utc_now_iso(), user_id),
                )
                if payload.is_active is False:
                    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
                write_audit_log(
                    conn,
                    actor_user_id=admin.id,
                    actor_email=admin.email,
                    actor_role="admin",
                    action="admin.user_updated",
                    target_type="user",
                    target_id=user_id,
                    details={"target_email": target["email"], "changes": changes},
                    ip_address=ip,
                )

            refreshed = conn.execute(
                """
                SELECT
                    u.id, u.email, u.full_name, u.role, u.is_active,
                    u.created_at, u.updated_at, u.last_login_at,
                    (SELECT COUNT(*) FROM datasets d WHERE d.user_id = u.id) AS dataset_count,
                    (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analysis_count
                FROM users u WHERE u.id = ?
                """,
                (user_id,),
            ).fetchone()

        return {
            "user": {
                "id": refreshed["id"],
                "email": refreshed["email"],
                "full_name": refreshed["full_name"],
                "role": refreshed["role"],
                "is_active": bool(refreshed["is_active"]),
                "created_at": refreshed["created_at"],
                "updated_at": refreshed["updated_at"],
                "last_login_at": refreshed["last_login_at"],
                "dataset_count": refreshed["dataset_count"],
                "analysis_count": refreshed["analysis_count"],
            },
            "message": "Account updated.",
        }

    @router.get("/settings")
    def get_settings(request: Request) -> dict[str, Any]:
        require_admin(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            app_cfg = get_app_settings(conn, settings)
        return {"settings": app_cfg}

    @router.patch("/settings")
    def update_settings(
        payload: AdminSettingsUpdateRequest, request: Request
    ) -> dict[str, Any]:
        admin = require_admin(request)
        settings: Settings = request.app.state.settings
        ip = get_client_ip(request)
        now = utc_now_iso()
        updates: dict[str, Any] = {}

        if payload.allow_registration is not None:
            updates["allow_registration"] = payload.allow_registration
        if payload.max_upload_mb is not None:
            updates["max_upload_mb"] = int(payload.max_upload_mb)
        if payload.ollama_url is not None:
            updates["ollama_url"] = validate_ollama_url(payload.ollama_url)
        if payload.ollama_default_model is not None:
            model_name = payload.ollama_default_model.strip()
            if not model_name:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Default model name cannot be empty.",
                )
            updates["ollama_default_model"] = model_name
        if payload.ollama_sample_rows is not None:
            updates["ollama_sample_rows"] = int(payload.ollama_sample_rows)
        if payload.maintenance_notice is not None:
            updates["maintenance_notice"] = payload.maintenance_notice.strip()

        with db_session(settings.db_path) as conn:
            for key, value in updates.items():
                conn.execute(
                    """
                    INSERT INTO app_settings (key, value_json, updated_at, updated_by_user_id)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET
                        value_json = excluded.value_json,
                        updated_at = excluded.updated_at,
                        updated_by_user_id = excluded.updated_by_user_id
                    """,
                    (key, json.dumps(value), now, admin.id),
                )
            if updates:
                write_audit_log(
                    conn,
                    actor_user_id=admin.id,
                    actor_email=admin.email,
                    actor_role="admin",
                    action="admin.settings_updated",
                    target_type="settings",
                    details={"updated_keys": list(updates.keys()), "values": updates},
                    ip_address=ip,
                )
            app_cfg = get_app_settings(conn, settings)

        return {"settings": app_cfg, "message": "Settings saved."}

    @router.get("/audit")
    def list_audit_logs(request: Request, limit: int = 80) -> dict[str, Any]:
        require_admin(request)
        settings: Settings = request.app.state.settings
        safe_limit = max(1, min(200, limit))
        with db_session(settings.db_path) as conn:
            rows = conn.execute(
                """
                SELECT id, actor_email, actor_role, action, target_type, target_id,
                       details_json, ip_address, created_at
                FROM audit_logs
                ORDER BY created_at DESC, id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()

        logs = []
        for r in rows:
            try:
                details = json.loads(r["details_json"]) if r["details_json"] else {}
            except json.JSONDecodeError:
                details = {}
            logs.append(
                {
                    "id": r["id"],
                    "actor_email": r["actor_email"],
                    "actor_role": r["actor_role"],
                    "action": r["action"],
                    "target_type": r["target_type"],
                    "target_id": r["target_id"],
                    "details": details,
                    "ip_address": r["ip_address"],
                    "created_at": r["created_at"],
                }
            )
        return {"logs": logs}

    return router
