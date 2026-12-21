import logging
from contextlib import asynccontextmanager
from time import monotonic

from sqlalchemy.exc import OperationalError, TimeoutError as PoolTimeout

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config.logging import configure_logging
from app.config.settings import get_settings
from app.infrastructure.database.connection import Database
from app.interfaces.api.router import api_router
from app.shared.errors import AppError, ExternalServiceError, NotFoundError, ValidationError


settings = get_settings()
database = Database(
    settings.database_url,
    pool_size=settings.db_pool_min_size,
    max_connections=settings.db_pool_max_size,
    timeout=settings.db_timeout_seconds,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging(settings.log_level)
    database.open()
    app.state.database = database
    try:
        yield
    finally:
        database.close()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.middleware("http")
async def prevent_caching(request: Request, call_next):
    started = monotonic()
    response = await call_next(request)
    route = request.scope.get("route")
    logging.getLogger(__name__).info(
        "%s %s status=%d elapsed_ms=%.1f",
        request.method, getattr(route, "path", "unknown"), response.status_code,
        (monotonic() - started) * 1000,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeout)
async def database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    logging.getLogger(__name__).warning("Database unavailable (%s)", type(exc).__name__)
    return JSONResponse(status_code=503, content={"detail": "Document chat temporarily unavailable."})


@app.exception_handler(NotFoundError)
async def not_found_handler(request: Request, exc: NotFoundError) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(ValidationError)
async def validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(ExternalServiceError)
async def external_service_handler(request: Request, exc: ExternalServiceError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "Chat provider unavailable."})


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(status_code=500, content={"detail": "Document chat failed."})
