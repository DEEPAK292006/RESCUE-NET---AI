from contextlib import asynccontextmanager

from app.core.config import get_settings
from app.db.seed import seed_demo_data
from app.db.session import AsyncSessionLocal, Base, engine
from app.routers import admin, ai, ambulances, analytics, auth, hospitals, incidents, notifications, ws
from app.services.ai_bridge import get_model_health_info
from app.services.realtime import realtime_hub
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed_demo_data(db)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="RescueNet AI Coordination API",
        version="1.0.0",
        description="Unified emergency response coordination API for RescueNet AI.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=settings.cors_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": f"HTTP_{exc.status_code}",
                    "message": exc.detail if isinstance(exc.detail, str) else "Request failed",
                    "details": exc.detail if not isinstance(exc.detail, str) else None,
                }
            },
        )

    @app.get("/health")
    async def health():
        db_ok = False
        try:
            async with AsyncSessionLocal() as session:
                await session.execute(text("SELECT 1"))
                db_ok = True
        except Exception:
            db_ok = False

        ai_info = get_model_health_info()
        return {
            "status": "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "unreachable",
            "ai_artifact_loaded": ai_info["artifact_loaded"],
            "demo_mode": settings.demo_mode,
            "ws_connections": realtime_hub.active_count,
        }

    api_prefix = "/api/v1"
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(incidents.router, prefix=api_prefix)
    app.include_router(ai.router, prefix=api_prefix)
    app.include_router(ambulances.router, prefix=api_prefix)
    app.include_router(hospitals.router, prefix=api_prefix)
    app.include_router(notifications.router, prefix=api_prefix)
    app.include_router(analytics.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)
    app.include_router(ws.router)

    return app


app = create_app()
