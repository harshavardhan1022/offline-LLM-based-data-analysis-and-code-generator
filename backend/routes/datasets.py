"""Dataset upload, inspection, and deletion routes (strictly owner-scoped)."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, Request, UploadFile, status

from ..config import Settings
from ..cleaning_engine import (
    apply_cleaning_actions,
    compare_dataframes,
    detect_cleaning_suggestions,
    explore_dataframe,
)
from ..data_engine import (
    SUPPORTED_EXTENSIONS,
    DatasetParseError,
    load_dataframe,
    profile_dataframe,
)
from ..database import db_session, get_app_settings, utc_now_iso, write_audit_log
from ..schemas import CleaningRequest, CompareDatasetsRequest, ExploreRequest
from ..security import get_client_ip
from .auth import require_authenticated

SAMPLE_CSV_PATH = Path(__file__).resolve().parent.parent.parent / "sample_data" / "quarterly_sales.csv"


def _clean_original_filename(raw_name: str | None) -> str:
    if not raw_name:
        return "dataset.csv"
    base = Path(raw_name).name.strip()
    return base[:140] if base else "dataset.csv"


def _serialize_dataset_row(row: Any) -> dict[str, Any]:
    keys = row.keys()
    return {
        "id": row["id"],
        "original_filename": row["original_filename"],
        "file_format": row["file_format"],
        "file_size_bytes": row["file_size_bytes"],
        "row_count": row["row_count"],
        "column_count": row["column_count"],
        "missing_cell_count": row["missing_cell_count"],
        "columns": json.loads(row["columns_json"]),
        "parent_dataset_id": row["parent_dataset_id"] if "parent_dataset_id" in keys else None,
        "is_cleaned": bool(row["is_cleaned"]) if "is_cleaned" in keys else False,
        "created_at": row["created_at"],
    }


def _store_dataset_bytes(
    *,
    settings: Settings,
    user_id: int,
    user_email: str,
    user_role: str,
    original_filename: str,
    file_format: str,
    raw_bytes: bytes,
    ip_address: str,
    parent_dataset_id: int | None = None,
    is_cleaned: bool = False,
) -> dict[str, Any]:
    stored_filename = f"{uuid.uuid4().hex}.{file_format}"
    target_path = settings.uploads_dir / stored_filename
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(raw_bytes)

    try:
        df = load_dataframe(target_path, file_format)
        profile = profile_dataframe(df)
    except DatasetParseError as exc:
        target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    column_summary = [
        {
            "name": c["name"],
            "kind": c["kind"],
            "missing_count": c["missing_count"],
        }
        for c in profile["columns"]
    ]

    with db_session(settings.db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO datasets (
                user_id, original_filename, stored_filename, file_format,
                file_size_bytes, row_count, column_count, missing_cell_count,
                columns_json, parent_dataset_id, is_cleaned, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                original_filename,
                stored_filename,
                file_format,
                len(raw_bytes),
                profile["row_count"],
                profile["column_count"],
                profile["missing_cell_count"],
                json.dumps(column_summary),
                parent_dataset_id,
                1 if is_cleaned else 0,
                utc_now_iso(),
            ),
        )
        dataset_id = cur.lastrowid
        row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
        write_audit_log(
            conn,
            actor_user_id=user_id,
            actor_email=user_email,
            actor_role=user_role,
            action="dataset.cleaned" if is_cleaned else "dataset.uploaded",
            target_type="dataset",
            target_id=dataset_id,
            details={
                "file_format": file_format,
                "file_size_bytes": len(raw_bytes),
                "parent_dataset_id": parent_dataset_id,
            },
            ip_address=ip_address,
        )

    return {
        "dataset": _serialize_dataset_row(row),
        "profile": profile,
    }


def create_datasets_router() -> APIRouter:
    router = APIRouter(prefix="/api/datasets", tags=["datasets"])

    @router.get("")
    def list_datasets(request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            rows = conn.execute(
                """
                SELECT * FROM datasets
                WHERE user_id = ?
                ORDER BY created_at DESC, id DESC
                """,
                (user.id,),
            ).fetchall()
        return {"datasets": [_serialize_dataset_row(r) for r in rows]}

    @router.post("/upload", status_code=status.HTTP_201_CREATED)
    async def upload_dataset(
        request: Request, file: UploadFile = File(...)
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            app_cfg = get_app_settings(conn, settings)
        max_upload_mb = int(app_cfg.get("max_upload_mb", settings.default_max_upload_mb))
        max_bytes = max_upload_mb * 1024 * 1024

        original_filename = _clean_original_filename(file.filename)
        ext = Path(original_filename).suffix.lower()
        if ext not in SUPPORTED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported file type. Upload a .csv, .tsv, .json, or .xlsx file.",
            )

        raw_bytes = await file.read(max_bytes + 1)
        if not raw_bytes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The uploaded file is empty.",
            )
        if len(raw_bytes) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds the current {max_upload_mb} MB upload limit.",
            )

        return _store_dataset_bytes(
            settings=settings,
            user_id=user.id,
            user_email=user.email,
            user_role=user.role,
            original_filename=original_filename,
            file_format=ext.lstrip("."),
            raw_bytes=raw_bytes,
            ip_address=get_client_ip(request),
        )

    @router.post("/sample", status_code=status.HTTP_201_CREATED)
    def load_sample_dataset(request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        if not SAMPLE_CSV_PATH.exists():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Sample dataset is not available.",
            )
        settings: Settings = request.app.state.settings
        return _store_dataset_bytes(
            settings=settings,
            user_id=user.id,
            user_email=user.email,
            user_role=user.role,
            original_filename="quarterly_sales_sample.csv",
            file_format="csv",
            raw_bytes=SAMPLE_CSV_PATH.read_bytes(),
            ip_address=get_client_ip(request),
        )

    @router.get("/{dataset_id}")
    def get_dataset_detail(dataset_id: int, request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT * FROM datasets WHERE id = ? AND user_id = ?",
                (dataset_id, user.id),
            ).fetchone()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dataset not found.",
            )

        file_path = settings.uploads_dir / row["stored_filename"]
        try:
            df = load_dataframe(file_path, row["file_format"])
            profile = profile_dataframe(df)
        except DatasetParseError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=str(exc),
            ) from exc

        return {
            "dataset": _serialize_dataset_row(row),
            "profile": profile,
        }

    @router.delete("/{dataset_id}")
    def delete_dataset(dataset_id: int, request: Request) -> dict[str, str]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT id, stored_filename FROM datasets WHERE id = ? AND user_id = ?",
                (dataset_id, user.id),
            ).fetchone()
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Dataset not found.",
                )
            conn.execute("DELETE FROM datasets WHERE id = ? AND user_id = ?", (dataset_id, user.id))
            write_audit_log(
                conn,
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                action="dataset.deleted",
                target_type="dataset",
                target_id=dataset_id,
                ip_address=get_client_ip(request),
            )

        (settings.uploads_dir / row["stored_filename"]).unlink(missing_ok=True)
        return {"message": "Dataset removed."}

    def _load_owned_df(settings: Settings, user_id: int, dataset_id: int):
        with db_session(settings.db_path) as conn:
            row = conn.execute(
                "SELECT * FROM datasets WHERE id = ? AND user_id = ?",
                (dataset_id, user_id),
            ).fetchone()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Dataset not found.",
            )
        file_path = settings.uploads_dir / row["stored_filename"]
        try:
            df = load_dataframe(file_path, row["file_format"])
        except DatasetParseError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=str(exc),
            ) from exc
        return row, df

    @router.get("/{dataset_id}/cleaning-suggestions")
    def get_cleaning_suggestions(dataset_id: int, request: Request) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        row, df = _load_owned_df(settings, user.id, dataset_id)
        return {
            "dataset_id": row["id"],
            "dataset_name": row["original_filename"],
            "suggestions": detect_cleaning_suggestions(df),
        }

    @router.post("/{dataset_id}/cleaning-preview")
    def preview_cleaning(
        dataset_id: int, payload: CleaningRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        _, df = _load_owned_df(settings, user.id, dataset_id)
        actions = [a.model_dump() for a in payload.actions]
        _, summary = apply_cleaning_actions(df, actions)
        return {"preview": summary}

    @router.post("/{dataset_id}/cleaning-apply", status_code=status.HTTP_201_CREATED)
    def apply_cleaning(
        dataset_id: int, payload: CleaningRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        row, df = _load_owned_df(settings, user.id, dataset_id)
        actions = [a.model_dump() for a in payload.actions]
        cleaned_df, summary = apply_cleaning_actions(df, actions)
        if cleaned_df.empty:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Applying these steps would remove every row. Adjust your selection and try again.",
            )

        base_stem = Path(row["original_filename"]).stem[:80] or "dataset"
        cleaned_name = (
            payload.new_name.strip()[:120]
            if payload.new_name and payload.new_name.strip()
            else f"{base_stem}_cleaned.csv"
        )
        if not cleaned_name.lower().endswith(".csv"):
            cleaned_name += ".csv"

        csv_bytes = cleaned_df.to_csv(index=False).encode("utf-8")
        created = _store_dataset_bytes(
            settings=settings,
            user_id=user.id,
            user_email=user.email,
            user_role=user.role,
            original_filename=cleaned_name,
            file_format="csv",
            raw_bytes=csv_bytes,
            ip_address=get_client_ip(request),
            parent_dataset_id=row["id"],
            is_cleaned=True,
        )
        created["cleaning_summary"] = summary
        return created

    @router.post("/{dataset_id}/explore")
    def explore_dataset(
        dataset_id: int, payload: ExploreRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        _, df = _load_owned_df(settings, user.id, dataset_id)
        try:
            result = explore_dataframe(
                df,
                chart_type=payload.chart_type,
                x_column=payload.x_column,
                y_column=payload.y_column,
                aggregation=payload.aggregation,
                filters=[f.model_dump() for f in payload.filters],
                limit=payload.limit,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc
        return {"exploration": result}

    @router.post("/compare")
    def compare_datasets(
        payload: CompareDatasetsRequest, request: Request
    ) -> dict[str, Any]:
        user = require_authenticated(request)
        settings: Settings = request.app.state.settings
        base_row, base_df = _load_owned_df(settings, user.id, payload.base_dataset_id)
        target_row, target_df = _load_owned_df(settings, user.id, payload.target_dataset_id)
        comparison = compare_dataframes(
            base_df,
            target_df,
            base_name=base_row["original_filename"],
            target_name=target_row["original_filename"],
            key_column=payload.key_column,
        )
        return {"comparison": comparison}

    return router
