import logging
from contextlib import asynccontextmanager
from threading import Thread

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.config.logging import configure_logging
from app.config.settings import get_settings
from app.infrastructure.database.connection import Database
from app.interfaces.api.router import api_router
from app.interfaces.api.upload_limits import UploadBodyLimitMiddleware
from app.shared.errors import (
    AppError, ConflictError, DocumentRelationConflict, ExternalServiceError, ExtractionError, NotFoundError,
    PayloadTooLarge, UnsupportedMediaType, ValidationError,
)


settings = get_settings()
logger = logging.getLogger("app.errors")
startup_logger = logging.getLogger("app.startup")
database = Database(settings.database_url)


def _warm_embedding_model() -> None:
    try:
        from app.infrastructure.ai.embedding_provider_local import warm_up

        warm_up()
        startup_logger.info("Embedding model loaded.")
    except Exception as exc:  # /health/ai reports missing artifacts; startup must not fail here.
        startup_logger.warning("Embedding model warm-up failed: %s", type(exc).__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging(settings.log_level)
    database.open()
    app.state.database = database
    # In the background: the service answers health checks while the weights load.
    Thread(target=_warm_embedding_model, name="e5-warm-up", daemon=True).start()
    yield
    database.close()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

app.add_middleware(UploadBodyLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    # Only what the web client sends: no downloads here, so no exposed headers.
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-CSRFToken"],
)

app.include_router(api_router)


def _route(request: Request) -> str:
    # Route template, never the URL: document ids stay out of the logs.
    route = request.scope.get("route")
    return getattr(route, "path", "unmatched")


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    # Type and SQLSTATE only: SQLAlchemy messages carry the statement and its parameters (metadata, emails).
    logger.error("Database operation failed: %s %s %s sqlstate=%s", request.method, _route(request),
                 type(exc).__name__, getattr(getattr(exc, "orig", None), "sqlstate", None))
    return JSONResponse(status_code=500, content={"detail": "Database operation failed."})


@app.exception_handler(UnsupportedMediaType)
async def unsupported_media_handler(request: Request, exc: UnsupportedMediaType) -> JSONResponse:
    return JSONResponse(status_code=415, content={"detail": str(exc)})


@app.exception_handler(NotFoundError)
async def not_found_handler(request: Request, exc: NotFoundError) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(ValidationError)
async def validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(PayloadTooLarge)
async def payload_too_large_handler(request: Request, exc: PayloadTooLarge) -> JSONResponse:
    return JSONResponse(status_code=413, content={"detail": str(exc)})


@app.exception_handler(ExtractionError)
async def extraction_error_handler(request: Request, exc: ExtractionError) -> JSONResponse:
    logger.warning("Extraction rejected: %s %s %s", request.method, _route(request), type(exc).__name__)
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.exception_handler(ConflictError)
async def conflict_error_handler(request: Request, exc: ConflictError) -> JSONResponse:
    content = {"detail": str(exc)}
    if isinstance(exc, DocumentRelationConflict):
        content["code"] = "document_relation_changed"
    return JSONResponse(status_code=409, content=content)


@app.exception_handler(ExternalServiceError)
async def external_service_handler(request: Request, exc: ExternalServiceError) -> JSONResponse:
    logger.error("Dependency unavailable: %s %s %s", request.method, _route(request), type(exc).__name__)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    logger.error("Application operation failed: %s %s %s", request.method, _route(request), type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Application operation failed."})
