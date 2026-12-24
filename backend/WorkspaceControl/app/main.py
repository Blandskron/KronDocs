import logging
from contextlib import asynccontextmanager
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.config.logging import configure_logging
from app.config.settings import get_settings
from app.domain.ollama_integrations import resume_interrupted_pulls
from app.infrastructure.database.connection import Database
from app.interfaces.api.router import api_router

settings = get_settings()
logger = logging.getLogger("app.errors")
database = Database(
    settings.database_url,
    settings.db_pool_min_size,
    settings.db_pool_max_size,
    settings.db_timeout_seconds,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging(settings.log_level)
    try:
        database.open()
        app.state.database = database
        if settings.app_env != "test":
            threading.Thread(target=resume_interrupted_pulls, args=(database,), daemon=True).start()
        yield
    finally:
        database.close()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-CSRFToken"],
)

app.include_router(api_router)


@app.middleware("http")
async def add_no_store_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith(("/api/audit-logs", "/api/integrations", "/api/workspace")):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


def _route(request: Request) -> str:
    route = request.scope.get("route")
    return getattr(route, "path", "unmatched")


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError) -> JSONResponse:
    logger.warning("Conflicting change: %s %s sqlstate=%s", request.method, _route(request),
                   getattr(exc.orig, "sqlstate", None))
    return JSONResponse(status_code=409, content={"detail": "El cambio entra en conflicto con los datos actuales."})


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    logger.error(
        "Database operation failed: %s %s %s sqlstate=%s",
        request.method,
        _route(request),
        type(exc).__name__,
        getattr(getattr(exc, "orig", None), "sqlstate", None),
    )
    return JSONResponse(status_code=500, content={"detail": "Database operation failed."})
