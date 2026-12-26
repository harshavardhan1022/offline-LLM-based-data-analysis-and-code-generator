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


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class AskRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    question: str = Field(..., min_length=2, max_length=1500)
    model: str | None = Field(default=None, max_length=120)
    include_sample: bool = True


class GenerateCodeRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    goal: str = Field(..., min_length=2, max_length=1500)
    language: Literal["python", "sql"] = "python"
    model: str | None = Field(default=None, max_length=120)
    include_sample: bool = True


class RunCodeRequest(BaseModel):
    dataset_id: int = Field(..., ge=1)
    code: str = Field(..., min_length=1, max_length=25000)
    analysis_id: int | None = Field(default=None, ge=1)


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
