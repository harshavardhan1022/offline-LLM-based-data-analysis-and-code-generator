"""Saved analysis projects routes (strictly owner-scoped)."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException, Request, status

from ..config import Settings
from ..database import db_session, utc_now_iso, write_audit_log
from ..schemas import ProjectCreateRequest, ProjectUpdateRequest
from ..security import get_client_ip
from .auth import require_authenticated


def _serialize_project(row: Any, analysis_count: int = 0) -> dict[str, Any]:
    try:
        charts = json.loads(row["charts_json"]) if row["charts_json"] else []
    except json.JSONDecodeError:
        charts = []
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "dataset_id": row["dataset_id"],
        "dataset_name": row["dataset_name"] if "dataset_name" in row.keys() else None,
        "notes": row["notes"],
        "charts": charts,
        "analysis_count": analysis_count,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _verify_owned_dataset(conn, user_id: int, dataset_id: int | None) -> int | None:
    if dataset_id is None or dataset_id == 0:
        return None
    row = conn.execute(
        "SELECT id FROM datasets WHERE id = ? AND user_id = ?",
        (dataset_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found.",
        )
    return int(row["id"])


def create_projects_router() -> APIRouter:
    router = APIRouter(prefix="/api/projects", tags=["projects"])

    @router.get("")
    def list_projects(request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            rows = conn.execute(
                """
                SELECT p.*, d.original_filename AS dataset_name,
                       (SELECT COUNT(*) FROM analyses a WHERE a.project_id = p.id AND a.user_id = p.user_id) AS analysis_count
                FROM projects p
                LEFT JOIN datasets d ON d.id = p.dataset_id
                WHERE p.user_id = ?
                ORDER BY p.updated_at DESC, p.id DESC
                """,
                (user.id,),
            ).fetchall()
        return {
            "projects": [_serialize_project(r, r["analysis_count"]) for r in rows]
        }

    @router.post("", status_code=status.HTTP_201_CREATED)
    def create_project(payload: ProjectCreateRequest, request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        now = utc_now_iso()
        with db_session(settings.db_path) as conn:
            ds_id = _verify_owned_dataset(conn, user.id, payload.dataset_id)
            cur = conn.execute(
                """
                INSERT INTO projects (
                    user_id, name, description, dataset_id, notes, charts_json, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user.id,
                    payload.name.strip(),
                    payload.description.strip(),
                    ds_id,
                    payload.notes.strip(),
                    json.dumps(payload.charts),
                    now,
                    now,
                ),
            )
            project_id = cur.lastrowid

            if payload.analysis_ids:
                placeholders = ",".join("?" for _ in payload.analysis_ids)
                conn.execute(
                    f"UPDATE analyses SET project_id = ? WHERE user_id = ? AND id IN ({placeholders})",
                    [project_id, user.id, *payload.analysis_ids],
                )

            row = conn.execute(
                """
                SELECT p.*, d.original_filename AS dataset_name,
                       (SELECT COUNT(*) FROM analyses a WHERE a.project_id = p.id AND a.user_id = p.user_id) AS analysis_count
                FROM projects p
                LEFT JOIN datasets d ON d.id = p.dataset_id
                WHERE p.id = ?
                """,
                (project_id,),
            ).fetchone()
            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="project.created",
                target_type="project",
                target_id=project_id,
                ip_address=get_client_ip(request),
            )

        return {"project": _serialize_project(row, row["analysis_count"])}

    @router.get("/{project_id}")
    def get_project_detail(project_id: int, request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                """
                SELECT p.*, d.original_filename AS dataset_name
                FROM projects p
                LEFT JOIN datasets d ON d.id = p.dataset_id
                WHERE p.id = ? AND p.user_id = ?
                """,
                (project_id, user.id),
            ).fetchone()
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Project not found.",
                )
            analyses = conn.execute(
                """
                SELECT * FROM analyses
                WHERE user_id = ? AND project_id = ?
                ORDER BY created_at DESC, id DESC
                """,
                (user.id, project_id),
            ).fetchall()

        serialized_analyses = []
        for a in analyses:
            try:
                tags = json.loads(a["tags_json"]) if a["tags_json"] else []
            except json.JSONDecodeError:
                tags = []
            serialized_analyses.append(
                {
                    "id": a["id"],
                    "dataset_id": a["dataset_id"],
                    "dataset_name": a["dataset_name"],
                    "kind": a["kind"],
                    "language": a["language"],
                    "title": a["title"],
                    "tags": tags,
                    "project_id": a["project_id"],
                    "prompt": a["prompt"],
                    "response_text": a["response_text"],
                    "generated_code": a["generated_code"],
                    "source": a["source"],
                    "model_used": a["model_used"],
                    "created_at": a["created_at"],
                }
            )

        return {
            "project": _serialize_project(row, len(serialized_analyses)),
            "analyses": serialized_analyses,
        }

    @router.patch("/{project_id}")
    def update_project(
        project_id: int, payload: ProjectUpdateRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            existing = conn.execute(
                "SELECT * FROM projects WHERE id = ? AND user_id = ?",
                (project_id, user.id),
            ).fetchone()
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Project not found.",
                )

            name = payload.name.strip() if payload.name is not None else existing["name"]
            description = (
                payload.description.strip()
                if payload.description is not None
                else existing["description"]
            )
            notes = payload.notes.strip() if payload.notes is not None else existing["notes"]
            charts_json = (
                json.dumps(payload.charts)
                if payload.charts is not None
                else existing["charts_json"]
            )
            dataset_id = existing["dataset_id"]
            if payload.dataset_id is not None:
                dataset_id = _verify_owned_dataset(conn, user.id, payload.dataset_id)

            conn.execute(
                """
                UPDATE projects
                SET name = ?, description = ?, dataset_id = ?, notes = ?, charts_json = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                (name, description, dataset_id, notes, charts_json, utc_now_iso(), project_id, user.id),
            )

            if payload.analysis_ids is not None:
                conn.execute(
                    "UPDATE analyses SET project_id = NULL WHERE user_id = ? AND project_id = ?",
                    (user.id, project_id),
                )
                if payload.analysis_ids:
                    placeholders = ",".join("?" for _ in payload.analysis_ids)
                    conn.execute(
                        f"UPDATE analyses SET project_id = ? WHERE user_id = ? AND id IN ({placeholders})",
                        [project_id, user.id, *payload.analysis_ids],
                    )

            row = conn.execute(
                """
                SELECT p.*, d.original_filename AS dataset_name,
                       (SELECT COUNT(*) FROM analyses a WHERE a.project_id = p.id AND a.user_id = p.user_id) AS analysis_count
                FROM projects p
                LEFT JOIN datasets d ON d.id = p.dataset_id
                WHERE p.id = ?
                """,
                (project_id,),
            ).fetchone()

        return {"project": _serialize_project(row, row["analysis_count"])}

    @router.delete("/{project_id}")
    def delete_project(project_id: int, request: Request) -> dict[str, str]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            cur = conn.execute(
                "DELETE FROM projects WHERE id = ? AND user_id = ?",
                (project_id, user.id),
            )
            if cur.rowcount == 0:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Project not found.",
                )
            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="project.deleted",
                target_type="project",
                target_id=project_id,
                ip_address=get_client_ip(request),
            )
        return {"message": "Project deleted."}

    return router
