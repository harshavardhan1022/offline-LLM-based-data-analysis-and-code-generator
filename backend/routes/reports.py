"""Exportable HTML and PDF report routes (strictly owner-scoped)."""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response, status

from ..config import Settings
from ..data_engine import DatasetParseError, load_dataframe, profile_dataframe
from ..database import db_session, utc_now_iso, write_audit_log
from ..report_engine import build_html_report, build_pdf_report
from ..schemas import ReportExportRequest
from ..security import get_client_ip
from .auth import require_authenticated


def create_reports_router() -> APIRouter:
    router = APIRouter(prefix="/api/reports", tags=["reports"])

    @router.post("/export")
    def export_report(payload: ReportExportRequest, request: Request) -> Response:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings

        dataset_row = None
        dataset_dict: dict[str, Any] | None = None
        profile: dict[str, Any] | None = None
        project_name: str | None = None
        project_charts: list[dict[str, Any]] = []
        notes = payload.notes.strip()
        analysis_rows: list[Any] = []

        with db_session(settings.db_path) as conn:
            target_dataset_id = payload.dataset_id
            if payload.project_id is not None:
                proj = conn.execute(
                    "SELECT * FROM projects WHERE id = ? AND user_id = ?",
                    (payload.project_id, user.id),
                ).fetchone()
                if proj is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Project not found.",
                    )
                project_name = proj["name"]
                if not notes and proj["notes"]:
                    notes = proj["notes"]
                if target_dataset_id is None:
                    target_dataset_id = proj["dataset_id"]
                try:
                    project_charts = json.loads(proj["charts_json"]) if proj["charts_json"] else []
                except json.JSONDecodeError:
                    project_charts = []

            if target_dataset_id is not None:
                dataset_row = conn.execute(
                    "SELECT * FROM datasets WHERE id = ? AND user_id = ?",
                    (target_dataset_id, user.id),
                ).fetchone()
                if dataset_row is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Dataset not found.",
                    )
                dataset_dict = {
                    "id": dataset_row["id"],
                    "original_filename": dataset_row["original_filename"],
                    "file_format": dataset_row["file_format"],
                }

            if payload.analysis_ids:
                placeholders = ",".join("?" for _ in payload.analysis_ids)
                analysis_rows = conn.execute(
                    f"""
                    SELECT * FROM analyses
                    WHERE user_id = ? AND id IN ({placeholders})
                    ORDER BY created_at DESC, id DESC
                    """,
                    [user.id, *payload.analysis_ids],
                ).fetchall()
            elif payload.project_id is not None:
                analysis_rows = conn.execute(
                    """
                    SELECT * FROM analyses
                    WHERE user_id = ? AND project_id = ?
                    ORDER BY created_at DESC, id DESC
                    LIMIT 30
                    """,
                    (user.id, payload.project_id),
                ).fetchall()

            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="report.exported",
                target_type="report",
                details={
                    "format": payload.format,
                    "dataset_id": target_dataset_id,
                    "project_id": payload.project_id,
                    "finding_count": len(analysis_rows),
                },
                ip_address=get_client_ip(request),
            )

        if dataset_row is not None:
            file_path = settings.uploads_dir / dataset_row["stored_filename"]
            try:
                df = load_dataframe(file_path, dataset_row["file_format"])
                profile = profile_dataframe(df)
            except DatasetParseError:
                profile = None

        charts: list[dict[str, Any]] = []
        if payload.include_charts:
            charts.extend(project_charts)
            if profile and profile.get("charts"):
                charts.extend(profile["charts"])

        analyses = [
            {
                "id": r["id"],
                "kind": r["kind"],
                "title": r["title"],
                "prompt": r["prompt"],
                "response_text": r["response_text"],
                "generated_code": r["generated_code"],
                "source": r["source"],
                "created_at": r["created_at"],
            }
            for r in analysis_rows
        ]

        generated_at = utc_now_iso()
        stem = re.sub(r"[^a-zA-Z0-9_-]", "_", payload.title)[:40] or "report"

        if payload.format == "pdf":
            pdf_bytes = build_pdf_report(
                title=payload.title,
                generated_at=generated_at,
                dataset=dataset_dict,
                profile=profile,
                analyses=analyses,
                charts=charts,
                notes=notes,
                project_name=project_name,
            )
            return Response(
                content=pdf_bytes,
                media_type="application/pdf",
                headers={"Content-Disposition": f'attachment; filename="{stem}.pdf"'},
            )

        html_text = build_html_report(
            title=payload.title,
            generated_at=generated_at,
            dataset=dataset_dict,
            profile=profile,
            analyses=analyses,
            charts=charts,
            notes=notes,
            project_name=project_name,
        )
        return Response(
            content=html_text,
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{stem}.html"'},
        )

    return router
