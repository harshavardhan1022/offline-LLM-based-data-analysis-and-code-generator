"""Pydantic v2 request and response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class SetupRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)


class ProfileData(BaseModel):
    headline: str = Field(default="", max_length=120)
    bio: str = Field(default="", max_length=400)
    analyst_track: str = Field(default="Data Analyst", max_length=60)
    experience_level: str = Field(default="Intermediate", max_length=40)
    primary_goal: str = Field(default="Explore & clean data", max_length=80)
    work_style: str = Field(default="Detail-oriented", max_length=60)
    preferred_language: str = Field(default="python", max_length=20)
    explanation_style: str = Field(default="Concise", max_length=40)


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    profile_data: ProfileData | None = None


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class AskRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    question: str = Field(..., min_length=2, max_length=1500)
    model: str | None = Field(default=None, max_length=120)
    include_sample: bool = True
    sample_rows: int | None = Field(default=None, ge=0, le=25)
    local_only: bool = False
    project_id: int | None = Field(default=None, ge=1)


class GenerateCodeRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    goal: str = Field(..., min_length=2, max_length=1500)
    language: Literal["python", "sql"] = "python"
    model: str | None = Field(default=None, max_length=120)
    include_sample: bool = True
    sample_rows: int | None = Field(default=None, ge=0, le=25)
    local_only: bool = False
    project_id: int | None = Field(default=None, ge=1)


class RunCodeRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    code: str = Field(..., min_length=1, max_length=25000)
    analysis_id: int | None = Field(default=None, ge=1)


class AnalysisUpdateRequest(BaseModel):
    title: str | None = Field(default=None, max_length=160)
    tags: list[str] | None = Field(default=None, max_length=12)
    project_id: int | None = Field(default=None, ge=0)


class CleaningAction(BaseModel):
    action: Literal[
        "drop_duplicates",
        "fill_median",
        "fill_mode",
        "drop_missing_rows",
        "normalize_text",
        "cap_outliers_iqr",
    ]
    column: str | None = Field(default=None, max_length=80)


class CleaningRequest(BaseModel):
    actions: list[CleaningAction] = Field(..., min_length=1, max_length=30)
    new_name: str | None = Field(default=None, max_length=120)


class ExploreFilter(BaseModel):
    column: str = Field(..., min_length=1, max_length=80)
    operator: Literal["eq", "contains", "gt", "lt", "not_empty"] = "eq"
    value: str = Field(default="", max_length=120)


class ExploreRequest(BaseModel):
    chart_type: Literal["bar", "horizontal_bar", "histogram", "line", "scatter"] = "bar"
    x_column: str = Field(..., min_length=1, max_length=80)
    y_column: str | None = Field(default=None, max_length=80)
    aggregation: Literal["count", "sum", "mean", "median"] = "count"
    filters: list[ExploreFilter] = Field(default_factory=list, max_length=5)
    limit: int = Field(default=15, ge=3, le=50)


class CompareDatasetsRequest(BaseModel):
    base_dataset_id: int = Field(..., ge=1)
    target_dataset_id: int = Field(..., ge=1)
    key_column: str | None = Field(default=None, max_length=80)


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    dataset_id: int | None = Field(default=None, ge=1)
    notes: str = Field(default="", max_length=4000)
    charts: list[dict] = Field(default_factory=list, max_length=12)
    analysis_ids: list[int] = Field(default_factory=list, max_length=50)


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    dataset_id: int | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=4000)
    charts: list[dict] | None = Field(default=None, max_length=12)
    analysis_ids: list[int] | None = Field(default=None, max_length=50)


class ReportExportRequest(BaseModel):
    title: str = Field(default="Dataset Analysis Report", min_length=2, max_length=140)
    format: Literal["html", "pdf"] = "html"
    dataset_id: int | None = Field(default=None, ge=1)
    project_id: int | None = Field(default=None, ge=1)
    analysis_ids: list[int] = Field(default_factory=list, max_length=30)
    include_charts: bool = True
    notes: str = Field(default="", max_length=4000)


class AdminUserUpdateRequest(BaseModel):
    is_active: bool | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=100)


class AdminSettingsUpdateRequest(BaseModel):
    allow_registration: bool | None = None
    max_upload_mb: int | None = Field(default=None, ge=1, le=50)
    ollama_url: str | None = Field(default=None, min_length=7, max_length=255)
    ollama_default_model: str | None = Field(default=None, min_length=1, max_length=120)
    ollama_sample_rows: int | None = Field(default=None, ge=0, le=25)
    maintenance_notice: str | None = Field(default=None, max_length=300)
