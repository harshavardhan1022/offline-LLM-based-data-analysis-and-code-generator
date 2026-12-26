"""Main FastAPI application entrypoint for Local Data Analyst."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import Settings, load_settings
from .database import init_database
from .routes.admin import create_admin_router
from .routes.analysis import create_analysis_router
from .routes.auth import create_auth_router
from .routes.datasets import create_datasets_router
from .routes.projects import create_projects_router
from .routes.reports import create_reports_router
from .security import verify_csrf_header


def create_app(data_dir_override: Path | None = None) -> FastAPI:
    settings: Settings = load_settings(data_dir_override=data_dir_override)
    init_database(settings)

    app = FastAPI(
        title="Local Data Analyst",
        version="1.0.0",
        docs_url="/api/docs",
        redoc_url=None,
    )
    app.state.settings = settings

    if settings.dev_cors_enabled:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
            allow_credentials=True,
            allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Content-Type", settings.csrf_header_name],
        )

    @app.middleware("http")
    async def security_and_csrf_middleware(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            try:
                verify_csrf_header(request, settings)
            except Exception as exc:
                detail = getattr(exc, "detail", "Forbidden.")
                code = getattr(exc, "status_code", status.HTTP_403_FORBIDDEN)
                return JSONResponse(status_code=code, content={"detail": detail})

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    @app.get("/api/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(create_auth_router())
    app.include_router(create_datasets_router())
    app.include_router(create_analysis_router())
    app.include_router(create_projects_router())
    app.include_router(create_reports_router())
    app.include_router(create_admin_router())

    dist_dir = settings.frontend_dist_dir
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse(
                status_code=status.HTTP_404_NOT_FOUND,
                content={"detail": "Endpoint not found."},
            )
        if dist_dir.exists():
            candidate = (dist_dir / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and dist_dir.resolve() in candidate.parents
            ):
                return FileResponse(str(candidate))
            index_file = dist_dir / "index.html"
            if index_file.exists():
                return FileResponse(str(index_file))
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "detail": (
                    "Frontend build not found. Run `npm install && npm run build` inside `frontend/` "
                    "and restart the server."
                )
            },
        )

    return app


app = create_app()
