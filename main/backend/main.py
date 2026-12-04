"""
Merged FastAPI server for the AI-Assisted Data Recovery & Digital Evidence
Reconstruction platform and the FalconDataRescue forensic recovery engine.

This is the single entry point for the merged application. It exposes:

  * Core recovery API     -> /api/recovery/*, /api/recover/*
  * Falcon forensic API   -> /api/repair, /api/ai, /api/scans,
                             /api/artifacts, /api/evidence, /api/deleted,
                             /api/forensics, /api/health

Both backends share one SQLAlchemy metadata (``backend.database.database.Base``)
and therefore one database file.
"""
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from backend.config import settings
from backend.database.database import engine, Base
import backend.database.models  # noqa: F401  — register core recovery models

from backend.api.recovery import router as recovery_router
from backend.api.status import router as status_router
from backend.api.results import router as results_router
from backend.api.ai_recovery_router import router as ai_recovery_router
from backend.api.system import router as system_router

# Falcon forensic sub-system (folded into the merged application).
import backend.falcon.models  # noqa: F401  — register Falcon models on the same metadata
from backend.falcon.api.router import api_router as falcon_router

# Create the single merged schema (core + Falcon tables) in one database file.
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description=(
        "Merged AI/ML-assisted forensic recovery, fragment reconstruction and "
        "Falcon damaged-file structural repair platform."
    ),
)

# Enable CORS for frontend integration / the Vite dev server.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Core recovery API ─────────────────────────────────────────────────────────
app.include_router(recovery_router)
app.include_router(status_router)
app.include_router(results_router)
app.include_router(ai_recovery_router)
app.include_router(system_router)

# ── Falcon forensic API ───────────────────────────────────────────────────────
app.include_router(falcon_router)


@app.get("/health", include_in_schema=False)
def health():
    """Liveness probe for the merged application (registered before the SPA
    catch-all so it is never shadowed)."""
    return {"status": "ok", "app": settings.app_name, "version": settings.version}


# ── Frontend (React SPA) ──────────────────────────────────────────────────────
base_dir = Path(__file__).resolve().parent.parent  # …/main
dist_dir = base_dir / "frontend" / "dist"
static_dir = Path(__file__).resolve().parent / "static"

if dist_dir.exists():
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/", response_class=FileResponse, include_in_schema=False)
    def serve_app():
        return FileResponse(dist_dir / "index.html")

    @app.get("/{full_path:path}", response_class=FileResponse, include_in_schema=False)
    def serve_spa(full_path: str):
        # Never let the SPA catch-all swallow unknown API routes.
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = dist_dir / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(dist_dir / "index.html")

elif static_dir.exists():
    # Fallback to the legacy static dashboard when the React app is not built.
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

    @app.get("/", response_class=FileResponse, include_in_schema=False)
    def serve_dashboard():
        return FileResponse(static_dir / "index.html")


if __name__ == "__main__":
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
